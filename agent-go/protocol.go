package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const AgentVersion = "2.0.0"

type ServerNode struct {
	IP            string  `json:"ip"`
	Label         string  `json:"label"`
	City          string  `json:"city"`
	Country       string  `json:"country"`
	Lat           float64 `json:"lat"`
	Lon           float64 `json:"lon"`
	CFEdgeEnabled bool    `json:"cfEdgeEnabled"`
}

type ServerMetrics struct {
	Ts           int64   `json:"ts"`
	CPUPct       float64 `json:"cpuPct"`
	CPUCores     int     `json:"cpuCores"`
	Load1m       float64 `json:"load1m"`
	MemUsedMB    int     `json:"memUsedMB"`
	MemTotalMB   int     `json:"memTotalMB"`
	MemPct       float64 `json:"memPct"`
	SwapUsedMB   int     `json:"swapUsedMB"`
	DiskReadBps  int64   `json:"diskReadBps"`
	DiskWriteBps int64   `json:"diskWriteBps"`
	NetRxMbps    float64 `json:"netRxMbps"`
	NetTxMbps    float64 `json:"netTxMbps"`
}

type TrafficEvent struct {
	ID             string  `json:"id"`
	Ts             int64   `json:"ts"`
	IP             string  `json:"ip"`
	Lat            float64 `json:"lat"`
	Lon            float64 `json:"lon"`
	City           string  `json:"city"`
	Country        string  `json:"country"`
	Bytes          int64   `json:"bytes"`
	RxBytes        int64   `json:"rxBytes"`
	TxBytes        int64   `json:"txBytes"`
	Direction      string  `json:"direction"` // "inbound" | "outbound"
	Method         string  `json:"method"`
	Path           string  `json:"path"`
	Status         int     `json:"status"`
	UA             string  `json:"ua"`
	Persistent     bool    `json:"persistent"`
	Source         string  `json:"source,omitempty"`
	ThreatLevel    string  `json:"threatLevel"`
	ThreatCategory string  `json:"threatCategory,omitempty"`
	ThreatReason   string  `json:"threatReason,omitempty"`
}

type Aggregate24hArc struct {
	ID             string  `json:"id"`
	IP             string  `json:"ip"`
	Lat            float64 `json:"lat"`
	Lon            float64 `json:"lon"`
	City           string  `json:"city"`
	Country        string  `json:"country"`
	TotalBytes     int64   `json:"totalBytes"`
	RequestCount   int64   `json:"requestCount"`
	ThreatCount    int64   `json:"threatCount"`
	MaxThreatLevel string  `json:"maxThreatLevel"`
	LastSeenTs     int64   `json:"lastSeenTs"`
	TopPath        string  `json:"topPath"`
}

// ConnectionKeyPayload 对应 tgm1_<base64url> 一键接入密钥载荷
type ConnectionKeyPayload struct {
	V     int    `json:"v"`
	Mode  string `json:"m"`
	URL   string `json:"u"`
	Token string `json:"t"`
	Label string `json:"n,omitempty"`
	IP    string `json:"ip,omitempty"`
}

func EncodeConnectionKey(mode, endpoint, token, label, ip string) string {
	p := ConnectionKeyPayload{
		V:     1,
		Mode:  mode,
		URL:   endpoint,
		Token: token,
		Label: label,
		IP:    ip,
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return ""
	}
	return "tgm1_" + base64.RawURLEncoding.EncodeToString(raw)
}

type centroid struct {
	Lat  float64
	Lon  float64
	Name string
}

