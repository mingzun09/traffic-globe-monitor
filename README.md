# Traffic Globe Monitor

**简体中文** | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | [日本語](./README.ja.md)

> **在线实时监控控制台（GitHub Pages）**：https://mingzun09.github.io/traffic-globe-monitor/  
> 打开后自动读取你浏览器的**系统语言**（简中 / 繁中 / English / 日本語）与**操作系统 IANA 时区**，同步界面语言、实时时钟、事件时间戳及就近区域演示源站视角。在你的服务器上运行下方**一条命令**即可完成部署并生成 **`tgm1_...` 一键接入密钥**，粘贴到网页即可秒连真实流量。

基于 **Three.js + TypeScript + Vite** 与 **零外部依赖纯 Go 静态守护进程 (`tgm-agent v2.0`, 实测常驻内存仅 `~7.4 MB`)** 构建的 3D 可旋转地球服务器实时流量监控、威胁态势感知与轻量化硬件遥测控制台。

---

## 一条命令跨平台部署（Linux / Ubuntu / macOS / Windows）

安装脚本自动识别操作系统与 CPU 架构（`amd64` / `arm64`）、校验二进制 `SHA-256` 完整性、探测服务器公网 IP 与地理经纬度、注册低权限系统沙箱守护进程（`systemd` / `launchd` / Windows 计划任务），并在终端直接输出 **`tgm1_...` 一键接入密钥**。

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

> 可选参数（在运行前设置环境变量）：`$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm ... | iex`；卸载：`$env:TGM_UNINSTALL="1"; irm ... | iex`。

---

## 核心特性

- **系统时区与四语言全自动同步**：
  - 默认 `自动 (跟随浏览器)` 模式自动解析 `navigator.languages` 并监听 `languagechange`，支持 **简体中文 (`zh-CN`) / 繁體中文 (`zh-TW`) / English (`en`) / 日本語 (`ja`)** 实时无刷新切换，全组件做弹性防溢出处理。
  - 自动识别浏览器操作系统 IANA 时区（如 `Asia/Shanghai`、`Asia/Tokyo`、`America/New_York`、`Europe/Frankfurt`），统一换算顶栏时钟与每条 IP 事件的本地发生时间（`YYYY-MM-DD HH:mm:ss`），并在演示预览模式下自动将 3D 地球定位到用户所在时区的就近演示节点。
- **单密钥秒连 (`tgm1_`) + WSS 首帧加密鉴权**：
  - 将接入模式、端点地址、鉴权 Token 与节点信息编码为单串 `tgm1_<base64url>` 密钥，仅在浏览器本地内存解码，绝不拼入页面 URL。
  - WebSocket 采用 TLS 握手后首帧 `{"type":"auth","token":"..."}` 恒定时间（Constant-Time）校验，默认禁用 URL `?token=`（`WS_ALLOW_QUERY_TOKEN=0`），未鉴权前**零数据下发**，超时（`5s`）或错误立即以 `4001` 关闭连接，彻底杜绝 Token 泄漏到浏览器历史、CDN 或 Nginx 访问日志。
- **高帧率零卡顿 3D 地球引擎**：
  - 使用 `world-atlas` + `topojson-client` 在浏览器本地生成 4096×2048 离线地球贴图，零外部地图 CDN 依赖。
  - 开启 WebGL 不透明直通合成（`alpha: false, stencil: false`），渲染循环预分配全部临时向量实现**每帧 0 堆对象分配（零 GC 掉帧）**，移除高频 `pointermove` 布局读取，并在拖拽旋转期间分帧实例化新弧线及暂缓侧栏重排，在 120Hz/165Hz 高刷屏上依然丝滑顺畅。
  - 自定义 `ShaderMaterial` 顶点着色器按镜头距离实时缩放弧线管径与节点尺寸（放大查看密集海岸线时不遮挡视野）；单次请求弧线按 **60 秒 5 段透明度**（`100% → 78% → 52% → 26% → 10% → 0%`）平滑衰减销毁，并支持独立叠加 **24 小时聚合流量弧线**。
- **实时威胁态势 + 60s 高频/大流量源 IP 榜**：
  - 自动识别敏感路径扫描（`/.env`、`wp-login.php`、`/.git`、`nuclei` 等）、AI 爬虫、单 IP `429` 洪峰与 `403/444` 拦截；右侧提供独立的 60 秒滑动高频/大流量源 IP 榜单，点击任意条目即可将 3D 地球平滑聚焦至该来源 IP 物理位置。
- **超轻量零外部依赖 Go 静态守护进程 (`agent-go/`)**：
  - `100%` Go 标准库编写（`CGO_ENABLED=0`，`go.mod` **零第三方依赖**，零供应链投毒风险），内置 `SetMemoryLimit(28MiB)`，线上实测 `systemd MemoryCurrent` 仅 **`~7.4 MB`**（相比 Node.js 降低 **`88.2%`**）。
  - Linux 直接读取 `/proc/*`、Windows 直接调用 `kernel32.dll` Win32 内核 API、macOS 读取 `sysctl/vm_stat`（零进程 fork 或按需低频读取）；**无客户端打开监控网页时自动休眠硬件采样（0% CPU 开销）**；纯内存滚动聚合、**零数据库/零磁盘写入**。

---

## 系统架构

