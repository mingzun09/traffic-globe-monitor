import { localizeCity, t } from './i18n';
import {
  applyDeterministicIpSpread,
  type Aggregate24hArc,
  type FeedConfig,
  type GeoUpdateMessage,
  type ServerMetrics,
  type ServerNode,
  type TrafficEvent,
} from './types';

interface GeoSeed {
  cityKey: string;
  country: string;
  lat: number;
  lon: number;
  ipPrefix: string;
  asn: string;
  weight: number;
  threatBias?: number;
}

const GEO_SEEDS: GeoSeed[] = [
  // 中国大陆 26 个主要省市都会节点（采用与各省真实归属一致的运营商网段）
  { cityKey: 'Beijing', country: 'CN', lat: 39.9042, lon: 116.4074, ipPrefix: '123.125.', asn: 'AS4808 China Unicom', weight: 12 },
  { cityKey: 'Tianjin', country: 'CN', lat: 39.0842, lon: 117.2009, ipPrefix: '111.160.', asn: 'AS4837 China Unicom', weight: 5 },
  { cityKey: 'Shanghai', country: 'CN', lat: 31.2304, lon: 121.4737, ipPrefix: '101.89.', asn: 'AS4812 China Telecom', weight: 12 },
  { cityKey: 'Guangzhou', country: 'CN', lat: 23.1291, lon: 113.2644, ipPrefix: '113.108.', asn: 'AS4134 ChinaNet', weight: 12 },
  { cityKey: 'Shenzhen', country: 'CN', lat: 22.5431, lon: 114.0579, ipPrefix: '119.147.', asn: 'AS4134 ChinaNet', weight: 11 },
  { cityKey: 'Foshan', country: 'CN', lat: 23.0215, lon: 113.1214, ipPrefix: '112.96.', asn: 'AS17623 China Unicom', weight: 4 },
  { cityKey: 'Hangzhou', country: 'CN', lat: 30.2741, lon: 120.1551, ipPrefix: '115.236.', asn: 'AS4134 ChinaNet', weight: 9 },
  { cityKey: 'Ningbo', country: 'CN', lat: 29.8683, lon: 121.5440, ipPrefix: '122.227.', asn: 'AS4134 ChinaNet', weight: 5 },
  { cityKey: 'Nanjing', country: 'CN', lat: 32.0603, lon: 118.7969, ipPrefix: '114.222.', asn: 'AS4134 ChinaNet', weight: 8 },
  { cityKey: 'Suzhou', country: 'CN', lat: 31.2989, lon: 120.5853, ipPrefix: '58.210.', asn: 'AS4134 ChinaNet', weight: 6 },
  { cityKey: 'Hefei', country: 'CN', lat: 31.8206, lon: 117.2272, ipPrefix: '36.6.', asn: 'AS4134 ChinaNet', weight: 5 },
  { cityKey: 'Chengdu', country: 'CN', lat: 30.5728, lon: 104.0668, ipPrefix: '118.117.', asn: 'AS4134 ChinaNet', weight: 9 },
  { cityKey: 'Chongqing', country: 'CN', lat: 29.5630, lon: 106.5516, ipPrefix: '183.230.', asn: 'AS9808 China Mobile', weight: 7 },
  { cityKey: 'Wuhan', country: 'CN', lat: 30.5928, lon: 114.3055, ipPrefix: '111.172.', asn: 'AS4134 ChinaNet', weight: 8 },
  { cityKey: 'Changsha', country: 'CN', lat: 28.2282, lon: 112.9388, ipPrefix: '113.240.', asn: 'AS4134 ChinaNet', weight: 6 },
  { cityKey: 'Zhengzhou', country: 'CN', lat: 34.7466, lon: 113.6253, ipPrefix: '115.60.', asn: 'AS4837 China Unicom', weight: 7 },
  { cityKey: 'Xian', country: 'CN', lat: 34.3416, lon: 108.9398, ipPrefix: '36.44.', asn: 'AS4134 ChinaNet', weight: 7 },
  { cityKey: 'Qingdao', country: 'CN', lat: 36.0671, lon: 120.3826, ipPrefix: '27.223.', asn: 'AS4837 China Unicom', weight: 6 },
  { cityKey: 'Jinan', country: 'CN', lat: 36.6512, lon: 117.1201, ipPrefix: '119.164.', asn: 'AS4837 China Unicom', weight: 5 },
  { cityKey: 'Shenyang', country: 'CN', lat: 41.8057, lon: 123.4315, ipPrefix: '113.224.', asn: 'AS4837 China Unicom', weight: 5 },
  { cityKey: 'Harbin', country: 'CN', lat: 45.8038, lon: 126.5350, ipPrefix: '111.40.', asn: 'AS9808 China Mobile', weight: 4 },
  { cityKey: 'Fuzhou', country: 'CN', lat: 26.0745, lon: 119.2965, ipPrefix: '117.25.', asn: 'AS4134 ChinaNet', weight: 5 },
  { cityKey: 'Xiamen', country: 'CN', lat: 24.4798, lon: 118.0894, ipPrefix: '110.87.', asn: 'AS4134 ChinaNet', weight: 4 },
  { cityKey: 'Nanning', country: 'CN', lat: 22.8170, lon: 108.3665, ipPrefix: '117.181.', asn: 'AS9808 China Mobile', weight: 4 },
  { cityKey: 'Kunming', country: 'CN', lat: 25.0389, lon: 102.7183, ipPrefix: '116.52.', asn: 'AS4134 ChinaNet', weight: 4 },
  { cityKey: 'Guiyang', country: 'CN', lat: 26.6470, lon: 106.6302, ipPrefix: '58.42.', asn: 'AS4134 ChinaNet', weight: 4 },
  { cityKey: 'Taiyuan', country: 'CN', lat: 37.8706, lon: 112.5489, ipPrefix: '111.52.', asn: 'AS9808 China Mobile', weight: 4 },
  { cityKey: 'Urumqi', country: 'CN', lat: 43.8256, lon: 87.6168, ipPrefix: '124.117.', asn: 'AS4134 ChinaNet', weight: 3 },
  // 亚太 / 欧美 / 南美 / 中东 / 非洲 16 个全球主要枢纽节点
  { cityKey: 'Tokyo', country: 'JP', lat: 35.6762, lon: 139.6503, ipPrefix: '133.242.', asn: 'AS9370 SAKURA', weight: 4 },
  { cityKey: 'Osaka', country: 'JP', lat: 34.6937, lon: 135.5023, ipPrefix: '160.16.', asn: 'AS9370 SAKURA', weight: 2 },
  { cityKey: 'Singapore', country: 'SG', lat: 1.3521, lon: 103.8198, ipPrefix: '128.199.', asn: 'AS14061 DigitalOcean', weight: 4, threatBias: 0.35 },
  { cityKey: 'Taipei', country: 'TW', lat: 25.0330, lon: 121.5654, ipPrefix: '114.32.', asn: 'AS3462 HiNet', weight: 3 },
  { cityKey: 'Seoul', country: 'KR', lat: 37.5665, lon: 126.9780, ipPrefix: '121.135.', asn: 'AS4766 Korea Telecom', weight: 3 },
  { cityKey: 'Seattle', country: 'US', lat: 47.6062, lon: -122.3321, ipPrefix: '52.43.', asn: 'AS16509 AWS', weight: 4, threatBias: 0.45 },
  { cityKey: 'Los Angeles', country: 'US', lat: 34.0522, lon: -118.2437, ipPrefix: '45.79.', asn: 'AS63949 Linode', weight: 4, threatBias: 0.45 },
  { cityKey: 'San Jose', country: 'US', lat: 37.3382, lon: -121.8863, ipPrefix: '104.248.', asn: 'AS14061 DigitalOcean', weight: 3, threatBias: 0.5 },
  { cityKey: 'New York', country: 'US', lat: 40.7128, lon: -74.0060, ipPrefix: '159.203.', asn: 'AS14061 DigitalOcean', weight: 3, threatBias: 0.45 },
  { cityKey: 'Amsterdam', country: 'NL', lat: 52.3676, lon: 4.9041, ipPrefix: '185.220.', asn: 'AS24940 Hetzner', weight: 4, threatBias: 0.55 },
  { cityKey: 'Frankfurt', country: 'DE', lat: 50.1109, lon: 8.6821, ipPrefix: '138.201.', asn: 'AS24940 Hetzner', weight: 4, threatBias: 0.5 },
  { cityKey: 'Paris', country: 'FR', lat: 48.8566, lon: 2.3522, ipPrefix: '51.15.', asn: 'AS12876 Scaleway', weight: 2, threatBias: 0.45 },
  { cityKey: 'London', country: 'GB', lat: 51.5074, lon: -0.1278, ipPrefix: '178.62.', asn: 'AS14061 DigitalOcean', weight: 2, threatBias: 0.4 },
  { cityKey: 'Moscow', country: 'RU', lat: 55.7558, lon: 37.6173, ipPrefix: '185.156.', asn: 'AS49505 Selectel', weight: 2, threatBias: 0.7 },
  { cityKey: 'Sydney', country: 'AU', lat: -33.8688, lon: 151.2093, ipPrefix: '103.214.', asn: 'AS13335 APNIC', weight: 2 },
  { cityKey: 'Sao Paulo', country: 'BR', lat: -23.5505, lon: -46.6333, ipPrefix: '177.54.', asn: 'AS28573 Claro', weight: 1, threatBias: 0.4 },
];

