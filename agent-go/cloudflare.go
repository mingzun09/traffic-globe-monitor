package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type CFManager struct {
	token           string
	zoneID          string
	domainHint      string
	pollInterval    time.Duration
	includeLinkMaze bool

	mu         sync.RWMutex
	ruleLabels map[string]string
	seenRays   map[string]struct{}
	rayOrder   []string
	lastErr    string

	totalReceived atomic.Uint64
	client        *http.Client
	geo           *GeoResolver
	onEvent       func(ev TrafficEvent, backfillOnly24h bool)
	onBackfillEnd func()
}

func NewCFManager(
	token, zoneID, domainHint, rawLabelsJSON string,
	pollMs int,
	includeLinkMaze bool,
	geo *GeoResolver,
	onEvent func(ev TrafficEvent, backfillOnly24h bool),
	onBackfillEnd func(),
) *CFManager {
	if pollMs < 15000 {
		pollMs = 20000
	}
	labels := make(map[string]string)
	if strings.TrimSpace(rawLabelsJSON) != "" {
		_ = json.Unmarshal([]byte(rawLabelsJSON), &labels)
	}
	return &CFManager{
		token:           strings.TrimSpace(token),
		zoneID:          strings.TrimSpace(zoneID),
		domainHint:      strings.TrimSpace(domainHint),
		pollInterval:    time.Duration(pollMs) * time.Millisecond,
		includeLinkMaze: includeLinkMaze,
		ruleLabels:      labels,
		seenRays:        make(map[string]struct{}, 512),
		rayOrder:        make([]string, 0, 512),
		client:          &http.Client{Timeout: 12 * time.Second},
		geo:             geo,
		onEvent:         onEvent,
		onBackfillEnd:   onBackfillEnd,
	}
}

func (c *CFManager) Enabled() bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.token != "" && c.zoneID != ""
}

func (c *CFManager) ZoneID() string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.zoneID
}

func (c *CFManager) LastError() *string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if c.lastErr == "" {
		return nil
	}
	s := c.lastErr
	return &s
}

func (c *CFManager) RulesLoaded() int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return len(c.ruleLabels)
}

func (c *CFManager) setLastErr(msg string) {
	c.mu.Lock()
	c.lastErr = msg
	c.mu.Unlock()
}

func (c *CFManager) doCFRequest(ctx context.Context, method, endpoint string, body any) ([]byte, int, error) {
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, 0, err
		}
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, reader)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	return raw, resp.StatusCode, err
}

