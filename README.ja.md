# Traffic Globe Monitor

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | **日本語**

> **オンライン・リアルタイム監視コンソール（GitHub Pages）**：https://mingzun09.github.io/traffic-globe-monitor/  
> アクセスするとブラウザの**システム言語**（`日本語` / `English` / `简体中文` / `繁體中文`）および**OS の IANA タイムゾーン**を自動検出し、UI 言語・ライブ時計・通信イベント日時・地域別デモ拠点の初期視点を自動的に同期します。監視したいサーバーで下記の**1行コマンド**を実行し、出力された **`tgm1_...` ワンキー接続文字列**を貼り付けるだけで即座に実トラフィックを監視できます。

**Three.js + TypeScript + Vite** と **外部依存ゼロの純粋 Go 静的バイナリ (`tgm-agent v2.0`, 実測常駐メモリわずか `~7.4 MB`)** で構築された、3D 回転地球儀サーバー通信監視・リアルタイム脅威検知・軽量ハードウェアテレメトリコンソールです。

---

## 1行コマンド導入（Linux / Ubuntu / macOS / Windows 対応）

インストーラが OS と CPU アーキテクチャ（`amd64` / `arm64`）を自動判別し、バイナリの `SHA-256` 検証、グローバル IP・緯度経度の自動取得、最小権限サンドボックス常駐サービス（`systemd` / `launchd` / Windows タスクスケジューラ）の登録を行い、ターミナルに **`tgm1_...` ワンキー接続文字列**を出力します。

### 1. Linux（Ubuntu / Debian / CentOS / Rocky / Alma / Alpine / Arch）& macOS

```bash
curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
```

### 2. HTTPS ドメイン + Cloudflare エッジ WAF 自動連携（本番環境推奨）

`--domain` と `--cf-token` を渡すだけで、`tgm-agent cf-setup` が **`CF_ZONE_ID` の自動検出、Cloudflare `Add visitor location headers`（訪問者位置情報ヘッダー）の API 自動有効化、カスタム WAF / レート制限ルール名の自動同期**を一括実行します（32文字の Zone ID 調査やルール JSON の手書きは不要です）：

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

> オプション指定例：`$env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm ... | iex` ／ 削除：`$env:TGM_UNINSTALL="1"; irm ... | iex`。

---

## 主な特徴

- **ブラウザのシステムタイムゾーン & 4言語フルオート同期**：
  - デフォルトの `自動 (ブラウザ)` モードが `navigator.languages`（および `languagechange` イベント）を自動追跡し、**日本語 (`ja`) / English (`en`) / 简体中文 (`zh-CN`) / 繁體中文 (`zh-TW`)** の無リロード切り替えと文字溢れ防止レイアウトを実現。
  - OS の IANA タイムゾーン（`Asia/Tokyo`, `Asia/Shanghai`, `America/New_York`, `Europe/London` 等）を自動取得して時計と全 IP イベント日時（`YYYY-MM-DD HH:mm:ss`）を正確に表示し、デモプレビュー時はタイムゾーンに応じた最寄りリージョン（東京ノード等）へ地球の初期視点を自動フォーカスします。
- **ワンキー即時接続 (`tgm1_`) & WSS 初回フレーム暗号化認証**：
  - 接続モード・URL・トークン・拠点名を1行の `tgm1_<base64url>` に凝縮し、ブラウザのメモリ内のみでデコード（URL には一切付与しません）。
  - TLS 確立後の WebSocket 初回フレーム `{"type":"auth","token":"..."}` を定数時間で検証。URL `?token=` は既定で無効（`WS_ALLOW_QUERY_TOKEN=0`）、未認証状態では**データを一切送信せず**、5秒タイムアウトまたは不正トークン時は即座に Close Code `4001` で切断します。
