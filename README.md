# Traffic Globe Monitor

> **在线实时监控台（GitHub Pages，支持简体中文 / 繁體中文 / English / 日本語）**：  
> https://mingzun09.github.io/traffic-globe-monitor/  
> 默认以本地仿真演示运行；在你的服务器上执行下方**一条命令**即可自动完成部署并输出 **`tgm1_...` 一键接入密钥**，粘贴进网页即可秒连（WSS 首帧加密鉴权，URL 零密钥留痕）。

基于 **Three.js + TypeScript + Vite** 与 **零外部依赖纯 Go 静态守护进程 (`tgm-agent`, 常驻内存仅 `~8 MB`)** 构建的 3D 可旋转地球服务器实时流量监控、威胁态势感知与轻量化硬件遥测控制台。

---

## 一条命令部署（Linux / Ubuntu / macOS / Windows）

安装脚本会自动识别系统与 CPU 架构（`amd64` / `arm64`）、校验二进制 `SHA-256` 签名、探测服务器公网 IP 与地理坐标、配置系统级安全沙箱守护进程（`systemd` / `launchd` / Windows 计划任务），并在终端直接输出 **`tgm1_...` 一键接入密钥**：

### 1. Linux（Ubuntu / Debian / CentOS / Rocky / Alpine / Arch）& macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. 含 HTTPS 域名 + Cloudflare 边缘 WAF 一键自动配置（推荐）

只需传入 `--domain` 与 `--cf-token`，`tgm-agent cf-setup` 会**自动发现 `CF_ZONE_ID`、自动开启 Cloudflare `Add visitor location headers` 访客经纬度头、自动同步自定义 WAF/限流规则名称**，无需手工查填 Zone ID 或规则 JSON：

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- \
  --domain monitor.example.com \
  --cf-token <CF_API_TOKEN>
```

> 若后续单独开启或更新 Cloudflare 边缘联动，也可随时运行：  
> `sudo tgm-agent cf-setup --token <CF_API_TOKEN> --domain monitor.example.com`  
> 重新查看或生成单行接入密钥：  
> `sudo tgm-agent key --endpoint wss://monitor.example.com/traffic-monitor/ws`

### 3. Windows Server / Windows 10 / 11（PowerShell）

```powershell
irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex
```

---

## 核心特性

- **四语言自适应高质感控制台**：原生支持 **简体中文 (`zh-CN`) / 繁體中文 (`zh-TW`) / English (`en`) / 日本語 (`ja`)** 实时无刷新切换，针对多语种字符宽度差异做全链路弹性防溢出排版；采用克制深空黑曜石毛玻璃设计，突出核心指标与异常告警。
- **单密钥秒连 (`tgm1_` Quick-Connect Key) + WSS 首帧加密鉴权**：将服务器地址、接入模式与 Token 编码为单串 `tgm1_...` 密钥，仅在浏览器本地内存解码并通过 TLS 加密后的 WebSocket 首帧 `{"type":"auth","token":"..."}` 完成恒定时间校验，地址栏与各级访问日志**零 Token 暴露**。
- **纯离线 3D 可旋转地球**：使用 `world-atlas` + `topojson-client` 在浏览器本地动态生成 4096×2048 地球与海洋高光贴图，零外部地图 CDN 依赖；支持 360° 自由旋转、滚轮缩放、平滑自转与点击定位。
- **GPU 着色器缩放自适应弧线**：通过自定义 `ShaderMaterial` 顶点着色器按镜头距地表距离实时缩放弧线管径、源点、波纹与定位信标（零几何重建开销），放大查看密集区域时弧线自动收细、不遮挡海岸线。
- **1 分钟五段式多段渐隐 + 独立 24h 历史弧线开关**：单次非持续请求弧线最多展示 **60 秒**（`100% → 78% → 52% → 26% → 10% → 0%` 五段平滑衰减后自动释放 GPU 资源）；左侧提供独立 `24h` 历史聚合弧线叠加开关。
- **实时威胁检测 + 高频/大流量源 IP 榜单 + 完整时间戳**：顶栏内置实时日期时钟，右侧安全态势、60s 高频/大流量源 IP 榜与实时事件流均精确记录完整本地日期时间（`YYYY-MM-DD HH:mm:ss`），纯内存滑动窗口、**零数据库/零磁盘写入**。
- **极致轻量与安全的 Go 静态守护进程 (`agent-go/`)**：
  - `100%` Go 标准库实现（`CGO_ENABLED=0`，**零第三方包依赖**，杜绝供应链投毒），常驻内存仅 **`~7–12 MB RSS`**（相比 Node.js 降低约 `85%`），`systemd` 硬限制 `MemoryMax=48M`、`CPUQuota=15%`、`ProtectSystem=strict`；
  - Linux 直接读取 `/proc/*`、Windows 直接调用 `kernel32.dll` Win32 内核 API（零子进程 fork），**无客户端观看时自动休眠硬件采样（0% CPU 开销）**；
  - 同时保留 `origin-collector/server.mjs` 零依赖 Node.js 版本供二次定制。