```mermaid
flowchart LR
  Visitors["全球客户端 / 扫描器 / AI 爬虫"] --> CF["Cloudflare 边缘 (可选)<br/>访客经纬度头 + WAF/限流拦截"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["源站 Nginx<br/>零落盘 UDP Syslog 外发"]
  Nginx -->|"UDP 127.0.0.1:5514"| Agent["tgm-agent (纯 Go 静态二进制 ~7.4MB)<br/>或 origin-collector/server.mjs"]
  CF -.->|"自动发现 Zone/规则 + 20s GraphQL<br/>firewallEventsAdaptive"| Agent
  Telemetry["OS 内核遥测 (Linux /proc · Win32 · macOS)<br/>仅有人观看时每 2s 采样"] --> Agent
  Agent -->|"WSS 首帧加密鉴权 / SSE<br/>(tgm1_ 一键密钥秒连)"| WebUI["3D Globe Monitor 控制台<br/>四语言 · 系统时区同步 · Three.js"]
```

---

## 目录结构

```text
traffic-globe-monitor/
├── index.html                                      # 监控台页面骨架与一键密钥/一键部署弹窗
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
├── agent-go/                                       # 生产推荐：零外部依赖纯 Go 静态守护进程 (~7.4 MB RSS)
│   ├── go.mod                                      # 纯标准库模块定义 (0 第三方依赖)
│   ├── main.go                                     # CLI 入口 (serve / key / cf-setup / version) 与 UDP 接收器
│   ├── ws_sse.go                                   # RFC 6455 WSS 首帧鉴权、有界通道广播、SSE 与 /health
│   ├── protocol.go                                 # 威胁识别、HTTPS GeoIP 缓存、24h 分桶聚合与 tgm1_ 密钥编码
│   ├── cloudflare.go                               # Cloudflare Zone/规则自动发现、地理头开启与 GraphQL 轮询
│   ├── metrics_linux.go                            # Linux 零 fork /proc 内核指标采样器
│   ├── metrics_windows.go                          # Windows kernel32.dll 原生内存/CPU 采样器
│   └── metrics_darwin.go                           # macOS sysctl / vm_stat / netstat 轻量采样器
├── src/
│   ├── main.ts                                     # 界面控制器、拖拽帧率协同、一键密钥连接与事件绑定
│   ├── i18n.ts                                     # 自动跟随浏览器语言 + 简/繁/英/日四语字典
│   ├── globeEngine.ts                              # 零分配 3D 地球渲染循环、直通合成与 GPU 缩放自适应弧线
│   ├── globeTexture.ts                             # 基于 world-atlas 的纯离线 4096×2048 地球贴图生成
│   ├── dataFeed.ts                                 # 本地仿真流 / WSS 首帧鉴权 / SSE 接入与指数退避重连
│   ├── threatDetector.ts                           # 前端实时威胁补充打标与全局态势评级
│   ├── types.ts                                    # 协议类型、IANA 系统时区格式化、区域预览匹配与 tgm1_ 编解码
│   └── styles.css                                  # 克制深空黑曜石监控台样式与合成层优化
└── origin-collector/                               # 备选：零 npm 依赖 Node.js 20+/24+ 采集服务与配置模板
    ├── server.mjs
    ├── env.example
    ├── traffic-monitor.service.example
    └── nginx-traffic-monitor.conf.example
```

---

## `tgm-agent` 命令行工具用法

安装完成后，服务器上可直接使用 `tgm-agent` 命令管理配置与密钥：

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
> - 若希望 `cf-setup` 全自动发现 Zone、自动读取 WAF 规则名并自动开启 `Add visitor location headers`，创建自定义 Token 时勾选：`Zone -> Zone -> Read`、`Zone -> Analytics -> Read`、`Zone -> Firewall Services -> Read`（或 WAF Read）、`Zone -> Transform Rules -> Edit`（可选）。

---

## Nginx 零落盘 UDP Syslog 与 WSS 反向代理配置

`install.sh` 检测到本机装有 Nginx 时会自动注入 `/etc/nginx/conf.d/tgm-syslog-format.conf`（定义 `traffic_globe_json` 格式并通过 `nginx -t` 校验）。你只需在业务站点的 `server {}` 中加入两处配置：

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
> 现代浏览器禁止 HTTPS 页面直连明文公网 `ws://IP:端口`（Mixed Content 限制），但 **W3C 标准明确豁免本地回环 `ws://127.0.0.1`**。若服务器暂无域名，只需在本地电脑开启一条 SSH 隧道：  
> `ssh -N -L 18787:127.0.0.1:18787 root@<服务器IP>`  
> 随后直接把安装脚本输出的默认 `tgm1_...`（指向 `ws://127.0.0.1:18787/traffic-monitor/ws`）粘贴到 GitHub Pages 网页即可安全查看，且服务器无需在云防火墙开放任何新端口！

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
| `SERVER_LAT` / `SERVER_LON` | 否 | 自动探测 | 源站经纬度坐标（所有入站弧线的汇聚终点） |
| `CF_API_TOKEN` | 否 | 空 | Cloudflare API 令牌；配置后启用边缘 WAF / AI 爬虫 / 限流拦截事件同步与 24h 启动回溯 |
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
   - 成功：`{"type":"auth_ok"}`，紧接着推送 `server_info`、`snapshot_24h`、`server_metrics`，随后实时流式推送 `traffic` 与每 2 秒 `server_metrics`。
   - 失败或 5 秒超时：`{"type":"auth_error","message":"invalid_token"}` + WebSocket Close Code `4001`（前端收到 `4001` 自动停止无效重连并提示核对密钥）。

---

## 本地前端开发与源码编译

### 前端（Node.js >= 20）

```bash
git clone https://github.com/mingzun09/traffic-globe-monitor.git
cd traffic-globe-monitor
npm install
npm run dev      # 启动本地开发预览
npm run build    # 生成静态站点至 dist/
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