var countryCentroids = map[string]centroid{
	"CN": {35.86, 104.19, "CN"},
	"HK": {22.32, 114.17, "Hong Kong"},
	"TW": {25.03, 121.56, "Taipei"},
	"MO": {22.20, 113.54, "Macau"},
	"JP": {35.68, 139.65, "Tokyo"},
	"KR": {37.57, 126.98, "Seoul"},
	"SG": {1.35, 103.82, "Singapore"},
	"MY": {3.14, 101.69, "Kuala Lumpur"},
	"TH": {13.76, 100.50, "Bangkok"},
	"VN": {21.03, 105.85, "Hanoi"},
	"ID": {-6.21, 106.85, "Jakarta"},
	"PH": {14.60, 120.98, "Manila"},
	"IN": {28.61, 77.21, "New Delhi"},
	"BD": {23.81, 90.41, "Dhaka"},
	"PK": {33.68, 73.05, "Islamabad"},
	"AU": {-33.87, 151.21, "Sydney"},
	"NZ": {-36.85, 174.76, "Auckland"},
	"US": {37.77, -122.42, "United States"},
	"CA": {43.65, -79.38, "Toronto"},
	"MX": {19.43, -99.13, "Mexico City"},
	"BR": {-23.55, -46.63, "Sao Paulo"},
	"AR": {-34.60, -58.38, "Buenos Aires"},
	"CL": {-33.45, -70.67, "Santiago"},
	"GB": {51.51, -0.13, "London"},
	"DE": {50.11, 8.68, "Frankfurt"},
	"FR": {48.86, 2.35, "Paris"},
	"NL": {52.37, 4.90, "Amsterdam"},
	"IT": {45.46, 9.19, "Milan"},
	"ES": {40.42, -3.70, "Madrid"},
	"SE": {59.33, 18.07, "Stockholm"},
	"FI": {60.17, 24.94, "Helsinki"},
	"NO": {59.91, 10.75, "Oslo"},
	"PL": {52.23, 21.01, "Warsaw"},
	"CH": {47.37, 8.54, "Zurich"},
	"AT": {48.21, 16.37, "Vienna"},
	"CZ": {50.08, 14.44, "Prague"},
	"IE": {53.35, -6.26, "Dublin"},
	"PT": {38.72, -9.14, "Lisbon"},
	"RO": {44.43, 26.10, "Bucharest"},
	"BG": {42.70, 23.32, "Sofia"},
	"UA": {50.45, 30.52, "Kyiv"},
	"RU": {55.76, 37.62, "Moscow"},
	"TR": {41.01, 28.98, "Istanbul"},
	"AE": {25.20, 55.27, "Dubai"},
	"SA": {24.71, 46.68, "Riyadh"},
	"IL": {32.09, 34.78, "Tel Aviv"},
	"ZA": {-26.20, 28.05, "Johannesburg"},
	"EG": {30.04, 31.24, "Cairo"},
	"NG": {6.52, 3.38, "Lagos"},
	"KE": {-1.29, 36.82, "Nairobi"},
	"CO": {4.71, -74.07, "Bogota"},
	"PE": {-12.05, -77.04, "Lima"},
}

var (
	scannerPathRe = regexp.MustCompile(`(?i)(/\.env|^/env$|/\.git|/\.svn|/\.hg|wp-login\.php|wp-config|/wp-admin|/wp-json|xmlrpc\.php|phpinfo\.php|/vendor/phpunit|/@fs/|/@id/)`)
	scannerUARe   = regexp.MustCompile(`(?i)(sqlmap|nuclei|nikto|wpscan|acunetix|masscan|zgrab|coincreatorscanner|l9scan|gobuster|dirbuster|ffuf|tlm-audit-scanner)`)
	aiBotUARe     = regexp.MustCompile(`(?i)(gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|bytespider|ccbot|perplexitybot|amazonbot|deepseekbot|crawl4ai|firecrawl|google-extended|meta-externalagent|diffbot|petalbot)`)
)

type ThreatTracker struct {
	mu           sync.Mutex
	ipRateWin    map[string][]int64
	flood429Min  int
}

func NewThreatTracker(flood429PerMin int) *ThreatTracker {
	if flood429PerMin < 3 {
		flood429PerMin = 15
	}
	return &ThreatTracker{
		ipRateWin:   make(map[string][]int64, 256),
		flood429Min: flood429PerMin,
	}
}

