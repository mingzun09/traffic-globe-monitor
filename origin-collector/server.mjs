#!/usr/bin/env node
/**
 * Traffic Globe Monitor - Zero-Disk-Write Nginx UDP Syslog -> WebSocket / SSE Relay
 * + Optional Cloudflare GraphQL firewallEventsAdaptive Edge-Threat Poller
 * + Zero-Fork Linux /proc Lightweight Resource Telemetry (CPU / RAM / Disk IO / NIC BW)
 *
 * Runtime: Node.js 20+ / 24+ (zero external npm dependencies)
 * Memory footprint: ~35-65 MB RSS (strict bounded maps & queues)
 */

import crypto from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';

const UDP_HOST = process.env.UDP_HOST || '127.0.0.1';
const UDP_PORT = Number(process.env.UDP_PORT || 5514);
const HTTP_HOST = process.env.HTTP_HOST || '127.0.0.1';
const HTTP_PORT = Number(process.env.HTTP_PORT || 18787);
const ROUTE_PREFIX = (process.env.ROUTE_PREFIX || '/traffic-monitor').replace(/\/+$/, '');
const MONITOR_TOKEN = (process.env.MONITOR_TOKEN || '').trim();
const MAX_CLIENTS = Number(process.env.MAX_CLIENTS || 12);
const MAX_PENDING_AUTH = Number(process.env.MAX_PENDING_AUTH || 16);
const WS_AUTH_TIMEOUT_MS = Number(process.env.WS_AUTH_TIMEOUT_MS || 5000);
const WS_ALLOW_QUERY_TOKEN = process.env.WS_ALLOW_QUERY_TOKEN === '1';
const MAX_EVENTS_PER_SEC = Number(process.env.MAX_EVENTS_PER_SEC || 35);
const FLOOD_429_PER_MIN = Math.max(3, Number(process.env.FLOOD_429_PER_MIN || 15));

const CF_API_TOKEN = (process.env.CF_API_TOKEN || '').trim();
const CF_ZONE_ID = (process.env.CF_ZONE_ID || '').trim();
const CF_POLL_MS = Math.max(15_000, Number(process.env.CF_POLL_MS || 20_000));
const CF_INCLUDE_LINK_MAZE = process.env.CF_INCLUDE_LINK_MAZE === '1';

const SERVER_NODE = {
  ip: process.env.SERVER_IP || '203.0.113.10',
  label: process.env.SERVER_LABEL || '服务器',
  city: process.env.SERVER_CITY || '香港 / 源站',
  country: process.env.SERVER_COUNTRY || 'HK',
  lat: Number(process.env.SERVER_LAT || 22.3193),
  lon: Number(process.env.SERVER_LON || 114.1694),
  cfEdgeEnabled: Boolean(CF_API_TOKEN && CF_ZONE_ID),
};

if (!MONITOR_TOKEN || MONITOR_TOKEN.length < 16) {
  console.error('[FATAL] MONITOR_TOKEN must be set (>= 16 chars). Refusing to start unauthenticated.');
  process.exit(1);
}

// ---------- 内置国家/地区质心表（用于直连兜底或 CF 边缘拦截事件尚无经纬度时的零延迟兜底） ----------
const COUNTRY_CENTROIDS = {
  CN: [35.86, 104.19, '中国'],
  HK: [22.32, 114.17, '香港'],
  TW: [25.03, 121.56, '台北'],
  MO: [22.2, 113.54, '澳门'],
  JP: [35.68, 139.65, '东京'],
  KR: [37.57, 126.98, '首尔'],
  SG: [1.35, 103.82, '新加坡'],
  MY: [3.14, 101.69, '吉隆坡'],
  TH: [13.76, 100.5, '曼谷'],
  VN: [21.03, 105.85, '河内'],
  ID: [-6.21, 106.85, '雅加达'],
  PH: [14.6, 120.98, '马尼拉'],
  IN: [28.61, 77.21, '新德里'],
  BD: [23.81, 90.41, '达卡'],
  PK: [33.68, 73.05, '伊斯兰堡'],
  AU: [-33.87, 151.21, '悉尼'],
  NZ: [-36.85, 174.76, '奥克兰'],
  US: [37.77, -122.42, '美国'],
  CA: [43.65, -79.38, '多伦多'],
  MX: [19.43, -99.13, '墨西哥城'],
  BR: [-23.55, -46.63, '圣保罗'],
  AR: [-34.6, -58.38, '布宜诺斯艾利斯'],
  CL: [-33.45, -70.67, '圣地亚哥'],
  GB: [51.51, -0.13, '伦敦'],
  DE: [50.11, 8.68, '法兰克福'],
  FR: [48.86, 2.35, '巴黎'],
  NL: [52.37, 4.9, '阿姆斯特丹'],
  IT: [45.46, 9.19, '米兰'],
  ES: [40.42, -3.7, '马德里'],
  SE: [59.33, 18.07, '斯德哥尔摩'],
  FI: [60.17, 24.94, '赫尔辛基'],
  NO: [59.91, 10.75, '奥斯陆'],
  PL: [52.23, 21.01, '华沙'],
  CH: [47.37, 8.54, '苏黎世'],
  AT: [48.21, 16.37, '维也纳'],
  CZ: [50.08, 14.44, '布拉格'],
  IE: [53.35, -6.26, '都柏林'],
  PT: [38.72, -9.14, '里斯本'],
  RO: [44.43, 26.1, '布加勒斯特'],
  BG: [42.7, 23.32, '索菲亚'],
  UA: [50.45, 30.52, '基辅'],
  RU: [55.76, 37.62, '莫斯科'],
  TR: [41.01, 28.98, '伊斯坦布尔'],
  AE: [25.2, 55.27, '迪拜'],
  SA: [24.71, 46.68, '利雅得'],
  IL: [32.09, 34.78, '特拉维夫'],
  ZA: [-26.2, 28.05, '约翰内斯堡'],
  EG: [30.04, 31.24, '开罗'],
  NG: [6.52, 3.38, '拉各斯'],
  KE: [-1.29, 36.82, '内罗毕'],
  CO: [4.71, -74.07, '波哥大'],
  PE: [-12.05, -77.04, '利马'],
};

