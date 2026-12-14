import { dict, t } from './i18n';

export type ThreatLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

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

/** 格式化为完整本地日期时间：YYYY-MM-DD HH:mm:ss */
export function formatDateTime(tsMs: number): string {
  const d = new Date(tsMs);
  if (Number.isNaN(d.getTime())) return '--';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** 格式化为时分秒：HH:mm:ss */
export function formatTimeOnly(tsMs: number): string {
  const d = new Date(tsMs);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** 返回顶部实时时钟所需的多语言日期、时间与本地时区偏移 */
export function formatHudClock(tsMs: number): { dateText: string; timeText: string; iso: string } {
  const d = new Date(tsMs);
  const yyyy = d.getFullYear();
  const mm = pad2(d.getMonth() + 1);
  const dd = pad2(d.getDate());
  const wk = dict().weekdays[d.getDay()];
  const hh = pad2(d.getHours());
  const mi = pad2(d.getMinutes());
  const ss = pad2(d.getSeconds());
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = Math.floor(absMin / 60);
  const offM = absMin % 60;
  const tz = offM === 0 ? `UTC${sign}${offH}` : `UTC${sign}${offH}:${pad2(offM)}`;
  return {
    dateText: `${yyyy}-${mm}-${dd} ${wk} · ${tz}`,
    timeText: `${hh}:${mi}:${ss}`,
    iso: d.toISOString(),
  };
}

export const DEFAULT_SERVER: ServerNode = {
  ip: '203.0.113.10',
  label: 'Origin',
  city: 'Hong Kong',
  country: 'HK',
  lat: 22.3193,
  lon: 114.1694,
};
