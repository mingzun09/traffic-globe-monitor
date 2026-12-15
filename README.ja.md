<div align="center">

# Traffic Globe Monitor

**3D 回転地球儀サーバー通信監視 · リアルタイム脅威検知 · 公開 IP インテリジェンス · 超軽量ハードウェア計測**

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | **日本語**

[![Live Demo](https://img.shields.io/badge/Live%20Console-GitHub%20Pages-0ea5e9?style=flat-square&logo=github)](https://mingzun09.github.io/traffic-globe-monitor/)
[![Agent](https://img.shields.io/badge/tgm--agent-Go%20stdlib%20%C2%B7%200%20deps%20%C2%B7%20~7.4%20MB-00ADD8?style=flat-square&logo=go&logoColor=white)](./agent-go)
[![Platforms](https://img.shields.io/badge/Platforms-Linux%20%7C%20macOS%20%7C%20Windows-334155?style=flat-square)](./public)
[![Frontend](https://img.shields.io/badge/Frontend-Three.js%20%C2%B7%20TypeScript%20%C2%B7%20Vite-3178C6?style=flat-square&logo=typescript&logoColor=white)](./src)
[![License](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](./LICENSE)

[ライブデモ](https://mingzun09.github.io/traffic-globe-monitor/) · [1行コマンド導入](#1行コマンド導入linux--ubuntu--macos--windows-対応) · [主な特徴](#主な特徴) · [システム構成](#システム構成) · [Nginx 設定](#nginx-ゼロディスク-udp-syslog--wss-リバースプロキシ設定) · [環境変数](#環境変数リファレンス) · [通信プロトコル](#ワンキー-tgm1_-形式とリアルタイム通信プロトコル)

</div>

> **オンライン・リアルタイム監視コンソール（GitHub Pages）**：https://mingzun09.github.io/traffic-globe-monitor/  
> バックエンド導入なしでも44都市のグローバルシミュレーションを即座に体験でき、ブラウザの**システム言語**（日本語 / English / 简体中文 / 繁體中文）と **OS の IANA タイムゾーン**を自動同期します。監視対象のサーバーで下記の**1行コマンド**を実行し、生成された **`tgm1_...` ワンキー接続文字列**を貼り付けるだけで実トラフィックを即座に可視化できます。

---

## 1行コマンド導入（Linux / Ubuntu / macOS / Windows 対応）

インストーラが OS と CPU アーキテクチャ（`amd64` / `arm64`）を自動判別し、バイナリの `SHA-256` 検証、グローバル IP・緯度経度の自動取得、最小権限サンドボックス常駐サービス（`systemd` / `launchd` / Windows タスクスケジューラ）の登録を行い、ターミナルに **`tgm1_...` ワンキー接続文字列**を出力します。

### 1. Linux（Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch）& macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. HTTPS ドメイン + Cloudflare エッジ WAF 自動連携（本番環境推奨）

`--domain` と `--cf-token` を指定するだけで、`tgm-agent cf-setup` が **`CF_ZONE_ID` の自動検出、Cloudflare `Add visitor location headers` の API 自動有効化、カスタム WAF / レート制限ルール名の自動同期**を一括完了します：

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- \
  --domain monitor.example.com \
  --cf-token <CF_API_TOKEN>
```

<details>
<summary><code>install.sh</code> の全オプションとアンインストール手順を表示</summary>

| オプション | デフォルト | 説明 |
|---|---|---|
| `--domain <FQDN>` | 空 | リバースプロキシの公開ドメイン（`wss://<FQDN><prefix>/ws` を `tgm1_` キーにエンコード） |
| `--cf-token <Token>` | 空 | Cloudflare API トークンを指定し `cf-setup` を自動実行 |
| `--cf-zone <ZoneID>` | 自動検出 | 32文字の Zone ID を明示指定（トークンに `Zone:Read` がない場合のみ使用） |
| `--port <Port>` | `18787` | ローカル HTTP / WebSocket / SSE 待受ポート |
| `--udp-port <Port>` | `5514` | ローカル Nginx UDP Syslog 待受ポート |
| `--prefix <Path>` | `/traffic-monitor` | ルートプレフィックス（`{prefix}/ws`, `{prefix}/events`, `{prefix}/health`） |
| `--bind <IP>` | `127.0.0.1` | バインドアドレス（既定でループバックのみ、外部ポート露出ゼロ） |
| `--expose` | オフ | `0.0.0.0` にバインド（LAN 内確認用） |
| `--label <Name>` | `サーバー` | 3D 地球儀上のオリジンマーカー表示名 |
| `--uninstall` | — | サービスとバイナリを安全に停止・削除（設定ファイルは保持） |

アンインストール：
```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- --uninstall
```
</details>

### 3. Windows Server 2016–2025 / Windows 10 / 11（PowerShell）

```powershell
irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex
```

> オプション指定例：`$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`  
> アンインストール：`$env:TGM_UNINSTALL="1"; irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex`

---

## 主な特徴

### 1. 双方向トラフィック 3D 地球儀 & カスタム GLSL 彗星ストリークエンジン
- **送受信の双方向可視化（`↓ 受信 / inbound` & `↑ 送信 / outbound`）**：リクエスト長 `rxBytes`（`$request_length`）とレスポンス長 `txBytes`（`$bytes_sent`）から受信・送信方向を判定（高危険度の脅威は常に受信として強調）、3D 流光の移動方向・色分け・サイドバー表示を統一的に可視化します。
- **カスタム GLSL 彗星ストリーク + フェザーハロー**：粗い白球を廃止し、`LatheGeometry` と専用シェーダー（`COMET_FRAGMENT_SHADER` + `HALO_FRAGMENT_SHADER`）を GPU `InstancedMesh`（最大 `96` 活アーク・`200` マーカー・`210` 彗星ストリーク）で一括描画。Draw Call を大幅に削減しました。
- **高リフレッシュレート対応のゼロカクつき描画**：`world-atlas` からオフラインで 4096×2048 地球テクスチャを生成（外部地図 CDN 不要）；WebGL 不透明ダイレクトコンポジション（`alpha: false, stencil: false`）、**毎フレーム 0 ヒープ確保**、ドラッグ中の DOM 更新保留により 120Hz/165Hz 環境でも滑らか。ズーム倍率に応じた GPU アーク太さ補正、**60秒・5段階の透過フェード**（`100% → 78% → 52% → 26% → 10% → 0%`）、および独立した **24時間集約アーク表示スイッチ**を備えます。

### 2. 高精度 IP 物理測位 & 座標スタック防止エンジン
- **国代表デフォルト座標の自動除外**：Cloudflare / MaxMind GeoLite2 が未細分 IP に返す国代表のフォールバック座標（中国 `31.22222, 121.45806` や米・独・英・豪・印の既定中心点）を自動検知して除外し、複数地域の IP が1点に集中する問題を解消しました。
- **4段フォールバック高精度非同期 GeoIP + サブネットキャッシュ + `geo_update` リアルタイム再配置**：
  - Go エージェントが `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `get.geojs.io` の順でフェイルオーバー解決；
  - IPv4 を `/24`、IPv6 を `/48` に正規化して **16,384 エントリのメモリ LRU キャッシュ**へ格納（ヒット率を 10〜30 倍向上）；
  - 非同期解決が完了した瞬間に **`geo_update`** フレームを配信し、3D 地球上で表示中のアークとマーカーを正確な都市座標へリアルタイム移動します。
- **黄金角余弦補正マイクロ分散 & 44 都市ハブ**：同一都市内の異なる IP をハッシュに基づき約 `3.5〜16 km` 圏内へ決定的に分散（同一 IP は常に同位置に固定され、他 IP と重複しない）。オフライン初期表示やデモモードでも 44 の実 ISP ハブ都市へ自然に分布します。

### 3. クリック・スポットライト固定アーク + 公開 IP インテリジェンスカード
- **任意 IP のスポットライト固定**：右側の「脅威一覧 / 60秒高頻度ソース IP / ライブ通信」から項目をクリックすると、地球儀が滑らかに回転してフォーカスし、**対象アークをスポットライト固定**（背景アークを暗転し、60秒経過後も閉じるまで強調表示を維持）。
- **下部中央の公開 IP 詳細カード（`src/ipIntel.ts`）**：サイドバーと重ならない下部中央フローティングパネルに、ブラウザから直接 `api.ip.sb` → `free.freeipapi.com` → `ipwho.is` → `ipapi.co` へ4段フェイルオーバー照会（10分 / 256件キャッシュ・RFC プライベート IP 判定内蔵）。国/都市・座標・ASN・ISP/組織・タイムゾーン・プロキシ判定に加え、**`ipinfo.io` / `BGP.HE` / `AbuseIPDB` / `VirusTotal` / `IP.SB`** へのワンクリック外部リンクを提供します。

### 4. 超軽量・外部依存ゼロの Go 静的デーモン & ゼロディスク設計
- **100% Go 標準ライブラリ（`CGO_ENABLED=0`）**：`go.mod` のサードパーティ依存ゼロでサプライチェーンリスクを排除。CI が6プラットフォーム向け静的バイナリと `SHA256SUMS` を自動リリースします。
- **データベース不要・ディスク書き込みゼロ・有界メモリ**：24時間集計バケット、60秒脅威ウィンドウ（上限 `2,048` IP）、`/24`・`/48` GeoIP キャッシュはすべて有界メモリのみで動作し、小容量 VPS でもストレージ肥大化の心配がありません。
- **実運用での軽量・高耐久実績**：`debug.SetMemoryLimit(28MiB)` により通常稼働時の `systemd MemoryCurrent` は **`~7.4 MB`**（Node.js 比 **`88.2%` 削減**）。**7,000万リクエスト規模の L7 HTTP Flood DDoS** 発生時でも約 `~22 MB`・CPU `< 1%`・再起動ゼロで安定稼働を確認済み。閲覧者 0 人の間は OS ハードウェア計測を自動休止（**`0% CPU`**）します。

### 5. 初回フレーム暗号化認証 & チラつきゼロの4言語・システム時刻同期
- **ワンキー接続 (`tgm1_`) + WSS 初回フレーム認証**：`tgm1_<base64url>` はブラウザのメモリ内のみで復号され URL に一切出力しません。TLS 確立後の初回フレーム `{"type":"auth","token":"..."}` を定数時間で検証し、URL `?token=` は既定で拒否（`WS_ALLOW_QUERY_TOKEN=0`）、未認証時は**データ送出ゼロ**、5秒タイムアウトや不正キーは即座に `4001` で切断します。
- **4言語・OS IANA タイムゾーン自動同期**：**日本語 / English / 简体中文 / 繁體中文** の文字チラつきゼロな自動切り替え（`languagechange` 監視）と、OS の IANA タイムゾーン準拠の時計・全 IP イベント日時（`YYYY-MM-DD HH:mm:ss`）表示に対応します。

---

## システム構成

```mermaid
flowchart LR
  Visitors["世界中のクライアント / スキャナ / AI クローラ"] --> CF["Cloudflare エッジ (任意)<br/>訪問者位置ヘッダー + WAF / レート制限"]
  CF -->|"HTTPS + CF-IPCity / Lat / Lon"| Nginx["オリジン Nginx<br/>ゼロディスク UDP Syslog 送信"]
  Nginx -->|"UDP 127.0.0.1:5514"| Agent["tgm-agent (純 Go 静的バイナリ ~7.4 MB)<br/>双方向 Rx/Tx · 脅威判定 · /24·/48 GeoIP"]
  CF -.->|"Zone/ルール自動同期 + 20s GraphQL<br/>firewallEventsAdaptive"| Agent
  GeoAPI["4段高精度 GeoIP<br/>api.ip.sb · freeipapi · ipwho.is · geojs"] -.->|"非同期解決 + geo_update 即時補正"| Agent
  Telemetry["OS カーネル計測 (Linux /proc · Win32 · macOS)<br/>閲覧者 > 0 の間のみ 2s 間隔で取得"] --> Agent
  Agent -->|"WSS 初回フレーム認証 / SSE<br/>(tgm1_ ワンキー接続)"| WebUI["3D Globe Monitor コンソール<br/>GLSL 彗星 · スポットライト · 4言語/TZ"]
  WebUI -.->|"IP クリック時に直接照会"| IPIntel["公開 IP インテリジェンス<br/>ip.sb · freeipapi · ipwho.is · ipapi.co"]
```

---

## ディレクトリ構成

```text
traffic-globe-monitor/
├── index.html                                      # コンソール骨格・下部 IP インスペクタ・ワンキー導入ダイアログ
├── package.json                                    # フロントエンド依存とスクリプト
├── vite.config.ts                                  # GitHub Pages / サブパス対応 Vite ビルド設定
├── .gitattributes                                  # 改行コード正規化（install.sh を LF 固定）
├── README.md / README.zh-TW.md / README.en.md / README.ja.md
├── .github/workflows/
│   ├── deploy-pages.yml                            # GitHub Pages 自動ビルド & デプロイ
│   └── release-agent.yml                           # 6プラットフォーム Go 静的バイナリ自動リリース
├── public/
│   ├── install.sh                                  # Linux / macOS 1行導入・削除スクリプト
│   └── install.ps1                                 # Windows PowerShell 1行導入・削除スクリプト
├── agent-go/                                       # 本番推奨：外部依存ゼロの純 Go 静的デーモン (~7.4 MB)
│   ├── go.mod                                      # 標準ライブラリのみ (外部依存 0)
│   ├── main.go                                     # CLI (serve / key / cf-setup / version)、UDP 受信 & geo_update 配信
│   ├── ws_sse.go                                   # RFC 6455 WSS 初回認証・有界チャネル配信・SSE・/health
│   ├── protocol.go                                 # 脅威分類・/24·/48 4段 GeoIP LRU・黄金角分散・24h 集約・tgm1_
│   ├── cloudflare.go                               # Cloudflare Zone/ルール自動検出・位置ヘッダー有効化・GraphQL
│   ├── metrics_linux.go                            # Linux ゼロ fork /proc テレメトリ
│   ├── metrics_windows.go                          # Windows kernel32.dll ネイティブ計測
│   └── metrics_darwin.go                           # macOS sysctl / vm_stat / netstat 軽量計測
├── src/
│   ├── main.ts                                     # UI 制御・スポットライト固定・IP 情報パネル・接続管理
│   ├── i18n.ts                                     # チラつき防止 4言語自動同期辞書 (zh-CN / zh-TW / en / ja)
│   ├── globeEngine.ts                              # InstancedMesh ゼロアロケーション 3D 描画・GLSL 彗星・双方向アーク
│   ├── globeTexture.ts                             # world-atlas ベース 4096×2048 オフライン地球テクスチャ生成
│   ├── ipIntel.ts                                  # ブラウザ側 4プロバイダ公開 IP 照会・LRU キャッシュ・外部リンク
│   ├── dataFeed.ts                                 # 44都市シミュレーション・WSS 初回認証・SSE・geo_update 反映
│   ├── threatDetector.ts                           # クライアント側脅威補完・全体警戒レベル判定
│   ├── types.ts                                    # 型定義・/24·/48 サブネット鍵・黄金角分散・IANA TZ・tgm1_
│   └── styles.css                                  # オブシディアン監視 UI・中央インスペクタ・コンポジタ最適化
└── origin-collector/                               # 代替実装：npm 依存ゼロの Node.js 20+/24+ コレクタ
    ├── server.mjs
    ├── env.example
    ├── traffic-monitor.service.example
    └── nginx-traffic-monitor.conf.example
```

---

## `tgm-agent` CLI コマンド一覧

```bash
# 1. バージョンとプラットフォーム確認
tgm-agent version

# 2. サーバーの tgm1_ ワンキー接続文字列を表示・生成
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws

# 純粋な tgm1_ 文字列のみ出力（自動化スクリプト向け）
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws --raw

# 3. Cloudflare エッジ連携の一括自動設定（Zone 検出・位置ヘッダー有効化・GraphQL 検証）
sudo tgm-agent cf-setup --env /etc/traffic-globe-monitor/env --token <CF_API_TOKEN> --domain example.com

# 4. デーモン起動
sudo tgm-agent serve --env /etc/traffic-globe-monitor/env
```

---

## Nginx ゼロディスク UDP Syslog & WSS リバースプロキシ設定

`install.sh` は Nginx 検出時に `/etc/nginx/conf.d/tgm-syslog-format.conf` を自動配置します。サイトの `server {}` ブロックへ以下を追加することで、受信（`$request_length`）と送信（`$bytes_sent`）の双方向データをディスク書き込みゼロで送信できます：

```nginx
log_format traffic_globe_json escape=json
  '{"ts":$msec,"ip":"$remote_addr","bytes":$bytes_sent,"req_bytes":$request_length,'
  '"method":"$request_method","path":"$uri","status":$status,"ua":"$http_user_agent",'
  '"country":"$http_cf_ipcountry","city":"$http_cf_ipcity",'
  '"lat":"$http_cf_iplatitude","lon":"$http_cf_iplongitude"}';

server {
    listen 443 ssl http2;
    server_name monitor.example.com;

    # 1. ディスク書き込みゼロでローカル UDP 5514 へアクセス情報を送信
    access_log syslog:server=127.0.0.1:5514,facility=local7,tag=traffic_globe,nohostname traffic_globe_json;

    # 2. WSS / SSE / Health のリバースプロキシ（自己ループ防止のため access_log off 必須）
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

> **ドメインなしのサーバーから HTTPS の GitHub Pages へ安全に接続する方法**：  
> 手元 PC で `ssh -N -L 18787:127.0.0.1:18787 root@<SERVER_IP>` を実行し、インストーラが出力した既定の `tgm1_...`（`ws://127.0.0.1:18787/traffic-monitor/ws`）を GitHub Pages に貼り付けるだけで接続できます（クラウドファイアウォールのポート開放不要）。

---

## 環境変数リファレンス

| 変数名 | 必須 | デフォルト | 説明 |
|---|---|---|---|
| `MONITOR_TOKEN` | **必須** | 自動生成 | 認証シークレット（16文字以上、インストーラは48文字の16進乱数を生成） |
| `WS_ALLOW_QUERY_TOKEN` | 任意 | `0` | `0` で URL `?token=` を拒否し、WSS 初回フレーム認証または `Bearer` ヘッダーを強制 |
| `WS_AUTH_TIMEOUT_MS` | 任意 | `5000` | 初回フレーム認証タイムアウト（ミリ秒、超過時は `4001` で切断） |
| `MAX_PENDING_AUTH` / `MAX_CLIENTS` | 任意 | `16` / `12` | 最大認証待ちソケット数 / 最大同時接続クライアント数（WS + SSE） |
| `UDP_HOST` / `UDP_PORT` | 任意 | `127.0.0.1` / `5514` | Nginx UDP Syslog 待受アドレス・ポート |
| `HTTP_HOST` / `HTTP_PORT` | 任意 | `127.0.0.1` / `18787` | 内部 HTTP / WS / SSE 待受アドレス・ポート |
| `ROUTE_PREFIX` | 任意 | `/traffic-monitor` | エンドポイント接頭辞（`{prefix}/ws`, `{prefix}/events`, `{prefix}/health`） |
| `PUBLIC_WS_URL` | 任意 | 自動推論 | `tgm-agent key` が既定で `tgm1_` に埋め込む外部 WebSocket URL |
| `MAX_EVENTS_PER_SEC` | 任意 | `35` | リアルタイム配信上限/秒（高脅威および `>= 1 MB` は制限外で優先配信） |
| `FLOOD_429_PER_MIN` | 任意 | `15` | 単一 IP の 60 秒あたり HTTP `429` 閾値（超過で高危険度フラッド警報へ昇格） |
| `SERVER_IP` / `SERVER_LABEL` | 任意 | 自動検出 / `サーバー` | 3D 地球儀上のオリジン IP と表示名 |
| `SERVER_CITY` / `SERVER_COUNTRY` | 任意 | 自動検出 / `HK` | オリジン都市名と ISO 国コード |
| `SERVER_LAT` / `SERVER_LON` | 任意 | 自動検出 | オリジンサーバーの緯度・経度 |
| `CF_API_TOKEN` / `CF_ZONE_ID` | 任意 | 空 / 自動検出 | Cloudflare API トークンと Zone ID（`Zone:Read` があれば自動検出） |
| `CF_DOMAIN` | 任意 | 空 | 複数ゾーン保有時に自動一致を支援するドメインヒント |
| `CF_POLL_MS` | 任意 | `20000` | Cloudflare GraphQL ポーリング間隔（ミリ秒、下限 `15000`） |
| `CF_INCLUDE_LINK_MAZE` | 任意 | `0` | `1` で `link_maze_injected` イベントを含める（既定では除外） |
| `CF_RULE_LABELS_JSON` | 任意 | 自動同期 | 任意の `{"ruleId":"表示名"}` 上書きマップ |

---

## ワンキー (`tgm1_`) 形式とリアルタイム通信プロトコル

1. **初回フレーム認証**：接続直後に `{"type":"auth","token":"<MONITOR_TOKEN>"}` を送信。成功時は `{"type":"auth_ok"}`、失敗または 5 秒タイムアウト時は `{"type":"auth_error","message":"invalid_token"}` と Close Code `4001` を返却して切断します。
2. **サーバー配信フレーム**：
   - `server_info`、`snapshot_24h`、`server_metrics`（2 秒間隔、閲覧者 0 人時は自動停止）；
   - `traffic`：`direction`（`"inbound"` / `"outbound"`）、`rxBytes`、`txBytes`、`threatLevel`、`source` 等を含む双方向イベント；
   - `geo_update`：非同期高精度 GeoIP 解決完了時に配信されるリアルタイム座標補正フレーム：
     ```json
     {"type":"geo_update","ip":"113.108.12.34","prefix":"113.108.12.0/24","lat":23.141,"lon":113.281,"baseLat":23.129,"baseLon":113.264,"city":"Guangzhou","country":"CN"}
     ```

---

## ローカル開発 & ソースからのビルド

```bash
# フロントエンド（Node.js >= 20）
git clone https://github.com/mingzun09/traffic-globe-monitor.git
cd traffic-globe-monitor
npm install
npm run dev      # ローカル開発プレビュー (http://127.0.0.1:5173)
npm run build    # 型チェック & dist/ へ静的ビルド

# 純粋 Go 静的デーモン（Go >= 1.22）
cd agent-go
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o tgm-agent .
./tgm-agent version
```

---

## License

[MIT](./LICENSE)