---

## 系统架构

```mermaid
flowchart LR
  Users["全球客户端 / 扫描器 / AI 爬虫"] --> CF["Cloudflare 边缘 (可选)<br/>注入访客地理头 + WAF/限流拦截"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["源站 Nginx<br/>零落盘 UDP Syslog 外发"]
  Nginx -->|"UDP 127.0.0.1:5514"| Collector["origin-collector/server.mjs<br/>零依赖 Node.js 20+/24+"]
  CF -.->|"可选 GraphQL 轮询 (20s)<br/>firewallEventsAdaptive"| Collector
  Proc["Linux /proc/*<br/>(仅有人观看时 2s 采样)"] --> Collector
  Collector -->|"WSS / SSE (Token 鉴权)<br/>经 Nginx 127.0.0.1:18787 反代"| UI["3D Globe Monitor 前端<br/>Three.js + TypeScript"]
```

---

## 目录结构

```text
traffic-globe-monitor/
├── index.html                                           # 页面骨架与原生配置弹窗
├── package.json                                         # 前端依赖与脚本
├── vite.config.ts                                       # Vite 构建配置
├── src/
│   ├── main.ts                                          # 主控制器、高流量连发统计、遥测与 HUD 绑定
│   ├── globeEngine.ts                                   # Three.js 3D 地球、GPU 缩放自适应弧线与 60s 多段渐隐引擎
│   ├── globeTexture.ts                                  # 基于 world-atlas 的纯离线 4096×2048 地球贴图生成
│   ├── dataFeed.ts                                      # 仿真流 / WebSocket / SSE 数据接入与自动重连
│   ├── threatDetector.ts                                # 实时威胁分类与全局态势评级
│   ├── types.ts                                         # 协议类型、流量分档与 5 段渐隐算法
│   └── styles.css                                       # 暗色战术 NOC 大屏样式
└── origin-collector/
    ├── server.mjs                                       # 源站零依赖、零落盘 UDP→WS/SSE 采集转发服务
    ├── env.example                                      # 完整环境变量配置模板
    ├── traffic-monitor.service.example                  # systemd 守护进程配置模板
    └── nginx-traffic-monitor.conf.example               # Nginx UDP Syslog 与 WSS/SSE 反代配置模板
```

---

## 快速开始（本地运行与演示）

环境要求：**Node.js >= 20**（推荐 20 LTS 或 24）。

### Windows (PowerShell)

```powershell
git clone https://github.com/mingzun09/traffic-globe-monitor.git
Set-Location traffic-globe-monitor
npm install
npm run dev
```

### Linux / macOS

```bash
git clone https://github.com/mingzun09/traffic-globe-monitor.git
cd traffic-globe-monitor
npm install
npm run dev
```

打开终端显示的本地地址（默认 `http://127.0.0.1:5173`）即可进入内置的**高拟真仿真模式**。如需构建静态产物部署到任意静态托管或内网 Nginx：

```bash
npm run build
# 构建产物位于 dist/ 目录
```

---

## 生产服务器接入指南

只需 **3 步**（约 5 分钟）即可将真实线上 Nginx 流量接入 3D 地球大屏，无需安装任何第三方数据库、Redis 或 npm 包，也无需在云防火墙开放额外端口。

### 第 1 步：在 Linux 源站部署零依赖采集转发服务

确认服务器已安装 Node.js 20+（`node -v`），然后上传 `origin-collector/` 目录中的文件并配置环境变量：

```bash
# 1. 创建程序与配置目录
sudo mkdir -p /opt/traffic-globe-monitor /etc/traffic-globe-monitor
sudo chmod 700 /etc/traffic-globe-monitor

# 2. 复制采集脚本与配置模板
sudo cp origin-collector/server.mjs /opt/traffic-globe-monitor/server.mjs
sudo chmod 755 /opt/traffic-globe-monitor/server.mjs
sudo cp origin-collector/env.example /etc/traffic-globe-monitor/env
sudo chmod 600 /etc/traffic-globe-monitor/env

# 3. 生成强随机鉴权 Token 并编辑 /etc/traffic-globe-monitor/env
openssl rand -hex 24
sudo nano /etc/traffic-globe-monitor/env
```