// ---------- 威胁检测规则（源站侧轻量化实时打标） ----------
const SCANNER_PATH_RE =
  /(\/\.env|^\/env$|\/\.git|\/\.svn|\/\.hg|wp-login\.php|wp-config|\/wp-admin|\/wp-json|xmlrpc\.php|phpinfo\.php|\/vendor\/phpunit|\/@fs\/|\/@id\/)/i;
const SCANNER_UA_RE =
  /(sqlmap|nuclei|nikto|wpscan|acunetix|masscan|zgrab|coincreatorscanner|l9scan|gobuster|dirbuster|ffuf|tlm-audit-scanner)/i;
const AI_BOT_UA_RE =
  /(gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|bytespider|ccbot|perplexitybot|amazonbot|deepseekbot|crawl4ai|firecrawl|google-extended|meta-externalagent|diffbot|petalbot)/i;

const ipRateWin = new Map(); // ip -> number[] (timestamps in last 60s)

function classifyEventThreat(ip, path, status, ua, nowMs) {
  let win = ipRateWin.get(ip);
  if (!win) {
    win = [];
    ipRateWin.set(ip, win);
  }
  win.push(nowMs);
  while (win.length > 0 && nowMs - win[0] > 60_000) win.shift();
  if (ipRateWin.size > 2000) {
    for (const [k, v] of ipRateWin) {
      if (v.length === 0 || nowMs - v[v.length - 1] > 60_000) ipRateWin.delete(k);
    }
  }

  if (SCANNER_UA_RE.test(ua) || SCANNER_PATH_RE.test(path)) {
    return { threatLevel: 'critical', threatCategory: 'scanner', threatReason: `敏感路径/扫描器探测 (${path})` };
  }
  if (AI_BOT_UA_RE.test(ua)) {
    return { threatLevel: 'high', threatCategory: 'ai_bot', threatReason: 'AI 爬虫访问' };
  }
  if (status === 403 || status === 444) {
    return { threatLevel: 'high', threatCategory: 'waf_block', threatReason: `源站策略拦截 (HTTP ${status})` };
  }
  if (status === 429 && win.length >= FLOOD_429_PER_MIN) {
    return { threatLevel: 'high', threatCategory: 'rate_flood', threatReason: `单 IP 高频 429 洪峰 (${win.length} req/min)` };
  }
  if (status === 429) {
    return { threatLevel: 'medium', threatCategory: 'rate_flood', threatReason: '触发源站限流 (HTTP 429)' };
  }
  if (status >= 500) {
    return { threatLevel: 'medium', threatCategory: 'anomaly', threatReason: `源站异常响应 (HTTP ${status})` };
  }
  return { threatLevel: 'none', threatCategory: undefined, threatReason: undefined };
}

// ---------- 非阻塞内存级 GeoIP LRU 缓存（仅在无 CF 经纬度请求头时触发） ----------
const geoCache = new Map(); // ip -> { lat, lon, city, country, ts }
const geoInFlight = new Set();
let geoApiTokens = 28;
setInterval(() => {
  geoApiTokens = Math.min(28, geoApiTokens + 7);
}, 15_000).unref();

function isPrivateIp(ip) {
  return (
    !ip ||
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('172.16.') ||
    ip.startsWith('fc') ||
    ip.startsWith('fd')
  );
}