type cfZoneItem struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// AutoDiscoverZone 若未显式配置 CF_ZONE_ID，自动通过 CF_API_TOKEN 发现匹配的 Zone ID
func (c *CFManager) AutoDiscoverZone(ctx context.Context) (zoneID, zoneName string, err error) {
	if c.token == "" {
		return "", "", fmt.Errorf("empty CF_API_TOKEN")
	}
	u := "https://api.cloudflare.com/client/v4/zones?per_page=50"
	if c.domainHint != "" {
		u += "&name=" + url.QueryEscape(c.domainHint)
	}
	raw, code, err := c.doCFRequest(ctx, http.MethodGet, u, nil)
	if err != nil {
		return "", "", err
	}
	if code != http.StatusOK {
		return "", "", fmt.Errorf("cloudflare zones API HTTP %d", code)
	}
	var parsed struct {
		Success bool         `json:"success"`
		Result  []cfZoneItem `json:"result"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil || !parsed.Success {
		return "", "", fmt.Errorf("failed to parse zones response")
	}
	if len(parsed.Result) == 0 && c.domainHint != "" {
		// 如果传入的是子域名（例如 monitor.example.com），回退拉取列表做后缀匹配
		raw, code, err = c.doCFRequest(ctx, http.MethodGet, "https://api.cloudflare.com/client/v4/zones?per_page=50", nil)
		if err == nil && code == http.StatusOK {
			_ = json.Unmarshal(raw, &parsed)
		}
	}
	if len(parsed.Result) == 0 {
		return "", "", fmt.Errorf("no zones visible to this CF_API_TOKEN (ensure Zone:Read permission or set CF_ZONE_ID)")
	}
	if len(parsed.Result) == 1 {
		c.mu.Lock()
		c.zoneID = parsed.Result[0].ID
		c.mu.Unlock()
		return parsed.Result[0].ID, parsed.Result[0].Name, nil
	}
	hint := strings.ToLower(c.domainHint)
	if hint != "" {
		for _, z := range parsed.Result {
			zn := strings.ToLower(z.Name)
			if hint == zn || strings.HasSuffix(hint, "."+zn) {
				c.mu.Lock()
				c.zoneID = z.ID
				c.mu.Unlock()
				return z.ID, z.Name, nil
			}
		}
	}
	// 默认取第一个并提示可用列表
	c.mu.Lock()
	c.zoneID = parsed.Result[0].ID
	c.mu.Unlock()
	return parsed.Result[0].ID, parsed.Result[0].Name, nil
}

// AutoLoadRuleDescriptions 自动同步自定义 WAF 与速率限制规则名称（无需手写 CF_RULE_LABELS_JSON）
func (c *CFManager) AutoLoadRuleDescriptions(ctx context.Context) int {
	zid := c.ZoneID()
	if c.token == "" || zid == "" {
		return 0
	}
	phases := []string{
		"http_request_firewall_custom",
		"http_ratelimit",
	}
	loaded := 0
	for _, phase := range phases {
		u := fmt.Sprintf("https://api.cloudflare.com/client/v4/zones/%s/rulesets/phases/%s/entrypoint", zid, phase)
		raw, code, err := c.doCFRequest(ctx, http.MethodGet, u, nil)
		if err != nil || code != http.StatusOK {
			continue
		}
		var parsed struct {
			Success bool `json:"success"`
			Result  struct {
				Rules []struct {
					ID          string `json:"id"`
					Description string `json:"description"`
				} `json:"rules"`
			} `json:"result"`
		}
		if json.Unmarshal(raw, &parsed) == nil && parsed.Success {
			c.mu.Lock()
			for _, r := range parsed.Result.Rules {
				if r.ID != "" && r.Description != "" {
					if _, exists := c.ruleLabels[r.ID]; !exists {
						c.ruleLabels[r.ID] = r.Description
						loaded++
					}
				}
			}
			c.mu.Unlock()
		}
	}
	return loaded
}

// EnableVisitorLocationHeaders 一键开启 Cloudflare Managed Transform 的访客地理位置请求头
func (c *CFManager) EnableVisitorLocationHeaders(ctx context.Context) (alreadyOn bool, enabledNow bool, err error) {
	zid := c.ZoneID()
	if c.token == "" || zid == "" {
		return false, false, fmt.Errorf("missing token or zone ID")
	}
	u := fmt.Sprintf("https://api.cloudflare.com/client/v4/zones/%s/managed_headers", zid)
	raw, code, err := c.doCFRequest(ctx, http.MethodGet, u, nil)
	if err == nil && code == http.StatusOK {
		var check struct {
			RequestHeaders []struct {
				ID      string `json:"id"`
				Enabled bool   `json:"enabled"`
			} `json:"managed_request_headers"`
		}
		if json.Unmarshal(raw, &check) == nil {
			for _, h := range check.RequestHeaders {
				if h.ID == "add_visitor_location_headers" && h.Enabled {
					return true, true, nil
				}
			}
		}
	}

	payload := map[string]any{
		"managed_request_headers": []map[string]any{
			{
				"id":      "add_visitor_location_headers",
				"enabled": true,
			},
		},
	}
	_, pCode, pErr := c.doCFRequest(ctx, http.MethodPatch, u, payload)
	if pErr != nil {
		return false, false, pErr
	}
	if pCode != http.StatusOK {
		return false, false, fmt.Errorf("HTTP %d (token lacks Transform Rules Write permission; optional)", pCode)
	}
	return false, true, nil
}

func (c *CFManager) Start(ctx context.Context, onZoneReady func(enabled bool)) {
	if c.token == "" {
		return
	}
	go func() {
		initCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
		if c.ZoneID() == "" {
			if zid, zname, err := c.AutoDiscoverZone(initCtx); err == nil {
				fmt.Printf("[OK] Cloudflare auto-discovered zone: %s (%s)\n", zname, zid)
			} else {
				fmt.Printf("[CF WARN] Auto-discover zone skipped: %v\n", err)
			}
		}
		if c.Enabled() {
			if cnt := c.AutoLoadRuleDescriptions(initCtx); cnt > 0 {
				fmt.Printf("[OK] Cloudflare auto-loaded %d WAF/RateLimit rule labels\n", cnt)
			}
			if onZoneReady != nil {
				onZoneReady(true)
			}
		}
		cancel()

		if !c.Enabled() {
			return
		}

		c.PollOnce(ctx, true)

		ticker := time.NewTicker(c.pollInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				c.PollOnce(ctx, false)
			}
		}
	}()
}

func (c *CFManager) PollOnce(parentCtx context.Context, isBackfill bool) error {
	zid := c.ZoneID()
	if c.token == "" || zid == "" {
		return fmt.Errorf("cloudflare not configured")
	}
	now := time.Now().UTC()
	window := 3 * time.Minute
	limit := 50
	if isBackfill {
		window = 24 * time.Hour
		limit = 100
	}
	since := now.Add(-window).Format(time.RFC3339)
	until := now.Format(time.RFC3339)

	filterClause := `datetime_geq: $s, datetime_lt: $u, action_neq: "link_maze_injected"`
	if c.includeLinkMaze {
		filterClause = `datetime_geq: $s, datetime_lt: $u`
	}
	query := fmt.Sprintf(`query($z: string!, $s: Time!, $u: Time!) {
    viewer {
      zones(filter: { zoneTag: $z }) {
        fw: firewallEventsAdaptive(limit: %d, filter: { %s }, orderBy: [datetime_ASC]) {
          datetime action source clientIP clientCountryName clientRequestPath clientRequestHTTPMethodName userAgent ruleId rayName
        }
      }
    }
  }`, limit, filterClause)

	ctx, cancel := context.WithTimeout(parentCtx, 10*time.Second)
	defer cancel()

	body := map[string]any{
		"query": query,
		"variables": map[string]string{
			"z": zid,
			"s": since,
			"u": until,
		},
	}
	raw, code, err := c.doCFRequest(ctx, http.MethodPost, "https://api.cloudflare.com/client/v4/graphql", body)
	if err != nil {
		c.setLastErr(err.Error())
		return err
	}
	if code != http.StatusOK {
		msg := fmt.Sprintf("HTTP %d", code)
		c.setLastErr(msg)
		return fmt.Errorf("%s", msg)
	}

	var resp struct {
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
		Data struct {
			Viewer struct {
				Zones []struct {
					FW []struct {
						Datetime string `json:"datetime"`
						Action   string `json:"action"`
						Source   string `json:"source"`
						ClientIP string `json:"clientIP"`
						Country  string `json:"clientCountryName"`
						Path     string `json:"clientRequestPath"`
						Method   string `json:"clientRequestHTTPMethodName"`
						UA       string `json:"userAgent"`
						RuleID   string `json:"ruleId"`
						RayName  string `json:"rayName"`
					} `json:"fw"`
				} `json:"zones"`
			} `json:"viewer"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &resp); err != nil {
		c.setLastErr(err.Error())
		return err
	}
	if len(resp.Errors) > 0 {
		msg := resp.Errors[0].Message
		c.setLastErr(msg)
		return fmt.Errorf("%s", msg)
	}
	c.setLastErr("")

	if len(resp.Data.Viewer.Zones) == 0 {
		return nil
	}
	events := resp.Data.Viewer.Zones[0].FW
	nowMs := time.Now().UnixMilli()

	for _, item := range events {
		if !c.includeLinkMaze && item.Action == "link_maze_injected" {
			continue
		}
		if item.ClientIP == "" {
			continue
		}
		ray := item.RayName
		if ray == "" {
			ray = item.Datetime + "-" + item.ClientIP + "-" + item.Path
		}

		c.mu.Lock()
		if _, seen := c.seenRays[ray]; seen {
			c.mu.Unlock()
			continue
		}
		if len(c.rayOrder) >= 1500 {
			evict := c.rayOrder[0]
			c.rayOrder = c.rayOrder[1:]
			delete(c.seenRays, evict)
		}
		c.seenRays[ray] = struct{}{}
		c.rayOrder = append(c.rayOrder, ray)
		ruleName := c.ruleLabels[item.RuleID]
		c.mu.Unlock()

		ua := item.UA
		if len(ua) > 200 {
			ua = ua[:200]
		}
		path := item.Path
		if path == "" {
			path = "/"
		}
		if len(path) > 180 {
			path = path[:180]
		}
		method := item.Method
		if method == "" {
			method = "GET"
		}
		if len(method) > 12 {
			method = method[:12]
		}

		geo := c.geo.Resolve(item.ClientIP, "", "", "", item.Country)

		cat := "waf_block"
		if aiBotUARe.MatchString(ua) {
			cat = "ai_bot"
		} else if scannerUARe.MatchString(ua) || scannerPathRe.MatchString(path) {
			cat = "scanner"
		} else if item.Source == "ratelimit" {
			cat = "rate_flood"
		}

		isBlock := item.Action == "block" || item.Action == "connection_close" || item.Action == "force_connection_close"
		if ruleName == "" {
			src := item.Source
			if src == "" {
				src = "WAF"
			}
			ruleName = src + ": " + item.Action
		}

		evTimeMs := nowMs
		if parsedT, err := time.Parse(time.RFC3339Nano, item.Datetime); err == nil {
			evTimeMs = parsedT.UnixMilli()
		} else if parsedT2, err2 := time.Parse(time.RFC3339, item.Datetime); err2 == nil {
			evTimeMs = parsedT2.UnixMilli()
		}

		status := 429
		level := "high"
		if isBlock {
			status = 403
			level = "critical"
		}

		ev := TrafficEvent{
			ID:             "cf-" + ray,
			Ts:             nowMs,
			IP:             item.ClientIP,
			Lat:            geo.Lat,
			Lon:            geo.Lon,
			City:           geo.City,
			Country:        geo.Country,
			Bytes:          4096,
			RxBytes:        4096,
			TxBytes:        0,
			Direction:      "inbound",
			Method:         method,
			Path:           path,
			Status:         status,
			UA:             ua,
			Persistent:     false,
			Source:         "cloudflare_edge",
			ThreatLevel:    level,
			ThreatCategory: cat,
			ThreatReason:   "CF Edge · " + ruleName,
		}
		c.totalReceived.Add(1)

		backfillOnly := false
		if isBackfill && (nowMs-evTimeMs) > 90_000 {
			ev.Ts = evTimeMs
			backfillOnly = true
		}
		if c.onEvent != nil {
			c.onEvent(ev, backfillOnly)
		}
	}

	if isBackfill && c.onBackfillEnd != nil {
		c.onBackfillEnd()
	}
	return nil
}