在 `/etc/traffic-globe-monitor/env` 中至少填写：
- `MONITOR_TOKEN`：刚才生成的 48 位随机十六进制字符串
- `SERVER_IP`、`SERVER_LABEL`、`SERVER_CITY`、`SERVER_LAT`、`SERVER_LON`：你的服务器信息与物理经纬度

接着配置 systemd 守护进程（按需修改模板中的 `ExecStart` Node 路径）：

```bash
sudo cp origin-collector/traffic-monitor.service.example /etc/systemd/system/traffic-monitor.service
sudo systemctl daemon-reload
sudo systemctl enable --now traffic-monitor.service

# 校验本地健康状态（将 <YOUR_TOKEN> 替换为你的 MONITOR_TOKEN）
curl "http://127.0.0.1:18787/traffic-monitor/health?token=<YOUR_TOKEN>"
```

返回 `{"ok":true,...}` 即说明采集服务启动成功。

### 第 2 步：配置 Nginx 零落盘 UDP Syslog 与 WSS/SSE 反向代理

完整示例见 [`origin-collector/nginx-traffic-monitor.conf.example`](origin-collector/nginx-traffic-monitor.conf.example)。

1. **定义 JSON 日志格式**（放入 `/etc/nginx/conf.d/00-traffic-globe-log.conf`，务必以 `00-` 开头保证先于各站点 `server {}` 加载）：

```nginx
log_format traffic_globe_json escape=json '{"ts":$msec,"ip":"$remote_addr","bytes":$bytes_sent,"req_bytes":$request_length,"method":"$request_method","path":"$uri","status":$status,"ua":"$http_user_agent","country":"$http_cf_ipcountry","city":"$http_cf_ipcity","lat":"$http_cf_iplatitude","lon":"$http_cf_iplongitude"}';
```

2. **在目标站点的 `server {}` 中开启 UDP Syslog 与反代**：

```nginx
server {
    # ... 你的域名与 SSL 配置 ...

    # 若前置 Cloudflare，请确保已配置 real_ip_header CF-Connecting-IP; 以还原真实客户端 IP
    # 零落盘外发至本机 UDP 5514（不写硬盘、不阻塞业务，即便采集服务重启也零影响）
    access_log syslog:server=127.0.0.1:5514,facility=local7,tag=traffic_globe,nohostname traffic_globe_json;

    # 反代 WebSocket / SSE / Health（必须带 access_log off 避免监控连接自循环）
    include /etc/nginx/snippets/traffic-globe-proxy.conf;
}
```

3. **校验并平滑重载 Nginx**：

```bash
sudo nginx -t && sudo systemctl reload nginx
```

等待几秒后再次请求健康检查，确认 `udpReceived > 0`：

```bash
curl "http://127.0.0.1:18787/traffic-monitor/health?token=<YOUR_TOKEN>"
```

### 第 3 步：在 3D 监控网页接入实时流

1. 打开网页 → 点击右上角 **「数据源 / 配置」**。
2. 将「接入模式」切换为 **WebSocket 实时流**（或 **SSE 实时流**）。
3. 填入接入地址：
   - WebSocket：`wss://你的域名/traffic-monitor/ws`
   - SSE：`https://你的域名/traffic-monitor/events`
4. 填入 **鉴权 Token**（与源站 `MONITOR_TOKEN` 一致）→ 点击 **「应用并生效」**。
5. 顶部状态徽章变为绿色 **`WS 实流`**（若已配置 CF 边缘同步则显示 **`WS 实流 + CF边缘`**），即可实时观看全球流量弧线与服务器资源曲线。

---

## 地理位置解析配置

采集服务内置两级地理定位策略，支持有/无 Cloudflare 两种部署环境：

1. **推荐方案（零开销、最精准）—— Cloudflare Managed Transform**
   - 如果你的站点接入了 Cloudflare（**免费版即可**），进入 Cloudflare 控制台：
     **Rules → Transform Rules → Managed Transforms → 启用 `Add visitor location headers`**。
   - 启用后 Cloudflare 会自动在每个回源请求注入 `CF-IPCountry`、`CF-IPCity`、`CF-IPLatitude`、`CF-IPLongitude`，Nginx 通过 `$http_cf_ip*` 直接传给采集服务：**0 ms 延迟、无需外部 GeoIP 数据库、不消耗任何第三方查询配额**。
