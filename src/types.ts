import { dict, getLocale, t, type LocaleCode } from './i18n';

export type ThreatLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

export type TrafficDirection = 'inbound' | 'outbound';

export type TrafficTierKey = 'small' | 'medium' | 'large' | 'xlarge' | 'threat';

export interface ServerNode {
  ip: string;
  label: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  cfEdgeEnabled?: boolean;
}

export interface ServerMetrics {
  ts: number;
  cpuPct: number;
  cpuCores: number;
  load1m: number;
  memUsedMB: number;
  memTotalMB: number;
  memPct: number;
  swapUsedMB: number;
  diskReadBps: number;
  diskWriteBps: number;
  netRxMbps: number;
  netTxMbps: number;
}

export interface TrafficEvent {
  id: string;
  ts: number; // ms epoch
  ip: string;
  lat: number;
  lon: number;
  city: string;
  country: string;
  asn?: string;
  bytes: number;
  rxBytes?: number; // 入站/接收字节数 (Client -> Server)
  txBytes?: number; // 出站/发送字节数 (Server -> Client)
  direction?: TrafficDirection;
  method: string;
  path: string;
  status: number;
  ua: string;
  persistent?: boolean; // 非持续连接严格最多展示 60s
  source?: 'origin' | 'cloudflare_edge';
  threatLevel: ThreatLevel;
  threatCategory?: 'scanner' | 'rate_flood' | 'ai_bot' | 'waf_block' | 'anomaly';
  threatReason?: string;
}

export interface Aggregate24hArc {
  id: string;
  ip: string;
  lat: number;
  lon: number;
  city: string;
  country: string;
  totalBytes: number;
  requestCount: number;
  threatCount: number;
  maxThreatLevel: ThreatLevel;
  lastSeenTs: number;
  topPath: string;
}

export interface GeoUpdateMessage {
  ip: string;
  prefix?: string;
  lat: number;
  lon: number;
  baseLat?: number;
  baseLon?: number;
  city: string;
  country: string;
}

function fnv32(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 将 IPv4 归一化为 /24、IPv6 归一化为 /48，与 Go 采集端子网前缀键保持一致 */
export function ipSubnetKey(rawIp: string): string {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return '';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    return ip;
  }
  if (ip.includes(':')) {
    // 展开缩写 IPv6 取前 3 组 (48-bit)
    const [leftRaw, rightRaw] = ip.split('::');
    const left = leftRaw ? leftRaw.split(':').filter(Boolean) : [];
    const right = rightRaw ? rightRaw.split(':').filter(Boolean) : [];
    const missing = rightRaw !== undefined ? Math.max(0, 8 - left.length - right.length) : 0;
    const full = [...left, ...new Array<string>(missing).fill('0'), ...right]
      .slice(0, 8)
      .map((g) => g.padStart(4, '0'));
    if (full.length >= 3) return `${full[0]}:${full[1]}:${full[2]}::/48`;
  }
  return ip;
}

/**
 * 基于精确 IP 做黄金角余弦校正微散列（默认 3.5~14 km 同城范围）：
 * - 同一 IP 始终稳定落在同一精确点位；
 * - 同城不同 IP 均匀分散在都会区域内，彻底杜绝多 IP 重叠在单像素。
 */
export function applyDeterministicIpSpread(
  ip: string,
  baseLat: number,
  baseLon: number,
  minDeg = 0.032,
  maxDeg = 0.135,
): { lat: number; lon: number } {
  const h1 = fnv32(ip);
  const h2 = fnv32(`tgm-lon:${ip}`);
  const u1 = h1 / 4294967295;
  const u2 = h2 / 4294967295;
  const r = minDeg + (maxDeg - minDeg) * Math.sqrt(u1);
  const theta = u2 * Math.PI * 2;
  const dLat = r * Math.sin(theta);
  const cosLat = Math.max(0.28, Math.cos((baseLat * Math.PI) / 180));
  const dLon = (r * Math.cos(theta)) / cosLat;
  return {
    lat: Math.max(-85, Math.min(85, baseLat + dLat)),
    lon: Math.max(-180, Math.min(180, baseLon + dLon)),
  };
}

export interface FeedConfig {
  mode: 'sim' | 'ws' | 'sse';
  endpoint: string;
  token: string;
  simIntensity: 'low' | 'normal' | 'surge';
}

export interface ConnectionKeyPayload {
  v: number;
  m: 'ws' | 'sse';
  u: string;
  t: string;
  n?: string;
  ip?: string;
}

