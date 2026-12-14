package main

import (
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type wsClient struct {
	conn   net.Conn
	sendCh chan []byte
	alive  atomic.Bool
	closed atomic.Bool
}

func (c *wsClient) closeConn() {
	if c.closed.CompareAndSwap(false, true) {
		close(c.sendCh)
		_ = c.conn.Close()
	}
}

type sseClient struct {
	sendCh chan string
	closed atomic.Bool
}

type RelayHub struct {
	token            string
	routePrefix      string
	maxClients       int
	maxPendingAuth   int
	authTimeout      time.Duration
	allowQueryToken  bool
	startTime        time.Time

	mu          sync.RWMutex
	serverNode  ServerNode
	wsClients   map[*wsClient]struct{}
	sseClients  map[*sseClient]struct{}
	pendingAuth atomic.Int32

	agg24h     *Aggregator24h
	sampler    *MetricsSampler
	geo        *GeoResolver
	cf         *CFManager
	udpCounter *atomic.Uint64
}

func NewRelayHub(
	token, routePrefix string,
	maxClients, maxPendingAuth, authTimeoutMs int,
	allowQueryToken bool,
	node ServerNode,
	agg24h *Aggregator24h,
	sampler *MetricsSampler,
	geo *GeoResolver,
	cf *CFManager,
	udpCounter *atomic.Uint64,
) *RelayHub {
	if maxClients < 1 {
		maxClients = 12
	}
	if maxPendingAuth < 1 {
		maxPendingAuth = 16
	}
	if authTimeoutMs < 1000 {
		authTimeoutMs = 5000
	}
	return &RelayHub{
		token:           token,
		routePrefix:     routePrefix,
		maxClients:      maxClients,
		maxPendingAuth:  maxPendingAuth,
		authTimeout:     time.Duration(authTimeoutMs) * time.Millisecond,
		allowQueryToken: allowQueryToken,
		startTime:       time.Now(),
		serverNode:      node,
		wsClients:       make(map[*wsClient]struct{}),
		sseClients:      make(map[*sseClient]struct{}),
		agg24h:          agg24h,
		sampler:         sampler,
		geo:             geo,
		cf:              cf,
		udpCounter:      udpCounter,
	}
}

func (h *RelayHub) SetCFEnabled(enabled bool) {
	h.mu.Lock()
	h.serverNode.CFEdgeEnabled = enabled
	node := h.serverNode
	h.mu.Unlock()
	h.BroadcastJSON(map[string]any{"type": "server_info", "server": node}, "server_info", true)
}

func (h *RelayHub) ActiveClientCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.wsClients) + len(h.sseClients)
}

func (h *RelayHub) verifyToken(provided string) bool {
	p := strings.TrimSpace(provided)
	if len(p) == 0 || len(p) != len(h.token) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(p), []byte(h.token)) == 1
}

func (h *RelayHub) isRequestAuthorized(r *http.Request, allowQuery bool) bool {
	provided := ""
	auth := r.Header.Get("Authorization")
	if strings.HasPrefix(auth, "Bearer ") {
		provided = strings.TrimSpace(auth[7:])
	}
	if provided == "" && allowQuery {
		provided = r.URL.Query().Get("token")
	}
	return h.verifyToken(provided)
}

func encodeWSFrame(opcode byte, payload []byte) []byte {
	n := len(payload)
	var out []byte
	if n < 126 {
		out = make([]byte, 2+n)
		out[0] = 0x80 | opcode
		out[1] = byte(n)
		copy(out[2:], payload)
	} else if n < 65536 {
		out = make([]byte, 4+n)
		out[0] = 0x80 | opcode
		out[1] = 126
		binary.BigEndian.PutUint16(out[2:4], uint16(n))
		copy(out[4:], payload)
	} else {
		out = make([]byte, 10+n)
		out[0] = 0x80 | opcode
		out[1] = 127
		binary.BigEndian.PutUint64(out[2:10], uint64(n))
		copy(out[10:], payload)
	}
	return out
}

func encodeWSCloseFrame(code uint16, reason string) []byte {
	rb := []byte(reason)
	if len(rb) > 120 {
		rb = rb[:120]
	}
	p := make([]byte, 2+len(rb))
	binary.BigEndian.PutUint16(p[0:2], code)
	copy(p[2:], rb)
	return encodeWSFrame(0x8, p)
}