func (t *ThreatTracker) Classify(ip, path string, status int, ua string, nowMs int64) (level, cat, reason string) {
	t.mu.Lock()
	win := append(t.ipRateWin[ip], nowMs)
	cutoff := nowMs - 60_000
	idx := 0
	for idx < len(win) && win[idx] < cutoff {
		idx++
	}
	win = win[idx:]
	winLen := len(win)
	t.ipRateWin[ip] = win
	if len(t.ipRateWin) > 2048 {
		for k, v := range t.ipRateWin {
			if len(v) == 0 || v[len(v)-1] < cutoff {
				delete(t.ipRateWin, k)
			}
		}
		if len(t.ipRateWin) > 2048 {
			// 硬上限防极端随机源 IP 攻击导致内存增长
			n := 0
			for k := range t.ipRateWin {
				delete(t.ipRateWin, k)
				n++
				if n >= 512 {
					break
				}
			}
		}
	}
	t.mu.Unlock()

	if scannerUARe.MatchString(ua) || scannerPathRe.MatchString(path) {
		return "critical", "scanner", fmt.Sprintf("Scanner / sensitive probe (%s)", path)
	}
	if aiBotUARe.MatchString(ua) {
		return "high", "ai_bot", "AI crawler access"
	}
	if status == 403 || status == 444 {
		return "high", "waf_block", fmt.Sprintf("Origin policy block (HTTP %d)", status)
	}
	if status == 429 && winLen >= t.flood429Min {
		return "high", "rate_flood", fmt.Sprintf("Single-IP 429 flood (%d req/min)", winLen)
	}
	if status == 429 {
		return "medium", "rate_flood", "Origin rate-limited (HTTP 429)"
	}
	if status >= 500 {
		return "medium", "anomaly", fmt.Sprintf("Origin server error (HTTP %d)", status)
	}
	return "none", "", ""
}

func isPrivateIP(ip string) bool {
	if ip == "" || ip == "127.0.0.1" || ip == "::1" {
		return true
	}
	if strings.HasPrefix(ip, "10.") || strings.HasPrefix(ip, "192.168.") ||
		strings.HasPrefix(ip, "fc") || strings.HasPrefix(ip, "fd") || strings.HasPrefix(ip, "fe80:") {
		return true
	}
	if strings.HasPrefix(ip, "172.") && len(ip) >= 7 {
		dot := strings.IndexByte(ip[4:], '.')
		if dot > 0 {
			second, err := strconv.Atoi(ip[4 : 4+dot])
			if err == nil && second >= 16 && second <= 31 {
				return true
			}
		}
	}
	return false
}

func deterministicJitter(ip string) (float64, float64) {
	var h uint32 = 2166136261
	for i := 0; i < len(ip); i++ {
		h ^= uint32(ip[i])
		h *= 16777619
	}
	jLat := (float64(h&0xffff)/65535.0 - 0.5) * 0.28
	jLon := (float64((h>>16)&0xffff)/65535.0 - 0.5) * 0.28
	return jLat, jLon
}

type geoEntry struct {
	Lat     float64
	Lon     float64
	City    string
	Country string
}

type GeoResolver struct {
	mu       sync.RWMutex
	cache    map[string]geoEntry
	order    []string
	inFlight map[string]struct{}
	tokens   atomic.Int32
	client   *http.Client
}

func NewGeoResolver() *GeoResolver {
	g := &GeoResolver{
		cache:    make(map[string]geoEntry, 512),
		order:    make([]string, 0, 512),
		inFlight: make(map[string]struct{}, 32),
		client:   &http.Client{Timeout: 3500 * time.Millisecond},
	}
	g.tokens.Store(24)
	go func() {
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			cur := g.tokens.Load()
			if cur < 24 {
				next := cur + 6
				if next > 24 {
					next = 24
				}
				g.tokens.Store(next)
			}
		}
	}()
	return g
}

