package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"net"
	"net/http"
	"os"
	"os/signal"
	"runtime"
	"runtime/debug"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

func loadEnvFile(path string, override bool) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		eq := strings.IndexByte(line, '=')
		if eq <= 0 {
			continue
		}
		key := strings.TrimSpace(line[:eq])
		val := strings.TrimSpace(line[eq+1:])
		if len(val) >= 2 {
			if (val[0] == '"' && val[len(val)-1] == '"') || (val[0] == '\'' && val[len(val)-1] == '\'') {
				val = val[1 : len(val)-1]
			}
		}
		if override || os.Getenv(key) == "" {
			_ = os.Setenv(key, val)
		}
	}
	return scanner.Err()
}

func upsertEnvVars(path string, updates map[string]string) error {
	var lines []string
	seen := make(map[string]bool)

	if raw, err := os.ReadFile(path); err == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			trimmed := strings.TrimSpace(strings.TrimSuffix(line, "\r"))
			if trimmed != "" && !strings.HasPrefix(trimmed, "#") {
				clean := strings.TrimPrefix(trimmed, "export ")
				if eq := strings.IndexByte(clean, '='); eq > 0 {
					k := strings.TrimSpace(clean[:eq])
					if newVal, ok := updates[k]; ok {
						lines = append(lines, fmt.Sprintf(`%s="%s"`, k, newVal))
						seen[k] = true
						continue
					}
				}
			}
			lines = append(lines, strings.TrimSuffix(line, "\r"))
		}
	}
	for k, v := range updates {
		if !seen[k] {
			lines = append(lines, fmt.Sprintf(`%s="%s"`, k, v))
		}
	}
	out := strings.TrimRight(strings.Join(lines, "\n"), "\n") + "\n"
	return os.WriteFile(path, []byte(out), 0600)
}

func envStr(key, def string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return def
	}
	return v
}

func envInt(key string, def int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return n
}

func envFloat(key string, def float64) float64 {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return def
	}
	f, err := strconv.ParseFloat(v, 64)
	if err != nil {
		return def
	}
	return f
}

func autoLoadDefaultEnv(explicit string) string {
	if explicit != "" {
		_ = loadEnvFile(explicit, false)
		return explicit
	}
	candidates := []string{
		"/etc/traffic-globe-monitor/env",
		"./env",
	}
	for _, p := range candidates {
		if _, err := os.Stat(p); err == nil {
			_ = loadEnvFile(p, false)
			return p
		}
	}
	return ""
}

func anyToString(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case json.Number:
		return x.String()
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	case nil:
		return ""
	default:
		return fmt.Sprintf("%v", x)
	}
}

func anyToFloat(v any) (float64, bool) {
	switch x := v.(type) {
	case json.Number:
		f, err := x.Float64()
		return f, err == nil
	case float64:
		return x, true
	case string:
		s := strings.TrimSpace(x)
		if s == "" {
			return 0, false
		}
		f, err := strconv.ParseFloat(s, 64)
		return f, err == nil
	default:
		return 0, false
	}
}

func anyToInt64(v any) int64 {
	if f, ok := anyToFloat(v); ok && !math.IsNaN(f) {
		return int64(math.Round(f))
	}
	return 0
}

func cmdVersion() {
	fmt.Printf("tgm-agent v%s (%s/%s, pure-go static)\n", AgentVersion, runtime.GOOS, runtime.GOARCH)
}