function deterministicJitter(ip) {
  let h = 2166136261;
  for (let i = 0; i < ip.length; i++) {
    h ^= ip.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const jLat = (((h & 0xffff) / 0xffff) - 0.5) * 0.28;
  const jLon = ((((h >>> 16) & 0xffff) / 0xffff) - 0.5) * 0.28;
  return [jLat, jLon];
}

function scheduleGeoLookup(ip) {
  if (isPrivateIp(ip) || geoCache.has(ip) || geoInFlight.has(ip) || geoApiTokens <= 0) return;
  geoApiTokens--;
  geoInFlight.add(ip);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,city,lat,lon`, {
    signal: controller.signal,
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.status === 'success' && typeof data.lat === 'number' && typeof data.lon === 'number') {
        if (geoCache.size >= 4096) {
          const oldestKey = geoCache.keys().next().value;
          if (oldestKey) geoCache.delete(oldestKey);
        }
        geoCache.set(ip, {
          lat: data.lat,
          lon: data.lon,
          city: data.city || data.countryCode || '未知城市',
          country: data.countryCode || '--',
          ts: Date.now(),
        });
      }
    })
    .catch(() => {})
    .finally(() => {
      clearTimeout(timer);
      geoInFlight.delete(ip);
    });
}

function resolveGeo(ip, cfLatStr, cfLonStr, cfCity, cfCountry) {
  const cfLat = Number(cfLatStr);
  const cfLon = Number(cfLonStr);
  const country = (cfCountry || '').trim().toUpperCase();
  const cityRaw = (cfCity || '').trim();

  if (cfLatStr && cfLonStr && Number.isFinite(cfLat) && Number.isFinite(cfLon) && (cfLat !== 0 || cfLon !== 0)) {
    const [jLat, jLon] = deterministicJitter(ip);
    return {
      lat: cfLat + jLat,
      lon: cfLon + jLon,
      city: cityRaw || COUNTRY_CENTROIDS[country]?.[2] || country || '未知城市',
      country: country || '--',
    };
  }

  const cached = geoCache.get(ip);
  if (cached) {
    const [jLat, jLon] = deterministicJitter(ip);
    return {
      lat: cached.lat + jLat,
      lon: cached.lon + jLon,
      city: cached.city,
      country: cached.country,
    };
  }

  scheduleGeoLookup(ip);

  if (country && COUNTRY_CENTROIDS[country]) {
    const [lat, lon, label] = COUNTRY_CENTROIDS[country];
    const [jLat, jLon] = deterministicJitter(ip);
    return {
      lat: lat + jLat * 2.5,
      lon: lon + jLon * 2.5,
      city: cityRaw || label,
      country,
    };
  }

  // 兜底：若完全无国家信息，给一个温和的公网默认点并异步补全缓存
  const [jLat, jLon] = deterministicJitter(ip);
  return {
    lat: 31.23 + jLat * 4,
    lon: 121.47 + jLon * 4,
    city: cityRaw || '解析中',
    country: country || '--',
  };
}

// ---------- 24 小时内存滚动聚合器（按小时分桶，零落盘，内存 < 1 MB） ----------
const hourlyBuckets = new Map(); // hourEpoch -> Map<geoKey, agg>
const THREAT_RANK = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };

function recordInto24h(ev) {
  const hourEpoch = Math.floor(ev.ts / 3_600_000);
  let hMap = hourlyBuckets.get(hourEpoch);
  if (!hMap) {
    hMap = new Map();
    hourlyBuckets.set(hourEpoch, hMap);
  }
  const key = `${ev.city}|${ev.country}`;
  const isThreat = ev.threatLevel === 'high' || ev.threatLevel === 'critical';
  let rec = hMap.get(key);
  if (!rec) {
    if (hMap.size >= 400) return;
    rec = {
      id: `24h-${key}`,
      ip: ev.ip,
      lat: ev.lat,
      lon: ev.lon,
      city: ev.city,
      country: ev.country,
      totalBytes: 0,
      requestCount: 0,
      threatCount: 0,
      maxThreatLevel: 'none',
      lastSeenTs: ev.ts,
      topPath: ev.path,
    };
    hMap.set(key, rec);
  }
  rec.ip = ev.ip;
  rec.totalBytes += ev.bytes;
  rec.requestCount += 1;
  rec.lastSeenTs = Math.max(rec.lastSeenTs, ev.ts);
  if (isThreat) rec.threatCount += 1;
  if ((THREAT_RANK[ev.threatLevel] || 0) > (THREAT_RANK[rec.maxThreatLevel] || 0)) {
    rec.maxThreatLevel = ev.threatLevel;
  }
  if (ev.bytes >= 50_000 || isThreat) {
    rec.topPath = ev.path;
  }
}

function build24hSnapshot() {
  const minHour = Math.floor((Date.now() - 24 * 3_600_000) / 3_600_000);
  const merged = new Map();
  for (const [hEpoch, hMap] of hourlyBuckets) {
    if (hEpoch < minHour) {
      hourlyBuckets.delete(hEpoch);
      continue;
    }
    for (const [key, item] of hMap) {
      const prev = merged.get(key);
      if (!prev) {
        merged.set(key, { ...item });
      } else {
        prev.totalBytes += item.totalBytes;
        prev.requestCount += item.requestCount;
        prev.threatCount += item.threatCount;
        if (item.lastSeenTs >= prev.lastSeenTs) {
          prev.lastSeenTs = item.lastSeenTs;
          prev.ip = item.ip;
          prev.topPath = item.topPath;
        }
        if ((THREAT_RANK[item.maxThreatLevel] || 0) > (THREAT_RANK[prev.maxThreatLevel] || 0)) {
          prev.maxThreatLevel = item.maxThreatLevel;
        }
      }
    }
  }
  return Array.from(merged.values())
    .sort((a, b) => b.totalBytes + b.threatCount * 10_000_000 - (a.totalBytes + a.threatCount * 10_000_000))
    .slice(0, 80);
}

// ---------- 纯标准库 RFC 6455 WebSocket + SSE 广播管理 ----------
const wsClients = new Set(); // Set<{ socket, alive }>（仅含已通过鉴权的连接）
const pendingWsAuth = new Set(); // Set<net.Socket>（等待首帧鉴权的临时连接）
const sseClients = new Set(); // Set<http.ServerResponse>

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function encodeWsCloseFrame(code, reason = '') {
  const reasonBuf = Buffer.from(reason, 'utf8').subarray(0, 120);
  const payload = Buffer.alloc(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  return encodeWsFrame(0x8, payload);
}

/** 解码客户端发来的 RFC 6455 掩码帧（支持多帧粘包与分片缓冲） */
function consumeClientWsFrames(state, onFrame) {
  while (state.buf.length >= 2) {
    const b0 = state.buf[0];
    const b1 = state.buf[1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let offset = 2;

    if (payloadLen === 126) {
      if (state.buf.length < 4) return;
      payloadLen = state.buf.readUInt16BE(2);
      offset = 4;
    } else if (payloadLen === 127) {
      // 控制/鉴权帧不应超过 64 KB，拒绝超大帧防内存耗尽
      onFrame(0x8, Buffer.alloc(0));
      return;
    }

    if (payloadLen > 8192) {
      onFrame(0x8, Buffer.alloc(0));
      return;
    }

    const maskLen = masked ? 4 : 0;
    const totalLen = offset + maskLen + payloadLen;
    if (state.buf.length < totalLen) return;

    let payload = state.buf.subarray(offset + maskLen, totalLen);
    if (masked) {
      const mask = state.buf.subarray(offset, offset + 4);
      const unmasked = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ mask[i & 3];
      }
      payload = unmasked;
    }
    state.buf = state.buf.subarray(totalLen);
    onFrame(opcode, payload);
  }
}

function sendWsText(client, text) {
  if (client.socket.destroyed || !client.socket.writable) return;
  if (client.socket.writableLength > 512 * 1024) return; // 背压保护
  try {
    client.socket.write(encodeWsFrame(0x1, Buffer.from(text, 'utf8')));
  } catch {
    client.socket.destroy();
  }
}

function broadcastJson(obj, sseEventName) {
  if (wsClients.size === 0 && sseClients.size === 0) return;
  const text = JSON.stringify(obj);
  const wsFrame = wsClients.size > 0 ? encodeWsFrame(0x1, Buffer.from(text, 'utf8')) : null;
  for (const client of wsClients) {
    if (client.socket.destroyed || !client.socket.writable) {
      wsClients.delete(client);
      continue;
    }
    if (client.socket.writableLength > 512 * 1024) continue;
    try {
      client.socket.write(wsFrame);
    } catch {
      client.socket.destroy();
      wsClients.delete(client);
    }
  }
  if (sseClients.size > 0) {
    const ssePayload = sseEventName ? `event: ${sseEventName}\ndata: ${text}\n\n` : `data: ${text}\n\n`;
    for (const res of sseClients) {
      if (res.writableEnded || res.destroyed) {
        sseClients.delete(res);
        continue;
      }
      try {
        res.write(ssePayload);
      } catch {
        sseClients.delete(res);
      }
    }
  }
}

// 广播速率平滑限流：每秒最多推送 MAX_EVENTS_PER_SEC 条，高危威胁与大包永不丢弃
let secWindowEpoch = Math.floor(Date.now() / 1000);
let secSentCount = 0;
let seq = 1;
let totalUdpReceived = 0;
let totalCfEdgeReceived = 0;

function ingestAndBroadcast(ev) {
  recordInto24h(ev);

  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec !== secWindowEpoch) {
    secWindowEpoch = nowSec;
    secSentCount = 0;
  }
  const isPriority = ev.threatLevel === 'high' || ev.threatLevel === 'critical' || ev.bytes >= 1_048_576;
  if (!isPriority && secSentCount >= MAX_EVENTS_PER_SEC) return;
  secSentCount++;

  broadcastJson({ type: 'traffic', event: ev }, 'traffic');
}

// ---------- 1. Nginx UDP Syslog 采集（零落盘） ----------
const udpServer = dgram.createSocket('udp4');

udpServer.on('message', (msg) => {
  totalUdpReceived++;
  const str = msg.toString('utf8');
  const jsonStart = str.indexOf('{');
  if (jsonStart === -1) return;

  let raw;
  try {
    raw = JSON.parse(str.slice(jsonStart));
  } catch {
    return;
  }

  const ip = String(raw.ip || '').trim();
  if (!ip || isPrivateIp(ip)) return;

  const path = String(raw.path || '/');
  if (path.startsWith(`${ROUTE_PREFIX}/`)) return; // 防监控连接自循环

  const nowMs = raw.ts ? Math.round(Number(raw.ts) * 1000) : Date.now();
  const txBytes = Math.max(0, Number(raw.bytes || 0));
  const rxBytes = Math.max(0, Number(raw.req_bytes || 0));
  const bytes = Math.max(txBytes, rxBytes);
  const status = Number(raw.status || 200);
  const method = String(raw.method || 'GET').slice(0, 12);
  const ua = String(raw.ua || '').slice(0, 200);

  const geo = resolveGeo(ip, raw.lat, raw.lon, raw.city, raw.country);
  const threat = classifyEventThreat(ip, path, status, ua, nowMs);
  const direction = threat.threatLevel === 'high' || threat.threatLevel === 'critical' || rxBytes > txBytes ? 'inbound' : 'outbound';

  const ev = {
    id: `orig-${seq++}`,
    ts: Number.isFinite(nowMs) ? nowMs : Date.now(),
    ip,
    lat: geo.lat,
    lon: geo.lon,
    city: geo.city,
    country: geo.country,
    bytes,
    rxBytes,
    txBytes,
    direction,
    method,
    path: path.slice(0, 180),
    status,
    ua,
    persistent: false,
    source: 'origin',
    ...threat,
  };

  ingestAndBroadcast(ev);
});

udpServer.on('error', (err) => {
  console.error('[UDP ERROR]', err.message);
});

udpServer.bind(UDP_PORT, UDP_HOST, () => {
  console.log(`[OK] UDP Syslog listening on ${UDP_HOST}:${UDP_PORT}`);
});

// ---------- 2. 可选 Cloudflare GraphQL 边缘拦截事件轮询（含 24h 启动回溯） ----------
const seenCfRays = new Set();
let cfLastError = null;

function parseRuleLabels() {
  try {
    const raw = (process.env.CF_RULE_LABELS_JSON || '').trim();
    if (raw) return JSON.parse(raw);
  } catch {
    // 忽略无效 JSON
  }
  return {};
}
const CF_RULE_LABELS = parseRuleLabels();

async function pollCloudflareEdgeEvents(isBackfill = false) {
  if (!CF_API_TOKEN || !CF_ZONE_ID) return;

  const until = new Date().toISOString();
  const windowMs = isBackfill ? 24 * 3_600_000 : 3 * 60_000;
  const since = new Date(Date.now() - windowMs).toISOString();
  const limit = isBackfill ? 100 : 50;
  const filterClause = CF_INCLUDE_LINK_MAZE
    ? 'datetime_geq: $s, datetime_lt: $u'
    : 'datetime_geq: $s, datetime_lt: $u, action_neq: "link_maze_injected"';

  const query = `query($z: string!, $s: Time!, $u: Time!) {
    viewer {
      zones(filter: { zoneTag: $z }) {
        fw: firewallEventsAdaptive(limit: ${limit}, filter: { ${filterClause} }, orderBy: [datetime_ASC]) {
          datetime action source clientIP clientCountryName clientRequestPath clientRequestHTTPMethodName userAgent ruleId rayName
        }
      }
    }
  }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${CF_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables: { z: CF_ZONE_ID, s: since, u: until } }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      cfLastError = `HTTP ${resp.status}`;
      return;
    }
    const json = await resp.json();
    if (Array.isArray(json?.errors) && json.errors.length > 0) {
      cfLastError = json.errors[0]?.message || 'graphql_error';
      return;
    }
    cfLastError = null;
    const events = json?.data?.viewer?.zones?.[0]?.fw;
    if (!Array.isArray(events)) return;

    const nowMs = Date.now();
    for (const item of events) {
      const action = String(item.action || '');
      if (!CF_INCLUDE_LINK_MAZE && action === 'link_maze_injected') continue;
      const ray = String(item.rayName || `${item.datetime}-${item.clientIP}-${item.clientRequestPath}`);
      if (seenCfRays.has(ray)) continue;
      seenCfRays.add(ray);
      if (seenCfRays.size > 1500) {
        const first = seenCfRays.values().next().value;
        if (first) seenCfRays.delete(first);
      }

      const ip = String(item.clientIP || '');
      if (!ip) continue;
      const ua = String(item.userAgent || '').slice(0, 200);
      const path = String(item.clientRequestPath || '/').slice(0, 180);
      const country = String(item.clientCountryName || '--').toUpperCase();
      const geo = resolveGeo(ip, '', '', '', country);
      const ruleId = String(item.ruleId || '');

      let threatCategory = 'waf_block';
      if (AI_BOT_UA_RE.test(ua)) threatCategory = 'ai_bot';
      else if (SCANNER_UA_RE.test(ua) || SCANNER_PATH_RE.test(path)) {
        threatCategory = 'scanner';
      } else if (item.source === 'ratelimit') {
        threatCategory = 'rate_flood';
      }

      const isBlock = action === 'block' || action === 'connection_close' || action === 'force_connection_close';
      const ruleName = CF_RULE_LABELS[ruleId] || `${item.source || 'WAF'}: ${action}`;
      const evTimeMs = Date.parse(item.datetime) || nowMs;
      const ev = {
        id: `cf-${ray}`,
        ts: isBackfill ? evTimeMs : nowMs,
        ip,
        lat: geo.lat,
        lon: geo.lon,
        city: geo.city,
        country: geo.country,
        bytes: 4096,
        rxBytes: 4096,
        txBytes: 0,
        direction: 'inbound',
        method: String(item.clientRequestHTTPMethodName || 'GET').slice(0, 12),
        path,
        status: isBlock ? 403 : 429,
        ua,
        persistent: false,
        source: 'cloudflare_edge',
        threatLevel: isBlock ? 'critical' : 'high',
        threatCategory,
        threatReason: `CF 边缘拦截 · ${ruleName}`,
      };
      totalCfEdgeReceived++;

      // 启动回溯时，超过 90 秒的历史拦截仅写入 24h 聚合快照，不刷屏实时弧线
      if (isBackfill && nowMs - evTimeMs > 90_000) {
        recordInto24h(ev);
      } else {
        ev.ts = nowMs;
        ingestAndBroadcast(ev);
      }
    }
    if (isBackfill && (wsClients.size > 0 || sseClients.size > 0)) {
      broadcastJson({ type: 'snapshot_24h', arcs: build24hSnapshot() }, 'snapshot_24h');
    }
  } catch (err) {
    cfLastError = err.message;
    console.error('[CF POLL WARN]', err.message);
  } finally {
    clearTimeout(timer);
  }
}

