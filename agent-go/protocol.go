package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"net"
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

// 广域国家多都会冷启动分布表：在异步 GeoIP 返回前的 ~150ms 窗口或离线环境下，按子网前缀确定性分布，绝不把全国不同 IP 堆在同一点
var countryMetros = map[string][]centroid{
	"CN": {
		{39.9042, 116.4074, "Beijing"},
		{31.2304, 121.4737, "Shanghai"},
		{23.1291, 113.2644, "Guangzhou"},
		{22.5431, 114.0579, "Shenzhen"},
		{30.2741, 120.1551, "Hangzhou"},
		{30.5728, 104.0668, "Chengdu"},
		{30.5928, 114.3055, "Wuhan"},
		{32.0603, 118.7969, "Nanjing"},
		{34.3416, 108.9398, "Xi'an"},
		{29.5630, 106.5516, "Chongqing"},
		{34.7466, 113.6253, "Zhengzhou"},
		{39.0842, 117.2009, "Tianjin"},
		{31.2989, 120.5853, "Suzhou"},
		{28.2282, 112.9388, "Changsha"},
		{36.0671, 120.3826, "Qingdao"},
		{41.8057, 123.4315, "Shenyang"},
		{36.6512, 117.1201, "Jinan"},
		{26.0745, 119.2965, "Fuzhou"},
		{24.4798, 118.0894, "Xiamen"},
		{31.8206, 117.2272, "Hefei"},
		{25.0389, 102.7183, "Kunming"},
		{26.6470, 106.6302, "Guiyang"},
		{45.8038, 126.5350, "Harbin"},
		{22.8170, 108.3665, "Nanning"},
		{37.8706, 112.5489, "Taiyuan"},
		{29.8683, 121.5440, "Ningbo"},
		{36.0611, 103.8343, "Lanzhou"},
		{43.8256, 87.6168, "Urumqi"},
	},
	"US": {
		{37.7749, -122.4194, "San Francisco"},
		{34.0522, -118.2437, "Los Angeles"},
		{47.6062, -122.3321, "Seattle"},
		{40.7128, -74.0060, "New York"},
		{39.0438, -77.4874, "Ashburn"},
		{41.8781, -87.6298, "Chicago"},
		{32.7767, -96.7970, "Dallas"},
		{25.7617, -80.1918, "Miami"},
		{33.7490, -84.3880, "Atlanta"},
		{39.7392, -104.9903, "Denver"},
		{42.3601, -71.0589, "Boston"},
		{33.4484, -112.0740, "Phoenix"},
		{29.7604, -95.3698, "Houston"},
		{37.3382, -121.8863, "San Jose"},
	},
	"DE": {
		{50.1109, 8.6821, "Frankfurt"},
		{52.5200, 13.4050, "Berlin"},
		{48.1351, 11.5820, "Munich"},
		{53.5511, 9.9937, "Hamburg"},
		{51.2277, 6.7735, "Dusseldorf"},
		{49.4521, 11.0767, "Nuremberg"},
	},
	"JP": {
		{35.6762, 139.6503, "Tokyo"},
		{34.6937, 135.5023, "Osaka"},
		{35.1815, 136.9066, "Nagoya"},
		{33.5902, 130.4017, "Fukuoka"},
		{43.0618, 141.3545, "Sapporo"},
		{35.4437, 139.6380, "Yokohama"},
	},
	"GB": {
		{51.5074, -0.1278, "London"},
		{53.4808, -2.2426, "Manchester"},
		{52.4862, -1.8904, "Birmingham"},
		{55.9533, -3.1883, "Edinburgh"},
		{51.4545, -2.5879, "Bristol"},
	},
	"FR": {
		{48.8566, 2.3522, "Paris"},
		{43.2965, 5.3698, "Marseille"},
		{45.7640, 4.8357, "Lyon"},
		{43.6047, 1.4442, "Toulouse"},
		{50.6292, 3.0573, "Lille"},
	},
	"RU": {
		{55.7558, 37.6173, "Moscow"},
		{59.9343, 30.3351, "Saint Petersburg"},
		{55.0084, 82.9357, "Novosibirsk"},
		{56.8389, 60.6057, "Yekaterinburg"},
		{43.1155, 131.8855, "Vladivostok"},
	},
	"CA": {
		{43.6532, -79.3832, "Toronto"},
		{49.2827, -123.1207, "Vancouver"},
		{45.5017, -73.5673, "Montreal"},
		{51.0447, -114.0719, "Calgary"},
		{45.4215, -75.6972, "Ottawa"},
	},
	"AU": {
		{-33.8688, 151.2093, "Sydney"},
		{-37.8136, 144.9631, "Melbourne"},
		{-27.4698, 153.0251, "Brisbane"},
		{-31.9505, 115.8605, "Perth"},
	},
	"BR": {
		{-23.5505, -46.6333, "Sao Paulo"},
		{-22.9068, -43.1729, "Rio de Janeiro"},
		{-15.7975, -47.8919, "Brasilia"},
		{-25.4284, -49.2733, "Curitiba"},
	},
	"IN": {
		{19.0760, 72.8777, "Mumbai"},
		{28.6139, 77.2090, "New Delhi"},
		{12.9716, 77.5946, "Bengaluru"},
		{13.0827, 80.2707, "Chennai"},
		{17.3850, 78.4867, "Hyderabad"},
	},
	"KR": {
		{37.5665, 126.9780, "Seoul"},
		{35.1796, 129.0756, "Busan"},
		{37.4563, 126.7052, "Incheon"},
	},
	"TW": {
		{25.0330, 121.5654, "Taipei"},
		{24.1477, 120.6736, "Taichung"},
		{22.6273, 120.3014, "Kaohsiung"},
	},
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

func fnv32(s string) uint32 {
	var h uint32 = 2166136261
	for i := 0; i < len(s); i++ {
		h ^= uint32(s[i])
		h *= 16777619
	}
	return h
}

// ipSubnetKey 将 IPv4 归一化为 /24、IPv6 归一化为 /48，使 GeoIP 缓存命中率提升 10~30 倍
func ipSubnetKey(ip string) string {
	parsed := net.ParseIP(strings.TrimSpace(ip))
	if parsed == nil {
		return ip
	}
	if v4 := parsed.To4(); v4 != nil {
		return fmt.Sprintf("%d.%d.%d.0/24", v4[0], v4[1], v4[2])
	}
	v16 := parsed.To16()
	if v16 == nil {
		return ip
	}
	return fmt.Sprintf("%02x%02x:%02x%02x:%02x%02x::/48", v16[0], v16[1], v16[2], v16[3], v16[4], v16[5])
}

// deterministicMicroOffset 按精确 IP 哈希在同城范围内做黄金角余弦校正微散列（~3.5~16 km），
// 保证同一 IP 始终固定在同一点，且同城不同 IP 绝不叠在同一像素。
func deterministicMicroOffset(ip string, baseLat float64) (float64, float64) {
	h1 := fnv32(ip)
	h2 := fnv32("tgm-lon:" + ip)
	u1 := float64(h1) / 4294967295.0
	u2 := float64(h2) / 4294967295.0
	radius := 0.032 + 0.128*math.Sqrt(u1)
	angle := u2 * 2.0 * math.Pi
	dLat := radius * math.Sin(angle)
	cosLat := math.Cos(baseLat * math.Pi / 180.0)
	if cosLat < 0.28 {
		cosLat = 0.28
	}
	dLon := (radius * math.Cos(angle)) / cosLat
	return dLat, dLon
}

// isGenericFallbackCoord 识别 Cloudflare / MaxMind 未细分 IP 返回的国家默认中心点（如中国上海 31.22222, 121.45806）
func isGenericFallbackCoord(lat, lon float64, city, country string) bool {
	if math.Abs(lat) < 0.001 && math.Abs(lon) < 0.001 {
		return true
	}
	cc := strings.ToUpper(strings.TrimSpace(country))
	cLow := strings.ToLower(strings.TrimSpace(city))
	switch cc {
	case "CN":
		// MaxMind GeoLite2 / Cloudflare 对未细分中国移动/联通/电信 IPv4/IPv6 的经典默认回落坐标
		if math.Abs(lat-31.22222) < 0.015 && math.Abs(lon-121.45806) < 0.015 {
			return true
		}
		if math.Abs(lat-34.7732) < 0.015 && math.Abs(lon-113.722) < 0.015 {
			return true
		}
		if math.Abs(lat-35.8617) < 0.15 && math.Abs(lon-104.1954) < 0.15 {
			return true
		}
	case "US":
		if math.Abs(lat-37.751) < 0.025 && math.Abs(lon-(-97.822)) < 0.025 {
			return true
		}
	case "DE":
		if math.Abs(lat-51.2993) < 0.025 && math.Abs(lon-9.491) < 0.025 {
			return true
		}
	case "GB":
		if math.Abs(lat-51.4964) < 0.025 && math.Abs(lon-(-0.1224)) < 0.025 && cLow == "" {
			return true
		}
	case "AU":
		if math.Abs(lat-(-33.494)) < 0.025 && math.Abs(lon-143.2104) < 0.025 {
			return true
		}
	case "IN":
		if math.Abs(lat-21.9974) < 0.025 && math.Abs(lon-79.0011) < 0.025 {
			return true
		}
	}
	return false
}

type geoEntry struct {
	Lat     float64
	Lon     float64
	City    string
	Country string
}

type GeoResolver struct {
	mu        sync.RWMutex
	cache     map[string]geoEntry // key = subnet (/24 or /48)
	order     []string
	inFlight  map[string]struct{}
	tokens    atomic.Int32
	client    *http.Client
	onResolve func(ip, prefix string, entry geoEntry)
}

func NewGeoResolver() *GeoResolver {
	g := &GeoResolver{
		cache:    make(map[string]geoEntry, 1024),
		order:    make([]string, 0, 1024),
		inFlight: make(map[string]struct{}, 32),
		client:   &http.Client{Timeout: 4500 * time.Millisecond},
	}
	g.tokens.Store(60)
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			cur := g.tokens.Load()
			if cur < 60 {
				next := cur + 20
				if next > 60 {
					next = 60
				}
				g.tokens.Store(next)
			}
		}
	}()
	return g
}