func (g *GeoResolver) CacheSize() int {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return len(g.cache)
}

func (g *GeoResolver) scheduleLookup(ip string) {
	if isPrivateIP(ip) || g.tokens.Load() <= 0 {
		return
	}
	g.mu.Lock()
	if _, ok := g.cache[ip]; ok {
		g.mu.Unlock()
		return
	}
	if _, busy := g.inFlight[ip]; busy || len(g.inFlight) >= 16 {
		g.mu.Unlock()
		return
	}
	g.inFlight[ip] = struct{}{}
	g.mu.Unlock()
	g.tokens.Add(-1)

	go func() {
		defer func() {
			g.mu.Lock()
			delete(g.inFlight, ip)
			g.mu.Unlock()
		}()
		ctx, cancel := context.WithTimeout(context.Background(), 3500*time.Millisecond)
		defer cancel()
		// 使用 HTTPS GeoIP 接口，避免明文 HTTP 暴露访客 IP
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://ipwho.is/"+url.PathEscape(ip), nil)
		if err != nil {
			return
		}
		resp, err := g.client.Do(req)
		if err != nil {
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return
		}
		var data struct {
			Success     bool    `json:"success"`
			CountryCode string  `json:"country_code"`
			City        string  `json:"city"`
			Latitude    float64 `json:"latitude"`
			Longitude   float64 `json:"longitude"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&data); err != nil || !data.Success {
			return
		}
		city := strings.TrimSpace(data.City)
		if city == "" {
			city = data.CountryCode
		}
		if city == "" {
			city = "Unknown"
		}
		cc := strings.ToUpper(strings.TrimSpace(data.CountryCode))
		if cc == "" {
			cc = "--"
		}

		g.mu.Lock()
		if _, exists := g.cache[ip]; !exists {
			if len(g.order) >= 4096 {
				evict := g.order[0]
				g.order = g.order[1:]
				delete(g.cache, evict)
			}
			g.order = append(g.order, ip)
		}
		g.cache[ip] = geoEntry{
			Lat:     data.Latitude,
			Lon:     data.Longitude,
			City:    city,
			Country: cc,
		}
		g.mu.Unlock()
	}()
}

func (g *GeoResolver) Resolve(ip, cfLatStr, cfLonStr, cfCity, cfCountry string) geoEntry {
	country := strings.ToUpper(strings.TrimSpace(cfCountry))
	cityRaw := strings.TrimSpace(cfCity)
	jLat, jLon := deterministicJitter(ip)

	if cfLatStr != "" && cfLonStr != "" {
		lat, err1 := strconv.ParseFloat(cfLatStr, 64)
		lon, err2 := strconv.ParseFloat(cfLonStr, 64)
		if err1 == nil && err2 == nil && !math.IsNaN(lat) && !math.IsNaN(lon) && (lat != 0 || lon != 0) {
			city := cityRaw
			if city == "" {
				if c, ok := countryCentroids[country]; ok {
					city = c.Name
				} else if country != "" {
					city = country
				} else {
					city = "Unknown"
				}
			}
			cc := country
			if cc == "" {
				cc = "--"
			}
			return geoEntry{Lat: lat + jLat, Lon: lon + jLon, City: city, Country: cc}
		}
	}

	g.mu.RLock()
	cached, ok := g.cache[ip]
	g.mu.RUnlock()
	if ok {
		return geoEntry{Lat: cached.Lat + jLat, Lon: cached.Lon + jLon, City: cached.City, Country: cached.Country}
	}

	g.scheduleLookup(ip)

	if country != "" {
		if c, ok := countryCentroids[country]; ok {
			city := cityRaw
			if city == "" {
				city = c.Name
			}
			return geoEntry{Lat: c.Lat + jLat*2.5, Lon: c.Lon + jLon*2.5, City: city, Country: country}
		}
	}

	city := cityRaw
	if city == "" {
		city = "Resolving"
	}
	cc := country
	if cc == "" {
		cc = "--"
	}
	return geoEntry{Lat: 31.23 + jLat*4, Lon: 121.47 + jLon*4, City: city, Country: cc}
}

// Aggregator24h 24 小时内存按小时滚动分桶聚合器（零落盘，<1 MB 内存）
type Aggregator24h struct {
	mu      sync.Mutex
	buckets map[int64]map[string]*Aggregate24hArc
}

func NewAggregator24h() *Aggregator24h {
	return &Aggregator24h{
		buckets: make(map[int64]map[string]*Aggregate24hArc, 26),
	}
}

func threatRank(level string) int {
	switch level {
	case "critical":
		return 4
	case "high":
		return 3
	case "medium":
		return 2
	case "low":
		return 1
	default:
		return 0
	}
}

func (a *Aggregator24h) Record(ev TrafficEvent) {
	hourEpoch := ev.Ts / 3_600_000
	key := ev.City + "|" + ev.Country
	isThreat := ev.ThreatLevel == "high" || ev.ThreatLevel == "critical"

	a.mu.Lock()
	defer a.mu.Unlock()

	hMap, ok := a.buckets[hourEpoch]
	if !ok {
		hMap = make(map[string]*Aggregate24hArc, 64)
		a.buckets[hourEpoch] = hMap
	}
	rec, exists := hMap[key]
	if !exists {
		if len(hMap) >= 400 {
			return
		}
		rec = &Aggregate24hArc{
			ID:             "24h-" + key,
			IP:             ev.IP,
			Lat:            ev.Lat,
			Lon:            ev.Lon,
			City:           ev.City,
			Country:        ev.Country,
			MaxThreatLevel: "none",
			LastSeenTs:     ev.Ts,
			TopPath:        ev.Path,
		}
		hMap[key] = rec
	}
	rec.IP = ev.IP
	rec.TotalBytes += ev.Bytes
	rec.RequestCount++
	if ev.Ts > rec.LastSeenTs {
		rec.LastSeenTs = ev.Ts
	}
	if isThreat {
		rec.ThreatCount++
	}
	if threatRank(ev.ThreatLevel) > threatRank(rec.MaxThreatLevel) {
		rec.MaxThreatLevel = ev.ThreatLevel
	}
	if ev.Bytes >= 50_000 || isThreat {
		rec.TopPath = ev.Path
	}
}

func (a *Aggregator24h) Snapshot() []Aggregate24hArc {
	minHour := (time.Now().UnixMilli() - 24*3_600_000) / 3_600_000
	merged := make(map[string]*Aggregate24hArc, 128)

	a.mu.Lock()
	for hEpoch, hMap := range a.buckets {
		if hEpoch < minHour {
			delete(a.buckets, hEpoch)
			continue
		}
		for key, item := range hMap {
			prev, ok := merged[key]
			if !ok {
				cp := *item
				merged[key] = &cp
			} else {
				prev.TotalBytes += item.TotalBytes
				prev.RequestCount += item.RequestCount
				prev.ThreatCount += item.ThreatCount
				if item.LastSeenTs >= prev.LastSeenTs {
					prev.LastSeenTs = item.LastSeenTs
					prev.IP = item.IP
					prev.TopPath = item.TopPath
				}
				if threatRank(item.MaxThreatLevel) > threatRank(prev.MaxThreatLevel) {
					prev.MaxThreatLevel = item.MaxThreatLevel
				}
			}
		}
	}
	a.mu.Unlock()

	out := make([]Aggregate24hArc, 0, len(merged))
	for _, v := range merged {
		out = append(out, *v)
	}
	sort.Slice(out, func(i, j int) bool {
		si := out[i].TotalBytes + out[i].ThreatCount*10_000_000
		sj := out[j].TotalBytes + out[j].ThreatCount*10_000_000
		return si > sj
	})
	if len(out) > 80 {
		out = out[:80]
	}
	return out
}