func cmdKey(args []string) {
	fs := flag.NewFlagSet("key", flag.ExitOnError)
	envPath := fs.String("env", "", "Path to env config file")
	endpoint := fs.String("endpoint", "", "Explicit WS/SSE endpoint URL (e.g. wss://example.com/traffic-monitor/ws)")
	mode := fs.String("mode", "ws", "Connection mode: ws or sse")
	rawOnly := fs.Bool("raw", false, "Print only the tgm1_ connection key string")
	_ = fs.Parse(args)

	autoLoadDefaultEnv(*envPath)
	token := envStr("MONITOR_TOKEN", "")
	if len(token) < 16 {
		fmt.Fprintln(os.Stderr, "[ERROR] MONITOR_TOKEN is missing or < 16 chars. Pass --env /path/to/env or set MONITOR_TOKEN.")
		os.Exit(1)
	}
	prefix := strings.TrimRight(envStr("ROUTE_PREFIX", "/traffic-monitor"), "/")
	ip := envStr("SERVER_IP", "127.0.0.1")
	port := envInt("HTTP_PORT", 18787)
	label := envStr("SERVER_LABEL", "Server")

	ep := strings.TrimSpace(*endpoint)
	if ep == "" {
		ep = envStr("PUBLIC_WS_URL", "")
	}
	if ep == "" {
		suffix := "/ws"
		scheme := "ws"
		if *mode == "sse" {
			suffix = "/events"
			scheme = "http"
		}
		ep = fmt.Sprintf("%s://%s:%d%s%s", scheme, ip, port, prefix, suffix)
	}

	key := EncodeConnectionKey(*mode, ep, token, label, ip)
	if *rawOnly {
		fmt.Println(key)
		return
	}
	fmt.Println("================================================================")
	fmt.Println("  Traffic Globe Monitor · Quick-Connect Credentials")
	fmt.Println("================================================================")
	fmt.Printf("  Server IP / Port : %s:%d\n", ip, port)
	fmt.Printf("  Mode             : %s\n", strings.ToUpper(*mode))
	fmt.Printf("  Endpoint         : %s\n", ep)
	fmt.Printf("  Auth Token       : %s\n", token)
	fmt.Println("----------------------------------------------------------------")
	fmt.Println("  One-Key Quick Connect (paste into Web UI):")
	fmt.Printf("  %s\n", key)
	fmt.Println("================================================================")
}

func cmdCFSetup(args []string) {
	fs := flag.NewFlagSet("cf-setup", flag.ExitOnError)
	envPath := fs.String("env", "", "Path to env file to update")
	tokenFlag := fs.String("token", "", "Cloudflare API Token")
	domainFlag := fs.String("domain", "", "Cloudflare domain hint (optional)")
	zoneFlag := fs.String("zone-id", "", "Explicit Cloudflare 32-char Zone ID (optional)")
	_ = fs.Parse(args)

	resolvedEnv := autoLoadDefaultEnv(*envPath)
	cfToken := strings.TrimSpace(*tokenFlag)
	if cfToken == "" {
		cfToken = envStr("CF_API_TOKEN", "")
	}
	if cfToken == "" {
		fmt.Fprintln(os.Stderr, "[ERROR] Missing Cloudflare API Token. Pass --token <CF_API_TOKEN>.")
		os.Exit(1)
	}
	domain := strings.TrimSpace(*domainFlag)
	if domain == "" {
		domain = envStr("CF_DOMAIN", "")
	}
	zoneID := strings.TrimSpace(*zoneFlag)
	if zoneID == "" {
		zoneID = envStr("CF_ZONE_ID", "")
	}

	geo := NewGeoResolver()
	cfm := NewCFManager(cfToken, zoneID, domain, "", 20000, false, geo, nil, nil)

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	var zoneName string
	if zoneID == "" {
		zid, zname, err := cfm.AutoDiscoverZone(ctx)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[ERROR] Zone auto-discovery failed: %v\n", err)
			fmt.Fprintln(os.Stderr, "        Tip: Ensure token has 'Zone -> Zone -> Read' or pass --zone-id <32-char-id>.")
			os.Exit(1)
		}
		zoneID = zid
		zoneName = zname
		fmt.Printf("[OK] Auto-discovered Cloudflare Zone: %s (%s)\n", zoneName, zoneID)
	} else {
		fmt.Printf("[OK] Using Cloudflare Zone ID: %s\n", zoneID)
	}

	alreadyOn, enabledNow, locErr := cfm.EnableVisitorLocationHeaders(ctx)
	if alreadyOn {
		fmt.Println("[OK] Cloudflare 'add_visitor_location_headers' is already enabled.")
	} else if enabledNow {
		fmt.Println("[OK] Automatically enabled Cloudflare Managed Transform 'add_visitor_location_headers'!")
	} else {
		fmt.Printf("[INFO] Could not auto-toggle visitor location headers (%v).\n", locErr)
		fmt.Println("       Optional: Enable 'Add visitor location headers' in Cloudflare Dashboard -> Rules -> Settings.")
	}

	rulesCnt := cfm.AutoLoadRuleDescriptions(ctx)
	if rulesCnt > 0 {
		fmt.Printf("[OK] Auto-synced %d custom WAF / Rate-Limiting rule descriptions.\n", rulesCnt)
	}

	if err := cfm.PollOnce(ctx, false); err != nil {
		fmt.Fprintf(os.Stderr, "[ERROR] Cloudflare GraphQL firewallEventsAdaptive test failed: %v\n", err)
		fmt.Fprintln(os.Stderr, "        Ensure token has 'Zone -> Analytics -> Read' permission.")
		os.Exit(1)
	}
	fmt.Println("[OK] Cloudflare GraphQL firewallEventsAdaptive query verified!")

	if resolvedEnv != "" {
		updates := map[string]string{
			"CF_API_TOKEN": cfToken,
			"CF_ZONE_ID":   zoneID,
		}
		if domain != "" {
			updates["CF_DOMAIN"] = domain
		}
		if err := upsertEnvVars(resolvedEnv, updates); err != nil {
			fmt.Fprintf(os.Stderr, "[WARN] Could not write to %s: %v\n", resolvedEnv, err)
		} else {
			fmt.Printf("[OK] Saved CF_API_TOKEN & CF_ZONE_ID to %s\n", resolvedEnv)
		}
	}
}

