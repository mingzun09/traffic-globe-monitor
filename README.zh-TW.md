# Traffic Globe Monitor

[简体中文](./README.md) | **繁體中文** | [English](./README.en.md) | [日本語](./README.ja.md)

> **線上即時監控主控台（GitHub Pages）**：https://mingzun09.github.io/traffic-globe-monitor/  
> 開啟後自動讀取瀏覽器的**系統語言**（繁體中文 / 简体中文 / English / 日本語）與**作業系統 IANA 時區**，同步介面語系、頂欄時鐘、事件時間戳記與就近區域展示源站視角。在你的伺服器執行下方**一條指令**即可完成部署並產生 **`tgm1_...` 一鍵接入金鑰**，貼入網頁即可秒連真實流量。

基於 **Three.js + TypeScript + Vite** 與 **零外部依賴純 Go 靜態常駐程式 (`tgm-agent v2.0`, 實測常駐記憶體僅 `~7.4 MB`)** 打造的 3D 可旋轉地球伺服器即時流量監控、威脅態勢感知與輕量化硬體遙測主控台。

---

## 一條指令跨平台部署（Linux / Ubuntu / macOS / Windows）

安裝腳本會自動偵測系統與 CPU 架構（`amd64` / `arm64`）、驗證二進位檔 `SHA-256` 雜湊、探測伺服器公網 IP 與地理經緯度、註冊低權限系統沙箱常駐服務（`systemd` / `launchd` / Windows 排程工作），並在終端機直接輸出 **`tgm1_...` 一鍵接入金鑰**。

### 1. Linux（Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch）& macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. 含 HTTPS 網域 + Cloudflare 邊緣 WAF 一鍵自動設定（推薦正式環境使用）

傳入 `--domain` 與 `--cf-token` 後，`tgm-agent cf-setup` 會**自動探索 `CF_ZONE_ID`、自動透過 API 啟用 Cloudflare `Add visitor location headers` 訪客經緯度標頭、自動同步自訂 WAF / 速率限制規則名稱**，免去手動查詢 32 碼 Zone ID 與規則對應 JSON：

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

> 選用參數：`$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm ... | iex`；解除安裝：`$env:TGM_UNINSTALL="1"; irm ... | iex`。

---

## 核心特性

- **系統時區與四語系全自動同步**：
  - 預設 `自動 (跟隨瀏覽器)` 模式自動解析 `navigator.languages` 並監聽 `languagechange`，支援 **繁體中文 (`zh-TW`) / 简体中文 (`zh-CN`) / English (`en`) / 日本語 (`ja`)** 即時無重新整理切換與防溢位彈性排版。
  - 自動識別瀏覽器作業系統 IANA 時區（如 `Asia/Taipei`、`Asia/Tokyo`、`Asia/Shanghai`、`America/New_York`），統一換算頂欄即時時鐘與每筆 IP 事件時間（`YYYY-MM-DD HH:mm:ss`），並於模擬預覽模式下自動將 3D 地球定位至使用者所在時區的就近展示節點。
- **單金鑰秒連 (`tgm1_`) + WSS 首幀加密鑑權**：
  - 將運作模式、連線端點、Token 與源站資訊編碼為單串 `tgm1_<base64url>` 金鑰，僅於瀏覽器本機記憶體解碼，絕不寫入網頁 URL。
  - WebSocket 於 TLS 握手後透過首幀 `{"type":"auth","token":"..."}` 進行常數時間校驗，預設停用 URL `?token=`（`WS_ALLOW_QUERY_TOKEN=0`），未通過鑑權前**零資料下發**，逾時（`5s`）或錯誤立即以 `4001` 關閉連線。