if (CF_API_TOKEN && CF_ZONE_ID) {
  console.log(`[OK] Cloudflare Edge WAF poller enabled (zone=${CF_ZONE_ID}, interval=${CF_POLL_MS}ms)`);
  setTimeout(() => pollCloudflareEdgeEvents(true), 1500).unref();
  setInterval(() => pollCloudflareEdgeEvents(false), CF_POLL_MS).unref();
} else {
  console.log('[INFO] Cloudflare Edge WAF poller standby (set CF_API_TOKEN in env to enable)');
}

// ---------- 2.5 极轻量服务器硬件遥测（直接读取 /proc 内存文件，零 fork，仅在有客户端观看时每 2s 采样） ----------
let prevCpu = null;
let prevDisk = null;
let prevNet = null;
let latestMetrics = null;

function readProcCpu() {
  const line = fs.readFileSync('/proc/stat', 'utf8').split('\n', 1)[0];
  const parts = line.trim().split(/\s+/).slice(1).map(Number);
  const idle = (parts[3] || 0) + (parts[4] || 0); // idle + iowait
  let total = 0;
  for (const n of parts) total += n || 0;
  return { idle, total };
}

function readProcMem() {
  const txt = fs.readFileSync('/proc/meminfo', 'utf8');
  const map = {};
  for (const line of txt.split('\n')) {
    const m = /^(\w+):\s+(\d+)/.exec(line);
    if (m) map[m[1]] = Number(m[2]); // kB
  }
  const totalKB = map.MemTotal || 1;
  const availKB = map.MemAvailable ?? (map.MemFree || 0) + (map.Buffers || 0) + (map.Cached || 0);
  const usedKB = Math.max(0, totalKB - availKB);
  const swapTotalKB = map.SwapTotal || 0;
  const swapFreeKB = map.SwapFree || 0;
  const swapUsedKB = Math.max(0, swapTotalKB - swapFreeKB);
  return {
    memUsedMB: Math.round(usedKB / 1024),
    memTotalMB: Math.round(totalKB / 1024),
    memPct: Number(((usedKB / totalKB) * 100).toFixed(1)),
    swapUsedMB: Math.round(swapUsedKB / 1024),
  };
}