func cmdServe(args []string) {
	// 严格软内存上限（28 MiB），使 Go 运行时主动回收空闲堆页，常驻 RSS 保持在 ~7-12 MB
	debug.SetMemoryLimit(28 * 1024 * 1024)

	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	envPath := fs.String("env", "", "Path to env config file")
	_ = fs.Parse(args)

	autoLoadDefaultEnv(*envPath)

	udpHost := envStr("UDP_HOST", "127.0.0.1")
	udpPort := envInt("UDP_PORT", 5514)
	httpHost := envStr("HTTP_HOST", "127.0.0.1")
	httpPort := envInt("HTTP_PORT", 18787)
	routePrefix := strings.TrimRight(envStr("ROUTE_PREFIX", "/traffic-monitor"), "/")
	token := envStr("MONITOR_TOKEN", "")
	maxClients := envInt("MAX_CLIENTS", 12)
	maxPendingAuth := envInt("MAX_PENDING_AUTH", 16)
	authTimeoutMs := envInt("WS_AUTH_TIMEOUT_MS", 5000)
	allowQueryToken := envStr("WS_ALLOW_QUERY_TOKEN", "0") == "1"
	maxEventsPerSec := envInt("MAX_EVENTS_PER_SEC", 35)
	flood429Min := envInt("FLOOD_429_PER_MIN", 15)

	cfToken := envStr("CF_API_TOKEN", "")
	cfZoneID := envStr("CF_ZONE_ID", "")
	cfDomain := envStr("CF_DOMAIN", "")
	cfLabelsJSON := envStr("CF_RULE_LABELS_JSON", "")
	cfPollMs := envInt("CF_POLL_MS", 20000)
	cfIncludeMaze := envStr("CF_INCLUDE_LINK_MAZE", "0") == "1"

	if len(token) < 16 {
		fmt.Fprintln(os.Stderr, "[FATAL] MONITOR_TOKEN must be set (>= 16 chars). Refusing to start unauthenticated.")
		os.Exit(1)
	}

	node := ServerNode{
		IP:            envStr("SERVER_IP", "203.0.113.10"),
		Label:         envStr("SERVER_LABEL", "服务器"),
		City:          envStr("SERVER_CITY", "Hong Kong"),
		Country:       envStr("SERVER_COUNTRY", "HK"),
		Lat:           envFloat("SERVER_LAT", 22.3193),
		Lon:           envFloat("SERVER_LON", 114.1694),
		CFEdgeEnabled: cfToken != "" && cfZoneID != "",
	}

	geo := NewGeoResolver()
	agg24h := NewAggregator24h()
	sampler := NewMetricsSampler()
	threats := NewThreatTracker(flood429Min)
	var udpCounter atomic.Uint64
	var seq atomic.Uint64

	var secWindow atomic.Int64
	var secSent atomic.Int32

	var hub *RelayHub

	ingestAndBroadcast := func(ev TrafficEvent) {
		agg24h.Record(ev)

		nowSec := time.Now().Unix()
		if secWindow.Load() != nowSec {
			secWindow.Store(nowSec)
			secSent.Store(0)
		}
		isPriority := ev.ThreatLevel == "high" || ev.ThreatLevel == "critical" || ev.Bytes >= 1_048_576
		if !isPriority && int(secSent.Load()) >= maxEventsPerSec {
			return
		}
		secSent.Add(1)
		if hub != nil {
			hub.BroadcastJSON(map[string]any{"type": "traffic", "event": ev}, "traffic", isPriority)
		}
	}

	cfm := NewCFManager(
		cfToken, cfZoneID, cfDomain, cfLabelsJSON,
		cfPollMs, cfIncludeMaze, geo,
		func(ev TrafficEvent, backfillOnly24h bool) {
			if backfillOnly24h {
				agg24h.Record(ev)
			} else {
				ingestAndBroadcast(ev)
			}
		},
		func() {
			if hub != nil && hub.ActiveClientCount() > 0 {
				hub.BroadcastJSON(map[string]any{"type": "snapshot_24h", "arcs": agg24h.Snapshot()}, "snapshot_24h", true)
			}
		},
	)

	hub = NewRelayHub(
		token, routePrefix,
		maxClients, maxPendingAuth, authTimeoutMs, allowQueryToken,
		node, agg24h, sampler, geo, cfm, &udpCounter,
	)

	// 异步高精度 GeoIP 解析完成后，实时向前端推送 geo_update，把已出现的弧线校正到真实城市坐标
	geo.SetOnResolve(func(ip, prefix string, entry geoEntry) {
		if hub != nil && hub.ActiveClientCount() > 0 {
			jLat, jLon := deterministicMicroOffset(ip, entry.Lat)
			hub.BroadcastJSON(map[string]any{
				"type":    "geo_update",
				"ip":      ip,
				"prefix":  prefix,
				"lat":     entry.Lat + jLat,
				"lon":     entry.Lon + jLon,
				"baseLat": entry.Lat,
				"baseLon": entry.Lon,
				"city":    entry.City,
				"country": entry.Country,
			}, "geo_update", false)
		}
	})

	// 1. 启动 UDP Syslog 接收器（零落盘，复用缓冲片）
	udpAddr := fmt.Sprintf("%s:%d", udpHost, udpPort)
	pc, err := net.ListenPacket("udp4", udpAddr)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[FATAL] UDP listen %s failed: %v\n", udpAddr, err)
		os.Exit(1)
	}
	fmt.Printf("[OK] UDP Syslog listening on %s\n", udpAddr)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	stopCh := make(chan struct{})

	go func() {
		buf := make([]byte, 8192)
		for {
			n, _, rErr := pc.ReadFrom(buf)
			if rErr != nil {
				select {
				case <-stopCh:
					return
				default:
					continue
				}
			}
			udpCounter.Add(1)
			chunk := buf[:n]
			idx := bytes.IndexByte(chunk, '{')
			if idx < 0 {
				continue
			}
			dec := json.NewDecoder(bytes.NewReader(chunk[idx:]))
			dec.UseNumber()
			var raw map[string]any
			if err := dec.Decode(&raw); err != nil {
				continue
			}

			ip := strings.TrimSpace(anyToString(raw["ip"]))
			if ip == "" || isPrivateIP(ip) {
				continue
			}
			path := anyToString(raw["path"])
			if path == "" {
				path = "/"
			}
			if strings.HasPrefix(path, routePrefix+"/") {
				continue
			}
			if len(path) > 180 {
				path = path[:180]
			}

			nowMs := time.Now().UnixMilli()
			if tsF, ok := anyToFloat(raw["ts"]); ok && tsF > 0 {
				if tsF > 1e11 {
					nowMs = int64(tsF)
				} else {
					nowMs = int64(math.Round(tsF * 1000.0))
				}
			}

			txBytes := anyToInt64(raw["bytes"])
			rxBytes := anyToInt64(raw["req_bytes"])
			if txBytes < 0 {
				txBytes = 0
			}
			if rxBytes < 0 {
				rxBytes = 0
			}
			bMax := txBytes
			if rxBytes > bMax {
				bMax = rxBytes
			}

			status := int(anyToInt64(raw["status"]))
			if status <= 0 {
				status = 200
			}
			method := anyToString(raw["method"])
			if method == "" {
				method = "GET"
			}
			if len(method) > 12 {
				method = method[:12]
			}
			ua := anyToString(raw["ua"])
			if len(ua) > 200 {
				ua = ua[:200]
			}

			resolved := geo.Resolve(
				ip,
				anyToString(raw["lat"]),
				anyToString(raw["lon"]),
				anyToString(raw["city"]),
				anyToString(raw["country"]),
			)
			tLevel, tCat, tReason := threats.Classify(ip, path, status, ua, nowMs)

			direction := "outbound"
			if tLevel == "high" || tLevel == "critical" || rxBytes > txBytes {
				direction = "inbound"
			}

			ev := TrafficEvent{
				ID:             fmt.Sprintf("orig-%d", seq.Add(1)),
				Ts:             nowMs,
				IP:             ip,
				Lat:            resolved.Lat,
				Lon:            resolved.Lon,
				City:           resolved.City,
				Country:        resolved.Country,
				Bytes:          bMax,
				RxBytes:        rxBytes,
				TxBytes:        txBytes,
				Direction:      direction,
				Method:         method,
				Path:           path,
				Status:         status,
				UA:             ua,
				Persistent:     false,
				Source:         "origin",
				ThreatLevel:    tLevel,
				ThreatCategory: tCat,
				ThreatReason:   tReason,
			}
			ingestAndBroadcast(ev)
		}
	}()

	hub.StartBackgroundLoops(stopCh)

	if cfToken != "" {
		fmt.Printf("[OK] Cloudflare Edge WAF poller starting (interval=%dms)\n", cfPollMs)
		cfm.Start(ctx, func(enabled bool) {
			hub.SetCFEnabled(enabled)
		})
	} else {
		fmt.Println("[INFO] Cloudflare Edge WAF poller standby (run 'tgm-agent cf-setup' or set CF_API_TOKEN)")
	}

	httpAddr := fmt.Sprintf("%s:%d", httpHost, httpPort)
	srv := &http.Server{
		Addr:              httpAddr,
		Handler:           hub,
		ReadHeaderTimeout: 6 * time.Second,
		MaxHeaderBytes:    16384,
	}

	go func() {
		fmt.Printf("[OK] tgm-agent v%s listening on http://%s%s/{ws,events,health}\n", AgentVersion, httpAddr, routePrefix)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			fmt.Fprintf(os.Stderr, "[FATAL] HTTP listen %s failed: %v\n", httpAddr, err)
			os.Exit(1)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh

	close(stopCh)
	cancel()
	_ = pc.Close()
	hub.CloseAll()
	shutCtx, shutCancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer shutCancel()
	_ = srv.Shutdown(shutCtx)
}

func main() {
	cmd := "serve"
	var rest []string
	if len(os.Args) > 1 && !strings.HasPrefix(os.Args[1], "-") {
		cmd = os.Args[1]
		rest = os.Args[2:]
	} else if len(os.Args) > 1 {
		rest = os.Args[1:]
	}

	switch cmd {
	case "serve":
		cmdServe(rest)
	case "key":
		cmdKey(rest)
	case "cf-setup":
		cmdCFSetup(rest)
	case "version", "-v", "--version":
		cmdVersion()
	default:
		fmt.Fprintf(os.Stderr, "Usage: tgm-agent [serve|key|cf-setup|version] [flags]\n")
		os.Exit(1)
	}
}