- **高更新率零掉幀 3D 地球引擎**：
  - 本機離線產生 4096×2048 地球貼圖；啟用 WebGL 不透明直通合成（`alpha: false, stencil: false`）、每幀 **0 堆積物件配置（零 GC 卡頓）**、快取視窗幾何（消除拖曳時 `getBoundingClientRect()` 強制重排），並於拖曳期間分幀建立新弧線及暫緩側欄重繪，在 120Hz/165Hz 高更新率螢幕上依然極致滑順。
  - 自訂 GPU `ShaderMaterial` 依鏡頭高度即時縮放弧線粗細，放大檢視密集海岸線時不遮擋視野；單次連線於 **60 秒內分 5 段透明度**平滑淡出，並支援獨立疊加 **24 小時歷史聚合弧線**。
- **超輕量零外部依賴 Go 靜態常駐程式 (`agent-go/`)**：
  - `100%` Go 標準函式庫實作（`CGO_ENABLED=0`，`go.mod` **零第三方套件**），內建 `SetMemoryLimit(28MiB)`，正式環境 `systemd MemoryCurrent` 僅 **`~7.4 MB`**（較 Node.js 降低 **`88.2%`**）；無客戶端觀看時自動休眠硬體取樣（**0% CPU 耗用**），純記憶體滑動聚合、**零資料庫/零磁碟寫入**。

---

## `tgm-agent` 命令列操作

```bash
# 查看版本與平台架構
tgm-agent version

# 產生或檢視伺服器的 tgm1_ 一鍵接入金鑰
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws

# 一鍵自動設定 Cloudflare 邊緣整合（自動探索 Zone ID、開啟訪客地理標頭、驗證 GraphQL）
sudo tgm-agent cf-setup --env /etc/traffic-globe-monitor/env --token <CF_API_TOKEN> --domain example.com
```

---

## Nginx 零落盤 UDP Syslog 與 WSS 反向代理範例

```nginx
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

---

## 環境變數參考表

| 變數名稱 | 必填 | 預設值 | 說明 |
|---|---|---|---|
| `MONITOR_TOKEN` | **是** | 安裝腳本自動產生 | 鑑權密鑰（長度 `>= 16`，預設產生 48 碼十六進位隨機字串） |
| `WS_ALLOW_QUERY_TOKEN` | 否 | `0` | 預設 `0`（停用 WebSocket URL `?token=`，強制首幀訊息或 `Bearer` 標頭鑑權） |
| `WS_AUTH_TIMEOUT_MS` | 否 | `5000` | 首幀鑑權等待逾時毫秒數（逾時回傳 `4001`） |
| `MAX_CLIENTS` / `MAX_PENDING_AUTH` | 否 | `12` / `16` | 最大已驗證客戶端連線數 / 最大待鑑權連線數上限 |
| `UDP_HOST` / `UDP_PORT` | 否 | `127.0.0.1` / `5514` | Nginx UDP Syslog 監聽位址與連接埠 |
| `HTTP_HOST` / `HTTP_PORT` | 否 | `127.0.0.1` / `18787` | 內部 HTTP / WS / SSE 監聽位址與連接埠 |
| `ROUTE_PREFIX` | 否 | `/traffic-monitor` | 路由前綴（`{prefix}/ws`、`{prefix}/events`、`{prefix}/health`） |
| `SERVER_IP` / `SERVER_LABEL` | 否 | 自動探測 / `伺服器` | 3D 地球源站標牌 IP 與顯示名稱 |
| `SERVER_CITY` / `SERVER_COUNTRY` | 否 | 自動探測 / `HK` | 源站城市與 ISO 國家/地區代碼 |
| `SERVER_LAT` / `SERVER_LON` | 否 | 自動探測 | 源站經緯度座標 |
| `CF_API_TOKEN` / `CF_ZONE_ID` | 否 | 空 / 自動探索 | Cloudflare API Token 與 Zone ID（具備 `Zone:Read` 時可自動探索 Zone ID） |
| `CF_POLL_MS` | 否 | `20000` | Cloudflare GraphQL 輪詢間隔（毫秒，下限 `15000`） |
| `CF_RULE_LABELS_JSON` | 否 | 自動同步規則名 | 選用自訂 `{"ruleId":"顯示名稱"}` 覆寫對應表 |

---

## License

[MIT](./LICENSE)