/** 生成与 Go 守护进程 `tgm-agent key` 完全字节兼容的 `tgm1_` 一键接入密钥 */
export function encodeConnectionKey(payload: ConnectionKeyPayload): string {
  const utf8 = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (let i = 0; i < utf8.length; i++) {
    bin += String.fromCharCode(utf8[i]);
  }
  const b64url = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `tgm1_${b64url}`;
}

/** 解析 `tgm1_` 一键接入密钥（自动清理终端换行与首尾引号空白） */
export function decodeConnectionKey(rawInput: string): ConnectionKeyPayload | null {
  const cleaned = rawInput.trim().replace(/^['"`]|['"`]$/g, '').replace(/\s+/g, '');
  if (!cleaned.startsWith('tgm1_')) return null;
  const body = cleaned.slice(5);
  if (!body) return null;
  try {
    let b64 = body.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ConnectionKeyPayload>;
    if ((parsed.m !== 'ws' && parsed.m !== 'sse') || typeof parsed.u !== 'string' || !parsed.u.trim()) {
      return null;
    }
    return {
      v: typeof parsed.v === 'number' ? parsed.v : 1,
      m: parsed.m,
      u: parsed.u.trim(),
      t: typeof parsed.t === 'string' ? parsed.t.trim() : '',
      n: typeof parsed.n === 'string' && parsed.n.trim() ? parsed.n.trim() : undefined,
      ip: typeof parsed.ip === 'string' && parsed.ip.trim() ? parsed.ip.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export interface TierStyle {
  key: TrafficTierKey;
  label: string;
  rangeText: string;
  hex: string;
  colorInt: number;
  arcRadius: number;
}

export const TRAFFIC_TIERS: Record<TrafficTierKey, TierStyle> = {
  small: {
    key: 'small',
    label: 'Light',
    rangeText: '< 50 KB',
    hex: '#38bdf8',
    colorInt: 0x38bdf8,
    arcRadius: 0.002,
  },
  medium: {
    key: 'medium',
    label: 'Standard',
    rangeText: '50 KB – 1 MB',
    hex: '#34d399',
    colorInt: 0x34d399,
    arcRadius: 0.0028,
  },
  large: {
    key: 'large',
    label: 'Elevated',
    rangeText: '1 – 5 MB',
    hex: '#f59e0b',
    colorInt: 0xf59e0b,
    arcRadius: 0.0038,
  },
  xlarge: {
    key: 'xlarge',
    label: 'Heavy',
    rangeText: '> 5 MB',
    hex: '#f97316',
    colorInt: 0xf97316,
    arcRadius: 0.0048,
  },
  threat: {
    key: 'threat',
    label: 'Threat',
    rangeText: 'WAF / Scan / 429',
    hex: '#f43f5e',
    colorInt: 0xf43f5e,
    arcRadius: 0.0044,
  },
};

export function getTierLabel(key: TrafficTierKey): string {
  switch (key) {
    case 'small':
      return t('tierSmall');
    case 'medium':
      return t('tierMedium');
    case 'large':
      return t('tierLarge');
    case 'xlarge':
      return t('tierXlarge');
    case 'threat':
      return t('tierThreat');
  }
}

export function getTierRange(key: TrafficTierKey): string {
  if (key === 'threat') return t('tierThreatRange');
  return TRAFFIC_TIERS[key].rangeText;
}

export function classifyTrafficTier(bytes: number, threatLevel: ThreatLevel): TierStyle {
  if (threatLevel === 'high' || threatLevel === 'critical') {
    return TRAFFIC_TIERS.threat;
  }
  if (bytes >= 5 * 1024 * 1024) return TRAFFIC_TIERS.xlarge;
  if (bytes >= 1024 * 1024) return TRAFFIC_TIERS.large;
  if (bytes >= 50 * 1024) return TRAFFIC_TIERS.medium;
  return TRAFFIC_TIERS.small;
}

export function resolveEventDirection(ev: TrafficEvent): TrafficDirection {
  if (ev.direction === 'inbound' || ev.direction === 'outbound') return ev.direction;
  if (ev.threatLevel === 'high' || ev.threatLevel === 'critical') return 'inbound';
  if ((ev.rxBytes ?? 0) > (ev.txBytes ?? 0)) return 'inbound';
  return ev.method === 'POST' || ev.method === 'PUT' || ev.method === 'PATCH' ? 'inbound' : 'outbound';
}

export interface ArcVisualStyle {
  direction: TrafficDirection;
  tierKey: TrafficTierKey;
  hex: string;
  colorInt: number;
  pulseColorInt: number;
  arcRadius: number;
}

/** 根据方向（接收/发送）、流量大小与威胁等级决定 3D 弧线颜色、脉冲色与粗细 */
export function resolveArcVisualStyle(ev: TrafficEvent): ArcVisualStyle {
  const direction = resolveEventDirection(ev);
  const tier = classifyTrafficTier(ev.bytes, ev.threatLevel);
  if (tier.key === 'threat') {
    return {
      direction: 'inbound',
      tierKey: 'threat',
      hex: '#f43f5e',
      colorInt: 0xf43f5e,
      pulseColorInt: 0xffb4c2,
      arcRadius: tier.arcRadius,
    };
  }
  if (direction === 'outbound') {
    // 发送数据（服务器 → 客户端）：翠绿 → 琥珀金 → 暖橙
    if (tier.key === 'xlarge') {
      return { direction, tierKey: tier.key, hex: '#fb923c', colorInt: 0xfb923c, pulseColorInt: 0xffedd5, arcRadius: tier.arcRadius };
    }
    if (tier.key === 'large') {
      return { direction, tierKey: tier.key, hex: '#f59e0b', colorInt: 0xf59e0b, pulseColorInt: 0xfef3c7, arcRadius: tier.arcRadius };
    }
    if (tier.key === 'medium') {
      return { direction, tierKey: tier.key, hex: '#34d399', colorInt: 0x34d399, pulseColorInt: 0xd1fae5, arcRadius: tier.arcRadius };
    }
    return { direction, tierKey: tier.key, hex: '#2dd4bf', colorInt: 0x2dd4bf, pulseColorInt: 0xccfbf1, arcRadius: tier.arcRadius };
  }
  // 接收数据（客户端 → 服务器）：天青 → 湛蓝 → 靛紫
  if (tier.key === 'xlarge') {
    return { direction, tierKey: tier.key, hex: '#c084fc', colorInt: 0xc084fc, pulseColorInt: 0xf3e8ff, arcRadius: tier.arcRadius };
  }
  if (tier.key === 'large') {
    return { direction, tierKey: tier.key, hex: '#818cf8', colorInt: 0x818cf8, pulseColorInt: 0xe0e7ff, arcRadius: tier.arcRadius };
  }
  if (tier.key === 'medium') {
    return { direction, tierKey: tier.key, hex: '#60a5fa', colorInt: 0x60a5fa, pulseColorInt: 0xdbeafe, arcRadius: tier.arcRadius };
  }
  return { direction, tierKey: tier.key, hex: '#38bdf8', colorInt: 0x38bdf8, pulseColorInt: 0xe0f2fe, arcRadius: tier.arcRadius };
}

export function classify24hTier(totalBytes: number, threatCount: number, maxThreat: ThreatLevel): TierStyle {
  if (threatCount >= 20 || maxThreat === 'critical') return TRAFFIC_TIERS.threat;
  if (totalBytes >= 500 * 1024 * 1024) return TRAFFIC_TIERS.xlarge;
  if (totalBytes >= 100 * 1024 * 1024) return TRAFFIC_TIERS.large;
  if (totalBytes >= 15 * 1024 * 1024) return TRAFFIC_TIERS.medium;
  return TRAFFIC_TIERS.small;
}

export interface FadeStageInfo {
  opacity: number;
  stageIndex: number; // 1..5, 0 = expired
  stageLabel: string;
}

const FADE_SEGMENTS: Array<{
  maxSec: number;
  opacity: number;
  labelKey: 'fadeS1' | 'fadeS2' | 'fadeS3' | 'fadeS4' | 'fadeS5';
}> = [
  { maxSec: 10, opacity: 1.0, labelKey: 'fadeS1' },
  { maxSec: 25, opacity: 0.78, labelKey: 'fadeS2' },
  { maxSec: 40, opacity: 0.52, labelKey: 'fadeS3' },
  { maxSec: 52, opacity: 0.26, labelKey: 'fadeS4' },
  { maxSec: 60, opacity: 0.1, labelKey: 'fadeS5' },
];

export function computeOneMinuteFade(ageSec: number): FadeStageInfo {
  if (ageSec < 0) return { opacity: 1, stageIndex: 1, stageLabel: t(FADE_SEGMENTS[0].labelKey) };
  if (ageSec >= 60) return { opacity: 0, stageIndex: 0, stageLabel: t('fadeExpired') };

  for (let i = 0; i < FADE_SEGMENTS.length; i++) {
    const seg = FADE_SEGMENTS[i];
    if (ageSec < seg.maxSec) {
      if (i === FADE_SEGMENTS.length - 1 && ageSec > 58) {
        const k = (60 - ageSec) / 2;
        return { opacity: seg.opacity * Math.max(0, k), stageIndex: i + 1, stageLabel: t(seg.labelKey) };
      }
      return { opacity: seg.opacity, stageIndex: i + 1, stageLabel: t(seg.labelKey) };
    }
  }
  return { opacity: 0, stageIndex: 0, stageLabel: t('fadeExpired') };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRateBps(bps: number): string {
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 读取浏览器暴露的操作系统 IANA 时区（如 Asia/Shanghai、Asia/Tokyo、America/New_York） */
export function detectSystemTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === 'string') return tz;
  } catch {
    // ignore
  }
  return 'UTC';
}

let cachedTzName = '';
let cachedTzFormatter: Intl.DateTimeFormat | null = null;

function getSystemPartsFormatter(): { tz: string; fmt: Intl.DateTimeFormat } {
  const tz = detectSystemTimeZone();
  if (tz !== cachedTzName || !cachedTzFormatter) {
    cachedTzName = tz;
    cachedTzFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'shortOffset',
    });
  }
  return { tz, fmt: cachedTzFormatter };
}

const EN_WEEKDAY_IDX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function extractTzDateParts(tsMs: number): {
  yyyy: string;
  mm: string;
  dd: string;
  hh: string;
  mi: string;
  ss: string;
  wkIdx: number;
  offsetLabel: string;
  tz: string;
} | null {
  const d = new Date(tsMs);
  if (Number.isNaN(d.getTime())) return null;
  const { tz, fmt } = getSystemPartsFormatter();
  const parts = fmt.formatToParts(d);
  let yyyy = '';
  let mm = '';
  let dd = '';
  let hh = '';
  let mi = '';
  let ss = '';
  let wkShort = '';
  let tzOffset = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    switch (p.type) {
      case 'year':
        yyyy = p.value;
        break;
      case 'month':
        mm = p.value;
        break;
      case 'day':
        dd = p.value;
        break;
      case 'hour':
        hh = p.value === '24' ? '00' : p.value;
        break;
      case 'minute':
        mi = p.value;
        break;
      case 'second':
        ss = p.value;
        break;
      case 'weekday':
        wkShort = p.value;
        break;
      case 'timeZoneName':
        tzOffset = p.value.replace('GMT', 'UTC');
        break;
    }
  }
  if (!tzOffset || tzOffset === 'UTC') {
    const offMin = -d.getTimezoneOffset();
    const sign = offMin >= 0 ? '+' : '-';
    const absM = Math.abs(offMin);
    const oh = Math.floor(absM / 60);
    const om = absM % 60;
    tzOffset = om === 0 ? `UTC${sign}${oh}` : `UTC${sign}${oh}:${pad2(om)}`;
  }
  return {
    yyyy,
    mm,
    dd,
    hh,
    mi,
    ss,
    wkIdx: EN_WEEKDAY_IDX[wkShort] ?? d.getDay(),
    offsetLabel: tzOffset,
    tz,
  };
}

/** 按浏览器系统时区格式化完整日期时间：YYYY-MM-DD HH:mm:ss */
export function formatDateTime(tsMs: number): string {
  const p = extractTzDateParts(tsMs);
  if (!p) return '--';
  return `${p.yyyy}-${p.mm}-${p.dd} ${p.hh}:${p.mi}:${p.ss}`;
}

/** 按浏览器系统时区格式化时分秒：HH:mm:ss */
export function formatTimeOnly(tsMs: number): string {
  const p = extractTzDateParts(tsMs);
  if (!p) return '--:--:--';
  return `${p.hh}:${p.mi}:${p.ss}`;
}

/** 返回顶部实时时钟所需的多语言日期、时间与系统 IANA 时区标识 */
export function formatHudClock(tsMs: number): { dateText: string; timeText: string; tzFull: string; iso: string } {
  const d = new Date(tsMs);
  const p = extractTzDateParts(tsMs);
  if (!p) {
    return { dateText: '----/--/--', timeText: '--:--:--', tzFull: 'UTC', iso: '' };
  }
  const wk = dict().weekdays[p.wkIdx];
  const shortZone = p.tz.includes('/') ? p.tz.split('/').pop()!.replace(/_/g, ' ') : p.tz;
  return {
    dateText: `${p.yyyy}-${p.mm}-${p.dd} ${wk} · ${p.offsetLabel}`,
    timeText: `${p.hh}:${p.mi}:${p.ss}`,
    tzFull: `${p.tz} (${p.offsetLabel} · ${shortZone})`,
    iso: d.toISOString(),
  };
}

/** 按用户浏览器的系统时区与语言，自动匹配最贴近用户所在区域的演示预览源站节点 */
export function resolvePreviewServerByEnv(tz = detectSystemTimeZone(), locale: LocaleCode = getLocale()): ServerNode {
  const z = tz.toLowerCase();
  const label = t('serverDefaultLabel');

  if (z.includes('tokyo') || (z === 'utc' && locale === 'ja')) {
    return { ip: '203.0.113.81', label, city: 'Tokyo', country: 'JP', lat: 35.6762, lon: 139.6503 };
  }
  if (z.includes('taipei')) {
    return { ip: '203.0.113.88', label, city: 'Taipei', country: 'TW', lat: 25.033, lon: 121.5654 };
  }
  if (z.includes('hong_kong') || z.includes('macau')) {
    return { ip: '203.0.113.10', label, city: 'Hong Kong', country: 'HK', lat: 22.3193, lon: 114.1694 };
  }
  if (z.includes('shanghai') || z.includes('chongqing') || z.includes('harbin') || z.includes('urumqi') || z.includes('beijing')) {
    if (locale === 'zh-TW') {
      return { ip: '203.0.113.88', label, city: 'Taipei', country: 'TW', lat: 25.033, lon: 121.5654 };
    }
    return { ip: '203.0.113.28', label, city: 'Shanghai', country: 'CN', lat: 31.2304, lon: 121.4737 };
  }
  if (z.includes('seoul')) {
    return { ip: '203.0.113.82', label, city: 'Seoul', country: 'KR', lat: 37.5665, lon: 126.978 };
  }
  if (z.includes('singapore') || z.includes('kuala_lumpur') || z.includes('bangkok') || z.includes('jakarta') || z.includes('manila')) {
    return { ip: '203.0.113.65', label, city: 'Singapore', country: 'SG', lat: 1.3521, lon: 103.8198 };
  }
  if (z.startsWith('australia/') || z.includes('auckland')) {
    return { ip: '203.0.113.61', label, city: 'Sydney', country: 'AU', lat: -33.8688, lon: 151.2093 };
  }
  if (z.includes('london') || z.includes('dublin') || z.includes('lisbon')) {
    return { ip: '203.0.113.44', label, city: 'London', country: 'GB', lat: 51.5074, lon: -0.1278 };
  }
  if (z.startsWith('europe/')) {
    return { ip: '203.0.113.49', label, city: 'Frankfurt', country: 'DE', lat: 50.1109, lon: 8.6821 };
  }
  if (z.includes('los_angeles') || z.includes('vancouver') || z.includes('phoenix') || z.includes('denver') || z.includes('tijuana')) {
    return { ip: '203.0.113.19', label, city: 'Seattle', country: 'US', lat: 47.6062, lon: -122.3321 };
  }
  if (z.includes('sao_paulo') || z.includes('buenos_aires') || z.includes('santiago')) {
    return { ip: '203.0.113.55', label, city: 'Sao Paulo', country: 'BR', lat: -23.5505, lon: -46.6333 };
  }
  if (z.startsWith('america/')) {
    return { ip: '203.0.113.21', label, city: 'New York', country: 'US', lat: 40.7128, lon: -74.006 };
  }
  if (locale === 'ja') {
    return { ip: '203.0.113.81', label, city: 'Tokyo', country: 'JP', lat: 35.6762, lon: 139.6503 };
  }
  if (locale === 'zh-CN') {
    return { ip: '203.0.113.28', label, city: 'Shanghai', country: 'CN', lat: 31.2304, lon: 121.4737 };
  }
  if (locale === 'zh-TW') {
    return { ip: '203.0.113.88', label, city: 'Taipei', country: 'TW', lat: 25.033, lon: 121.5654 };
  }
  return { ...DEFAULT_SERVER, label };
}

export const DEFAULT_SERVER: ServerNode = {
  ip: '203.0.113.10',
  label: 'Origin',
  city: 'Hong Kong',
  country: 'HK',
  lat: 22.3193,
  lon: 114.1694,
};
