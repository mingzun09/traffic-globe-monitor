# Traffic Globe Monitor

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | **English** | [日本語](./README.ja.md)

> **Live Interactive Console (GitHub Pages)**: https://mingzun09.github.io/traffic-globe-monitor/  
> Automatically detects and syncs with your browser's **system language** (`English` / `简体中文` / `繁體中文` / `日本語`) and **OS IANA Timezone**, adapting the UI, live HUD clock, event timestamps, and regional demo origin perspective out of the box. Deploy on your own server with **one command** below and paste the generated **`tgm1_...` Quick-Connect Key** to view live traffic in seconds.

An executive-grade 3D rotatable globe server traffic monitor, real-time threat posture console, and ultra-lightweight host telemetry dashboard built with **Three.js + TypeScript + Vite** and a **zero-dependency pure-Go static daemon (`tgm-agent v2.0`, `~7.4 MB` live cgroup RAM)**.

---

## One-Command Cross-Platform Deployment (Linux / Ubuntu / macOS / Windows)

The installer automatically detects your OS and CPU architecture (`amd64` / `arm64`), verifies binary `SHA-256` checksums, discovers your server's public IP and geolocation coordinates, registers a least-privilege sandboxed background service (`systemd` / `launchd` / Windows Scheduled Task), and prints a single **`tgm1_...` Quick-Connect Key**.

### 1. Linux (Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch) & macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. With HTTPS Domain + Cloudflare Edge WAF One-Step Auto-Setup (Recommended)

Pass `--domain` and `--cf-token` to invoke `tgm-agent cf-setup` automatically — it **auto-discovers `CF_ZONE_ID`, auto-enables Cloudflare's `Add visitor location headers` Managed Transform, and auto-loads custom WAF / Rate-Limiting rule names** without manually looking up 32-char Zone IDs or writing rule JSON:

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- \
  --domain monitor.example.com \
  --cf-token <CF_API_TOKEN>
```

<details>
<summary>View all <code>install.sh</code> flags &amp; one-command uninstall</summary>

| Flag | Default | Description |
|---|---|---|
| `--domain <fqdn>` | empty | Public reverse-proxy domain; encodes `wss://<fqdn><prefix>/ws` into the `tgm1_` key |
| `--cf-token <token>` | empty | Cloudflare API Token; triggers automatic `cf-setup` during install |
| `--cf-zone <zone_id>` | auto-discovered | Explicit 32-char Zone ID (only needed if token lacks `Zone:Read`) |
| `--port <port>` | `18787` | Local HTTP / WebSocket / SSE listen port |
| `--udp-port <port>` | `5514` | Local Nginx UDP Syslog listen port |
| `--prefix <path>` | `/traffic-monitor` | Route prefix (`{prefix}/ws`, `{prefix}/events`, `{prefix}/health`) |
| `--bind <ip>` | `127.0.0.1` | Bind address (loopback-only by default for zero public port exposure) |
| `--expose` | off | Bind `0.0.0.0` for LAN or direct IP access |
| `--label <name>` | `Server` | Display label on the 3D globe origin marker |
| `--uninstall` | — | Stop and remove the service & binary cleanly (preserves env file) |

Uninstall:
```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- --uninstall
```
</details>

### 3. Windows Server 2016–2025 / Windows 10 / 11 (PowerShell)

```powershell
irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex
```

> Optional parameters before running: `$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm ... | iex`. Uninstall: `$env:TGM_UNINSTALL="1"; irm ... | iex`.

---

## Key Highlights

- **Browser System Timezone & 4-Language Auto-Sync**:
  - Defaults to `Auto (Browser)` mode reading `navigator.languages` (with live `languagechange` listener) and supports instant zero-reload switching across **English (`en`) / 简体中文 (`zh-CN`) / 繁體中文 (`zh-TW`) / 日本語 (`ja`)** with overflow-safe elastic typography.
  - Reads the browser's OS IANA timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`, e.g. `America/New_York`, `Europe/London`, `Asia/Tokyo`, `Asia/Shanghai`) to format the live HUD clock and every IP event timestamp (`YYYY-MM-DD HH:mm:ss`), while automatically centering Simulation Preview mode on a regional demo origin matching the visitor's timezone.