- **120Hz/165Hz 対応・カクつきゼロの 3D 地球レンダリングエンジン**：
  - `world-atlas` からオフラインで 4096×2048 地球テクスチャを生成（外部地図 CDN 不要）。
  - WebGL 不透明ダイレクトコンポジション（`alpha: false, stencil: false`）、アニメーションループ内の**フレーム毎オブジェクト割り当てゼロ（GC スパイク排除）**、ドラッグ中の `getBoundingClientRect()` 強制リフロー排除、およびドラッグ中のアーク分割生成とサイドバー DOM 更新の一時保留により、高リフレッシュレート環境でも滑らかな回転操作を実現。
  - GPU `ShaderMaterial` によりズーム倍率に応じてアークの太さを自動調整し、単発通信は **60秒・5段階の不透明度減衰**でフェードアウト。独立した **24時間集約アーク表示スイッチ**も搭載。
- **超軽量・外部依存ゼロの Go 静的デーモン (`agent-go/`)**：
  - **100% Go 標準ライブラリのみ（`CGO_ENABLED=0`、サードパーティ依存ゼロ）** で実装し、サプライチェーンリスクを排除。本番環境の `systemd MemoryCurrent` はわずか **`~7.4 MB`**（Node.js 比 **`88.2%` 削減**）。閲覧クライアントが 0 人の間はハードウェア計測を自動休止（**CPU 使用率 0%**）し、ディスク書き込みも一切行いません。

---

## `tgm-agent` CLI コマンド一覧

```bash
# バージョンとアーキテクチャの確認
tgm-agent version

# サーバーの tgm1_ ワンキー接続文字列を表示・再生成
sudo tgm-agent key --env /etc/traffic-globe-monitor/env --endpoint wss://monitor.example.com/traffic-monitor/ws

# Cloudflare エッジ連携の自動セットアップ（Zone 自動検出・位置情報ヘッダー有効化・GraphQL 検証）
sudo tgm-agent cf-setup --env /etc/traffic-globe-monitor/env --token <CF_API_TOKEN> --domain example.com
```

---

## Nginx ゼロディスク UDP Syslog & WSS リバースプロキシ設定例

```nginx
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

---

## 環境変数リファレンス

| 変数名 | 必須 | デフォルト | 説明 |
|---|---|---|---|
| `MONITOR_TOKEN` | **必須** | 自動生成 | 認証シークレット（16文字以上、インストーラは48文字の乱数16進数を生成） |
| `WS_ALLOW_QUERY_TOKEN` | 任意 | `0` | `0` で URL `?token=` を拒否し、WSS 初回フレーム認証または `Bearer` ヘッダーを強制 |
| `WS_AUTH_TIMEOUT_MS` | 任意 | `5000` | 初回フレーム認証の待機タイムアウト（ミリ秒、超過時は `4001` で切断） |
| `MAX_CLIENTS` / `MAX_PENDING_AUTH` | 任意 | `12` / `16` | 最大同時接続クライアント数 / 最大認証待ちソケット数 |
| `UDP_HOST` / `UDP_PORT` | 任意 | `127.0.0.1` / `5514` | Nginx UDP Syslog 待受アドレス・ポート |
| `HTTP_HOST` / `HTTP_PORT` | 任意 | `127.0.0.1` / `18787` | 内部 HTTP / WS / SSE 待受アドレス・ポート |
| `ROUTE_PREFIX` | 任意 | `/traffic-monitor` | エンドポイント接頭辞（`{prefix}/ws`, `{prefix}/events`, `{prefix}/health`） |
| `SERVER_IP` / `SERVER_LABEL` | 任意 | 自動検出 / `サーバー` | 3D 地球儀上のオリジン IP とラベル |
| `SERVER_CITY` / `SERVER_COUNTRY` | 任意 | 自動検出 / `HK` | オリジン都市名と ISO 国コード |
| `SERVER_LAT` / `SERVER_LON` | 任意 | 自動検出 | オリジンサーバーの緯度・経度 |
| `CF_API_TOKEN` / `CF_ZONE_ID` | 任意 | 空 / 自動検出 | Cloudflare API トークンと Zone ID（`Zone:Read` 権限があれば自動検出） |
| `CF_POLL_MS` | 任意 | `20000` | Cloudflare GraphQL ポーリング間隔（ミリ秒、最小 `15000`） |
| `CF_RULE_LABELS_JSON` | 任意 | 自動同期 | `{"ruleId":"表示名"}` のカスタム上書きマップ |

---

## License

[MIT](./LICENSE)
