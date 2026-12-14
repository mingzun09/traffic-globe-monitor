import type { Aggregate24hArc, FeedConfig, ServerMetrics, ServerNode, TrafficEvent } from './types';

interface GeoSeed {
  city: string;
  country: string;
  lat: number;
  lon: number;
  ipPrefix: string;
  asn: string;
  weight: number;
  threatBias?: number;
}

const GEO_SEEDS: GeoSeed[] = [
  { city: '北京', country: 'CN', lat: 39.9042, lon: 116.4074, ipPrefix: '123.125.', asn: 'AS4808 China Unicom', weight: 15 },
  { city: '上海', country: 'CN', lat: 31.2304, lon: 121.4737, ipPrefix: '101.89.', asn: 'AS4812 China Telecom', weight: 16 },
  { city: '广州', country: 'CN', lat: 23.1291, lon: 113.2644, ipPrefix: '113.108.', asn: 'AS4134 ChinaNet', weight: 16 },
  { city: '深圳', country: 'CN', lat: 22.5431, lon: 114.0579, ipPrefix: '119.147.', asn: 'AS4134 ChinaNet', weight: 14 },
  { city: '杭州', country: 'CN', lat: 30.2741, lon: 120.1551, ipPrefix: '115.236.', asn: 'AS4134 ChinaNet', weight: 10 },
  { city: '成都', country: 'CN', lat: 30.5728, lon: 104.0668, ipPrefix: '182.138.', asn: 'AS9808 China Mobile', weight: 10 },
  { city: '武汉', country: 'CN', lat: 30.5928, lon: 114.3055, ipPrefix: '111.172.', asn: 'AS4134 ChinaNet', weight: 8 },
  { city: '南京', country: 'CN', lat: 32.0603, lon: 118.7969, ipPrefix: '114.222.', asn: 'AS4134 ChinaNet', weight: 8 },
  { city: '西安', country: 'CN', lat: 34.3416, lon: 108.9398, ipPrefix: '117.36.', asn: 'AS4837 China Unicom', weight: 7 },
  { city: '郑州', country: 'CN', lat: 34.7466, lon: 113.6253, ipPrefix: '115.60.', asn: 'AS4837 China Unicom', weight: 7 },
  { city: '重庆', country: 'CN', lat: 29.5630, lon: 106.5516, ipPrefix: '183.230.', asn: 'AS9808 China Mobile', weight: 7 },
  { city: '沈阳', country: 'CN', lat: 41.8057, lon: 123.4315, ipPrefix: '113.224.', asn: 'AS4837 China Unicom', weight: 5 },
  { city: '长沙', country: 'CN', lat: 28.2282, lon: 112.9388, ipPrefix: '113.240.', asn: 'AS4134 ChinaNet', weight: 5 },
  { city: '东京', country: 'JP', lat: 35.6762, lon: 139.6503, ipPrefix: '133.242.', asn: 'AS9370 SAKURA', weight: 4 },
  { city: '新加坡', country: 'SG', lat: 1.3521, lon: 103.8198, ipPrefix: '128.199.', asn: 'AS14061 DigitalOcean', weight: 4, threatBias: 0.35 },
  { city: '台北', country: 'TW', lat: 25.0330, lon: 121.5654, ipPrefix: '114.32.', asn: 'AS3462 HiNet', weight: 3 },
  { city: '首尔', country: 'KR', lat: 37.5665, lon: 126.9780, ipPrefix: '121.135.', asn: 'AS4766 Korea Telecom', weight: 3 },
  { city: '西雅图', country: 'US', lat: 47.6062, lon: -122.3321, ipPrefix: '52.43.', asn: 'AS16509 AWS', weight: 5, threatBias: 0.45 },
  { city: '洛杉矶', country: 'US', lat: 34.0522, lon: -118.2437, ipPrefix: '45.79.', asn: 'AS63949 Linode', weight: 5, threatBias: 0.45 },
  { city: '圣何塞', country: 'US', lat: 37.3382, lon: -121.8863, ipPrefix: '104.248.', asn: 'AS14061 DigitalOcean', weight: 3, threatBias: 0.5 },
  { city: '阿姆斯特丹', country: 'NL', lat: 52.3676, lon: 4.9041, ipPrefix: '185.220.', asn: 'AS24940 Hetzner', weight: 4, threatBias: 0.55 },
  { city: '法兰克福', country: 'DE', lat: 50.1109, lon: 8.6821, ipPrefix: '138.201.', asn: 'AS24940 Hetzner', weight: 4, threatBias: 0.5 },
  { city: '伦敦', country: 'GB', lat: 51.5074, lon: -0.1278, ipPrefix: '178.62.', asn: 'AS14061 DigitalOcean', weight: 2, threatBias: 0.4 },
  { city: '莫斯科', country: 'RU', lat: 55.7558, lon: 37.6173, ipPrefix: '185.156.', asn: 'AS49505 Selectel', weight: 2, threatBias: 0.7 },
  { city: '悉尼', country: 'AU', lat: -33.8688, lon: 151.2093, ipPrefix: '103.214.', asn: 'AS13335 APNIC', weight: 2 },
  { city: '圣保罗', country: 'BR', lat: -23.5505, lon: -46.6333, ipPrefix: '177.54.', asn: 'AS28573 Claro', weight: 1, threatBias: 0.4 },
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
    return {
      id: `24h-${idx}`,
      ip: randomIp(g.ipPrefix),
      lat: g.lat,
      lon: g.lon,
      city: g.city,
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

export interface FeedCallbacks {
  onTraffic: (event: TrafficEvent) => void;
  on24hSnapshot: (arcs: Aggregate24hArc[]) => void;
  onServerInfo?: (server: ServerNode) => void;
  onServerMetrics?: (metrics: ServerMetrics) => void;
  onStatusChange: (status: 'sim' | 'connecting' | 'connected' | 'reconnecting' | 'error', message: string) => void;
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

  constructor(config: FeedConfig, callbacks: FeedCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
  }

  public start(config?: FeedConfig): void {
    if (config) this.config = config;
    this.stop();

    if (this.config.mode === 'sim') {
      this.callbacks.onStatusChange('sim', '高拟真仿真流运行中（可在右上角「数据源 / 配置」切换真实 WS / SSE）');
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

  /** 手动触发一波模拟攻击 / 突发流量，用于现场验证威胁检测与红弧爆发效果 */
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
        swapUsedMB: 71,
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
    // 给同城市 IP 添加微小的经纬度抖动，避免多条弧线完全重叠成一根
    const jitterLat = (Math.random() - 0.5) * 0.9;
    const jitterLon = (Math.random() - 0.5) * 0.9;
    const ip = randomIp(seed.ipPrefix);

    if (isThreat) {
      const roll = Math.random();
      if (roll < 0.36) {
        const probePaths = ['/.env', '/wp-login.php', '/xmlrpc.php', '/.git/config', '/vendor/phpunit/eval-stdin.php'];
        const path = probePaths[Math.floor(Math.random() * probePaths.length)];
        return {
          id: `sim-${seq++}`,
          ts: now,
          ip,
          lat: seed.lat + jitterLat,
          lon: seed.lon + jitterLon,
          city: seed.city,
          country: seed.country,
          asn: seed.asn,
          bytes: 1200 + Math.floor(Math.random() * 4800),
          method: 'GET',
          path,
          status: 403,
          ua: Math.random() < 0.5 ? 'nuclei/3.2.0' : 'coincreatorscanner/1.0',
          persistent: false,
          threatLevel: 'critical',
          threatCategory: 'scanner',
          threatReason: `WAF 拦截敏感路径扫描 (${path})`,
        };
      }
      if (roll < 0.68) {
        return {
          id: `sim-${seq++}`,
          ts: now,
          ip,
          lat: seed.lat + jitterLat,
          lon: seed.lon + jitterLon,
          city: seed.city,
          country: seed.country,
          asn: seed.asn,
          bytes: 65_000 + Math.floor(Math.random() * 360_000),
          method: 'POST',
          path: '/api/v1/telemetry/diagnostics',
          status: 429,
          ua: 'AppClient/2.4 (Android 14)',
          persistent: false,
          threatLevel: 'high',
          threatCategory: 'rate_flood',
          threatReason: '单 IP 高频 429 重试洪峰触发限流',
        };
      }
      const bots = ['GPTBot/1.2', 'ClaudeBot/1.0', 'Bytespider', 'PerplexityBot/1.0'];
      const ua = bots[Math.floor(Math.random() * bots.length)];
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: seed.lat + jitterLat,
        lon: seed.lon + jitterLon,
        city: seed.city,
        country: seed.country,
        asn: seed.asn,
        bytes: 4200 + Math.floor(Math.random() * 14_000),
        method: 'GET',
        path: '/docs',
        status: 403,
        ua,
        persistent: false,
        threatLevel: 'high',
        threatCategory: 'ai_bot',
        threatReason: `AI 爬虫已拦截 (${ua})`,
      };
    }

    // 正常业务流量分级（覆盖全部 4 档颜色）
    const roll = Math.random();
    if (roll < 0.30) {
      // 小流量 (< 50 KB) -> 青蓝
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: seed.lat + jitterLat,
        lon: seed.lon + jitterLon,
        city: seed.city,
        country: seed.country,
        asn: seed.asn,
        bytes: 800 + Math.floor(Math.random() * 32_000),
        method: 'GET',
        path: Math.random() < 0.6 ? '/api/v1/version.json' : '/api/v1/health',
        status: 200,
        ua: 'AppClient/2.4 (Android 14)',
        persistent: false,
        threatLevel: 'none',
      };
    }
    if (roll < 0.65) {
      // 中流量 (50 KB – 1 MB) -> 翠绿
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: seed.lat + jitterLat,
        lon: seed.lon + jitterLon,
        city: seed.city,
        country: seed.country,
        asn: seed.asn,
        bytes: 70_000 + Math.floor(Math.random() * 780_000),
        method: 'POST',
        path: Math.random() < 0.6 ? '/api/v1/telemetry/report' : '/api/v1/config/manifest',
        status: 200,
        ua: 'AppClient/2.4 (Android 14)',
        persistent: false,
        threatLevel: 'none',
      };
    }
    if (roll < 0.87) {
      // 中高流量 (1 – 5 MB) -> 琥珀金
      return {
        id: `sim-${seq++}`,
        ts: now,
        ip,
        lat: seed.lat + jitterLat,
        lon: seed.lon + jitterLon,
        city: seed.city,
        country: seed.country,
        asn: seed.asn,
        bytes: 1_100_000 + Math.floor(Math.random() * 3_500_000),
        method: 'GET',
        path: '/assets/module-arm64.bin',
        status: 200,
        ua: 'AppClient/2.4 (Android 13)',
        persistent: false,
        threatLevel: 'none',
      };
    }
    // 超大包 (> 5 MB) -> 炽橙
    return {
      id: `sim-${seq++}`,
      ts: now,
      ip,
      lat: seed.lat + jitterLat,
      lon: seed.lon + jitterLon,
      city: seed.city,
      country: seed.country,
      asn: seed.asn,
      bytes: 6_200_000 + Math.floor(Math.random() * 6_300_000),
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
        this.callbacks.onStatusChange('connected', `WebSocket 已安全鉴权: ${this.config.endpoint}`);
        return;
      }
      if (msg.type === 'auth_error') {
        this.authFailed = true;
        this.callbacks.onStatusChange('error', 'WebSocket 鉴权失败：请检查 Token 是否正确');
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
      if (msg.type === 'traffic' && msg.event) {
        this.callbacks.onTraffic(this.normalizeEvent(msg.event as Record<string, unknown>));
        return;
      }
      if (typeof msg.ip === 'string' && typeof msg.lat === 'number' && typeof msg.lon === 'number') {
        this.callbacks.onTraffic(this.normalizeEvent(msg));
      }
    } catch {
      // 忽略格式异常的帧
    }
  }

  private normalizeEvent(obj: Record<string, unknown>): TrafficEvent {
    return {
      id: String(obj.id ?? `live-${seq++}`),
      ts: typeof obj.ts === 'number' ? obj.ts : Date.now(),
      ip: String(obj.ip ?? '0.0.0.0'),
      lat: Number(obj.lat ?? 0),
      lon: Number(obj.lon ?? 0),
      city: String(obj.city ?? '未知城市'),
      country: String(obj.country ?? '--'),
      asn: obj.asn ? String(obj.asn) : undefined,
      bytes: Math.max(0, Number(obj.bytes ?? 0)),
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
      this.callbacks.onStatusChange('error', '请先填写 WebSocket 地址（例如 wss://monitor.example.com/traffic-monitor/ws）');
      return;
    }
    this.authFailed = false;
    this.callbacks.onStatusChange('connecting', `正在连接 WebSocket: ${endpoint}`);
    try {
      // 不在 URL 中携带 ?token=，建连后通过加密信道发送首帧鉴权消息
      const ws = new WebSocket(endpoint);
      this.ws = ws;
      ws.onopen = () => {
        if (this.config.token) {
          this.callbacks.onStatusChange('connecting', `WebSocket 已建连，正在首帧鉴权...`);
          ws.send(JSON.stringify({ type: 'auth', token: this.config.token }));
        } else {
          this.reconnectAttempt = 0;
          this.callbacks.onStatusChange('connected', `WebSocket 已连接: ${endpoint}`);
        }
      };
      ws.onmessage = (ev) => this.handleIncomingPayload(String(ev.data));
      ws.onerror = () => {
        if (!this.authFailed) {
          this.callbacks.onStatusChange('error', `WebSocket 连接异常，准备自动重连...`);
        }
      };
      ws.onclose = (ev) => {
        if (ev.code === 4001 || this.authFailed) {
          this.authFailed = true;
          this.callbacks.onStatusChange('error', 'WebSocket 鉴权失败（4001）：请检查 Token 是否正确');
          return;
        }
        this.scheduleReconnect();
      };
    } catch (err) {
      this.callbacks.onStatusChange('error', `WebSocket 初始化失败: ${String(err)}`);
    }
  }

  private connectSse(): void {
    const endpoint = this.config.endpoint.trim();
    if (!endpoint) {
      this.callbacks.onStatusChange('error', '请先填写 SSE 地址（例如 http://127.0.0.1:8787/events）');
      return;
    }
    const url = this.config.token
      ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}token=${encodeURIComponent(this.config.token)}`
      : endpoint;
    this.callbacks.onStatusChange('connecting', `正在连接 SSE: ${endpoint}`);
    try {
      const es = new EventSource(url);
      this.es = es;
      es.onopen = () => {
        this.reconnectAttempt = 0;
        this.callbacks.onStatusChange('connected', `SSE 已连接: ${endpoint}`);
      };
      es.onmessage = (ev) => this.handleIncomingPayload(String(ev.data));
      es.addEventListener('traffic', (ev) => this.handleIncomingPayload(String((ev as MessageEvent).data)));
      es.addEventListener('snapshot_24h', (ev) => this.handleIncomingPayload(String((ev as MessageEvent).data)));
      es.addEventListener('server_metrics', (ev) => this.handleIncomingPayload(String((ev as MessageEvent).data)));
      es.onerror = () => {
        this.callbacks.onStatusChange('reconnecting', `SSE 连接中断，正在重连...`);
      };
    } catch (err) {
      this.callbacks.onStatusChange('error', `SSE 初始化失败: ${String(err)}`);
    }
  }

  private scheduleReconnect(): void {
    const delay = Math.min(15_000, 1500 * Math.pow(1.6, this.reconnectAttempt++));
    this.callbacks.onStatusChange('reconnecting', `${(delay / 1000).toFixed(1)}s 后重连...`);
    this.reconnectTimer = window.setTimeout(() => {
      if (this.config.mode === 'ws') this.connectWebSocket();
    }, delay);
  }
}