func (g *GeoResolver) SetOnResolve(fn func(ip, prefix string, entry geoEntry)) {
	g.mu.Lock()
	g.onResolve = fn
	g.mu.Unlock()
}

func (g *GeoResolver) CacheSize() int {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return len(g.cache)
}

func (g *GeoResolver) putCache(prefix string, entry geoEntry) {
	g.mu.Lock()
	if _, exists := g.cache[prefix]; !exists {
		if len(g.order) >= 16384 {
			evict := g.order[0]
			g.order = g.order[1:]
			delete(g.cache, evict)
		}
		g.order = append(g.order, prefix)
	}
	g.cache[prefix] = entry
	g.mu.Unlock()
}

func (g *GeoResolver) fetchGeoJSON(ctx context.Context, targetURL string) (map[string]any, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; TrafficGlobe/2.0)")
	req.Header.Set("Accept", "application/json")
	resp, err := g.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	var out map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	return out, nil
}

func (g *GeoResolver) lookupMultiProvider(ctx context.Context, ip string) (geoEntry, bool) {
	esc := url.PathEscape(ip)

	// 1. 首选 api.ip.sb：对中国 IPv4/IPv6 及全球城市级定位精度最高（无假上海回落）
	if d, err := g.fetchGeoJSON(ctx, "https://api.ip.sb/geoip/"+esc); err == nil {
		lat, ok1 := anyToFloat(d["latitude"])
		lon, ok2 := anyToFloat(d["longitude"])
		cc := strings.ToUpper(strings.TrimSpace(anyToString(d["country_code"])))
		city := strings.TrimSpace(anyToString(d["city"]))
		if city == "" {
			city = strings.TrimSpace(anyToString(d["region"]))
		}
		if ok1 && ok2 && (lat != 0 || lon != 0) && !isGenericFallbackCoord(lat, lon, city, cc) {
			if city == "" {
				city = cc
			}
			if cc == "" {
				cc = "--"
			}
			return geoEntry{Lat: lat, Lon: lon, City: city, Country: cc}, true
		}
	}

	// 2. 次选 free.freeipapi.com（支持 IPv4/IPv6，HTTP 307 自动跟随）
	if d, err := g.fetchGeoJSON(ctx, "https://free.freeipapi.com/api/json/"+esc); err == nil {
		lat, ok1 := anyToFloat(d["latitude"])
		lon, ok2 := anyToFloat(d["longitude"])
		cc := strings.ToUpper(strings.TrimSpace(anyToString(d["countryCode"])))
		city := strings.TrimSpace(anyToString(d["cityName"]))
		if city == "" {
			city = strings.TrimSpace(anyToString(d["regionName"]))
		}
		if ok1 && ok2 && (lat != 0 || lon != 0) && !isGenericFallbackCoord(lat, lon, city, cc) {
			if city == "" {
				city = cc
			}
			if cc == "" {
				cc = "--"
			}
			return geoEntry{Lat: lat, Lon: lon, City: city, Country: cc}, true
		}
	}

	// 3. 备选 ipwho.is
	if d, err := g.fetchGeoJSON(ctx, "https://ipwho.is/"+esc); err == nil {
		if okFlag, _ := d["success"].(bool); okFlag {
			lat, ok1 := anyToFloat(d["latitude"])
			lon, ok2 := anyToFloat(d["longitude"])
			cc := strings.ToUpper(strings.TrimSpace(anyToString(d["country_code"])))
			city := strings.TrimSpace(anyToString(d["city"]))
			if city == "" {
				city = strings.TrimSpace(anyToString(d["region"]))
			}
			if ok1 && ok2 && (lat != 0 || lon != 0) && !isGenericFallbackCoord(lat, lon, city, cc) {
				if city == "" {
					city = cc
				}
				if cc == "" {
					cc = "--"
				}
				return geoEntry{Lat: lat, Lon: lon, City: city, Country: cc}, true
			}
		}
	}

	// 4. 兜底 get.geojs.io
	if d, err := g.fetchGeoJSON(ctx, "https://get.geojs.io/v1/ip/geo/"+esc+".json"); err == nil {
		lat, ok1 := anyToFloat(d["latitude"])
		lon, ok2 := anyToFloat(d["longitude"])
		cc := strings.ToUpper(strings.TrimSpace(anyToString(d["country_code"])))
		city := strings.TrimSpace(anyToString(d["city"]))
		if city == "" {
			city = strings.TrimSpace(anyToString(d["region"]))
		}
		if ok1 && ok2 && (lat != 0 || lon != 0) && !isGenericFallbackCoord(lat, lon, city, cc) {
			if city == "" {
				city = cc
			}
			if cc == "" {
				cc = "--"
			}
			return geoEntry{Lat: lat, Lon: lon, City: city, Country: cc}, true
		}
	}

	return geoEntry{}, false
}