const TOTAL_WEIGHT = GEO_SEEDS.reduce((s, x) => s + x.weight, 0);

function pickSeed(preferThreat = false): GeoSeed {
  if (preferThreat) {
    const threats = GEO_SEEDS.filter((g) => (g.threatBias ?? 0) >= 0.35);
    return threats[Math.floor(Math.random() * threats.length)];
  }
  let r = Math.random() * TOTAL_WEIGHT;
  for (const g of GEO_SEEDS) {
    r -= g.weight;
    if (r <= 0) return g;
  }
  return GEO_SEEDS[0];
}

function randomIp(prefix: string): string {
  return `${prefix}${Math.floor(1 + Math.random() * 253)}.${Math.floor(1 + Math.random() * 253)}`;
}

let seq = 1;

export function createInitial24hSnapshot(): Aggregate24hArc[] {
  const now = Date.now();
  return GEO_SEEDS.map((g, idx) => {
    const isThreatHeavy = (g.threatBias ?? 0) >= 0.5;
    const reqs = Math.floor(120 + g.weight * 820 + Math.random() * 1400);
    const totalBytes = Math.floor(
      (g.country === 'CN' ? 85 : 18) * 1024 * 1024 * (0.4 + Math.random() * 8.5),
    );
    const threatCount = isThreatHeavy
      ? Math.floor(22 + Math.random() * 80)
      : Math.floor(Math.random() * 8);
    const ip = randomIp(g.ipPrefix);
    const pt = applyDeterministicIpSpread(ip, g.lat, g.lon, 0.03, 0.14);
    return {
      id: `24h-${idx}`,
      ip,
      lat: pt.lat,
      lon: pt.lon,
      city: g.cityKey,
      country: g.country,
      totalBytes,
      requestCount: reqs,
      threatCount,
      maxThreatLevel: threatCount >= 35 ? 'critical' : threatCount >= 12 ? 'high' : 'none',
      lastSeenTs: now - Math.floor(Math.random() * 900_000),
      topPath: isThreatHeavy
        ? '/.env'
        : g.country === 'CN'
          ? '/api/v1/telemetry/report'
          : '/api/v1/upload',
    };
  });
}

