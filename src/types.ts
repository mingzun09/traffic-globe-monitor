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
    label: '轻量流量',
    rangeText: '< 50 KB',
    hex: '#38bdf8',
    colorInt: 0x38bdf8,
    arcRadius: 0.0022,
  },
  medium: {
    key: 'medium',
    label: '常规业务',
    rangeText: '50 KB – 1 MB',
    hex: '#34d399',
    colorInt: 0x34d399,
    arcRadius: 0.003,
  },
  large: {
    key: 'large',
    label: '中高流量',
    rangeText: '1 – 5 MB',
    hex: '#fbbf24',
    colorInt: 0xfbbf24,
    arcRadius: 0.004,
  },
  xlarge: {
    key: 'xlarge',
    label: '大包突发',
    rangeText: '> 5 MB',
    hex: '#fb923c',
    colorInt: 0xfb923c,
    arcRadius: 0.0052,
  },
  threat: {
    key: 'threat',
    label: '威胁 / 攻击',
    rangeText: 'WAF / 扫描 / 洪峰',
    hex: '#f43f5e',
    colorInt: 0xf43f5e,
    arcRadius: 0.0048,
  },
};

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

/**
 * 1 分钟（60s）多段式透明度衰减：
 * 0–10s  : 1.00（高亮峰值）
 * 10–25s : 0.78（强可见）
 * 25–40s : 0.52（中度衰减）
 * 40–52s : 0.26（弱余晖）
 * 52–60s : 0.10（极弱残影，并在末尾平滑归零）
 * >= 60s : 0.00（彻底消失）
 */
export interface FadeStageInfo {
  opacity: number;
  stageIndex: number; // 1..5, 0 = expired
  stageLabel: string;
}

const FADE_SEGMENTS: Array<{ maxSec: number; opacity: number; label: string }> = [
  { maxSec: 10, opacity: 1.0, label: '段 1 · 高亮 (0–10s)' },
  { maxSec: 25, opacity: 0.78, label: '段 2 · 清晰 (10–25s)' },
  { maxSec: 40, opacity: 0.52, label: '段 3 · 衰减 (25–40s)' },
  { maxSec: 52, opacity: 0.26, label: '段 4 · 余晖 (40–52s)' },
  { maxSec: 60, opacity: 0.1, label: '段 5 · 残影 (52–60s)' },
];

export function computeOneMinuteFade(ageSec: number): FadeStageInfo {
  if (ageSec < 0) return { opacity: 1, stageIndex: 1, stageLabel: FADE_SEGMENTS[0].label };
  if (ageSec >= 60) return { opacity: 0, stageIndex: 0, stageLabel: '已消失' };

  for (let i = 0; i < FADE_SEGMENTS.length; i++) {
    const seg = FADE_SEGMENTS[i];
    if (ageSec < seg.maxSec) {
      // 在最后 2 秒（58–60s）平滑淡出到 0，避免突兀闪灭
      if (i === FADE_SEGMENTS.length - 1 && ageSec > 58) {
        const t = (60 - ageSec) / 2;
        return { opacity: seg.opacity * Math.max(0, t), stageIndex: i + 1, stageLabel: seg.label };
      }
      return { opacity: seg.opacity, stageIndex: i + 1, stageLabel: seg.label };
    }
  }
  return { opacity: 0, stageIndex: 0, stageLabel: '已消失' };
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

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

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

/** 返回顶部实时时钟所需的结构化日期、时间与本地时区偏移 */
export function formatHudClock(tsMs: number): { dateText: string; timeText: string; iso: string } {
  const d = new Date(tsMs);
  const yyyy = d.getFullYear();
  const mm = pad2(d.getMonth() + 1);
  const dd = pad2(d.getDate());
  const wk = WEEKDAY_LABELS[d.getDay()];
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
  label: '服务器',
  city: '香港 / 示例节点',
  country: 'HK',
  lat: 22.3193,
  lon: 114.1694,
};
