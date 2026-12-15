<div align="center">

# Traffic Globe Monitor

**3D 可旋转地球服务器实时流量监控 · 威胁态势感知 · 公开 IP 情报透视 · 轻量化主机遥测**

**简体中文** | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | [日本語](./README.ja.md)

[![Live Demo](https://img.shields.io/badge/Live%20Console-GitHub%20Pages-0ea5e9?style=flat-square&logo=github)](https://mingzun09.github.io/traffic-globe-monitor/)
[![Agent](https://img.shields.io/badge/tgm--agent-Go%20stdlib%20%C2%B7%200%20deps%20%C2%B7%20~7.4%20MB-00ADD8?style=flat-square&logo=go&logoColor=white)](./agent-go)
[![Platforms](https://img.shields.io/badge/Platforms-Linux%20%7C%20macOS%20%7C%20Windows-334155?style=flat-square)](./public)
[![Frontend](https://img.shields.io/badge/Frontend-Three.js%20%C2%B7%20TypeScript%20%C2%B7%20Vite-3178C6?style=flat-square&logo=typescript&logoColor=white)](./src)
[![License](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](./LICENSE)

[在线预览](https://mingzun09.github.io/traffic-globe-monitor/) · [一条命令部署](#一条命令跨平台部署linux--ubuntu--macos--windows) · [核心特性](#核心特性) · [系统架构](#系统架构) · [Nginx 接入](#nginx-零落盘-udp-syslog-与-wss-反向代理配置) · [环境变量](#环境变量完整参数表) · [通信协议](#一键密钥-tgm1_-与实时通信协议规范)

</div>

> **在线实时监控控制台（GitHub Pages）**：https://mingzun09.github.io/traffic-globe-monitor/  
> 无需后端部署即可先体验内置 44 城市全球仿真预览，自动同步你浏览器的**系统语言**（简体中文 / 繁體中文 / English / 日本語）与**操作系统 IANA 时区**。在你的服务器上运行下方**一条命令**即可自动安装纯 Go 守护进程并生成 **`tgm1_...` 一键接入密钥**，粘贴进网页即可秒连真实线上流量。

---

## 一条命令跨平台部署（Linux / Ubuntu / macOS / Windows）

安装脚本自动识别操作系统与 CPU 架构（`amd64` / `arm64`）、校验二进制 `SHA-256` 完整性、探测服务器公网 IP 与经纬度、注册低权限沙箱守护进程（`systemd` / `launchd` / Windows 计划任务），并在终端输出 **`tgm1_...` 一键接入密钥**。

### 1. Linux（Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch）& macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. 含 HTTPS 域名 + Cloudflare 边缘 WAF 一键自动配置（推荐生产使用）

传入 `--domain` 与 `--cf-token` 后，`tgm-agent cf-setup` 会**自动发现 `CF_ZONE_ID`、自动调用 API 开启 Cloudflare `Add visitor location headers` 访客经纬度请求头、自动拉取自定义 WAF / 速率限制规则名称**，免去手工查填 32 位 Zone ID 与规则映射 JSON：

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- \
  --domain monitor.example.com \
  --cf-token <CF_API_TOKEN>
```

<details>
<summary>查看 <code>install.sh</code> 全部可选参数与一键卸载指令</summary>

| 参数 | 默认值 | 说明 |
|---|---|---|
| `--domain <域名>` | 空 | 配置反向代理公网域名，自动生成 `wss://<域名><前缀>/ws` 一键密钥 |
| `--cf-token <令牌>` | 空 | 传入 Cloudflare API Token 并自动执行 `cf-setup` |
| `--cf-zone <ZoneID>` | 自动发现 | 显式指定 32 位 Zone ID（当令牌仅含 `Analytics:Read` 无 `Zone:Read` 时使用） |
| `--port <端口>` | `18787` | 本地 HTTP / WebSocket / SSE 监听端口 |
| `--udp-port <端口>` | `5514` | 本地 Nginx UDP Syslog 接收端口 |
| `--prefix <路径前缀>` | `/traffic-monitor` | 服务路由前缀（对应 `{prefix}/ws`、`{prefix}/events`、`{prefix}/health`） |
| `--bind <地址>` | `127.0.0.1` | 绑定监听网卡地址（默认仅本地回环，零公网端口暴露） |
| `--expose` | 关闭 | 快捷绑定 `0.0.0.0` 以供内网或直连调试 |
| `--label <名称>` | `服务器` | 3D 地球源站标牌显示名称 |
| `--uninstall` | — | 一键停止并卸载服务与二进制（保留配置文件以防误删） |

卸载示例：
```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- --uninstall
```
</details>

### 3. Windows Server 2016–2025 / Windows 10 / 11（PowerShell）

```powershell
irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex
```

> 可选参数（在运行前设置环境变量）：`$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`  
> 一键卸载：`$env:TGM_UNINSTALL="1"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`

---

## 核心特性

### 1. 双向流量 3D 地球与自定义 GLSL 彗尾流光引擎
- **双向收发可视化（`↓ 接收 / inbound` & `↑ 发送 / outbound`）**：采集端基于请求字节 `rxBytes`（`$request_length`）与响应字节 `txBytes`（`$bytes_sent`）区分入站与出站方向（高危威胁固定归类为入站方向），3D 弧线流光运动方向、颜色分级与侧栏列表均清晰呈现双向交互。
- **自定义 GLSL 彗尾流光 + 柔光羽化光晕**：基于 `LatheGeometry` 与自定义着色器（`COMET_FRAGMENT_SHADER` + `HALO_FRAGMENT_SHADER`）配合 GPU `InstancedMesh` 批处理渲染（上限 `96` 条活弧、`200` 来源锚点、`210` 道流光），彻底告别粗糙圆球与掉帧卡顿。
- **高刷屏零卡顿渲染管线**：本地 `world-atlas` + `topojson-client` 离线生成 4096×2048 地球贴图（零外部地图 CDN）；启用 WebGL 不透明直通合成（`alpha: false, stencil: false`）、渲染循环**每帧 0 堆对象分配**，并在拖拽期间暂缓侧栏重排；弧线粗细随镜头高度 GPU 实时缩放（放大看密集区域不遮挡视野）；单次连接按 **60 秒 5 段透明度**（`100% → 78% → 52% → 26% → 10% → 0%`）渐隐，并支持独立开关叠加 **24 小时聚合弧线**。

### 2. 高精度 IP 物理定位与防堆叠引擎（告别“全堆在上海”）
- **自动剔除国家默认中心点**：内置常见 CDN / MaxMind GeoLite2 回落中心点识别（如中国 `31.22222, 121.45806` 及美/德/英/澳/印回落坐标），杜绝全国不同地区 IP 全部挤在单一点位。
- **四级高精度异步 GeoIP + 子网级缓存 + `geo_update` 实时重定位**：
  - Go 服务端按 `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `get.geojs.io` 四级容灾解析；
  - 将 IPv4 归一化为 `/24`、IPv6 归一化为 `/48` 存入 **16,384 容量内存 LRU 缓存**，缓存命中率提升 10–30 倍；
  - 异步解析完成后立即向前端推送 **`geo_update`** 帧，把 3D 地球上正在飞行的弧线与锚点无缝校正至真实城市坐标。
- **黄金角余弦校正微散列 & 44 城全球枢纽**：同城不同 IP 按精确 IP 哈希做约 `3.5–16 km` 确定性都会圈散列（同一 IP 永久落在同一位置，不同 IP 绝不叠成单像素）；离线冷启动按子网前缀均匀散布于广域多都会节点（中国 28 城、美国 14 城等），前端演示流覆盖 44 个真实运营商网段枢纽城市。

### 3. 点击聚光灯锁定 3D 弧线 + 公开 IP 情报透视卡片
- **点击任意 IP 聚光灯追踪**：点击右侧「威胁态势 / 60s 高流量连续发包榜 / 实时流量」中任意记录，3D 地球平滑旋转对准并**钉住该条聚光灯弧线**（压暗背景弧线，即使超过 60 秒衰减期仍保持高亮，直至手动关闭）。
- **底部居中公开 IP 情报卡片（`src/ipIntel.ts`）**：零遮挡底部居中浮层，由浏览器直连 `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `ipapi.co` 四级公开接口容灾查询（内置 10 分钟 / 256 条内存缓存及 RFC 内网保留地址本地识别），完整展示国家/省市、经纬度、ASN、ISP/组织、时区与代理状态，并附带 **`ipinfo.io` / `BGP.HE` / `AbuseIPDB` / `VirusTotal` / `IP.SB`** 五个一键外链。

### 4. 超轻量零外部依赖 Go 静态守护进程 · 零落盘防存储焦虑
- **纯 Go 标准库零供应链风险**：`agent-go/` `100%` 使用 Go 标准库编写（`CGO_ENABLED=0`，`go.mod` **零第三方依赖**），CI 自动编译 6 平台静态二进制并附带 `SHA256SUMS`。
- **零数据库、零磁盘写入、严格有界内存**：所有 24 小时分桶聚合、60 秒威胁滑窗（硬上限 `2,048` IP）、GeoIP 子网缓存（上限 `16,384`）均保存在有界内存中，**不写 SQLite/日志文件**，彻底消除小内存/小硬盘 VPS 的存储空间焦虑。
- **线上实测轻量化与抗压表现**：内置 `debug.SetMemoryLimit(28MiB)`，常规运行 `systemd MemoryCurrent` 仅 **`~7.4 MB`**（较 Node.js 降低 **`88.2%`**）；实测在 **7,000 万级 HTTP Flood DDoS 攻击**下仍稳定在 `~22 MB` 内、CPU `< 1%`、零重启；当无人在网页观看时自动休眠 OS 硬件遥测采样（**`0% CPU` 开销**）。

### 5. 安全首帧鉴权 & 四语言系统时区零闪烁同步
- **单密钥秒连 (`tgm1_`) + WSS 首帧加密鉴权**：将接入模式、端点地址、Token 与源站标签编码为 `tgm1_<base64url>`，仅在浏览器本地内存解码，不进入 URL 或历史记录；WebSocket 强制 TLS 握手后通过首帧 `{"type":"auth","token":"..."}` 做恒定时间校验，默认禁用 URL `?token=`（`WS_ALLOW_QUERY_TOKEN=0`），未鉴权前**零数据下发**，5 秒超时或密钥错误立即以 `4001` 断开。
- **系统时区与四语言零闪烁同步**：默认 `自动 (跟随浏览器)` 实时监听 `navigator.languages` 与 `languagechange`，支持 **简体中文 / 繁體中文 / English / 日本語** 无刷新、无闪烁切换；自动读取 OS IANA 时区格式化顶栏实时时钟与每条 IP 事件的完整时间戳（`YYYY-MM-DD HH:mm:ss`）。

---

## 系统架构

```mermaid
flowchart LR
  Visitors["全球客户端 / 扫描器 / AI 爬虫"] --> CF["Cloudflare 边缘 (可选)<br/>访客经纬度头 + WAF / 限流拦截"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["源站 Nginx<br/>零落盘 UDP Syslog 外发"]
  Nginx -->|"UDP 127.0.0.1:5514"| Agent["tgm-agent (纯 Go 静态二进制 ~7.4 MB)<br/>双向 Rx/Tx · 威胁识别 · /24·/48 GeoIP 缓存"]
  CF -.->|"自动发现 Zone/规则 + 20s GraphQL<br/>firewallEventsAdaptive"| Agent
  GeoAPI["多级高精度 GeoIP<br/>api.ip.sb · freeipapi · ipwho.is · geojs"] -.->|"异步解析 + geo_update 实时校正"| Agent
  Telemetry["OS 内核遥测 (Linux /proc · Win32 · macOS)<br/>仅有人观看时每 2s 采样"] --> Agent
  Agent -->|"WSS 首帧鉴权 / SSE<br/>(tgm1_ 一键密钥秒连)"| WebUI["3D Globe Monitor 控制台<br/>GLSL 彗尾流光 · 聚光灯弧线 · 四语言/时区"]
  WebUI -.->|"点击 IP 按需直查"| IPIntel["公开 IP 情报透视<br/>ip.sb · freeipapi · ipwho.is · ipapi.co"]
```

---

## 目录结构

```text
traffic-globe-monitor/
├── index.html                                      # 监控台页面骨架、底部 IP 情报卡片与一键部署弹窗
├── package.json                                    # 前端构建依赖与脚本
├── vite.config.ts                                  # Vite 相对路径静态构建配置 (适配 GitHub Pages)
├── .gitattributes                                  # 跨平台换行符规范 (确保 install.sh 纯 LF)
├── README.md                                       # 简体中文自述文件
├── README.zh-TW.md                                 # 繁體中文自述文件
├── README.en.md                                    # English README
├── README.ja.md                                    # 日本語 README
├── .github/workflows/
│   ├── deploy-pages.yml                            # GitHub Pages 前端与安装脚本自动部署流
│   └── release-agent.yml                           # 六平台 Go 静态二进制自动交叉编译与发版流
├── public/
│   ├── install.sh                                  # Linux / macOS 一条命令部署与卸载脚本
│   └── install.ps1                                 # Windows PowerShell 一条命令部署与卸载脚本
├── agent-go/                                       # 生产推荐：零外部依赖纯 Go 静态守护进程 (~7.4 MB)
│   ├── go.mod                                      # 纯标准库模块定义 (0 第三方依赖)
│   ├── main.go                                     # CLI (serve / key / cf-setup / version)、UDP 接收与 geo_update 广播
│   ├── ws_sse.go                                   # RFC 6455 WSS 首帧鉴权、有界通道广播、SSE 与 /health
│   ├── protocol.go                                 # 威胁分级、/24·/48 多级 GeoIP 缓存、防堆叠散列、24h 聚合与 tgm1_ 编码
│   ├── cloudflare.go                               # Cloudflare Zone/规则自动发现、地理头开启与 GraphQL 轮询
│   ├── metrics_linux.go                            # Linux 零 fork /proc 内核指标采样器
│   ├── metrics_windows.go                          # Windows kernel32.dll 原生内存/CPU 采样器
│   └── metrics_darwin.go                           # macOS sysctl / vm_stat / netstat 轻量采样器
├── src/
│   ├── main.ts                                     # 界面控制器、聚光灯弧线锁定、IP 情报联动与一键密钥接入
│   ├── i18n.ts                                     # 零闪烁浏览器语言自动同步 + 简/繁/英/日四语字典
│   ├── globeEngine.ts                              # InstancedMesh 零分配 3D 引擎、GLSL 彗尾流光与双向弧线
│   ├── globeTexture.ts                             # 基于 world-atlas 的纯离线 4096×2048 地球贴图生成
│   ├── ipIntel.ts                                  # 浏览器端四级公开 IP 情报容灾查询、缓存与外部工具深链
│   ├── dataFeed.ts                                 # 44 城演示仿真流 / WSS 首帧鉴权 / SSE 与 geo_update 坐标更新
│   ├── threatDetector.ts                           # 前端威胁补充打标与全局态势等级评估
│   ├── types.ts                                    # 协议类型、/24·/48 子网键、黄金角散列、时区格式化与 tgm1_ 编解码
│   └── styles.css                                  # 深空黑曜石监控台样式、居中情报卡片与合成层优化
└── origin-collector/                               # 备选：零 npm 依赖 Node.js 20+/24+ 采集服务与配置模板
    ├── server.mjs
    ├── env.example
    ├── traffic-monitor.service.example
    └── nginx-traffic-monitor.conf.example
```

---

## `tgm-agent` 命令行工具用法

```bash
# 1. 查看版本与平台架构
tgm-agent version

# 2. 生成或查看当前服务器的 tgm1_ 一键接入密钥（可指定公网反代 WSS 地址）
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws

# 仅输出纯净 tgm1_ 字符串（便于自动化脚本集成）
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws --raw

# 3. 一键自动配置 Cloudflare 边缘联动（自动发现 Zone ID、开启访客经纬度头、校验 GraphQL 并写回 env）
sudo tgm-agent cf-setup --env /etc/traffic-globe-monitor/env --token <CF_API_TOKEN> --domain example.com

# 4. 前台或守护进程启动采集服务
sudo tgm-agent serve --env /etc/traffic-globe-monitor/env
```

> **Cloudflare API Token 权限建议**：  
> - 最小只读运行仅需 `Zone -> Analytics -> Read`（需配合 `--zone-id` 或 `CF_ZONE_ID`）；  
> - 若希望 `cf-setup` 全自动发现 Zone、自动读取 WAF 规则名并自动开启 `Add visitor location headers`，创建自定义 Token 时勾选：`Zone -> Zone -> Read`、`Zone -> Analytics -> Read`、`Zone -> Firewall Services -> Read`、`Zone -> Transform Rules -> Edit`（可选）。

---

## Nginx 零落盘 UDP Syslog 与 WSS 反向代理配置

`install.sh` 检测到本机装有 Nginx 时会自动注入 `/etc/nginx/conf.d/tgm-syslog-format.conf`（定义 `traffic_globe_json` 格式并通过 `nginx -t` 校验）。在你的站点 `server {}` 中加入两处配置即可同时上报接收字节（`$request_length`）与发送字节（`$bytes_sent`）：

```nginx
# 1. 若尚未定义（install.sh 默认已自动写入 /etc/nginx/conf.d/tgm-syslog-format.conf）
log_format traffic_globe_json escape=json
  '{"ts":$msec,"ip":"$remote_addr","bytes":$bytes_sent,"req_bytes":$request_length,'
  '"method":"$request_method","path":"$uri","status":$status,"ua":"$http_user_agent",'
  '"country":"$http_cf_ipcountry","city":"$http_cf_ipcity",'
  '"lat":"$http_cf_iplatitude","lon":"$http_cf_iplongitude"}';

server {
    listen 443 ssl http2;
    server_name monitor.example.com;

    # 2. 业务流量零落盘发送至本机 UDP 5514（不写磁盘、不阻塞工作进程）
    access_log syslog:server=127.0.0.1:5514,facility=local7,tag=traffic_globe,nohostname traffic_globe_json;

    # 3. 反向代理 WSS / SSE / Health（务必关闭此路径的 access_log 防止自循环）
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

重载 Nginx 并生成公网一键密钥：
```bash
sudo nginx -t && sudo systemctl reload nginx
sudo tgm-agent key --endpoint wss://monitor.example.com/traffic-monitor/ws
```

> **无域名服务器如何在 HTTPS 的 GitHub Pages 上直接查看？**  
> 浏览器禁止 HTTPS 页面直连明文公网 `ws://IP:端口`（Mixed Content），但 **W3C 标准明确豁免本地回环 `ws://127.0.0.1`**。无域名服务器只需在本地电脑建立 SSH 端口转发：  
> `ssh -N -L 18787:127.0.0.1:18787 root@<服务器IP>`  
> 随后直接把安装脚本输出的默认 `tgm1_...`（指向 `ws://127.0.0.1:18787/traffic-monitor/ws`）粘贴到 GitHub Pages 网页即可安全查看，云服务器无需放行任何新端口。

---

## 环境变量完整参数表

| 变量名 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `MONITOR_TOKEN` | **是** | 安装脚本自动生成 | 访问鉴权密钥（长度 `>= 16`，推荐 48 位随机十六进制） |
| `WS_ALLOW_QUERY_TOKEN` | 否 | `0` | 默认 `0`（拒绝 WebSocket URL `?token=` 传参，强制首帧消息或 `Bearer` 头鉴权） |
| `WS_AUTH_TIMEOUT_MS` | 否 | `5000` | WebSocket 建连后等待首帧鉴权消息的超时毫秒数（超时返回 `4001`） |
| `MAX_PENDING_AUTH` | 否 | `16` | 允许同时挂起等待首帧鉴权的最大未认证连接数（防连接耗尽） |
| `MAX_CLIENTS` | 否 | `12` | 最大已鉴权并发监控客户端数（WebSocket + SSE 合计） |
| `UDP_HOST` / `UDP_PORT` | 否 | `127.0.0.1` / `5514` | Nginx UDP Syslog 监听地址与端口 |
| `HTTP_HOST` / `HTTP_PORT` | 否 | `127.0.0.1` / `18787` | 内部 HTTP / WS / SSE 监听地址与端口 |
| `ROUTE_PREFIX` | 否 | `/traffic-monitor` | 接口路由前缀（对应 `{prefix}/ws`、`{prefix}/events`、`{prefix}/health`） |
| `PUBLIC_WS_URL` | 否 | 自动推导 | `tgm-agent key` 默认编码进 `tgm1_` 密钥的外部 WebSocket 地址 |
| `MAX_EVENTS_PER_SEC` | 否 | `35` | 每秒实时广播速率上限（高危威胁与 `>= 1 MB` 大包不受限优先放行；全量计入 24h 聚合） |
| `FLOOD_429_PER_MIN` | 否 | `15` | 单 IP 60 秒内触发 HTTP `429` 达到该阈值时升级为高危 `429` 洪峰告警 |
| `SERVER_IP` / `SERVER_LABEL` | 否 | 自动探测 / `服务器` | 3D 地球源站标牌显示的 IP 与名称 |
| `SERVER_CITY` / `SERVER_COUNTRY` | 否 | 自动探测 / `HK` | 源站所在城市与 ISO 国家/地区代码 |
| `SERVER_LAT` / `SERVER_LON` | 否 | 自动探测 | 源站经纬度坐标（所有弧线的汇聚/出发枢纽） |
| `CF_API_TOKEN` | 否 | 空 | Cloudflare API 令牌；配置后启用边缘 WAF / AI 爬虫 / 限流拦截同步与 24h 启动回溯 |
| `CF_ZONE_ID` | 否 | 自动发现 | 32 位 Cloudflare Zone ID（若令牌具备 `Zone:Read` 可留空由程序自动发现） |
| `CF_DOMAIN` | 否 | 空 | 账号下有多个域名时辅助自动匹配对应 Zone 的域名提示 |
| `CF_POLL_MS` | 否 | `20000` | Cloudflare GraphQL `firewallEventsAdaptive` 轮询间隔（毫秒，下限 `15000`） |
| `CF_INCLUDE_LINK_MAZE` | 否 | `0` | 设为 `1` 时包含 `link_maze_injected` 事件，默认过滤以免刷屏 |
| `CF_RULE_LABELS_JSON` | 否 | 自动同步规则名 | 可选自定义 `{"ruleId":"展示名"}` 覆盖映射（未配置时自动拉取 Cloudflare 规则描述） |

---

## 一键密钥 (`tgm1_`) 与实时通信协议规范

### 1. `tgm1_` 一键接入密钥格式

`tgm1_` 后接无填充 `Base64URL`（RFC 4648 §5，UTF-8 编码）的紧凑 JSON：

```json
{
  "v": 1,
  "m": "ws",
  "u": "wss://monitor.example.com/traffic-monitor/ws",
  "t": "<MONITOR_TOKEN>",
  "n": "服务器",
  "ip": "203.0.113.10"
}
```

### 2. WebSocket 首帧鉴权与服务端推送帧

1. **客户端首帧鉴权**：`ws.onopen` 后立即发送 `{"type":"auth","token":"<MONITOR_TOKEN>"}`。
2. **服务端响应**：
   - 鉴权成功：`{"type":"auth_ok"}`，紧接着推送 `server_info`、`snapshot_24h`、`server_metrics`，随后流式推送实时帧：
     - `traffic`：单条双向流量事件（包含 `direction: "inbound" | "outbound"`、`rxBytes`、`txBytes`、`threatLevel`、`source` 等字段）。
     - `geo_update`：高精度异步 GeoIP 命中后实时推送的坐标修正帧，前端按 `ip` / `prefix` 即时将活跃弧线与锚点迁至精确城市：
       ```json
       {"type":"geo_update","ip":"113.108.12.34","prefix":"113.108.12.0/24","lat":23.141,"lon":113.281,"baseLat":23.129,"baseLon":113.264,"city":"Guangzhou","country":"CN"}
       ```
     - `server_metrics`：每 2 秒推送一次 CPU / 负载 / 内存 / Swap / 磁盘读写 / 网卡收发带宽（无客户端在线时自动停止采集）。
   - 鉴权失败或 5 秒超时：`{"type":"auth_error","message":"invalid_token"}` + Close Code `4001`（前端收到 `4001` 自动停止无效重连并提示核对密钥）。

---

## 本地前端开发与源码编译

### 前端（Node.js >= 20）

```bash
git clone https://github.com/mingzun09/traffic-globe-monitor.git
cd traffic-globe-monitor
npm install
npm run dev      # 启动本地开发预览 (http://127.0.0.1:5173)
npm run build    # TypeScript 校验并构建静态站点至 dist/
```

### 服务端 Go 静态守护进程（Go >= 1.22）

```bash
cd agent-go
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o tgm-agent .
./tgm-agent version
```

---

## License

[MIT](./LICENSE)