- **One-Key Quick Connect (`tgm1_`) & WSS First-Frame Encrypted Auth**:
  - Encodes stream mode, endpoint URL, auth token, and origin metadata into a single `tgm1_<base64url>` string decoded purely in browser memory — never placed in page URLs.
  - Authenticates WebSocket connections via the first encrypted frame (`{"type":"auth","token":"..."}`) verified in constant time (`crypto/subtle.ConstantTimeCompare`). URL `?token=` is disabled by default (`WS_ALLOW_QUERY_TOKEN=0`), **zero data is sent prior to authentication**, and invalid/timed-out (`5s`) handshakes close immediately with code `4001`.
- **High-Refresh Stutter-Free 3D Globe Engine**:
  - Generates offline 4096×2048 Earth diffuse & specular maps locally from `world-atlas` + `topojson-client` with zero external map/CDN requests.
  - Uses opaque Direct Composition (`alpha: false, stencil: false`), **zero per-frame heap allocations** in `requestAnimationFrame` (eliminating V8 GC micro-stutters), cached viewport geometry (zero `getBoundingClientRect()` forced layout reflows during drag), and frame-budgeted arc instantiation + deferred sidebar DOM updates during active orbit dragging for locked 120Hz/165Hz smoothness.
  - Custom GPU `ShaderMaterial` scales arc radius and node markers dynamically with camera altitude so zoomed-in coastal views stay crisp and unobstructed; transient requests fade smoothly over **60 seconds across 5 opacity stages** (`100% → 78% → 52% → 26% → 10% → 0%`), complemented by an independent **24-hour aggregated arc overlay**.
- **Real-Time Threat Posture & 60s High-Rate / Heavy IP Leaderboard**:
  - Automatically flags vulnerability probes (`/.env`, `wp-login.php`, `/.git`, `nuclei`), AI crawlers, single-IP HTTP `429` floods, and `403/444` blocks; click any IP row to smoothly orbit the 3D camera to its physical coordinates.
- **Ultra-Light Pure-Go Static Daemon (`agent-go/`)**:
  - Built with **100% Go standard library (`CGO_ENABLED=0`, zero third-party packages in `go.mod`)**, eliminating supply-chain risk. With `SetMemoryLimit(28MiB)`, production `systemd MemoryCurrent` measures just **`~7.4 MB`** (**`88.2%` lower** than Node.js).
  - Zero-fork `/proc/*` reader on Linux, native `kernel32.dll` syscalls on Windows, and lightweight `sysctl/vm_stat` on macOS — **automatically pauses hardware polling (0% CPU) when 0 viewers are connected**; 100% in-memory rolling aggregation with **zero database or disk writes**.

---

## System Architecture

```mermaid
flowchart LR
  Visitors["Global Clients / Scanners / AI Bots"] --> CF["Cloudflare Edge (Optional)<br/>Visitor Geo Headers + WAF/Rate-Limit"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["Origin Nginx<br/>Zero-Disk UDP Syslog"]
  Nginx -->|"UDP 127.0.0.1:5514"| Agent["tgm-agent (Go Static Binary ~7.4MB)<br/>or origin-collector/server.mjs"]
  CF -.->|"Auto Zone/Rule Sync + 20s GraphQL<br/>firewallEventsAdaptive"| Agent
  Telemetry["OS Telemetry (Linux /proc · Win32 · macOS)<br/>2s sampling only when viewers > 0"] --> Agent
  Agent -->|"WSS First-Frame Auth / SSE<br/>(tgm1_ One-Key Connect)"| WebUI["3D Globe Monitor Console<br/>4 Languages · System Timezone · Three.js"]
```

---

## Repository Structure