2. **直连 / 无 Cloudflare 兜底方案（开箱自动生效）**
   - 若请求不含 `CF-IPLatitude` / `CF-IPLongitude`（例如源站直连流量，或 Cloudflare GraphQL 边缘拦截事件），采集服务会立即用内置国家质心表出点，同时在后台通过带限速的内存 LRU 缓存（上限 4,096 条，使用 `ip-api.com`）异步补全精确城市经纬度，绝不阻塞实时流。

---

## 可选进阶：同步 Cloudflare 边缘 WAF / AI 爬虫拦截事件

被 Cloudflare 边缘 WAF、AI 爬虫规则或 Rate Limit 直接拦截的请求**不会到达源站 Nginx**。如果你希望把这部分攻击也以 `CF 边缘` 红弧同步显示到 3D 地球（含启动时自动回溯近 24 小时历史拦截）：

1. 登录 [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens) → **创建令牌（Create Token）→ 创建自定义令牌**。
2. 权限**仅勾选 1 项最小只读权限**：
   - `Zone` → `Analytics` → `Read`
3. 区域资源限定为：`特定区域 → 你的域名` → 生成并复制令牌。
4. 在域名概览页右侧复制 **Zone ID**，写入源站 `/etc/traffic-globe-monitor/env`：

```ini
CF_ZONE_ID=你的32位ZoneID
CF_API_TOKEN=你的只读API令牌
CF_POLL_MS=20000
# 可选：自定义 WAF 规则 ID 对应的中文告警标签
CF_RULE_LABELS_JSON={"rule-id-1":"AI 爬虫拦截","rule-id-2":"敏感路径扫描拦截"}
```

5. 重启采集服务并核验 `cfEdgeEnabled: true` 与 `cfLastError: null`：

```bash
sudo systemctl restart traffic-monitor.service
curl "http://127.0.0.1:18787/traffic-monitor/health?token=<YOUR_TOKEN>"
```

---

## 环境变量完整说明

| 变量名 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `MONITOR_TOKEN` | **是** | — | 访问鉴权 Token（长度 `>= 16`，WSS 采用建连后首帧 `{"type":"auth","token":"..."}` 常量时间校验，不在 URL 中传参；SSE / Health 支持 `Authorization: Bearer` 或 `?token=`） |
| `WS_ALLOW_QUERY_TOKEN` | 否 | `0` | 默认 `0`（禁止 WebSocket 通过 URL `?token=` 传参，强制首帧消息或 Bearer 头鉴权） |
| `UDP_HOST` / `UDP_PORT` | 否 | `127.0.0.1` / `5514` | Nginx UDP Syslog 监听地址与端口 |
| `HTTP_HOST` / `HTTP_PORT` | 否 | `127.0.0.1` / `18787` | WS / SSE / Health 内部 HTTP 监听地址 |
| `ROUTE_PREFIX` | 否 | `/traffic-monitor` | 接口路由前缀（对应 `{prefix}/ws`、`{prefix}/events`、`{prefix}/health`） |
| `MAX_CLIENTS` | 否 | `12` | 最大并发大屏连接数上限 |
| `MAX_EVENTS_PER_SEC` | 否 | `35` | 每秒广播上限（高危威胁与 `>= 1 MB` 大包自动优先放行不丢弃；全量仍计入 24h 聚合） |
| `FLOOD_429_PER_MIN` | 否 | `15` | 单 IP 60 秒内触发 `429` 达到该次数时升级为红色高危洪峰 |
| `SERVER_IP` / `SERVER_LABEL` | 否 | `203.0.113.10` / `服务器` | 3D 地球服务器主标牌显示的 IP 与名称 |
| `SERVER_CITY` / `SERVER_COUNTRY` | 否 | `香港 / 源站` / `HK` | 服务器所在城市与国家代码 |
| `SERVER_LAT` / `SERVER_LON` | 否 | `22.3193` / `114.1694` | 服务器经纬度（所有流量弧线的落点坐标） |
| `CF_ZONE_ID` / `CF_API_TOKEN` | 否 | 空 | 同时填写即启用 Cloudflare 边缘安全事件轮询与 24h 启动回溯 |
| `CF_POLL_MS` | 否 | `20000` | Cloudflare GraphQL 轮询间隔（毫秒，最低 `15000`） |
| `CF_INCLUDE_LINK_MAZE` | 否 | `0` | 设为 `1` 时包含 `link_maze_injected` 事件，默认过滤以免刷屏 |
| `CF_RULE_LABELS_JSON` | 否 | `{}` | 自定义 Cloudflare WAF Rule ID → 中文展示名称的 JSON 映射 |