func (g *GeoResolver) scheduleLookup(ip, prefix string) {
	if isPrivateIP(ip) || g.tokens.Load() <= 0 {
		return
	}
	g.mu.Lock()
	if _, ok := g.cache[prefix]; ok {
		g.mu.Unlock()
		return
	}
	if _, busy := g.inFlight[prefix]; busy || len(g.inFlight) >= 24 {
		g.mu.Unlock()
		return
	}
	g.inFlight[prefix] = struct{}{}
	g.mu.Unlock()
	g.tokens.Add(-1)

	go func() {
		defer func() {
			g.mu.Lock()
			delete(g.inFlight, prefix)
			g.mu.Unlock()
		}()
		ctx, cancel := context.WithTimeout(context.Background(), 6500*time.Millisecond)
		defer cancel()
		entry, ok := g.lookupMultiProvider(ctx, ip)
		if !ok {
			return
		}
		g.putCache(prefix, entry)
		g.mu.RLock()
		cb := g.onResolve
		g.mu.RUnlock()
		if cb != nil {
			cb(ip, prefix, entry)
		}
	}()
}

func (g *GeoResolver) Resolve(ip, cfLatStr, cfLonStr, cfCity, cfCountry string) geoEntry {
	country := strings.ToUpper(strings.TrimSpace(cfCountry))
	cityRaw := strings.TrimSpace(cfCity)
	prefix := ipSubnetKey(ip)

	// 1. Cloudflare 携带真实城市级坐标且非国家默认假中心点时直接采用，并反哺子网缓存
	if cfLatStr != "" && cfLonStr != "" {
		lat, err1 := strconv.ParseFloat(cfLatStr, 64)
		lon, err2 := strconv.ParseFloat(cfLonStr, 64)
		if err1 == nil && err2 == nil && !math.IsNaN(lat) && !math.IsNaN(lon) && !isGenericFallbackCoord(lat, lon, cityRaw, country) {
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
			g.putCache(prefix, geoEntry{Lat: lat, Lon: lon, City: city, Country: cc})
			jLat, jLon := deterministicMicroOffset(ip, lat)
			return geoEntry{Lat: lat + jLat, Lon: lon + jLon, City: city, Country: cc}
		}
	}

	// 2. 命中高精度子网缓存（/24 或 /48）
	g.mu.RLock()
	cached, ok := g.cache[prefix]
	g.mu.RUnlock()
	if ok {
		jLat, jLon := deterministicMicroOffset(ip, cached.Lat)
		return geoEntry{Lat: cached.Lat + jLat, Lon: cached.Lon + jLon, City: cached.City, Country: cached.Country}
	}

	// 3. 触发异步高精度多源解析（成功后自动广播 geo_update 校正弧线位置）
	g.scheduleLookup(ip, prefix)

	// 4. 冷启动瞬间避免堆在单一点：广域国家按子网哈希分布至多都会节点，小国家用国家坐标 + 精确 IP 微散列
	if country != "" {
		if metros, hasMetros := countryMetros[country]; hasMetros && len(metros) > 0 {
			m := metros[int(fnv32(prefix)%uint32(len(metros)))]
			jLat, jLon := deterministicMicroOffset(ip, m.Lat)
			return geoEntry{Lat: m.Lat + jLat, Lon: m.Lon + jLon, City: m.Name, Country: country}
		}
		if c, ok := countryCentroids[country]; ok {
			city := cityRaw
			if city == "" {
				city = c.Name
			}
			jLat, jLon := deterministicMicroOffset(ip, c.Lat)
			return geoEntry{Lat: c.Lat + jLat, Lon: c.Lon + jLon, City: city, Country: country}
		}
	}

	// 无国家头信息时的确定性全球子网分布（避免所有未知 IP 堆在同一个坐标）
	cnMetros := countryMetros["CN"]
	m := cnMetros[int(fnv32(prefix)%uint32(len(cnMetros)))]
	jLat, jLon := deterministicMicroOffset(ip, m.Lat)
	cc := country
	if cc == "" {
		cc = "--"
	}
	return geoEntry{Lat: m.Lat + jLat, Lon: m.Lon + jLon, City: m.Name, Country: cc}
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
