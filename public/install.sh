#!/usr/bin/env bash
# ==============================================================================
# Traffic Globe Monitor Agent (tgm-agent) - One-Command Cross-Platform Installer
# Supports: Linux (Ubuntu/Debian/CentOS/Rocky/Alma/Alpine/Arch) & macOS
#
# Quick Install:
#   curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash
#
# With Domain & Cloudflare One-Step Auto-Setup:
#   curl -fsSL https://mingzun09.github.io/traffic-globe-monitor/install.sh | sudo bash -s -- \
#     --domain example.com --cf-token <CF_API_TOKEN>
# ==============================================================================
set -euo pipefail

REPO="mingzun09/traffic-globe-monitor"
RELEASE_BASE="https://github.com/${REPO}/releases/latest/download"
WEB_UI_URL="https://mingzun09.github.io/traffic-globe-monitor/"

BIN_DIR="/usr/local/bin"
BIN_PATH="${BIN_DIR}/tgm-agent"
CONF_DIR="/etc/traffic-globe-monitor"
ENV_FILE="${CONF_DIR}/env"
SERVICE_NAME="traffic-globe-monitor"

DOMAIN="${TGM_DOMAIN:-}"
CF_TOKEN="${TGM_CF_TOKEN:-}"
CF_ZONE="${TGM_CF_ZONE:-}"
HTTP_PORT="${TGM_PORT:-18787}"
UDP_PORT="${TGM_UDP_PORT:-5514}"
ROUTE_PREFIX="${TGM_PREFIX:-/traffic-monitor}"
BIND_HOST="${TGM_BIND:-}"
EXPOSE_PUBLIC=0
SERVER_LABEL="${TGM_LABEL:-}"
UNINSTALL=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --cf-token) CF_TOKEN="$2"; shift 2 ;;
    --cf-zone) CF_ZONE="$2"; shift 2 ;;
    --port) HTTP_PORT="$2"; shift 2 ;;
    --udp-port) UDP_PORT="$2"; shift 2 ;;
    --prefix) ROUTE_PREFIX="$2"; shift 2 ;;
    --bind) BIND_HOST="$2"; shift 2 ;;
    --expose) EXPOSE_PUBLIC=1; shift ;;
    --label) SERVER_LABEL="$2"; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    *) echo "[WARN] Unknown flag ignored: $1"; shift ;;
  esac
done

ROUTE_PREFIX="/${ROUTE_PREFIX#/}"
ROUTE_PREFIX="${ROUTE_PREFIX%/}"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  if [[ "$(uname -s)" == "Darwin" ]]; then
    BIN_DIR="${HOME}/.local/bin"
    BIN_PATH="${BIN_DIR}/tgm-agent"
    CONF_DIR="${HOME}/.config/traffic-globe-monitor"
    ENV_FILE="${CONF_DIR}/env"
  else
    echo "[ERROR] Please run as root (e.g. curl -fsSL ... | sudo bash)"
    exit 1
  fi
fi

if [[ "$UNINSTALL" -eq 1 ]]; then
  echo "[*] Uninstalling Traffic Globe Monitor Agent..."
  if command -v systemctl >/dev/null 2>&1; then
    systemctl stop "${SERVICE_NAME}.service" 2>/dev/null || true
    systemctl disable "${SERVICE_NAME}.service" 2>/dev/null || true
    rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
    systemctl daemon-reload 2>/dev/null || true
  fi
  if [[ "$(uname -s)" == "Darwin" ]]; then
    launchctl unload "/Library/LaunchDaemons/io.tgm.agent.plist" 2>/dev/null || true
    launchctl unload "${HOME}/Library/LaunchAgents/io.tgm.agent.plist" 2>/dev/null || true
    rm -f "/Library/LaunchDaemons/io.tgm.agent.plist" "${HOME}/Library/LaunchAgents/io.tgm.agent.plist"
  fi
  pkill -f "tgm-agent serve" 2>/dev/null || true
  rm -f "$BIN_PATH" "/etc/nginx/conf.d/tgm-syslog-format.conf"
  echo "[OK] Binary & service removed. (Config preserved at ${ENV_FILE}; delete manually if undesired.)"
  exit 0
fi