export type FeedStatusKind = 'sim' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface FeedCallbacks {
  onTraffic: (event: TrafficEvent) => void;
  on24hSnapshot: (arcs: Aggregate24hArc[]) => void;
  onGeoUpdate?: (update: GeoUpdateMessage) => void;
  onServerInfo?: (server: ServerNode) => void;
  onServerMetrics?: (metrics: ServerMetrics) => void;
  onStatusChange: (status: FeedStatusKind, message: string) => void;
}

export class TrafficFeedController {
  private config: FeedConfig;
  private readonly callbacks: FeedCallbacks;
  private simTimer: number | null = null;
  private simMetricsTimer: number | null = null;
  private ws: WebSocket | null = null;
  private es: EventSource | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private authFailed = false;
  private lastStatusKind: FeedStatusKind = 'sim';

  constructor(config: FeedConfig, callbacks: FeedCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
  }

  public refreshLocalizedStatus(): void {
    const ep = this.config.endpoint.trim();
    if (this.config.mode === 'sim') {
      this.callbacks.onStatusChange('sim', t('statusSimRunning'));
    } else if (this.lastStatusKind === 'connected') {
      this.callbacks.onStatusChange(
        'connected',
        this.config.mode === 'ws' ? t('statusWsAuthed', { url: ep }) : t('statusSseConnected', { url: ep }),
      );
    } else if (this.authFailed) {
      this.callbacks.onStatusChange('error', t('statusWsAuthFailed'));
    }
  }