func readClientWSFrame(r io.Reader) (opcode byte, payload []byte, err error) {
	var hdr [2]byte
	if _, err = io.ReadFull(r, hdr[:]); err != nil {
		return 0, nil, err
	}
	opcode = hdr[0] & 0x0f
	masked := (hdr[1] & 0x80) != 0
	pLen := int(hdr[1] & 0x7f)

	if pLen == 126 {
		var ext [2]byte
		if _, err = io.ReadFull(r, ext[:]); err != nil {
			return 0, nil, err
		}
		pLen = int(binary.BigEndian.Uint16(ext[:]))
	} else if pLen == 127 {
		return 0, nil, errors.New("frame_too_large")
	}

	if pLen > 8192 {
		return 0, nil, errors.New("frame_too_large")
	}

	var maskKey [4]byte
	if masked {
		if _, err = io.ReadFull(r, maskKey[:]); err != nil {
			return 0, nil, err
		}
	}

	payload = make([]byte, pLen)
	if pLen > 0 {
		if _, err = io.ReadFull(r, payload); err != nil {
			return 0, nil, err
		}
		if masked {
			for i := 0; i < pLen; i++ {
				payload[i] ^= maskKey[i&3]
			}
		}
	}
	return opcode, payload, nil
}

func (h *RelayHub) BroadcastJSON(obj any, sseEvent string, priority bool) {
	h.mu.RLock()
	wsCnt := len(h.wsClients)
	sseCnt := len(h.sseClients)
	if wsCnt == 0 && sseCnt == 0 {
		h.mu.RUnlock()
		return
	}
	wsList := make([]*wsClient, 0, wsCnt)
	for c := range h.wsClients {
		wsList = append(wsList, c)
	}
	sseList := make([]*sseClient, 0, sseCnt)
	for s := range h.sseClients {
		sseList = append(sseList, s)
	}
	h.mu.RUnlock()

	raw, err := json.Marshal(obj)
	if err != nil {
		return
	}

	if len(wsList) > 0 {
		frame := encodeWSFrame(0x1, raw)
		for _, c := range wsList {
			if c.closed.Load() {
				continue
			}
			select {
			case c.sendCh <- frame:
			default:
				if priority {
					// 高优消息尝试挤掉旧队列顶部一帧或忽略满载慢客户端
				}
			}
		}
	}

	if len(sseList) > 0 {
		var msg string
		if sseEvent != "" {
			msg = fmt.Sprintf("event: %s\ndata: %s\n\n", sseEvent, string(raw))
		} else {
			msg = fmt.Sprintf("data: %s\n\n", string(raw))
		}
		for _, s := range sseList {
			if s.closed.Load() {
				continue
			}
			select {
			case s.sendCh <- msg:
			default:
			}
		}
	}
}

func (h *RelayHub) StartBackgroundLoops(stopCh <-chan struct{}) {
	// 1. 每 2s 仅在有客户端观看时采样服务器硬件指标（0 客户端时 0 CPU 开销）
	go func() {
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-ticker.C:
				if h.ActiveClientCount() == 0 {
					h.sampler.Reset()
					continue
				}
				if m := h.sampler.Sample(); m != nil {
					h.BroadcastJSON(map[string]any{"type": "server_metrics", "metrics": m}, "server_metrics", false)
				}
			}
		}
	}()

	// 2. 每 25s 发送 WebSocket Ping 与 SSE keepalive
	go func() {
		pingFrame := encodeWSFrame(0x9, nil)
		ticker := time.NewTicker(25 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-ticker.C:
				h.mu.RLock()
				wsList := make([]*wsClient, 0, len(h.wsClients))
				for c := range h.wsClients {
					wsList = append(wsList, c)
				}
				sseList := make([]*sseClient, 0, len(h.sseClients))
				for s := range h.sseClients {
					sseList = append(sseList, s)
				}
				h.mu.RUnlock()

				for _, c := range wsList {
					if !c.alive.Load() {
						h.removeWSClient(c)
						continue
					}
					c.alive.Store(false)
					select {
					case c.sendCh <- pingFrame:
					default:
						h.removeWSClient(c)
					}
				}
				for _, s := range sseList {
					select {
					case s.sendCh <- ": keepalive\n\n":
					default:
					}
				}
			}
		}
	}()

	// 3. 每 60s 刷新 24h 聚合快照
	go func() {
		ticker := time.NewTicker(60 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-ticker.C:
				if h.ActiveClientCount() > 0 {
					h.BroadcastJSON(map[string]any{"type": "snapshot_24h", "arcs": h.agg24h.Snapshot()}, "snapshot_24h", true)
				}
			}
		}
	}()
}

func (h *RelayHub) removeWSClient(c *wsClient) {
	h.mu.Lock()
	delete(h.wsClients, c)
	h.mu.Unlock()
	c.closeConn()
}

func (h *RelayHub) CloseAll() {
	h.mu.Lock()
	for c := range h.wsClients {
		c.closeConn()
		delete(h.wsClients, c)
	}
	for s := range h.sseClients {
		s.closed.Store(true)
		delete(h.sseClients, s)
	}
	h.mu.Unlock()
}