---

## 自研后端接入协议规范（JSON）

你也可以用 Go / Python / Rust 等任意语言替换 `origin-collector/server.mjs`，只需通过 WebSocket 或 SSE 推送以下 4 种 JSON 帧即可无缝驱动本前端：

### 0. WebSocket 首帧鉴权握手（WSS 推荐模式，彻底不在 URL 暴露 Token）

客户端建立 WSS 连接后，立即发送首帧 JSON：

```json
{ "type": "auth", "token": "<MONITOR_TOKEN>" }
```

服务端常量时间校验通过后返回 `{"type": "auth_ok"}` 并下发初始快照；5 秒内未鉴权或 Token 错误则返回 `{"type": "auth_error", "message": "invalid_token"}` 并以 Close Code `4001` 断开连接。

### 1. 服务器信息帧 (`server_info`，连接建立时推送)

```json
{
  "type": "server_info",
  "server": {
    "ip": "203.0.113.10",
    "label": "服务器",
    "city": "香港 / 源站节点",
    "country": "HK",
    "lat": 22.3193,
    "lon": 114.1694,
    "cfEdgeEnabled": true
  }
}
```

### 2. 实时流量事件帧 (`traffic`)

```json
{
  "type": "traffic",
  "event": {
    "id": "evt-9021",
    "ts": 1797165000000,
    "ip": "198.51.100.42",
    "lat": 23.1291,
    "lon": 113.2644,
    "city": "广州",
    "country": "CN",
    "bytes": 8420000,
    "method": "POST",
    "path": "/api/v1/upload",
    "status": 200,
    "ua": "AppClient/2.4",
    "persistent": false,
    "source": "origin",
    "threatLevel": "none",
    "threatCategory": null,
    "threatReason": null
  }
}
```
> `source` 支持 `"origin"`（源站实流）或 `"cloudflare_edge"`（CF 边缘拦截）；`threatLevel` 支持 `"none" | "low" | "medium" | "high" | "critical"`。若后端未打标（传 `"none"`），前端仍会自动执行内置威胁检测。

### 3. 24 小时聚合快照帧 (`snapshot_24h`，连接时与每 60s 推送)

```json
{
  "type": "snapshot_24h",
  "arcs": [
    {
      "id": "24h-gz",
      "ip": "198.51.100.42",
      "lat": 23.1291,
      "lon": 113.2644,
      "city": "广州",
      "country": "CN",
      "totalBytes": 420000000,
      "requestCount": 1480,
      "threatCount": 3,
      "maxThreatLevel": "none",
      "lastSeenTs": 1797165000000,
      "topPath": "/api/v1/upload"
    }
  ]
}
```

### 4. 服务器硬件资源遥测帧 (`server_metrics`，建议每 2s 推送)

```json
{
  "type": "server_metrics",
  "metrics": {
    "ts": 1797165000000,
    "cpuPct": 28.4,
    "cpuCores": 2,
    "load1m": 0.85,
    "memUsedMB": 1280,
    "memTotalMB": 3724,
    "memPct": 34.4,
    "swapUsedMB": 64,
    "diskReadBps": 52428,
    "diskWriteBps": 819200,
    "netRxMbps": 14.52,
    "netTxMbps": 1.86
  }
}
```

---

## 安全与性能设计说明

- **零磁盘写入**：Nginx 走 UDP Syslog 内存发包，采集服务纯内存滚动分桶（上限 24 小时 × 400 地理桶 + 4,096 条 IP 缓存），绝不产生撑爆磁盘的日志文件。
- **按需零开销遥测**：`/proc/*` 资源采集仅在至少有 1 个大屏连接时每 2 秒执行一次，无人打开网页时自动休眠（0 CPU 开销）。
- **严格 XSS 防护**：前端所有动态展示的 IP、路径、城市、UA 均使用 `textContent` 构建 DOM，彻底杜绝恶意 User-Agent 或 URI 触发大屏 XSS。
- **最小暴露面与零 URL 令牌**：采集进程仅监听 `127.0.0.1`，通过现有 Nginx 443 HTTPS/WSS 出口统一反代，且 WSS 采用**建连后首帧消息鉴权**（不在 URL 拼接 `?token=`），避免令牌残留在 CDN、代理或浏览器 URL 记录中。

---

## License

[MIT](./LICENSE)