  private emitStatus(kind: FeedStatusKind, msg: string): void {
    this.lastStatusKind = kind;
    this.callbacks.onStatusChange(kind, msg);
  }

  public start(config?: FeedConfig): void {
    if (config) this.config = config;
    this.stop();

    if (this.config.mode === 'sim') {
      this.emitStatus('sim', t('statusSimRunning'));
      this.callbacks.on24hSnapshot(createInitial24hSnapshot());
      this.scheduleNextSim();
      this.startSimMetrics();
    } else if (this.config.mode === 'ws') {
      this.connectWebSocket();
    } else {
      this.connectSse();
    }
  }

  public stop(): void {
    if (this.simTimer !== null) {
      window.clearTimeout(this.simTimer);
      this.simTimer = null;
    }
    if (this.simMetricsTimer !== null) {
      window.clearInterval(this.simMetricsTimer);
      this.simMetricsTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    if (this.es) {
      this.es.close();
      this.es = null;
    }
  }

  public updateSimIntensity(intensity: FeedConfig['simIntensity']): void {
    this.config = { ...this.config, simIntensity: intensity };
  }

  public triggerAttackDrill(): void {
    const count = 9;
    for (let i = 0; i < count; i++) {
      window.setTimeout(() => {
        this.callbacks.onTraffic(this.generateSimEvent(true));
      }, i * 160);
    }
  }

  private startSimMetrics(): void {
    const emit = () => {
      const intensityMul = this.config.simIntensity === 'surge' ? 1.85 : this.config.simIntensity === 'low' ? 0.55 : 1.0;
      const cpuPct = Math.min(96, Number(((16 + Math.random() * 14) * intensityMul).toFixed(1)));
      const memUsedMB = Math.round(1180 + Math.random() * 180 + (intensityMul > 1 ? 140 : 0));
      const memTotalMB = 3724;
      this.callbacks.onServerMetrics?.({
        ts: Date.now(),
        cpuPct,
        cpuCores: 2,
        load1m: Number((0.45 * intensityMul + Math.random() * 0.35).toFixed(2)),
        memUsedMB,
        memTotalMB,
        memPct: Number(((memUsedMB / memTotalMB) * 100).toFixed(1)),
        swapUsedMB: 64,
        diskReadBps: Math.round((8_000 + Math.random() * 48_000) * intensityMul),
        diskWriteBps: Math.round((220_000 + Math.random() * 1_650_000) * intensityMul),
        netRxMbps: Number(((6.5 + Math.random() * 11.5) * intensityMul).toFixed(2)),
        netTxMbps: Number(((1.4 + Math.random() * 3.2) * intensityMul).toFixed(2)),
      });
    };
    emit();
    this.simMetricsTimer = window.setInterval(emit, 2000);
  }

  private scheduleNextSim(): void {
    const [minMs, maxMs] =
      this.config.simIntensity === 'low'
        ? [1300, 2400]
        : this.config.simIntensity === 'surge'
          ? [220, 520]
          : [550, 1250];
    const delay = minMs + Math.random() * (maxMs - minMs);
    this.simTimer = window.setTimeout(() => {
      this.callbacks.onTraffic(this.generateSimEvent(false));
      this.scheduleNextSim();
    }, delay);
  }

  private generateSimEvent(forceThreat: boolean): TrafficEvent {
    const now = Date.now();
    const threatChance = this.config.simIntensity === 'surge' ? 0.28 : 0.14;
    const isThreat = forceThreat || Math.random() < threatChance;
    const seed = pickSeed(isThreat);
    const ip = randomIp(seed.ipPrefix);
    const pt = applyDeterministicIpSpread(ip, seed.lat, seed.lon, 0.032, 0.165);
    const city = localizeCity(seed.cityKey);

    if (isThreat) {
      const roll = Math.random();
      if (roll < 0.36) {
        const probePaths = ['/.env', '/wp-login.php', '/xmlrpc.php', '/.git/config', '/vendor/phpunit/eval-stdin.php'];
        const path = probePaths[Math.floor(Math.random() * probePaths.length)];
        return {
          id: `sim-${seq++}`,
          ts: now,
          ip,
          lat: pt.lat,
          lon: pt.lon,
          city,
          country: seed.country,
          asn: seed.asn,
          bytes: 1200 + Math.floor(Math.random() * 4800),
          rxBytes: 1200 + Math.floor(Math.random() * 4800),
          txBytes: 420,
          direction: 'inbound',
          method: 'GET',
          path,
          status: 403,
          ua: Math.random() < 0.5 ? 'nuclei/3.2.0' : 'coincreatorscanner/1.0',
          persistent: false,
          threatLevel: 'critical',
          threatCategory: 'scanner',
          threatReason: t('reasonScanner', { path }),
        };
      }
      if (roll < 0.68) {
        const b = 65_000 + Math.floor(Math.random() * 360_000);
        return {
          id: `sim-${seq++}`,
          ts: now,
          ip,
          lat: pt.lat,
          lon: pt.lon,
          city,
          country: seed.country,
          asn: seed.asn,
          bytes: b,
          rxBytes: b,
          txBytes: 512,
          direction: 'inbound',
          method: 'POST',
          path: '/api/v1/telemetry/diagnostics',
          status: 429,
          ua: 'AppClient/2.4 (Android 14)',
          persistent: false,
          threatLevel: 'high',
          threatCategory: 'rate_flood',
          threatReason: t('reasonFlood429', { n: 18 }),
        };
      }
      const bots = ['GPTBot/1.2', 'ClaudeBot/1.0', 'Bytespider', 'PerplexityBot/1.0'];
      const ua = bots[Math.floor(Math.random() * bots.length)];
      const botB = 4200 + Math.floor(Math.random() * 14_000);
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: pt.lat,
        lon: pt.lon,
        city,
        country: seed.country,
        asn: seed.asn,
        bytes: botB,
        rxBytes: botB,
        txBytes: 380,
        direction: 'inbound',
        method: 'GET',
        path: '/docs',
        status: 403,
        ua,
        persistent: false,
        threatLevel: 'high',
        threatCategory: 'ai_bot',
        threatReason: t('reasonAiBot', { ua }),
      };
    }

    const roll = Math.random();
    if (roll < 0.28) {
      // 发送数据 (服务器 -> 客户端)：配置/版本下发
      const tx = 1400 + Math.floor(Math.random() * 34_000);
      const rx = 420 + Math.floor(Math.random() * 680);
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: pt.lat,
        lon: pt.lon,
        city,
        country: seed.country,
        asn: seed.asn,
        bytes: tx,
        rxBytes: rx,
        txBytes: tx,
        direction: 'outbound',
        method: 'GET',
        path: Math.random() < 0.6 ? '/api/v1/version.json' : '/api/v1/health',
        status: 200,
        ua: 'AppClient/2.4 (Android 14)',
        persistent: false,
        threatLevel: 'none',
      };
    }
    if (roll < 0.56) {
      // 接收数据 (客户端 -> 服务器)：遥测上报
      const rx = 70_000 + Math.floor(Math.random() * 780_000);
      const tx = 1800 + Math.floor(Math.random() * 6400);
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: pt.lat,
        lon: pt.lon,
        city,
        country: seed.country,
        asn: seed.asn,
        bytes: rx,
        rxBytes: rx,
        txBytes: tx,
        direction: 'inbound',
        method: 'POST',
        path: '/api/v1/telemetry/report',
        status: 200,
        ua: 'AppClient/2.4 (Android 14)',
        persistent: false,
        threatLevel: 'none',
      };
    }
    if (roll < 0.82) {
      // 发送数据 (服务器 -> 客户端)：大资源/模块下发
      const tx = 1_100_000 + Math.floor(Math.random() * 3_500_000);
      const rx = 860 + Math.floor(Math.random() * 1400);
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: pt.lat,
        lon: pt.lon,
        city,
        country: seed.country,
        asn: seed.asn,
        bytes: tx,
        rxBytes: rx,
        txBytes: tx,
        direction: 'outbound',
        method: 'GET',
        path: '/assets/module-arm64.bin',
        status: 200,
        ua: 'AppClient/2.4 (Android 13)',
        persistent: false,
        threatLevel: 'none',
      };
    }
    // 接收数据 (客户端 -> 服务器)：大包上传
    const rx = 6_200_000 + Math.floor(Math.random() * 6_300_000);
    const tx = 2400 + Math.floor(Math.random() * 4800);
    return {
      id: `sim-${seq++}`,
      ts: now,
      ip,
      lat: pt.lat,
      lon: pt.lon,
      city,
      country: seed.country,
      asn: seed.asn,
      bytes: rx,
      rxBytes: rx,
      txBytes: tx,
      direction: 'inbound',
      method: 'POST',
      path: '/api/v1/upload',
      status: 200,
      ua: 'AppClient/2.4 (Android 14)',
      persistent: false,
      threatLevel: 'none',
    };
  }

  private handleIncomingPayload(raw: string): void {
    try {
      const msg = JSON.parse(raw) as Record<string, unknown>;
      if (msg.type === 'auth_ok') {
        this.reconnectAttempt = 0;
        this.authFailed = false;
        this.emitStatus('connected', t('statusWsAuthed', { url: this.config.endpoint }));
        return;
      }
      if (msg.type === 'auth_error') {
        this.authFailed = true;
        this.emitStatus('error', t('statusWsAuthFailed'));
        this.ws?.close();
        return;
      }
      if (msg.type === 'server_info' && msg.server) {
        this.callbacks.onServerInfo?.(msg.server as ServerNode);
        return;
      }
      if (msg.type === 'server_metrics' && msg.metrics) {
        this.callbacks.onServerMetrics?.(msg.metrics as ServerMetrics);
        return;
      }
      if (msg.type === 'snapshot_24h' && Array.isArray(msg.arcs)) {
        this.callbacks.on24hSnapshot(msg.arcs as Aggregate24hArc[]);
        return;
      }
      if (msg.type === 'geo_update' && typeof msg.ip === 'string' && typeof msg.lat === 'number' && typeof msg.lon === 'number') {
        this.callbacks.onGeoUpdate?.({
          ip: msg.ip,
          prefix: typeof msg.prefix === 'string' ? msg.prefix : undefined,
          lat: msg.lat,
          lon: msg.lon,
          baseLat: typeof msg.baseLat === 'number' ? msg.baseLat : undefined,
          baseLon: typeof msg.baseLon === 'number' ? msg.baseLon : undefined,
          city: localizeCity(String(msg.city ?? '')),
          country: String(msg.country ?? '--'),
        });
        return;
      }
      if (msg.type === 'traffic' && msg.event) {
        this.callbacks.onTraffic(this.normalizeEvent(msg.event as Record<string, unknown>));
        return;
      }
      if (typeof msg.ip === 'string' && typeof msg.lat === 'number' && typeof msg.lon === 'number') {
        this.callbacks.onTraffic(this.normalizeEvent(msg));
      }
    } catch {
      // ignore malformed frames
    }
  }

  private normalizeEvent(obj: Record<string, unknown>): TrafficEvent {
    return {
      id: String(obj.id ?? `live-${seq++}`),
      ts: typeof obj.ts === 'number' ? obj.ts : Date.now(),
      ip: String(obj.ip ?? '0.0.0.0'),
      lat: Number(obj.lat ?? 0),
      lon: Number(obj.lon ?? 0),
      city: localizeCity(String(obj.city ?? 'Unknown')),
      country: String(obj.country ?? '--'),
      asn: obj.asn ? String(obj.asn) : undefined,
      bytes: Math.max(0, Number(obj.bytes ?? 0)),
      rxBytes: obj.rxBytes !== undefined ? Math.max(0, Number(obj.rxBytes)) : undefined,
      txBytes: obj.txBytes !== undefined ? Math.max(0, Number(obj.txBytes)) : undefined,
      direction: obj.direction === 'inbound' || obj.direction === 'outbound' ? obj.direction : undefined,
      method: String(obj.method ?? 'GET'),
      path: String(obj.path ?? '/'),
      status: Number(obj.status ?? 200),
      ua: String(obj.ua ?? ''),
      persistent: Boolean(obj.persistent ?? false),
      source: obj.source === 'cloudflare_edge' ? 'cloudflare_edge' : 'origin',
      threatLevel: (obj.threatLevel as TrafficEvent['threatLevel']) ?? 'none',
      threatCategory: obj.threatCategory as TrafficEvent['threatCategory'],
      threatReason: obj.threatReason ? String(obj.threatReason) : undefined,
    };
  }

  private connectWebSocket(): void {
    const endpoint = this.config.endpoint.trim();
    if (!endpoint) {
      this.emitStatus('error', t('statusWsMissingUrl'));
      return;
    }
    this.authFailed = false;
    this.emitStatus('connecting', t('statusWsConnecting', { url: endpoint }));
    try {
      const ws = new WebSocket(endpoint);
      this.ws = ws;
      ws.onopen = () => {
        if (this.config.token) {
          this.emitStatus('connecting', t('statusWsAuthing'));
          ws.send(JSON.stringify({ type: 'auth', token: this.config.token }));
        } else {
          this.reconnectAttempt = 0;
          this.emitStatus('connected', t('statusWsConnected', { url: endpoint }));
        }
      };
      ws.onmessage = (ev) => this.handleIncomingPayload(String(ev.data));
      ws.onerror = () => {
        if (!this.authFailed) {
          this.emitStatus('error', t('statusWsErrorRetry'));
        }
      };
      ws.onclose = (ev) => {
        if (ev.code === 4001 || this.authFailed) {
          this.authFailed = true;
          this.emitStatus('error', t('statusWsAuthFailed'));
          return;
        }
        this.scheduleReconnect();
      };
    } catch (err) {
      this.emitStatus('error', `${t('statusWsMissingUrl')} (${String(err)})`);
    }
  }

  private connectSse(): void {
    const endpoint = this.config.endpoint.trim();
    if (!endpoint) {
      this.emitStatus('error', t('statusSseMissingUrl'));
      return;
    }
    const url = this.config.token
      ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}token=${encodeURIComponent(this.config.token)}`
      : endpoint;
    this.emitStatus('connecting', t('statusSseConnecting', { url: endpoint }));
    try {
      const es = new EventSource(url);
      this.es = es;
      es.onopen = () => {
        this.reconnectAttempt = 0;
        this.emitStatus('connected', t('statusSseConnected', { url: endpoint }));
      };
      es.onmessage = (ev) => this.handleIncomingPayload(String(ev.data));
      for (const evtName of ['traffic', 'snapshot_24h', 'server_info', 'server_metrics', 'geo_update']) {
        es.addEventListener(evtName, (ev) => {
          this.handleIncomingPayload(String((ev as MessageEvent).data));
        });
      }
      es.onerror = () => {
        this.emitStatus('reconnecting', t('statusSseErrorRetry'));
      };
    } catch (err) {
      this.emitStatus('error', `${t('statusSseMissingUrl')} (${String(err)})`);
    }
  }

  private scheduleReconnect(): void {
    if (this.config.mode === 'sim' || this.authFailed) return;
    this.reconnectAttempt++;
    const delay = Math.min(15_000, 1200 * Math.pow(1.6, this.reconnectAttempt - 1));
    this.emitStatus(
      'reconnecting',
      t('statusReconnecting', { sec: (delay / 1000).toFixed(1), n: this.reconnectAttempt }),
    );
    this.reconnectTimer = window.setTimeout(() => {
      if (this.config.mode === 'ws') this.connectWebSocket();
    }, delay);
  }
}