const WHOLE_DISK_RE = /^(?:vd|sd|xvd)[a-z]$|^nvme\d+n\d+$/;
function readProcDisk() {
  const txt = fs.readFileSync('/proc/diskstats', 'utf8');
  let readSectors = 0;
  let writeSectors = 0;
  for (const line of txt.split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 10) continue;
    if (!WHOLE_DISK_RE.test(parts[2])) continue;
    readSectors += Number(parts[5]) || 0;
    writeSectors += Number(parts[9]) || 0;
  }
  return { readSectors, writeSectors, ts: Date.now() };
}

const SKIP_IFACE_RE = /^(?:lo|docker|br-|veth|virbr|wg|tailscale|tun|tap)/;
function readProcNet() {
  const txt = fs.readFileSync('/proc/net/dev', 'utf8');
  let rxBytes = 0;
  let txBytes = 0;
  for (const line of txt.split('\n').slice(2)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const iface = line.slice(0, idx).trim();
    if (!iface || SKIP_IFACE_RE.test(iface)) continue;
    const fields = line.slice(idx + 1).trim().split(/\s+/);
    if (fields.length < 10) continue;
    rxBytes += Number(fields[0]) || 0;
    txBytes += Number(fields[8]) || 0;
  }
  return { rxBytes, txBytes, ts: Date.now() };
}