```text
traffic-globe-monitor/
├── index.html                                      # Console layout & Quick-Connect / One-Line Deploy dialog
├── package.json                                    # Frontend scripts & dependencies
├── vite.config.ts                                  # Relative-base Vite config for GitHub Pages / subpath hosting
├── .gitattributes                                  # Enforces LF line endings on shell & Go files
├── README.md                                       # Simplified Chinese documentation
├── README.zh-TW.md                                 # Traditional Chinese documentation
├── README.en.md                                    # English documentation
├── README.ja.md                                    # Japanese documentation
├── .github/workflows/
│   ├── deploy-pages.yml                            # Automated GitHub Pages build & deployment
│   └── release-agent.yml                           # Automated 6-target Go static binary build & GitHub Release
├── public/
│   ├── install.sh                                  # One-line Linux / macOS installer & uninstaller
│   └── install.ps1                                 # One-line Windows PowerShell installer & uninstaller
├── agent-go/                                       # Recommended: Zero-dependency pure-Go static daemon (~7.4 MB)
│   ├── go.mod                                      # Pure stdlib module (0 external dependencies)
│   ├── main.go                                     # CLI (serve / key / cf-setup / version) & UDP syslog listener
│   ├── ws_sse.go                                   # RFC 6455 WSS first-frame auth, bounded channels, SSE & /health
│   ├── protocol.go                                 # Threat classifier, HTTPS GeoIP LRU, 24h buckets & tgm1_ encoder
│   ├── cloudflare.go                               # Auto Zone/Rule discovery, location headers toggle & GraphQL poller
│   ├── metrics_linux.go                            # Zero-fork Linux /proc telemetry reader
│   ├── metrics_windows.go                          # Native Windows kernel32.dll CPU/RAM telemetry reader
│   └── metrics_darwin.go                           # Lightweight macOS sysctl / vm_stat / netstat reader
├── src/
│   ├── main.ts                                     # Dashboard controller, drag-frame scheduling & Quick-Key wiring
│   ├── i18n.ts                                     # Browser language auto-sync & zh-CN / zh-TW / en / ja dictionaries
│   ├── globeEngine.ts                              # Zero-allocation 3D globe render loop & GPU zoom-adaptive arcs
│   ├── globeTexture.ts                             # Offline 4096×2048 Earth texture generator via world-atlas
│   ├── dataFeed.ts                                 # Demo simulation, WSS first-frame auth, SSE & backoff reconnect
│   ├── threatDetector.ts                           # Client-side threat enrichment & global posture grading
│   ├── types.ts                                    # Types, IANA system timezone formatter, regional preview & tgm1_ codec
│   └── styles.css                                  # Executive obsidian-slate UI & GPU compositor containment
└── origin-collector/                               # Alternative: Zero-npm-dependency Node.js 20+/24+ collector
    ├── server.mjs
    ├── env.example
    ├── traffic-monitor.service.example
    └── nginx-traffic-monitor.conf.example
```

---

## `tgm-agent` CLI Reference

```bash
# 1. Print version and OS/Arch
tgm-agent version

# 2. Generate or view the server's tgm1_ Quick-Connect Key
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws

# Output raw tgm1_ string only (for automation scripts)
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws --raw

# 3. One-step Cloudflare Edge integration (auto-discovers Zone ID, enables visitor location headers, verifies GraphQL)
sudo tgm-agent cf-setup --env /etc/traffic-globe-monitor/env --token <CF_API_TOKEN> --domain example.com

# 4. Run the collector daemon
sudo tgm-agent serve --env /etc/traffic-globe-monitor/env
```

---

## Nginx Zero-Disk UDP Syslog & WSS Reverse Proxy

When Nginx is detected, `install.sh` automatically installs `/etc/nginx/conf.d/tgm-syslog-format.conf` (validated with `nginx -t`). Add two lines inside your site's `server {}` block:

```nginx
server {
    listen 443 ssl http2;
    server_name monitor.example.com;

    # 1. Stream request metadata in-memory to local UDP 5514 (zero disk writes, non-blocking)
    access_log syslog:server=127.0.0.1:5514,facility=local7,tag=traffic_globe,nohostname traffic_globe_json;

    # 2. Reverse-proxy WSS / SSE / Health (keep access_log off to prevent self-looping)
    location /traffic-monitor/ {
        access_log off;
        proxy_pass http://127.0.0.1:18787/traffic-monitor/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_buffering off;
    }
}
```

> **Connecting from HTTPS GitHub Pages without a domain name**:  
> Browsers block HTTPS pages from opening plain public `ws://IP:port` (Mixed Content), **except loopback `ws://127.0.0.1`**. On bare-IP servers without TLS, forward the loopback port over SSH on your workstation:  
> `ssh -N -L 18787:127.0.0.1:18787 root@<SERVER_IP>`  
> Then paste the default `tgm1_...` key directly into GitHub Pages — zero firewall ports opened!

---

## Environment Variables Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `MONITOR_TOKEN` | **Yes** | Auto-generated | Shared secret (`>= 16` chars, 48-hex-char generated by installer) |
| `WS_ALLOW_QUERY_TOKEN` | No | `0` | `0` blocks `?token=` in WS URLs, enforcing WSS first-frame or `Bearer` header auth |
| `WS_AUTH_TIMEOUT_MS` | No | `5000` | Milliseconds allowed for first-frame WS auth before closing with `4001` |
| `MAX_PENDING_AUTH` | No | `16` | Cap on concurrent unauthenticated sockets awaiting first-frame auth |
| `MAX_CLIENTS` | No | `12` | Maximum concurrent authenticated viewers (WebSocket + SSE) |
| `UDP_HOST` / `UDP_PORT` | No | `127.0.0.1` / `5514` | Nginx UDP Syslog listen address and port |
| `HTTP_HOST` / `HTTP_PORT` | No | `127.0.0.1` / `18787` | Internal HTTP / WS / SSE listen address and port |
| `ROUTE_PREFIX` | No | `/traffic-monitor` | Endpoint prefix (`{prefix}/ws`, `{prefix}/events`, `{prefix}/health`) |
| `PUBLIC_WS_URL` | No | Auto-derived | Default external WebSocket URL encoded by `tgm-agent key` |
| `MAX_EVENTS_PER_SEC` | No | `35` | Live broadcast cap/sec (high/critical threats & `>= 1 MB` payloads always bypass) |
| `FLOOD_429_PER_MIN` | No | `15` | Per-IP HTTP `429` count/min threshold to escalate to high-severity flood alert |
| `SERVER_IP` / `SERVER_LABEL` | No | Auto-detected / `Server` | Origin IP and display name on the 3D globe |
| `SERVER_CITY` / `SERVER_COUNTRY` | No | Auto-detected / `HK` | Origin city and ISO country code |
| `SERVER_LAT` / `SERVER_LON` | No | Auto-detected | Origin latitude and longitude (destination of all inbound arcs) |
| `CF_API_TOKEN` | No | empty | Cloudflare API Token; enables Edge WAF / AI Bot / Rate-Limit polling & 24h backfill |
| `CF_ZONE_ID` | No | Auto-discovered | 32-char Cloudflare Zone ID (auto-discovered when token has `Zone:Read`) |
| `CF_DOMAIN` | No | empty | Optional domain hint when token has access to multiple Cloudflare zones |
| `CF_POLL_MS` | No | `20000` | Cloudflare GraphQL `firewallEventsAdaptive` poll interval in ms (min `15000`) |
| `CF_INCLUDE_LINK_MAZE` | No | `0` | Set `1` to include `link_maze_injected` events (filtered by default) |
| `CF_RULE_LABELS_JSON` | No | Auto-synced | Optional `{"ruleId":"Label"}` override map (auto-populated from Rulesets API when available) |

---

## Local Development & Building from Source

```bash
# Frontend (Node.js >= 20)
npm install
npm run dev
npm run build

# Pure-Go Static Daemon (Go >= 1.22)
cd agent-go
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o tgm-agent .
```

---

## License

[MIT](./LICENSE)
