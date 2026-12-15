<div align="center">

# Traffic Globe Monitor

**3D 可旋轉地球伺服器即時流量監控 · 威脅態勢感知 · 公開 IP 情報透視 · 輕量化主機遙測**

[简体中文](./README.md) | **繁體中文** | [English](./README.en.md) | [日本語](./README.ja.md)

[![Live Demo](https://img.shields.io/badge/Live%20Console-GitHub%20Pages-0ea5e9?style=flat-square&logo=github)](https://mingzun09.github.io/traffic-globe-monitor/)
[![Agent](https://img.shields.io/badge/tgm--agent-Go%20stdlib%20%C2%B7%200%20deps%20%C2%B7%20~7.4%20MB-00ADD8?style=flat-square&logo=go&logoColor=white)](./agent-go)
[![Platforms](https://img.shields.io/badge/Platforms-Linux%20%7C%20macOS%20%7C%20Windows-334155?style=flat-square)](./public)
[![Frontend](https://img.shields.io/badge/Frontend-Three.js%20%C2%B7%20TypeScript%20%C2%B7%20Vite-3178C6?style=flat-square&logo=typescript&logoColor=white)](./src)
[![License](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](./LICENSE)

[線上預覽](https://mingzun09.github.io/traffic-globe-monitor/) · [一條指令部署](#一條指令跨平台部署linux--ubuntu--macos--windows) · [核心特性](#核心特性) · [系統架構](#系統架構) · [Nginx 接入](#nginx-零落盤-udp-syslog-與-wss-反向代理設定) · [環境變數](#環境變數完整參數表) · [通訊協定](#一鍵金鑰-tgm1_-與即時通訊協定規範)

</div>

> **線上即時監控主控台（GitHub Pages）**：https://mingzun09.github.io/traffic-globe-monitor/  
> 無需架設後端即可先體驗內建 44 城市全球模擬預覽，自動同步瀏覽器的**系統語言**（繁體中文 / 简体中文 / English / 日本語）與**作業系統 IANA 時區**。在你的伺服器執行下方**一條指令**即可安裝純 Go 常駐程式並產生 **`tgm1_...` 一鍵接入金鑰**，貼入網頁即可秒連真實線上流量。

---

## 一條指令跨平台部署（Linux / Ubuntu / macOS / Windows）

安裝腳本會自動偵測作業系統與 CPU 架構（`amd64` / `arm64`）、驗證二進位檔 `SHA-256` 完整性、探測伺服器公網 IP 與經緯度、註冊低權限沙箱常駐服務（`systemd` / `launchd` / Windows 排程工作），並在終端機直接輸出 **`tgm1_...` 一鍵接入金鑰**。

### 1. Linux（Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch）& macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. 含 HTTPS 網域 + Cloudflare 邊緣 WAF 一鍵自動設定（推薦正式環境使用）

傳入 `--domain` 與 `--cf-token` 後，`tgm-agent cf-setup` 會**自動探索 `CF_ZONE_ID`、自動透過 API 啟用 Cloudflare `Add visitor location headers` 訪客經緯度標頭、自動同步自訂 WAF / 速率限制規則名稱**，免去手動查詢 32 碼 Zone ID 與撰寫規則 JSON：

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- \
  --domain monitor.example.com \
  --cf-token <CF_API_TOKEN>
```

<details>
<summary>查看 <code>install.sh</code> 完整選用參數與一鍵解除安裝指令</summary>

| 參數 | 預設值 | 說明 |
|---|---|---|
| `--domain <網域>` | 空 | 設定反向代理公網網域，自動產生 `wss://<網域><前綴>/ws` 一鍵金鑰 |
| `--cf-token <金鑰>` | 空 | 傳入 Cloudflare API Token 並自動執行 `cf-setup` |
| `--cf-zone <ZoneID>` | 自動探索 | 明確指定 32 碼 Zone ID（當金鑰僅含 `Analytics:Read` 無 `Zone:Read` 時使用） |
| `--port <連接埠>` | `18787` | 本機 HTTP / WebSocket / SSE 監聽埠 |
| `--udp-port <連接埠>` | `5514` | 本機 Nginx UDP Syslog 接收埠 |
| `--prefix <路徑前綴>` | `/traffic-monitor` | 路由前綴（對應 `{prefix}/ws`、`{prefix}/events`、`{prefix}/health`） |
| `--bind <位址>` | `127.0.0.1` | 綁定監聽位址（預設僅本機回環，零公網連接埠暴露） |
| `--expose` | 關閉 | 快捷綁定 `0.0.0.0` 供內網或直連除錯 |
| `--label <名稱>` | `伺服器` | 3D 地球源站標牌顯示名稱 |
| `--uninstall` | — | 一鍵停止並移除服務與二進位檔（保留設定檔以防誤刪） |

解除安裝：
```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- --uninstall
```
</details>

### 3. Windows Server 2016–2025 / Windows 10 / 11（PowerShell）

```powershell
irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex
```

> 選用參數：`$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`  
> 一鍵解除安裝：`$env:TGM_UNINSTALL="1"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`

---

## 核心特性

### 1. 雙向流量 3D 地球與自訂 GLSL 彗尾流光引擎
- **雙向收發視覺化（`↓ 接收 / inbound` & `↑ 發送 / outbound`）**：採集端依據請求位元組 `rxBytes`（`$request_length`）與回應位元組 `txBytes`（`$bytes_sent`）區分入站與出站方向（高危威脅固定標示為入站方向），3D 弧線流光運動方向、色彩分級與側欄清單皆完整呈現雙向互動。
- **自訂 GLSL 彗尾流光 + 柔光羽化光暈**：以 `LatheGeometry` 搭配自訂著色器（`COMET_FRAGMENT_SHADER` + `HALO_FRAGMENT_SHADER`）及 GPU `InstancedMesh` 批次繪製（上限 `96` 條活弧、`200` 來源錨點、`210` 道彗尾），徹底淘汰粗糙圓球並大幅降低繪製呼叫。
- **高更新率零掉幀渲染管線**：本機透過 `world-atlas` + `topojson-client` 離線產生 4096×2048 地球貼圖（零外部地圖 CDN）；啟用 WebGL 不透明直通合成（`alpha: false, stencil: false`）、每幀 **0 堆積物件配置**，拖曳期間暫緩側欄重排；弧線粗細依鏡頭高度即時縮放；單次連線於 **60 秒內分 5 段透明度**（`100% → 78% → 52% → 26% → 10% → 0%`）平滑淡出，並支援獨立開關疊加 **24 小時彙整弧線**。

### 2. 高精度 IP 物理定位與防堆疊引擎
- **自動濾除國家預設中心點**：自動辨識並剔除 CDN / MaxMind GeoLite2 針對未細分 IP 回傳的國家預設回落點（例如將中國各地 IP 集中堆疊於上海 `31.22222, 121.45806`，及美/德/英/澳/印預設點）。
- **四級高精度非同步 GeoIP + 子網快取 + `geo_update` 即時重定位**：
  - Go 服務端依序透過 `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `get.geojs.io` 容錯查詢；
  - 將 IPv4 正規化為 `/24`、IPv6 正規化為 `/48` 寫入 **16,384 容量記憶體 LRU 快取**，命中率提升 10–30 倍；
  - 非同步查詢完成後立即向前端推送 **`geo_update`** 幀，即時把 3D 地球上飛行中的弧線與標記校正回真實城市位置。
- **黃金角餘弦校正微散列 & 44 城全球樞紐**：同城不同 IP 依精確 IP 雜湊在約 `3.5–16 km` 都會圈內做確定性微散列（同一 IP 永遠落在同座標，不同 IP 絕不重疊）；離線冷啟動依子網前綴分散至多都會節點，前端展示模式涵蓋 44 個真實營運商網段樞紐城市。

### 3. 點擊聚光燈鎖定 3D 弧線 + 公開 IP 情報透視卡片
- **點擊任意 IP 聚光燈追蹤**：點擊右側「威脅態勢 / 60s 高流量連續發包榜 / 即時流量」任一紀錄，3D 地球會平滑旋轉聚焦並**釘住該條聚光燈弧線**（壓暗背景弧線，即使超過 60 秒衰減週期仍維持高亮，直到手動關閉）。
- **底部置中公開 IP 情報卡片（`src/ipIntel.ts`）**：無遮擋底部置中懸浮卡片，由瀏覽器直連 `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `ipapi.co` 四級公開 API 容錯查詢（內建 10 分鐘 / 256 筆快取與 RFC 內網保留位址辨識），顯示國家/省市、經緯度、ASN、ISP/組織、時區與代理狀態，並附帶 **`ipinfo.io` / `BGP.HE` / `AbuseIPDB` / `VirusTotal` / `IP.SB`** 五個一鍵外鏈。

### 4. 超輕量零外部依賴 Go 靜態常駐程式 · 零落盤防儲存焦慮
- **100% Go 標準函式庫零供應鏈風險**：`agent-go/` 採純標準庫實作（`CGO_ENABLED=0`，`go.mod` **零第三方套件**），CI 自動建置 6 平台靜態二進位檔與 `SHA256SUMS`。
- **零資料庫、零磁碟寫入、嚴格有界記憶體**：24 小時分桶彙整、60 秒威脅滑窗（硬上限 `2,048` IP）與 GeoIP 子網快取（上限 `16,384`）皆駐留於有界記憶體中，**不寫入 SQLite 或磁碟日誌**，長期執行零硬碟空間成長。
- **線上實測輕量化與抗壓表現**：內建 `debug.SetMemoryLimit(28MiB)`，常態運行 `systemd MemoryCurrent` 僅 **`~7.4 MB`**（較 Node.js 降低 **`88.2%`**）；即使在 **7,000 萬級 HTTP Flood DDoS 攻擊**下仍穩定維持在 `~22 MB` 以內、CPU `< 1%`、零重啟；無人開啟監控頁時自動休眠 OS 硬體取樣（**`0% CPU`**）。

### 5. 安全首幀鑑權 & 四語系系統時區零閃爍同步
- **單金鑰秒連 (`tgm1_`) + WSS 首幀加密鑑權**：將連線資訊編碼為 `tgm1_<base64url>`，僅於瀏覽器記憶體解碼、絕不寫入網址；WebSocket 於 TLS 握手後透過首幀 `{"type":"auth","token":"..."}` 常數時間校驗，預設禁用 URL `?token=`（`WS_ALLOW_QUERY_TOKEN=0`），未通過鑑權前**零資料下發**，逾時 5 秒或金鑰錯誤即以 `4001` 關閉連線。
- **系統時區與四語系零閃爍同步**：預設 `自動 (跟隨瀏覽器)` 監聽 `navigator.languages` 與 `languagechange`，支援 **繁體中文 / 简体中文 / English / 日本語** 零閃爍切換；自動讀取作業系統 IANA 時區格式化頂欄時鐘與所有 IP 事件完整時間戳記（`YYYY-MM-DD HH:mm:ss`）。

---

## 系統架構

```mermaid
flowchart LR
  Visitors["全球用戶端 / 掃描器 / AI 爬蟲"] --> CF["Cloudflare 邊緣 (選用)<br/>訪客經緯度標頭 + WAF / 限流攔截"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["源站 Nginx<br/>零落盤 UDP Syslog 外送"]
  Nginx -->|"UDP 127.0.0.1:5514"| Agent["tgm-agent (純 Go 靜態二進位 ~7.4 MB)<br/>雙向 Rx/Tx · 威脅識別 · /24·/48 GeoIP 快取"]
  CF -.->|"自動探索 Zone/規則 + 20s GraphQL<br/>firewallEventsAdaptive"| Agent
  GeoAPI["多級高精度 GeoIP<br/>api.ip.sb · freeipapi · ipwho.is · geojs"] -.->|"非同步解析 + geo_update 即時校正"| Agent
  Telemetry["OS 核心遙測 (Linux /proc · Win32 · macOS)<br/>僅有人觀看時每 2s 取樣"] --> Agent
  Agent -->|"WSS 首幀鑑權 / SSE<br/>(tgm1_ 一鍵金鑰秒連)"| WebUI["3D Globe Monitor 主控台<br/>GLSL 彗尾流光 · 聚光燈弧線 · 四語系/時區"]
  WebUI -.->|"點擊 IP 按需直查"| IPIntel["公開 IP 情報透視<br/>ip.sb · freeipapi · ipwho.is · ipapi.co"]
```

---

## 目錄結構

```text
traffic-globe-monitor/
├── index.html                                      # 主控台頁面結構、底部 IP 情報卡與一鍵部署視窗
├── package.json                                    # 前端建置相依套件與腳本
├── vite.config.ts                                  # Vite 相對路徑靜態建置設定 (支援 GitHub Pages)
├── .gitattributes                                  # 跨平台換行符規範 (確保 install.sh 為純 LF)
├── README.md / README.zh-TW.md / README.en.md / README.ja.md
├── .github/workflows/
│   ├── deploy-pages.yml                            # GitHub Pages 前端與安裝腳本自動發佈流程
│   └── release-agent.yml                           # 六平台 Go 靜態二進位自動交叉編譯與發版流程
├── public/
│   ├── install.sh                                  # Linux / macOS 一條指令安裝與解除安裝腳本
│   └── install.ps1                                 # Windows PowerShell 一條指令安裝與解除安裝腳本
├── agent-go/                                       # 正式環境推薦：零外部依賴純 Go 靜態常駐程式 (~7.4 MB)
│   ├── go.mod                                      # 純標準庫模組 (0 第三方依賴)
│   ├── main.go                                     # CLI (serve / key / cf-setup / version)、UDP 接收與 geo_update 推送
│   ├── ws_sse.go                                   # RFC 6455 WSS 首幀鑑權、有界通道廣播、SSE 與 /health
│   ├── protocol.go                                 # 威脅分級、/24·/48 多級 GeoIP LRU、防堆疊散列、24h 彙整與 tgm1_ 編碼
│   ├── cloudflare.go                               # Cloudflare Zone/規則自動探索、地理標頭啟用與 GraphQL 輪詢
│   ├── metrics_linux.go                            # Linux 零 fork /proc 核心遙測取樣器
│   ├── metrics_windows.go                          # Windows kernel32.dll 原生記憶體/CPU 取樣器
│   └── metrics_darwin.go                           # macOS sysctl / vm_stat / netstat 輕量取樣器
├── src/
│   ├── main.ts                                     # 介面控制器、聚光燈弧線鎖定、IP 情報聯動與一鍵金鑰接入
│   ├── i18n.ts                                     # 零閃爍瀏覽器語系自動同步 + 簡/繁/英/日四語字典
│   ├── globeEngine.ts                              # InstancedMesh 零配置 3D 引擎、GLSL 彗尾流光與雙向弧線
│   ├── globeTexture.ts                             # 基於 world-atlas 的離線 4096×2048 地球貼圖產生器
│   ├── ipIntel.ts                                  # 瀏覽器端四級公開 IP 情報容錯查詢、快取與外部深查連結
│   ├── dataFeed.ts                                 # 44 城展示模擬流 / WSS 首幀鑑權 / SSE 與 geo_update 座標更新
│   ├── threatDetector.ts                           # 前端威脅補充標記與全域態勢分級
│   ├── types.ts                                    # 協定型別、/24·/48 子網鍵、黃金角散列、時區格式化與 tgm1_ 編解碼
│   └── styles.css                                  # 深空黑曜石主控台樣式、置中情報卡與合成層最佳化
└── origin-collector/                               # 備選：零 npm 依賴 Node.js 20+/24+ 採集服務與設定範本
    ├── server.mjs
    ├── env.example
    ├── traffic-monitor.service.example
    └── nginx-traffic-monitor.conf.example
```

---

## `tgm-agent` 命令列操作

```bash
# 1. 檢視版本與平台架構
tgm-agent version

# 2. 產生或檢視伺服器的 tgm1_ 一鍵接入金鑰
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws

# 僅輸出純淨 tgm1_ 字串（適合自動化腳本整合）
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws --raw

# 3. 一鍵自動設定 Cloudflare 邊緣整合（自動探索 Zone ID、開啟訪客經緯度標頭、驗證 GraphQL）
sudo tgm-agent cf-setup --env /etc/traffic-globe-monitor/env --token <CF_API_TOKEN> --domain example.com

# 4. 前景或常駐啟動採集服務
sudo tgm-agent serve --env /etc/traffic-globe-monitor/env
```

---

## Nginx 零落盤 UDP Syslog 與 WSS 反向代理設定

`install.sh` 偵測到本機裝有 Nginx 時會自動寫入 `/etc/nginx/conf.d/tgm-syslog-format.conf`。在站點 `server {}` 加入以下設定即可同時上報入站（`$request_length`）與出站（`$bytes_sent`）流量：

```nginx
log_format traffic_globe_json escape=json
  '{"ts":$msec,"ip":"$remote_addr","bytes":$bytes_sent,"req_bytes":$request_length,'
  '"method":"$request_method","path":"$uri","status":$status,"ua":"$http_user_agent",'
  '"country":"$http_cf_ipcountry","city":"$http_cf_ipcity",'
  '"lat":"$http_cf_iplatitude","lon":"$http_cf_iplongitude"}';

server {
    listen 443 ssl http2;
    server_name monitor.example.com;

    # 1. 零落盤將存取紀錄傳送至本機 UDP 5514
    access_log syslog:server=127.0.0.1:5514,facility=local7,tag=traffic_globe,nohostname traffic_globe_json;

    # 2. 反向代理 WSS / SSE / Health（務必關閉 access_log 避免自循環）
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

> **無網域伺服器如何透過 HTTPS GitHub Pages 檢視？**  
> 本機開啟 SSH 連接埠轉發：`ssh -N -L 18787:127.0.0.1:18787 root@<伺服器IP>`，隨後將預設 `tgm1_...`（指向 `ws://127.0.0.1:18787/traffic-monitor/ws`）貼入 GitHub Pages 即可安全連線，無需在雲端防火牆開啟任何新連接埠。

---

## 環境變數完整參數表

| 變數名稱 | 必填 | 預設值 | 說明 |
|---|---|---|---|
| `MONITOR_TOKEN` | **是** | 安裝腳本自動產生 | 鑑權密鑰（長度 `>= 16`，預設產生 48 碼隨機十六進位字串） |
| `WS_ALLOW_QUERY_TOKEN` | 否 | `0` | 預設 `0`（停用 WebSocket URL `?token=`，強制首幀訊息或 `Bearer` 標頭鑑權） |
| `WS_AUTH_TIMEOUT_MS` | 否 | `5000` | 首幀鑑權等待逾時毫秒數（逾時以 `4001` 關閉） |
| `MAX_PENDING_AUTH` / `MAX_CLIENTS` | 否 | `16` / `12` | 最大待鑑權連線數 / 最大已驗證並發用戶端數（WS + SSE） |
| `UDP_HOST` / `UDP_PORT` | 否 | `127.0.0.1` / `5514` | Nginx UDP Syslog 監聽位址與連接埠 |
| `HTTP_HOST` / `HTTP_PORT` | 否 | `127.0.0.1` / `18787` | 內部 HTTP / WS / SSE 監聽位址與連接埠 |
| `ROUTE_PREFIX` | 否 | `/traffic-monitor` | 路由前綴（`{prefix}/ws`、`{prefix}/events`、`{prefix}/health`） |
| `PUBLIC_WS_URL` | 否 | 自動推導 | `tgm-agent key` 預設編碼進 `tgm1_` 的外部 WebSocket 位址 |
| `MAX_EVENTS_PER_SEC` | 否 | `35` | 每秒即時廣播速率上限（高危威脅與 `>= 1 MB` 大包優先放行） |
| `FLOOD_429_PER_MIN` | 否 | `15` | 單 IP 60 秒內觸發 HTTP `429` 達此門檻升級為高危洪峰告警 |
| `SERVER_IP` / `SERVER_LABEL` | 否 | 自動探測 / `伺服器` | 3D 地球源站標牌 IP 與顯示名稱 |
| `SERVER_CITY` / `SERVER_COUNTRY` | 否 | 自動探測 / `HK` | 源站城市與 ISO 國家/地區代碼 |
| `SERVER_LAT` / `SERVER_LON` | 否 | 自動探測 | 源站經緯度座標 |
| `CF_API_TOKEN` / `CF_ZONE_ID` | 否 | 空 / 自動探索 | Cloudflare API Token 與 Zone ID（具備 `Zone:Read` 時可自動探索） |
| `CF_DOMAIN` | 否 | 空 | 多網域帳號下輔助比對 Zone 的網域提示 |
| `CF_POLL_MS` | 否 | `20000` | Cloudflare GraphQL 輪詢間隔（毫秒，下限 `15000`） |
| `CF_INCLUDE_LINK_MAZE` | 否 | `0` | 設為 `1` 時包含 `link_maze_injected` 事件，預設過濾 |
| `CF_RULE_LABELS_JSON` | 否 | 自動同步規則名 | 選用自訂 `{"ruleId":"顯示名稱"}` 覆寫對應表 |

---

## 一鍵金鑰 (`tgm1_`) 與即時通訊協定規範

1. **首幀鑑權**：連線後立即送出 `{"type":"auth","token":"<MONITOR_TOKEN>"}`；成功回傳 `{"type":"auth_ok"}`，失敗或 5 秒逾時回傳 `{"type":"auth_error","message":"invalid_token"}` 並以 Close Code `4001` 中斷。
2. **即時推送幀**：
   - `server_info`、`snapshot_24h`、`server_metrics`（每 2 秒，0 觀眾時自動暫停）；
   - `traffic`：包含 `direction`（`"inbound"` / `"outbound"`）、`rxBytes`、`txBytes`、`threatLevel`、`source` 等欄位；
   - `geo_update`：非同步高精度 GeoIP 解析完成後推送的即時座標校正幀：
     ```json
     {"type":"geo_update","ip":"113.108.12.34","prefix":"113.108.12.0/24","lat":23.141,"lon":113.281,"baseLat":23.129,"baseLon":113.264,"city":"Guangzhou","country":"CN"}
     ```

---

## 本機開發與原始碼編譯

```bash
# 前端（Node.js >= 20）
git clone https://github.com/mingzun09/traffic-globe-monitor.git
cd traffic-globe-monitor
npm install
npm run dev      # 啟動本機預覽 (http://127.0.0.1:5173)
npm run build    # TypeScript 檢查並建置靜態檔至 dist/

# 純 Go 靜態常駐程式（Go >= 1.22）
cd agent-go
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o tgm-agent .
./tgm-agent version
```

---

## License

[MIT](./LICENSE)