func (h *RelayHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodOptions {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Max-Age", "600")
		w.WriteHeader(http.StatusNoContent)
		return
	}

	path := r.URL.Path
	if path == h.routePrefix+"/ws" && strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		h.handleWSUpgrade(w, r)
		return
	}

	if !h.isRequestAuthorized(r, true) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
		return
	}

	if path == h.routePrefix+"/health" {
		h.handleHealth(w)
		return
	}
	if path == h.routePrefix+"/events" {
		h.handleSSE(w, r)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusNotFound)
	_, _ = w.Write([]byte(`{"error":"not_found"}`))
}

func (h *RelayHub) handleHealth(w http.ResponseWriter) {
	h.mu.RLock()
	wsCnt := len(h.wsClients)
	sseCnt := len(h.sseClients)
	h.mu.RUnlock()

	cfEnabled := false
	cfRecv := uint64(0)
	var cfErr *string
	cfZone := ""
	cfRules := 0
	if h.cf != nil {
		cfEnabled = h.cf.Enabled()
		cfRecv = h.cf.totalReceived.Load()
		cfErr = h.cf.LastError()
		cfZone = h.cf.ZoneID()
		cfRules = h.cf.RulesLoaded()
	}

	snap := h.agg24h.Snapshot()
	resp := map[string]any{
		"ok":             true,
		"version":        AgentVersion,
		"runtime":        "go-static",
		"uptimeSec":      int64(time.Since(h.startTime).Seconds()),
		"rssMB":          processRSSMB(),
		"wsClients":      wsCnt,
		"sseClients":     sseCnt,
		"udpReceived":    h.udpCounter.Load(),
		"cfEdgeReceived": cfRecv,
		"cfEdgeEnabled":  cfEnabled,
		"cfZoneId":       cfZone,
		"cfRulesLoaded":  cfRules,
		"cfLastError":    cfErr,
		"geoCacheSize":   h.geo.CacheSize(),
		"buckets24h":     len(snap),
		"latestMetrics":  h.sampler.LatestOrSample(),
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	_ = json.NewEncoder(w).Encode(resp)
}

func (h *RelayHub) handleSSE(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, `{"error":"streaming_unsupported"}`, http.StatusInternalServerError)
		return
	}
	if h.ActiveClientCount() >= h.maxClients {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"error":"too_many_clients"}`))
		return
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.Header().Set("Access-Control-Allow-Origin", "*")

	sc := &sseClient{sendCh: make(chan string, 64)}
	h.mu.Lock()
	node := h.serverNode
	h.sseClients[sc] = struct{}{}
	h.mu.Unlock()

	defer func() {
		sc.closed.Store(true)
		h.mu.Lock()
		delete(h.sseClients, sc)
		h.mu.Unlock()
	}()

	if b1, err := json.Marshal(map[string]any{"type": "server_info", "server": node}); err == nil {
		_, _ = fmt.Fprintf(w, "data: %s\n\n", string(b1))
	}
	if b2, err := json.Marshal(map[string]any{"type": "snapshot_24h", "arcs": h.agg24h.Snapshot()}); err == nil {
		_, _ = fmt.Fprintf(w, "event: snapshot_24h\ndata: %s\n\n", string(b2))
	}
	if initM := h.sampler.Sample(); initM != nil {
		if b3, err := json.Marshal(map[string]any{"type": "server_metrics", "metrics": initM}); err == nil {
			_, _ = fmt.Fprintf(w, "event: server_metrics\ndata: %s\n\n", string(b3))
		}
	}
	flusher.Flush()

	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case msg := <-sc.sendCh:
			if _, err := io.WriteString(w, msg); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (h *RelayHub) handleWSUpgrade(w http.ResponseWriter, r *http.Request) {
	if h.ActiveClientCount() >= h.maxClients || int(h.pendingAuth.Load()) >= h.maxPendingAuth {
		http.Error(w, "Service Unavailable", http.StatusServiceUnavailable)
		return
	}
	wsKey := strings.TrimSpace(r.Header.Get("Sec-WebSocket-Key"))
	if wsKey == "" {
		http.Error(w, "Bad Request", http.StatusBadRequest)
		return
	}
	hj, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "Hijack Unsupported", http.StatusInternalServerError)
		return
	}

	preAuthed := h.isRequestAuthorized(r, h.allowQueryToken)

	conn, brw, err := hj.Hijack()
	if err != nil {
		return
	}
	if tc, ok := conn.(*net.TCPConn); ok {
		_ = tc.SetNoDelay(true)
	}

	sum := sha1.Sum([]byte(wsKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	accept := base64.StdEncoding.EncodeToString(sum[:])

	_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_, err = brw.WriteString(
		"HTTP/1.1 101 Switching Protocols\r\n" +
			"Upgrade: websocket\r\n" +
			"Connection: Upgrade\r\n" +
			"Sec-WebSocket-Accept: " + accept + "\r\n\r\n",
	)
	if err == nil {
		err = brw.Flush()
	}
	if err != nil {
		_ = conn.Close()
		return
	}

	go h.serveWSConn(conn, brw.Reader, preAuthed)
}

func writeRejectAndClose(conn net.Conn, reason string) {
	_ = conn.SetWriteDeadline(time.Now().Add(3 * time.Second))
	errJSON, _ := json.Marshal(map[string]string{"type": "auth_error", "message": reason})
	_, _ = conn.Write(encodeWSFrame(0x1, errJSON))
	_, _ = conn.Write(encodeWSCloseFrame(4001, reason))
	_ = conn.Close()
}

func (h *RelayHub) serveWSConn(conn net.Conn, reader io.Reader, preAuthed bool) {
	if !preAuthed {
		h.pendingAuth.Add(1)
		_ = conn.SetReadDeadline(time.Now().Add(h.authTimeout))
		authed := false
		for !authed {
			opcode, payload, err := readClientWSFrame(reader)
			if err != nil {
				h.pendingAuth.Add(-1)
				reason := "auth_timeout"
				if err.Error() == "frame_too_large" {
					reason = "frame_too_large"
				} else if ne, ok := err.(net.Error); !ok || !ne.Timeout() {
					_ = conn.Close()
					return
				}
				writeRejectAndClose(conn, reason)
				return
			}
			switch opcode {
			case 0x8:
				h.pendingAuth.Add(-1)
				_ = conn.SetWriteDeadline(time.Now().Add(2 * time.Second))
				_, _ = conn.Write(encodeWSFrame(0x8, nil))
				_ = conn.Close()
				return
			case 0x9:
				_ = conn.SetWriteDeadline(time.Now().Add(2 * time.Second))
				_, _ = conn.Write(encodeWSFrame(0xa, payload))
			case 0x1:
				var msg struct {
					Type  string `json:"type"`
					Token string `json:"token"`
				}
				if json.Unmarshal(payload, &msg) == nil && msg.Type == "auth" && h.verifyToken(msg.Token) {
					authed = true
				} else {
					h.pendingAuth.Add(-1)
					writeRejectAndClose(conn, "invalid_token")
					return
				}
			default:
				h.pendingAuth.Add(-1)
				writeRejectAndClose(conn, "invalid_token")
				return
			}
		}
		h.pendingAuth.Add(-1)
	}

	if h.ActiveClientCount() >= h.maxClients {
		writeRejectAndClose(conn, "too_many_clients")
		return
	}

	client := &wsClient{
		conn:   conn,
		sendCh: make(chan []byte, 64),
	}
	client.alive.Store(true)

	h.mu.Lock()
	node := h.serverNode
	h.wsClients[client] = struct{}{}
	h.mu.Unlock()

	// 专用写协程（带 8s 写超时，防止僵尸连接阻塞）
	go func() {
		for frame := range client.sendCh {
			_ = conn.SetWriteDeadline(time.Now().Add(8 * time.Second))
			if _, err := conn.Write(frame); err != nil {
				h.removeWSClient(client)
				return
			}
		}
	}()

	enqueueObj := func(v any) {
		if b, err := json.Marshal(v); err == nil {
			select {
			case client.sendCh <- encodeWSFrame(0x1, b):
			default:
			}
		}
	}

	enqueueObj(map[string]string{"type": "auth_ok"})
	enqueueObj(map[string]any{"type": "server_info", "server": node})
	enqueueObj(map[string]any{"type": "snapshot_24h", "arcs": h.agg24h.Snapshot()})
	if initM := h.sampler.Sample(); initM != nil {
		enqueueObj(map[string]any{"type": "server_metrics", "metrics": initM})
	}

	defer h.removeWSClient(client)

	for {
		_ = conn.SetReadDeadline(time.Now().Add(70 * time.Second))
		opcode, payload, err := readClientWSFrame(reader)
		if err != nil {
			return
		}
		client.alive.Store(true)
		switch opcode {
		case 0x8:
			select {
			case client.sendCh <- encodeWSFrame(0x8, nil):
			default:
			}
			time.Sleep(50 * time.Millisecond)
			return
		case 0x9:
			select {
			case client.sendCh <- encodeWSFrame(0xa, payload):
			default:
			}
		case 0xa:
			// Pong received
		}
	}
}