function sampleServerMetrics() {
  try {
    const now = Date.now();
    const curCpu = readProcCpu();
    let cpuPct = latestMetrics?.cpuPct ?? 0;
    if (prevCpu) {
      const dTotal = curCpu.total - prevCpu.total;
      const dIdle = curCpu.idle - prevCpu.idle;
      if (dTotal > 0) cpuPct = Number((Math.max(0, Math.min(100, ((dTotal - dIdle) / dTotal) * 100))).toFixed(1));
    }
    prevCpu = curCpu;

    const mem = readProcMem();

    const curDisk = readProcDisk();
    let diskReadBps = 0;
    let diskWriteBps = 0;
    if (prevDisk) {
      const dt = Math.max(0.2, (curDisk.ts - prevDisk.ts) / 1000);
      diskReadBps = Math.max(0, Math.round(((curDisk.readSectors - prevDisk.readSectors) * 512) / dt));
      diskWriteBps = Math.max(0, Math.round(((curDisk.writeSectors - prevDisk.writeSectors) * 512) / dt));
    }
    prevDisk = curDisk;

    const curNet = readProcNet();
    let netRxMbps = 0;
    let netTxMbps = 0;
    if (prevNet) {
      const dt = Math.max(0.2, (curNet.ts - prevNet.ts) / 1000);
      netRxMbps = Number(Math.max(0, ((curNet.rxBytes - prevNet.rxBytes) * 8) / dt / 1_000_000).toFixed(2));
      netTxMbps = Number(Math.max(0, ((curNet.txBytes - prevNet.txBytes) * 8) / dt / 1_000_000).toFixed(2));
    }
    prevNet = curNet;

    latestMetrics = {
      ts: now,
      cpuPct,
      cpuCores: os.cpus().length,
      load1m: Number(os.loadavg()[0].toFixed(2)),
      ...mem,
      diskReadBps,
      diskWriteBps,
      netRxMbps,
      netTxMbps,
    };
    return latestMetrics;
  } catch {
    return latestMetrics;
  }
}