OS_RAW="$(uname -s)"
ARCH_RAW="$(uname -m)"

case "$OS_RAW" in
  Linux) GOOS="linux" ;;
  Darwin) GOOS="darwin" ;;
  *) echo "[ERROR] Unsupported OS: $OS_RAW (use install.ps1 on Windows)"; exit 1 ;;
esac

case "$ARCH_RAW" in
  x86_64|amd64) GOARCH="amd64" ;;
  aarch64|arm64) GOARCH="arm64" ;;
  *) echo "[ERROR] Unsupported CPU architecture: $ARCH_RAW"; exit 1 ;;
esac

ASSET_NAME="tgm-agent-${GOOS}-${GOARCH}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "[1/5] Downloading static zero-dependency binary (${ASSET_NAME})..."
curl -fL --retry 3 --connect-timeout 10 "${RELEASE_BASE}/${ASSET_NAME}" -o "${TMP_DIR}/${ASSET_NAME}"
curl -fsSL --retry 2 --connect-timeout 8 "${RELEASE_BASE}/SHA256SUMS" -o "${TMP_DIR}/SHA256SUMS"

echo "[2/5] Verifying SHA-256 binary integrity..."
EXPECTED_HASH="$(grep " ${ASSET_NAME}\$" "${TMP_DIR}/SHA256SUMS" | awk '{print $1}' | head -n1)"
if [[ -z "$EXPECTED_HASH" ]]; then
  echo "[ERROR] Could not find ${ASSET_NAME} in SHA256SUMS"
  exit 1
fi
if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL_HASH="$(sha256sum "${TMP_DIR}/${ASSET_NAME}" | awk '{print $1}')"
else
  ACTUAL_HASH="$(shasum -a 256 "${TMP_DIR}/${ASSET_NAME}" | awk '{print $1}')"
fi
if [[ "$EXPECTED_HASH" != "$ACTUAL_HASH" ]]; then
  echo "[FATAL] SHA-256 mismatch! Expected ${EXPECTED_HASH}, got ${ACTUAL_HASH}"
  exit 1
fi

mkdir -p "$BIN_DIR" "$CONF_DIR"
chmod 755 "${TMP_DIR}/${ASSET_NAME}"
mv -f "${TMP_DIR}/${ASSET_NAME}" "$BIN_PATH"
chmod 700 "$CONF_DIR" 2>/dev/null || true

echo "[3/5] Detecting server network & geolocation metadata..."
PUB_IP="127.0.0.1"
CITY="Server Node"
COUNTRY="HK"
LAT="22.3193"
LON="114.1694"

