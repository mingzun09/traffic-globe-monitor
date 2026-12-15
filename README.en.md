<div align="center">

# Traffic Globe Monitor

**3D Rotatable Globe Server Traffic Monitor · Real-Time Threat Posture · Public IP Intel · Ultra-Light Host Telemetry**

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | **English** | [日本語](./README.ja.md)

[![Live Demo](https://img.shields.io/badge/Live%20Console-GitHub%20Pages-0ea5e9?style=flat-square&logo=github)](https://mingzun09.github.io/traffic-globe-monitor/)
[![Agent](https://img.shields.io/badge/tgm--agent-Go%20stdlib%20%C2%B7%200%20deps%20%C2%B7%20~7.4%20MB-00ADD8?style=flat-square&logo=go&logoColor=white)](./agent-go)
[![Platforms](https://img.shields.io/badge/Platforms-Linux%20%7C%20macOS%20%7C%20Windows-334155?style=flat-square)](./public)
[![Frontend](https://img.shields.io/badge/Frontend-Three.js%20%C2%B7%20TypeScript%20%C2%B7%20Vite-3178C6?style=flat-square&logo=typescript&logoColor=white)](./src)
[![License](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](./LICENSE)

[Live Console](https://mingzun09.github.io/traffic-globe-monitor/) · [One-Command Deploy](#one-command-cross-platform-deployment-linux--ubuntu--macos--windows) · [Key Highlights](#key-highlights) · [Architecture](#system-architecture) · [Nginx Setup](#nginx-zero-disk-udp-syslog--wss-reverse-proxy) · [Env Reference](#environment-variables-reference) · [Protocol](#one-key-tgm1_-format--real-time-protocol)

</div>

> **Live Interactive Console (GitHub Pages)**: https://mingzun09.github.io/traffic-globe-monitor/  
> Opens immediately into a 44-city realistic global simulation that auto-syncs with your browser's **system language** (`English` / `简体中文` / `繁體中文` / `日本語`) and **OS IANA Timezone**. Run **one command** on your server below to install the pure-Go collector and generate a **`tgm1_...` Quick-Connect Key** — paste it into the console to stream live server traffic in seconds.

---

## One-Command Cross-Platform Deployment (Linux / Ubuntu / macOS / Windows)

The installer detects your OS and CPU architecture (`amd64` / `arm64`), verifies binary `SHA-256` checksums, discovers your server's public IP and coordinates, registers a least-privilege sandboxed service (`systemd` / `launchd` / Windows Scheduled Task), and prints a single **`tgm1_...` Quick-Connect Key**.

### 1. Linux (Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch) & macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. With HTTPS Domain + Cloudflare Edge WAF One-Step Auto-Setup (Recommended)

Passing `--domain` and `--cf-token` automatically runs `tgm-agent cf-setup` — it **auto-discovers `CF_ZONE_ID`, enables Cloudflare's `Add visitor location headers` Managed Transform via API, and syncs custom WAF / Rate-Limiting rule descriptions** with zero manual Zone ID hunting or JSON rule maps:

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

> Optional parameters before running: `$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`  
> Uninstall: `$env:TGM_UNINSTALL="1"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`

---

## Key Highlights

### 1. Bidirectional 3D Globe & Custom GLSL Comet Light Streaks
- **Bidirectional Rx/Tx Visualization (`↓ inbound` & `↑ outbound`)**: Separates incoming request flow (`rxBytes` from `$request_length`) and outgoing response flow (`txBytes` from `$bytes_sent`), keeping high/critical threats clearly marked as inbound across 3D streak direction, color tiers, and event badges.
- **Custom GLSL Tapered Comet Streaks & Feathered Halos**: Replaces chunky packet spheres with tangent-aligned `LatheGeometry` comet trails + custom fragment shaders (`COMET_FRAGMENT_SHADER` & `HALO_FRAGMENT_SHADER`) batched via GPU `InstancedMesh` (up to `96` live arcs, `200` origin markers, and `210` comet pulses), dramatically cutting draw calls.
- **High-Refresh Stutter-Free Pipeline**: Offline `4096×2048` Earth textures generated from `world-atlas` + `topojson-client` (zero external map CDN); opaque Direct Composition (`alpha: false, stencil: false`), **zero per-frame heap allocations** in `requestAnimationFrame`, deferred sidebar DOM reflows during active drag, GPU altitude-adaptive arc thickness, **60-second 5-stage opacity decay** (`100% → 78% → 52% → 26% → 10% → 0%`), and an independent **24-hour aggregated arc overlay**.

### 2. High-Precision IP Geolocation & Zero Centroid Pileup
- **Generic Country-Centroid Filtering**: Automatically detects and discards coarse CDN / MaxMind fallback coordinates (such as China's generic `31.22222, 121.45806` Shanghai centroid, plus US/DE/GB/AU/IN defaults) so distinct regional IPs never stack onto a single pixel.
- **4-Tier Async GeoIP + Subnet LRU Cache + Live `geo_update` Relocation**:
  - Pure-Go collector queries `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `get.geojs.io` in failover order;
  - Normalizes IPv4 to `/24` and IPv6 to `/48` inside a **16,384-entry in-memory LRU cache** (boosting hit rates 10–30×);
  - Broadcasts live **`geo_update`** frames once resolved, smoothly relocating active 3D arcs and markers to their exact city coordinates in real time.
- **Golden-Angle Cosine-Corrected Micro-Spread & 44-City Hubs**: Distinct IPs in the same metro area spread deterministically within `~3.5–16 km` (every IP always lands on the exact same spot with zero overlap); offline cold-start spreads wide countries across multi-metro tables (28 CN cities, 14 US cities, etc.), and Demo mode spans 44 real ISP hub cities.

### 3. Click-to-Spotlight 3D Arc & Public IP Intelligence Inspector
- **Click-to-Spotlight Pinned Arc**: Click any entry in the Threat Posture, 60s High-Rate/Burst IP Leaderboard, or Live Traffic Feed to smoothly orbit the 3D camera and **pin that arc under a spotlight** (dimming background arcs and keeping it visible past the 60s fade window until dismissed).
- **Bottom-Center Public IP Intel Card (`src/ipIntel.ts`)**: Centered floating inspector with zero sidebar overlap that queries `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `ipapi.co` directly from the browser (with a 10-minute / 256-entry cache and local RFC private-range detection), surfacing country/region/city, coordinates, ASN, ISP/org, timezone, proxy status, and 1-click links to **`ipinfo.io` / `BGP.HE` / `AbuseIPDB` / `VirusTotal` / `IP.SB`**.

### 4. Ultra-Light Zero-Dependency Go Daemon & Zero-Disk Storage Architecture
- **100% Go Standard Library (`CGO_ENABLED=0`)**: Zero third-party packages in `go.mod`, eliminating supply-chain risk. Automated CI builds 6 static platform binaries with `SHA256SUMS`.
- **Zero Database, Zero Disk Writes, Strictly Bounded Memory**: All 24h rolling buckets, 60s threat windows (capped at `2,048` IPs), and `/24`·`/48` GeoIP caches live strictly in bounded memory — zero SQLite/log files and zero disk-growth anxiety on small VPS instances.
- **Battle-Tested Footprint**: With `debug.SetMemoryLimit(28MiB)`, steady-state production `systemd MemoryCurrent` runs at **`~7.4 MB`** (**`88.2%` less** than Node.js); even under a live **70M-request L7 HTTP Flood DDoS**, RSS stayed under `~22 MB` with `< 1%` CPU and zero restarts. Hardware sampling pauses automatically (**`0% CPU`**) when 0 viewers are connected.

### 5. First-Frame Encrypted Auth & Flicker-Free 4-Language / System Timezone Sync
- **One-Key Connect (`tgm1_`) + WSS First-Frame Auth**: Decodes `tgm1_<base64url>` strictly in browser memory (never placed in page URLs). WebSocket authenticates via first encrypted frame `{"type":"auth","token":"..."}` using constant-time verification; `?token=` URL parameters are blocked by default (`WS_ALLOW_QUERY_TOKEN=0`), **zero data is sent prior to auth**, and invalid/timed-out (`5s`) sessions close with code `4001`.
- **Browser Language & OS Timezone Auto-Sync**: Flicker-free instant switching across **English / 简体中文 / 繁體中文 / 日本語** (`Auto (Browser)` listens to `languagechange`), synchronized with your OS IANA timezone for both the HUD clock and every event timestamp (`YYYY-MM-DD HH:mm:ss`).

---

## System Architecture

```mermaid
flowchart LR
  Visitors["Global Clients / Scanners / AI Bots"] --> CF["Cloudflare Edge (Optional)<br/>Visitor Geo Headers + WAF / Rate-Limit"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["Origin Nginx<br/>Zero-Disk UDP Syslog"]
  Nginx -->|"UDP 127.0.0.1:5514"| Agent["tgm-agent (Pure-Go Static Binary ~7.4 MB)<br/>Rx/Tx · Threats · /24·/48 GeoIP Cache"]
  CF -.->|"Auto Zone/Rule Sync + 20s GraphQL<br/>firewallEventsAdaptive"| Agent
  GeoAPI["4-Tier Public GeoIP<br/>api.ip.sb · freeipapi · ipwho.is · geojs"] -.->|"Async Lookup + Live geo_update"| Agent
  Telemetry["OS Telemetry (Linux /proc · Win32 · macOS)<br/>2s sampling only when viewers > 0"] --> Agent
  Agent -->|"WSS First-Frame Auth / SSE<br/>(tgm1_ One-Key Connect)"| WebUI["3D Globe Monitor Console<br/>GLSL Comets · Spotlight Arc · 4 Langs / TZ"]
  WebUI -.->|"On-Click Browser Lookup"| IPIntel["Public IP Intel Inspector<br/>ip.sb · freeipapi · ipwho.is · ipapi.co"]
```

---

## Repository Structure

```text
traffic-globe-monitor/
├── index.html                                      # Console layout, bottom IP inspector & Quick-Connect dialog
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
│   ├── main.go                                     # CLI (serve / key / cf-setup / version), UDP syslog & geo_update push
│   ├── ws_sse.go                                   # RFC 6455 WSS first-frame auth, bounded channels, SSE & /health
│   ├── protocol.go                                 # Threat classifier, /24·/48 4-tier GeoIP LRU, micro-spread & tgm1_ codec
│   ├── cloudflare.go                               # Auto Zone/Rule discovery, location headers toggle & GraphQL poller
│   ├── metrics_linux.go                            # Zero-fork Linux /proc telemetry reader
│   ├── metrics_windows.go                          # Native Windows kernel32.dll CPU/RAM telemetry reader
│   └── metrics_darwin.go                           # Lightweight macOS sysctl / vm_stat / netstat reader
├── src/
│   ├── main.ts                                     # Dashboard controller, spotlight arc pinning & IP inspector wiring
│   ├── i18n.ts                                     # Flicker-free browser language auto-sync & zh-CN / zh-TW / en / ja dicts
│   ├── globeEngine.ts                              # InstancedMesh zero-alloc 3D engine, GLSL comets & Rx/Tx arcs
│   ├── globeTexture.ts                             # Offline 4096×2048 Earth texture generator via world-atlas
│   ├── ipIntel.ts                                  # Browser 4-provider public IP intel lookup, LRU cache & deep links
│   ├── dataFeed.ts                                 # 44-city simulation, WSS first-frame auth, SSE & live geo_update handler
│   ├── threatDetector.ts                           # Client-side threat enrichment & global posture grading
│   ├── types.ts                                    # Types, /24·/48 subnet key, golden-angle spread, IANA TZ & tgm1_ codec
│   └── styles.css                                  # Obsidian-slate UI, centered IP inspector & compositor optimizations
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

> **Recommended Cloudflare API Token Permissions**:  
> - Minimal read-only polling requires only `Zone -> Analytics -> Read` (paired with `--zone-id` or `CF_ZONE_ID`);  
> - For full `cf-setup` auto-discovery, rule-name syncing, and automatic `Add visitor location headers` enablement, grant: `Zone -> Zone -> Read`, `Zone -> Analytics -> Read`, `Zone -> Firewall Services -> Read`, and `Zone -> Transform Rules -> Edit` (optional).

---

## Nginx Zero-Disk UDP Syslog & WSS Reverse Proxy

When Nginx is detected, `install.sh` automatically installs `/etc/nginx/conf.d/tgm-syslog-format.conf` (validated with `nginx -t`). Add two blocks inside your site's `server {}` so both inbound (`$request_length`) and outbound (`$bytes_sent`) byte counts stream to the agent:

```nginx
# 1. Defined automatically in /etc/nginx/conf.d/tgm-syslog-format.conf by install.sh
log_format traffic_globe_json escape=json
  '{"ts":$msec,"ip":"$remote_addr","bytes":$bytes_sent,"req_bytes":$request_length,'
  '"method":"$request_method","path":"$uri","status":$status,"ua":"$http_user_agent",'
  '"country":"$http_cf_ipcountry","city":"$http_cf_ipcity",'
  '"lat":"$http_cf_iplatitude","lon":"$http_cf_iplongitude"}';

server {
    listen 443 ssl http2;
    server_name monitor.example.com;

    # 2. Stream request metadata in-memory to local UDP 5514 (zero disk writes, non-blocking)
    access_log syslog:server=127.0.0.1:5514,facility=local7,tag=traffic_globe,nohostname traffic_globe_json;

    # 3. Reverse-proxy WSS / SSE / Health (keep access_log off to prevent self-looping)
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

Reload Nginx and print your public Quick-Connect Key:
```bash
sudo nginx -t && sudo systemctl reload nginx
sudo tgm-agent key --endpoint wss://monitor.example.com/traffic-monitor/ws
```

> **Connecting from HTTPS GitHub Pages without a domain name**:  
> Browsers block HTTPS pages from opening plain public `ws://IP:port` (Mixed Content), **except loopback `ws://127.0.0.1`**. On bare-IP servers without TLS, forward the loopback port over SSH from your workstation:  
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
| `SERVER_LAT` / `SERVER_LON` | No | Auto-detected | Origin latitude and longitude (hub for all inbound/outbound arcs) |
| `CF_API_TOKEN` | No | empty | Cloudflare API Token; enables Edge WAF / AI Bot / Rate-Limit polling & 24h backfill |
| `CF_ZONE_ID` | No | Auto-discovered | 32-char Cloudflare Zone ID (auto-discovered when token has `Zone:Read`) |
| `CF_DOMAIN` | No | empty | Optional domain hint when token has access to multiple Cloudflare zones |
| `CF_POLL_MS` | No | `20000` | Cloudflare GraphQL `firewallEventsAdaptive` poll interval in ms (min `15000`) |
| `CF_INCLUDE_LINK_MAZE` | No | `0` | Set `1` to include `link_maze_injected` events (filtered by default) |
| `CF_RULE_LABELS_JSON` | No | Auto-synced | Optional `{"ruleId":"Label"}` override map (auto-populated from Rulesets API when available) |

---

## One-Key (`tgm1_`) Format & Real-Time Protocol

### 1. `tgm1_` Quick-Connect Key Format

`tgm1_` followed by unpadded `Base64URL` (RFC 4648 §5, UTF-8) compact JSON:

```json
{
  "v": 1,
  "m": "ws",
  "u": "wss://monitor.example.com/traffic-monitor/ws",
  "t": "<MONITOR_TOKEN>",
  "n": "Server",
  "ip": "203.0.113.10"
}
```

### 2. WebSocket First-Frame Auth & Server Push Frames

1. **Client first frame**: Immediately upon `ws.onopen`, send `{"type":"auth","token":"<MONITOR_TOKEN>"}`.
2. **Server responses**:
   - On success: `{"type":"auth_ok"}`, followed by `server_info`, `snapshot_24h`, `server_metrics`, and live streaming frames:
     - `traffic`: Real-time bidirectional traffic event (`direction: "inbound" | "outbound"`, `rxBytes`, `txBytes`, `threatLevel`, `source`, etc.).
     - `geo_update`: Real-time coordinate correction emitted when async high-precision GeoIP resolves an IP/subnet so active arcs relocate seamlessly:
       ```json
       {"type":"geo_update","ip":"113.108.12.34","prefix":"113.108.12.0/24","lat":23.141,"lon":113.281,"baseLat":23.129,"baseLon":113.264,"city":"Guangzhou","country":"CN"}
       ```
     - `server_metrics`: 2-second host CPU / load / RAM / Swap / disk I/O / NIC throughput telemetry (auto-paused at 0 viewers).
   - On failure or 5s timeout: `{"type":"auth_error","message":"invalid_token"}` + Close Code `4001` (client halts retry loops automatically).

---

## Local Development & Building from Source

```bash
# Frontend (Node.js >= 20)
git clone https://github.com/mingzun09/traffic-globe-monitor.git
cd traffic-globe-monitor
npm install
npm run dev      # Local dev preview (http://127.0.0.1:5173)
npm run build    # Type-check & build static site into dist/

# Pure-Go Static Daemon (Go >= 1.22)
cd agent-go
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o tgm-agent .
./tgm-agent version
```

---

## License

[MIT](./LICENSE)