setInterval(() => {
  if (wsClients.size === 0 && sseClients.size === 0) {
    // 无人连接时清空基线，下次有人连接重新采样，期间 0 CPU 开销
    prevCpu = null;
    prevDisk = null;
    prevNet = null;
    return;
  }
  const m = sampleServerMetrics();
  if (m) broadcastJson({ type: 'server_metrics', metrics: m }, 'server_metrics');
}, 2000).unref();

// ---------- 3. HTTP / WebSocket / SSE 鉴权服务 ----------
function verifyTokenConstantTime(provided) {
  if (!provided || typeof provided !== 'string') return false;
  const a = Buffer.from(provided.trim(), 'utf8');
  const b = Buffer.from(MONITOR_TOKEN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAuthorized(req, urlObj, allowQuery = true) {
  let provided = '';
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) provided = auth.slice(7).trim();
  if (!provided && allowQuery) {
    provided = urlObj.searchParams.get('token') || '';
  }
  return verifyTokenConstantTime(provided);
}

const httpServer = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  // CORS 预检（用于浏览器 SSE 直连）
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
    });
    res.end();
    return;
  }

  if (!isAuthorized(req, urlObj)) {
    res.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'unauthorized' }));
    return;
  }

  if (urlObj.pathname === `${ROUTE_PREFIX}/health`) {
    const mem = process.memoryUsage();
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        ok: true,
        uptimeSec: Math.round(process.uptime()),
        rssMB: Number((mem.rss / 1_048_576).toFixed(1)),
        wsClients: wsClients.size,
        sseClients: sseClients.size,
        udpReceived: totalUdpReceived,
        cfEdgeReceived: totalCfEdgeReceived,
        cfEdgeEnabled: Boolean(CF_API_TOKEN && CF_ZONE_ID),
        cfLastError,
        geoCacheSize: geoCache.size,
        buckets24h: build24hSnapshot().length,
        latestMetrics: latestMetrics || sampleServerMetrics(),
      }),
    );
    return;
  }

  if (urlObj.pathname === `${ROUTE_PREFIX}/events`) {
    if (wsClients.size + sseClients.size >= MAX_CLIENTS) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'too_many_clients' }));
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    sseClients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'server_info', server: SERVER_NODE })}\n\n`);
    res.write(`event: snapshot_24h\ndata: ${JSON.stringify({ type: 'snapshot_24h', arcs: build24hSnapshot() })}\n\n`);
    const initM = sampleServerMetrics();
    if (initM) res.write(`event: server_metrics\ndata: ${JSON.stringify({ type: 'server_metrics', metrics: initM })}\n\n`);
    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not_found' }));
});

httpServer.on('upgrade', (req, socket) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname !== `${ROUTE_PREFIX}/ws`) {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  if (wsClients.size + sseClients.size >= MAX_CLIENTS || pendingWsAuth.size >= MAX_PENDING_AUTH) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  const wsKey = req.headers['sec-websocket-key'];
  if (!wsKey || typeof wsKey !== 'string') {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  // 支持 Authorization: Bearer（非浏览器客户端）；默认禁用 URL ?token=，推荐建连后首帧鉴权
  const preAuthed = isAuthorized(req, urlObj, WS_ALLOW_QUERY_TOKEN);

  const accept = crypto
    .createHash('sha1')
    .update(wsKey + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.setNoDelay(true);

  const client = { socket, alive: true, authed: false };
  const frameState = { buf: Buffer.alloc(0) };
  let authTimer = null;

  const rejectAuth = (reason = 'unauthorized') => {
    if (authTimer) {
      clearTimeout(authTimer);
      authTimer = null;
    }
    pendingWsAuth.delete(socket);
    wsClients.delete(client);
    if (!socket.destroyed && socket.writable) {
      try {
        socket.write(encodeWsFrame(0x1, Buffer.from(JSON.stringify({ type: 'auth_error', message: reason }), 'utf8')));
        socket.end(encodeWsCloseFrame(4001, reason));
      } catch {
        socket.destroy();
      }
    }
  };

  const completeAuth = () => {
    if (client.authed) return;
    if (authTimer) {
      clearTimeout(authTimer);
      authTimer = null;
    }
    pendingWsAuth.delete(socket);
    if (wsClients.size + sseClients.size >= MAX_CLIENTS) {
      rejectAuth('too_many_clients');
      return;
    }
    client.authed = true;
    wsClients.add(client);
    sendWsText(client, JSON.stringify({ type: 'auth_ok' }));
    sendWsText(client, JSON.stringify({ type: 'server_info', server: SERVER_NODE }));
    sendWsText(client, JSON.stringify({ type: 'snapshot_24h', arcs: build24hSnapshot() }));
    const initMetrics = sampleServerMetrics();
    if (initMetrics) sendWsText(client, JSON.stringify({ type: 'server_metrics', metrics: initMetrics }));
  };

  if (preAuthed) {
    completeAuth();
  } else {
    pendingWsAuth.add(socket);
    authTimer = setTimeout(() => rejectAuth('auth_timeout'), WS_AUTH_TIMEOUT_MS);
    authTimer.unref();
  }

  socket.on('data', (chunk) => {
    frameState.buf = frameState.buf.length > 0 ? Buffer.concat([frameState.buf, chunk]) : chunk;
    if (frameState.buf.length > 16384) {
      rejectAuth('frame_too_large');
      return;
    }
    consumeClientWsFrames(frameState, (opcode, payload) => {
      if (opcode === 0x8) {
        socket.end(encodeWsFrame(0x8, Buffer.alloc(0)));
        pendingWsAuth.delete(socket);
        wsClients.delete(client);
      } else if (opcode === 0x9) {
        if (!socket.destroyed && socket.writable) socket.write(encodeWsFrame(0xa, payload));
        client.alive = true;
      } else if (opcode === 0xa) {
        client.alive = true;
      } else if (opcode === 0x1 && !client.authed) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          if (msg && msg.type === 'auth' && verifyTokenConstantTime(msg.token)) {
            completeAuth();
            return;
          }
        } catch {
          // 非法 JSON 视为鉴权失败
        }
        rejectAuth('invalid_token');
      }
    });
  });

  const cleanup = () => {
    if (authTimer) {
      clearTimeout(authTimer);
      authTimer = null;
    }
    pendingWsAuth.delete(socket);
    wsClients.delete(client);
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

// 心跳保活（每 25s 发 WS Ping 与 SSE 注释）+ 每 60s 刷新 24h 快照
setInterval(() => {
  for (const client of wsClients) {
    if (!client.alive) {
      client.socket.destroy();
      wsClients.delete(client);
      continue;
    }
    client.alive = false;
    try {
      client.socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
    } catch {
      client.socket.destroy();
      wsClients.delete(client);
    }
  }
  for (const res of sseClients) {
    try {
      res.write(': keepalive\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25_000).unref();

setInterval(() => {
  if (wsClients.size > 0 || sseClients.size > 0) {
    broadcastJson({ type: 'snapshot_24h', arcs: build24hSnapshot() }, 'snapshot_24h');
  }
}, 60_000).unref();

httpServer.listen(HTTP_PORT, HTTP_HOST, () => {
  console.log(`[OK] WS/SSE relay listening on http://${HTTP_HOST}:${HTTP_PORT}${ROUTE_PREFIX}/{ws,events,health}`);
});

function shutdown() {
  for (const c of wsClients) c.socket.destroy();
  for (const r of sseClients) r.end();
  udpServer.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