GEO_JSON="$(curl -fsSL --max-time 4 https://ipwho.is/ 2>/dev/null || true)"
if [[ -n "$GEO_JSON" ]] && echo "$GEO_JSON" | grep -q '"success":true'; then
  EXTRACTED_IP="$(echo "$GEO_JSON" | sed -n 's/.*"ip":"\([^"]*\)".*/\1/p' | head -n1)"
  EXTRACTED_CC="$(echo "$GEO_JSON" | sed -n 's/.*"country_code":"\([^"]*\)".*/\1/p' | head -n1)"
  EXTRACTED_CITY="$(echo "$GEO_JSON" | sed -n 's/.*"city":"\([^"]*\)".*/\1/p' | head -n1)"
  EXTRACTED_LAT="$(echo "$GEO_JSON" | sed -n 's/.*"latitude":\([-0-9.]*\).*/\1/p' | head -n1)"
  EXTRACTED_LON="$(echo "$GEO_JSON" | sed -n 's/.*"longitude":\([-0-9.]*\).*/\1/p' | head -n1)"
  [[ -n "$EXTRACTED_IP" ]] && PUB_IP="$EXTRACTED_IP"
  [[ -n "$EXTRACTED_CC" ]] && COUNTRY="$EXTRACTED_CC"
  [[ -n "$EXTRACTED_CITY" ]] && CITY="$EXTRACTED_CITY"
  [[ -n "$EXTRACTED_LAT" ]] && LAT="$EXTRACTED_LAT"
  [[ -n "$EXTRACTED_LON" ]] && LON="$EXTRACTED_LON"
fi

if [[ -z "$SERVER_LABEL" ]]; then
  SERVER_LABEL="服务器"
fi

if [[ -z "$BIND_HOST" ]]; then
  if [[ "$EXPOSE_PUBLIC" -eq 1 ]]; then
    BIND_HOST="0.0.0.0"
  else
    BIND_HOST="127.0.0.1"
  fi
fi

# Preserve existing MONITOR_TOKEN on upgrade
EXISTING_TOKEN=""
if [[ -f "$ENV_FILE" ]]; then
  EXISTING_TOKEN="$(grep '^MONITOR_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
fi
if [[ ${#EXISTING_TOKEN} -ge 16 ]]; then
  MONITOR_TOKEN="$EXISTING_TOKEN"
else
  if command -v openssl >/dev/null 2>&1; then
    MONITOR_TOKEN="$(openssl rand -hex 24)"
  else
    MONITOR_TOKEN="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  fi
fi

if [[ -n "$DOMAIN" ]]; then
  PUBLIC_WS_URL="wss://${DOMAIN}${ROUTE_PREFIX}/ws"
  PUBLIC_SSE_URL="https://${DOMAIN}${ROUTE_PREFIX}/events"
elif [[ "$BIND_HOST" == "0.0.0.0" ]]; then
  PUBLIC_WS_URL="ws://${PUB_IP}:${HTTP_PORT}${ROUTE_PREFIX}/ws"
  PUBLIC_SSE_URL="http://${PUB_IP}:${HTTP_PORT}${ROUTE_PREFIX}/events"
else
  PUBLIC_WS_URL="ws://127.0.0.1:${HTTP_PORT}${ROUTE_PREFIX}/ws"
  PUBLIC_SSE_URL="http://127.0.0.1:${HTTP_PORT}${ROUTE_PREFIX}/events"
fi

if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<EOF
UDP_HOST="127.0.0.1"
UDP_PORT="${UDP_PORT}"
HTTP_HOST="${BIND_HOST}"
HTTP_PORT="${HTTP_PORT}"
ROUTE_PREFIX="${ROUTE_PREFIX}"
MONITOR_TOKEN="${MONITOR_TOKEN}"
WS_ALLOW_QUERY_TOKEN="0"
PUBLIC_WS_URL="${PUBLIC_WS_URL}"
SERVER_IP="${PUB_IP}"
SERVER_LABEL="${SERVER_LABEL}"
SERVER_CITY="${CITY}"
SERVER_COUNTRY="${COUNTRY}"
SERVER_LAT="${LAT}"
SERVER_LON="${LON}"
EOF
  chmod 600 "$ENV_FILE"
fi

if [[ -n "$CF_TOKEN" ]]; then
  echo "[3.5/5] Running Cloudflare Edge one-step auto-configuration..."
  CF_ARGS=(cf-setup --env "$ENV_FILE" --token "$CF_TOKEN")
  [[ -n "$DOMAIN" ]] && CF_ARGS+=(--domain "$DOMAIN")
  [[ -n "$CF_ZONE" ]] && CF_ARGS+=(--zone-id "$CF_ZONE")
  "$BIN_PATH" "${CF_ARGS[@]}" || echo "[WARN] Cloudflare auto-setup incomplete; you can retry with: tgm-agent cf-setup"
fi

# Safe Nginx log_format drop-in (verified via nginx -t with automatic rollback)
NGINX_HINT=0
if [[ "$GOOS" == "linux" ]] && command -v nginx >/dev/null 2>&1 && [[ -d /etc/nginx/conf.d ]]; then
  NGINX_HINT=1
  SYSLOG_CONF="/etc/nginx/conf.d/tgm-syslog-format.conf"
  if [[ ! -f "$SYSLOG_CONF" ]] && ! grep -rq "log_format traffic_globe_json" /etc/nginx/ 2>/dev/null; then
    cat > "$SYSLOG_CONF" <<'EOF'
log_format traffic_globe_json escape=json
  '{"ts":$msec,"ip":"$remote_addr","bytes":$bytes_sent,"req_bytes":$request_length,'
  '"method":"$request_method","path":"$uri","status":$status,"ua":"$http_user_agent",'
  '"country":"$http_cf_ipcountry","city":"$http_cf_ipcity",'
  '"lat":"$http_cf_iplatitude","lon":"$http_cf_iplongitude"}';
EOF
    if nginx -t >/dev/null 2>&1; then
      systemctl reload nginx 2>/dev/null || nginx -s reload 2>/dev/null || true
    else
      rm -f "$SYSLOG_CONF"
    fi
  fi
fi

echo "[4/5] Registering hardened background daemon..."
if [[ "$GOOS" == "linux" ]] && command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]; then
  cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Traffic Globe Monitor Ultra-Light Collector (Go Static)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
EnvironmentFile=${ENV_FILE}
ExecStart=${BIN_PATH} serve --env ${ENV_FILE}
Restart=always
RestartSec=3
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
MemoryMax=48M
CPUQuota=15%

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now "${SERVICE_NAME}.service"
elif [[ "$GOOS" == "darwin" ]]; then
  if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
    PLIST="/Library/LaunchDaemons/io.tgm.agent.plist"
  else
    mkdir -p "${HOME}/Library/LaunchAgents"
    PLIST="${HOME}/Library/LaunchAgents/io.tgm.agent.plist"
  fi
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>io.tgm.agent</string>
  <key>ProgramArguments</key>
  <array>
    <string>${BIN_PATH}</string>
    <string>serve</string>
    <string>--env</string>
    <string>${ENV_FILE}</string>
  </array>
  <key>KeepAlive</key><true/>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
EOF
  launchctl unload "$PLIST" 2>/dev/null || true
  launchctl load -w "$PLIST"
else
  pkill -f "tgm-agent serve" 2>/dev/null || true
  nohup "$BIN_PATH" serve --env "$ENV_FILE" >/var/log/tgm-agent.log 2>&1 &
fi

echo "[5/5] Generating One-Key Quick Connect credentials..."
QUICK_KEY="$("$BIN_PATH" key --env "$ENV_FILE" --endpoint "$PUBLIC_WS_URL" --raw)"

echo ""
echo "========================================================================"
echo "  Traffic Globe Monitor · 部署成功 (Deployment Complete)"
echo "========================================================================"
echo "  服务器 IP / 本地端口 : ${PUB_IP} (${BIND_HOST}:${HTTP_PORT}, UDP Syslog :${UDP_PORT})"
echo "  接入模式             : WebSocket 实时流 (首帧加密鉴权) / 备选 SSE"
echo "  WS 实时流地址        : ${PUBLIC_WS_URL}"
echo "  SSE 备选流地址       : ${PUBLIC_SSE_URL}"
echo "  鉴权 Token           : ${MONITOR_TOKEN}"
echo "------------------------------------------------------------------------"
echo "  ★ 一键接入密钥 (复制下方整行粘贴至监控网页「一键密钥接入」即可直接查看)："
echo ""
echo "  ${QUICK_KEY}"
echo ""
echo "  3D 监控面板网址      : ${WEB_UI_URL}"
echo "========================================================================"
if [[ -z "$DOMAIN" && "$BIND_HOST" == "127.0.0.1" ]]; then
  echo "  [安全提示] 当前默认仅监听本地回环 127.0.0.1:${HTTP_PORT}（零公网端口暴露）："
  echo "  - 方式 A (无域名本地安全直连): 在你电脑运行 ssh -N -L ${HTTP_PORT}:127.0.0.1:${HTTP_PORT} root@${PUB_IP}"
  echo "    随后打开上方 3D 面板网址并直接粘贴上面的「一键接入密钥」即可访问！"
  echo "  - 方式 B (已有 HTTPS 域名反代): 将 Nginx 反代指向 http://127.0.0.1:${HTTP_PORT}${ROUTE_PREFIX}/"
  echo "    再执行: tgm-agent key --endpoint wss://你的域名${ROUTE_PREFIX}/ws 生成公网一键密钥。"
fi
if [[ "$NGINX_HINT" -eq 1 ]]; then
  echo "  [Nginx 采集] 已注入 traffic_globe_json 格式；在你站点 server {} 内加入一行即可采集实流："
  echo "    access_log syslog:server=127.0.0.1:${UDP_PORT},facility=local7,tag=traffic_globe,nohostname traffic_globe_json;"
fi
echo ""
