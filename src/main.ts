import './styles.css';
import { TrafficFeedController, type FeedStatusKind } from './dataFeed';
import { GlobeEngine, type DirectionFilter, type HoverInfo, type InspectedArcTarget } from './globeEngine';
import {
  applyStaticDomI18n,
  getLocale,
  getLocalePreference,
  localizeCity,
  onLocaleChange,
  setLocalePreference,
  t,
  type LocalePreference,
} from './i18n';
import { buildPublicIpLinks, lookupPublicIpIntel, type IpIntelRecord } from './ipIntel';
import { ThreatDetector } from './threatDetector';
import {
  applyDeterministicIpSpread,
  classifyTrafficTier,
  computeOneMinuteFade,
  decodeConnectionKey,
  DEFAULT_SERVER,
  encodeConnectionKey,
  formatBytes,
  formatDateTime,
  formatHudClock,
  formatRateBps,
  formatTimeOnly,
  getTierLabel,
  getTierRange,
  ipSubnetKey,
  resolveArcVisualStyle,
  resolveEventDirection,
  resolvePreviewServerByEnv,
  TRAFFIC_TIERS,
  type Aggregate24hArc,
  type FeedConfig,
  type GeoUpdateMessage,
  type ServerMetrics,
  type ServerNode,
  type ThreatLevel,
  type TrafficDirection,
  type TrafficEvent,
  type TrafficTierKey,
} from './types';

// 尚未原生支持 <input type="checkbox" switch> 的浏览器启用零外部请求胶囊开关降级
if (!('switch' in HTMLInputElement.prototype)) {
  document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][switch]').forEach((el) => {
    el.setAttribute('role', 'switch');
    el.classList.add('switch-fallback');
  });
}

const STORAGE_KEY_SERVER = 'tgm_globe_server_v1';
const STORAGE_KEY_SERVER_CUSTOM = 'tgm_globe_server_custom_v1';
const STORAGE_KEY_FEED = 'tgm_globe_feed_v1';

function hasCustomServerSaved(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_SERVER_CUSTOM) === '1';
  } catch {
    return false;
  }
}

function loadServerConfig(): ServerNode {
  try {
    if (hasCustomServerSaved()) {
      const raw = localStorage.getItem(STORAGE_KEY_SERVER);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ServerNode>;
        if (parsed.ip && typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
          return {
            ip: parsed.ip,
            label: parsed.label || t('serverDefaultLabel'),
            city: parsed.city || t('serverDefaultCity'),
            country: parsed.country || 'HK',
            lat: parsed.lat,
            lon: parsed.lon,
            cfEdgeEnabled: parsed.cfEdgeEnabled,
          };
        }
      }
    }
  } catch {
    // ignore
  }
  return resolvePreviewServerByEnv();
}

function loadFeedConfig(): FeedConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FEED);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FeedConfig>;
      if (parsed.mode === 'sim' || parsed.mode === 'ws' || parsed.mode === 'sse') {
        return {
          mode: parsed.mode,
          endpoint: parsed.endpoint ?? '',
          token: parsed.token ?? '',
          simIntensity: parsed.simIntensity ?? 'normal',
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    mode: 'sim',
    endpoint: 'wss://monitor.example.com/traffic-monitor/ws',
    token: '',
    simIntensity: 'normal',
  };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node: Element, next: string): void {
  if (node.textContent !== next) {
    node.textContent = next;
  }
}

let supportsDisplayTransition: boolean | undefined;
function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function showAnimatedPanel(panel: HTMLElement): void {
  panel.removeAttribute('data-closing');
  panel.hidden = false;
}

async function hideAnimatedPanel(panel: HTMLElement): Promise<void> {
  if (panel.hidden) return;
  if (canTransitionDisplay()) {
    panel.hidden = true;
    return;
  }
  panel.setAttribute('data-closing', '');
  const animations = typeof panel.getAnimations === 'function' ? panel.getAnimations() : [];
  if (animations.length > 0) {
    await Promise.race([
      Promise.allSettled(animations.map((a) => a.finished)),
      new Promise((r) => window.setTimeout(r, 350)),
    ]);
  }
  if (panel.hasAttribute('data-closing')) {
    panel.removeAttribute('data-closing');
    panel.hidden = true;
  }
}

const copyTimers = new WeakMap<HTMLButtonElement, number>();
let lastCopyAnnouncement = '';

function reportCopyStatus(button: HTMLButtonElement, ok: boolean): void {
  const tip = button.nextElementSibling as HTMLElement | null;
  const icon = button.querySelector('.btn-copy-ip__icon') as HTMLElement | null;
  const prev = copyTimers.get(button);
  if (prev !== undefined) window.clearTimeout(prev);
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');
  let msg = ok ? t('inspCopied') : t('inspCopyFailed');
  if (msg === lastCopyAnnouncement) msg += '\u00A0';
  lastCopyAnnouncement = msg;
  if (tip) tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  if (icon) icon.textContent = ok ? '✓' : '!';
  if (tip) requestAnimationFrame(() => (tip.textContent = msg));
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (icon) icon.textContent = '⧉';
      if (tip) tip.textContent = '';
    }, 1800),
  );
}

async function handleCopyCommand(button: HTMLButtonElement, target: HTMLElement): Promise<void> {
  const text = target.matches('input, textarea')
    ? (target as HTMLInputElement).value.trim()
    : (target.textContent ?? '').trim();
  if (!text || text === '--') return;
  try {
    await navigator.clipboard.writeText(text);
    reportCopyStatus(button, true);
  } catch {
    reportCopyStatus(button, false);
  }
}

// 遵循 Invoker Commands 规范：原生支持用 command 捕获监听，旧浏览器单路径降级 click（永不双触发）
if ('CommandEvent' in window) {
  document.addEventListener(
    'command',
    (ev) => {
      const cmdEv = ev as Event & { command?: string; source?: HTMLElement | null };
      if (cmdEv.command === '--copy' && cmdEv.source instanceof HTMLButtonElement && ev.target instanceof HTMLElement) {
        void handleCopyCommand(cmdEv.source, ev.target);
      }
    },
    true,
  );
} else {
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented) return;
    const targetEl = ev.target as Element | null;
    const btn = targetEl?.closest?.('button[command="--copy"]') as HTMLButtonElement | null;
    if (!btn) return;
    const forId = btn.getAttribute('commandfor');
    const target = forId ? document.getElementById(forId) : null;
    if (target) void handleCopyCommand(btn, target);
  });
}

function formatCoord(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

function main(): void {
  applyStaticDomI18n();

  const appEl = document.getElementById('app') as HTMLDivElement;
  const globeStage = document.getElementById('globe-stage') as HTMLDivElement;
  const serverLabelEl = document.getElementById('server-label') as HTMLDivElement;
  const serverLabelName = document.getElementById('server-label-name') as HTMLSpanElement;
  const serverLabelIp = document.getElementById('server-label-ip') as HTMLSpanElement;
  const serverCoordsFooter = document.getElementById('server-coords-footer') as HTMLSpanElement;
  const hoverTooltip = document.getElementById('hover-tooltip') as HTMLDivElement;

  const brandBadge = document.getElementById('brand-badge') as HTMLDivElement;
  const feedStatusText = document.getElementById('feed-status-text') as HTMLParagraphElement;
  const feedStatusPill = document.getElementById('feed-status-pill') as HTMLSpanElement;
  const hudClockDate = document.getElementById('hud-clock-date') as HTMLSpanElement;
  const hudClockTime = document.getElementById('hud-clock-time') as HTMLTimeElement;
  const kpiLiveArcs = document.getElementById('kpi-live-arcs') as HTMLElement;
  const kpiThroughput = document.getElementById('kpi-throughput') as HTMLElement;
  const kpiThreatCell = document.getElementById('kpi-threat-cell') as HTMLDivElement;
  const kpiThreats1m = document.getElementById('kpi-threats-1m') as HTMLElement;
  const kpi24hNodes = document.getElementById('kpi-24h-nodes') as HTMLElement;
  const langSelect = document.getElementById('lang-select') as HTMLSelectElement;

  const toggle24h = document.getElementById('toggle-24h') as HTMLInputElement;
  const toggleRotate = document.getElementById('toggle-rotate') as HTMLInputElement;
  const history24hMeta = document.getElementById('history-24h-meta') as HTMLElement;
  const simIntensityWrap = document.getElementById('sim-intensity-wrap') as HTMLDivElement;
  const tierLegendList = document.getElementById('tier-legend') as HTMLUListElement;

  const sparklineCanvas = document.getElementById('throughput-sparkline') as HTMLCanvasElement;
  const sparklinePeakEl = document.getElementById('sparkline-peak') as HTMLSpanElement;
  const metricLoadTag = document.getElementById('metric-load-tag') as HTMLSpanElement;
  const metricCpuText = document.getElementById('metric-cpu-text') as HTMLElement;
  const metricCpuBar = document.getElementById('metric-cpu-bar') as HTMLDivElement;
  const metricMemText = document.getElementById('metric-mem-text') as HTMLElement;
  const metricMemBar = document.getElementById('metric-mem-bar') as HTMLDivElement;
  const metricDiskR = document.getElementById('metric-disk-r') as HTMLSpanElement;
  const metricDiskW = document.getElementById('metric-disk-w') as HTMLSpanElement;
  const metricNetRx = document.getElementById('metric-net-rx') as HTMLSpanElement;
  const metricNetTx = document.getElementById('metric-net-tx') as HTMLSpanElement;

  const threatBanner = document.getElementById('threat-banner') as HTMLDivElement;
  const threatGlobalLevel = document.getElementById('threat-global-level') as HTMLElement;
  const threatBlockedIps = document.getElementById('threat-blocked-ips') as HTMLSpanElement;
  const cntScanner = document.getElementById('cnt-scanner') as HTMLElement;
  const cntRateFlood = document.getElementById('cnt-rate-flood') as HTMLElement;
  const cntAiBot = document.getElementById('cnt-ai-bot') as HTMLElement;
  const cntWafBlock = document.getElementById('cnt-waf-block') as HTMLElement;
  const burstCountTag = document.getElementById('burst-count-tag') as HTMLSpanElement;
  const burstList = document.getElementById('burst-list') as HTMLUListElement;

  const feedList = document.getElementById('traffic-feed') as HTMLUListElement;
  const btnPauseFeed = document.getElementById('btn-pause-feed') as HTMLButtonElement;
  const btnFocusServer = document.getElementById('btn-focus-server') as HTMLButtonElement;
  const btnAttackDrill = document.getElementById('btn-attack-drill') as HTMLButtonElement;
  const btnOpenConfig = document.getElementById('btn-open-config') as HTMLButtonElement;
  const btnToggleHud = document.getElementById('btn-toggle-hud') as HTMLButtonElement;

  const configDialog = document.getElementById('config-dialog') as HTMLDialogElement;
  const configForm = document.getElementById('config-form') as HTMLFormElement;
  const btnCloseConfig = document.getElementById('btn-close-config') as HTMLButtonElement;
  const btnCancelConfig = document.getElementById('btn-cancel-config') as HTMLButtonElement;
  const btnResetDefault = document.getElementById('btn-reset-default') as HTMLButtonElement;

  const quickKeyInput = document.getElementById('quick-key-input') as HTMLInputElement;
  const btnQuickConnect = document.getElementById('btn-quick-connect') as HTMLButtonElement;
  const btnCopyKey = document.getElementById('btn-copy-key') as HTMLButtonElement;
  const quickKeyFeedback = document.getElementById('quick-key-feedback') as HTMLParagraphElement;

  const cfgServerLabel = document.getElementById('cfg-server-label') as HTMLInputElement;
  const cfgServerIp = document.getElementById('cfg-server-ip') as HTMLInputElement;
  const cfgServerCity = document.getElementById('cfg-server-city') as HTMLInputElement;
  const cfgServerLat = document.getElementById('cfg-server-lat') as HTMLInputElement;
  const cfgServerLon = document.getElementById('cfg-server-lon') as HTMLInputElement;
  const cfgFeedMode = document.getElementById('cfg-feed-mode') as HTMLSelectElement;
  const cfgFeedEndpoint = document.getElementById('cfg-feed-endpoint') as HTMLInputElement;
  const cfgFeedToken = document.getElementById('cfg-feed-token') as HTMLInputElement;

  const ipInspector = document.getElementById('ip-inspector') as HTMLElement;
  const inspectorDot = document.getElementById('inspector-dot') as HTMLSpanElement;
  const inspectorIpEl = document.getElementById('inspector-ip') as HTMLElement;
  const inspectorDirBadge = document.getElementById('inspector-dir-badge') as HTMLSpanElement;
  const inspectorContext = document.getElementById('inspector-context') as HTMLDivElement;
  const inspectorThreat = document.getElementById('inspector-threat') as HTMLDivElement;
  const inspectorStatus = document.getElementById('inspector-status') as HTMLDivElement;
  const inspectorGrid = document.getElementById('inspector-grid') as HTMLDListElement;
  const inspectorLinks = document.getElementById('inspector-links') as HTMLDivElement;
  const btnInspectorFocus = document.getElementById('btn-inspector-focus') as HTMLButtonElement;
  const btnInspectorClose = document.getElementById('btn-inspector-close') as HTMLButtonElement;

  langSelect.value = getLocalePreference();

  let serverNode = loadServerConfig();
  let feedConfig = loadFeedConfig();
  let feedFilter: 'all' | 'threat' | 'large' = 'all';
  let directionFilter: DirectionFilter = 'all';
  let feedPaused = false;
  let currentStatusKind: FeedStatusKind = 'sim';
  let lastMetricsSnapshot: ServerMetrics | null = null;
  const deferredFeedRows: TrafficEvent[] = [];

  interface IpBurstRecord {
    ip: string;
    city: string;
    country: string;
    lat: number;
    lon: number;
    lastDirection: TrafficDirection;
    maxThreatLevel: ThreatLevel;
    lastThreatReason?: string;
    entries: Array<{ ts: number; bytes: number; status: number; path: string }>;
  }

  interface ActiveInspection {
    key: string;
    kind: 'event' | 'burst';
    accentHex: string;
    target: InspectedArcTarget;
    event?: TrafficEvent;
    burst?: {
      reqCount: number;
      spanSec: number;
      totalBytes: number;
      rate429: number;
      topPath: string;
      firstTs: number;
      lastTs: number;
      threatReason?: string;
    };
    intel: IpIntelRecord | null;
    loading: boolean;
  }

  let activeInspect: ActiveInspection | null = null;
  let intelAbortCtrl: AbortController | null = null;

  const recentEvents: TrafficEvent[] = [];
  const ipBurstMap = new Map<string, IpBurstRecord>();
  const history24hMap = new Map<string, Aggregate24hArc>();
  const rxBuckets = new Array<number>(60).fill(0);
  const txBuckets = new Array<number>(60).fill(0);
  const metricsHistory: Array<{ rx: number; tx: number; cpu: number }> = [];
  let lastBucketSec = Math.floor(Date.now() / 1000);
  let lastClockSec = -1;
  let dirty24hRender = false;
  let sparklineDirty = true;
  let lastBurstSignature = '';
  let lastThreatLevel = '';

  function renderTierLegend(): void {
    if (tierLegendList.hidden) return;
    tierLegendList.replaceChildren();
    for (const key of Object.keys(TRAFFIC_TIERS) as TrafficTierKey[]) {
      const tier = TRAFFIC_TIERS[key];
      const li = el('li', 'tier-legend__item');
      const left = el('span', 'tier-legend__left');
      const swatch = el('span', 'tier-legend__swatch');
      swatch.style.backgroundColor = tier.hex;
      left.append(swatch, el('span', undefined, getTierLabel(key)));
      li.append(left, el('span', 'tier-legend__range', getTierRange(key)));
      tierLegendList.append(li);
    }
  }
  renderTierLegend();

  function syncHudClock(nowMs: number, force = false): void {
    const sec = Math.floor(nowMs / 1000);
    if (!force && sec === lastClockSec) return;
    lastClockSec = sec;
    const { dateText, timeText, tzFull, iso } = formatHudClock(nowMs);
    setText(hudClockDate, dateText);
    if (hudClockDate.title !== tzFull) hudClockDate.title = tzFull;
    setText(hudClockTime, timeText);
    if (hudClockTime.title !== tzFull) hudClockTime.title = tzFull;
    hudClockTime.dateTime = iso;
  }
  syncHudClock(Date.now(), true);

  function syncServerLabels(): void {
    const isPreviewDefault = feedConfig.mode === 'sim' && !hasCustomServerSaved();
    const dispLabel = isPreviewDefault ? t('serverDefaultLabel') : serverNode.label || t('serverDefaultLabel');
    const dispCity = localizeCity(serverNode.city || 'Hong Kong');
    serverLabelName.textContent = dispLabel;
    serverLabelIp.textContent = serverNode.ip;
    serverCoordsFooter.textContent = t('footerServerPrefix', {
      label: dispLabel,
      ip: serverNode.ip,
      city: dispCity,
      coord: formatCoord(serverNode.lat, serverNode.lon),
    });
  }

  function syncStatusPill(): void {
    feedStatusPill.className = 'status-pill';
    brandBadge.className = 'brand-badge';
    if (currentStatusKind === 'sim') {
      feedStatusPill.classList.add('status-pill--sim');
      feedStatusPill.textContent = t('pillSim');
    } else if (currentStatusKind === 'connected') {
      feedStatusPill.classList.add('status-pill--connected');
      brandBadge.classList.add('is-live');
      const base = feedConfig.mode === 'ws' ? t('pillWs') : t('pillSse');
      feedStatusPill.textContent = serverNode.cfEdgeEnabled ? `${base}${t('pillCfSuffix')}` : base;
    } else if (currentStatusKind === 'connecting' || currentStatusKind === 'reconnecting') {
      feedStatusPill.classList.add('status-pill--warn');
      brandBadge.classList.add('is-warn');
      feedStatusPill.textContent = t('pillConnecting');
    } else {
      feedStatusPill.classList.add('status-pill--error');
      brandBadge.classList.add('is-err');
      feedStatusPill.textContent = t('pillError');
    }
    simIntensityWrap.style.display = feedConfig.mode === 'sim' ? 'flex' : 'none';
  }

  function renderHoverTooltip(info: HoverInfo | null): void {
    if (!info) {
      hoverTooltip.hidden = true;
      return;
    }

    hoverTooltip.replaceChildren();

    if (info.kind === 'server' && info.server) {
      const title = el('div', 'hover-tooltip__title');
      title.append(
        el('span', undefined, info.server.label || t('serverDefaultLabel')),
        el('span', 'hover-tooltip__mono', info.server.ip),
      );
      const meta = el('div', 'hover-tooltip__meta');
      meta.append(
        el('span', undefined, t('tipLocation')),
        el('strong', undefined, `${localizeCity(info.server.city)} (${info.server.country})`),
        el('span', undefined, t('tipCoords')),
        el('strong', undefined, formatCoord(info.server.lat, info.server.lon)),
        el('span', undefined, t('tipRole')),
        el('strong', undefined, t('tipRoleValue')),
      );
      hoverTooltip.append(title, meta);
    } else if (info.kind === 'live' && info.event) {
      const ev = info.event;
      const tier = classifyTrafficTier(ev.bytes, ev.threatLevel);
      const dir = resolveEventDirection(ev);
      const title = el('div', 'hover-tooltip__title');
      title.append(
        el('span', undefined, `${localizeCity(ev.city)} (${ev.country})`),
        el('span', 'hover-tooltip__mono', ev.ip),
      );
      const meta = el('div', 'hover-tooltip__meta');
      const remain = Math.max(0, 60 - (info.ageSec ?? 0));
      const srcLabel = ev.source === 'cloudflare_edge' ? t('tipSrcCf') : t('tipSrcOrigin');
      const hasBreakdown = typeof ev.rxBytes === 'number' && typeof ev.txBytes === 'number' && ev.rxBytes > 0 && ev.txBytes > 0;
      const bytesSummary = hasBreakdown
        ? `↓${formatBytes(ev.rxBytes!)} / ↑${formatBytes(ev.txBytes!)} · HTTP ${ev.status}`
        : `${formatBytes(ev.bytes)} · HTTP ${ev.status} (${getTierLabel(tier.key)})`;
      meta.append(
        el('span', undefined, t('tipDirection')),
        el('strong', undefined, dir === 'outbound' ? t('tipDirOutbound') : t('tipDirInbound')),
        el('span', undefined, t('tipTime')),
        el('strong', undefined, formatDateTime(ev.ts)),
        el('span', undefined, t('tipSource')),
        el('strong', undefined, srcLabel),
        el('span', undefined, t('tipRequest')),
        el('strong', undefined, `${ev.method} ${ev.path}`),
        el('span', undefined, t('tipTrafficStatus')),
        el('strong', undefined, bytesSummary),
        el('span', undefined, t('tipFadeStage')),
        el('strong', undefined, `${info.stageLabel ?? ''} · ${t('tipRemainSec', { s: remain.toFixed(0) })}`),
      );
      hoverTooltip.append(title, meta);
      if (ev.threatReason) {
        hoverTooltip.append(el('div', 'hover-tooltip__threat', ev.threatReason));
      }
    } else if (info.kind === 'history24h' && info.historyArc) {
      const arc = info.historyArc;
      const title = el('div', 'hover-tooltip__title');
      title.append(
        el('span', undefined, `${t('tip24hPrefix')} · ${localizeCity(arc.city)} (${arc.country})`),
        el('span', 'hover-tooltip__mono', arc.ip),
      );
      const meta = el('div', 'hover-tooltip__meta');
      meta.append(
        el('span', undefined, t('tipLastActive')),
        el('strong', undefined, formatDateTime(arc.lastSeenTs)),
        el('span', undefined, t('tipTotalTraffic')),
        el('strong', undefined, formatBytes(arc.totalBytes)),
        el('span', undefined, t('tipReqThreats')),
        el('strong', undefined, t('tipReqThreatsVal', { req: arc.requestCount.toLocaleString(), th: arc.threatCount })),
        el('span', undefined, t('tipTopPath')),
        el('strong', undefined, arc.topPath),
      );
      hoverTooltip.append(title, meta);
    }

    const pad = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    hoverTooltip.hidden = false;
    const w = hoverTooltip.offsetWidth || 250;
    const h = hoverTooltip.offsetHeight || 120;
    const x = Math.min(vw - w - pad, Math.max(pad, info.screenX + 16));
    const y = Math.min(vh - h - pad, Math.max(pad, info.screenY - h * 0.4));
    hoverTooltip.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
  }

  const detector = new ThreatDetector();
  const globe = new GlobeEngine(globeStage, serverNode, serverLabelEl, renderHoverTooltip, (dragging) => {
    appEl.classList.toggle('is-dragging', dragging);
    if (!dragging && deferredFeedRows.length > 0 && !feedPaused) {
      const nowMs = Date.now();
      const frag = document.createDocumentFragment();
      // 拖拽结束后一次性合并补齐暂缓的事件列表项，杜绝拖拽期间 DOM 重排
      for (let i = 0; i < deferredFeedRows.length; i++) {
        frag.append(createFeedRow(deferredFeedRows[i], nowMs));
      }
      deferredFeedRows.length = 0;
      feedList.prepend(frag);
      while (feedList.children.length > 55) {
        feedList.lastElementChild?.remove();
      }
    }
  });
  syncServerLabels();

  function advanceByteBuckets(nowSec: number): boolean {
    const diff = nowSec - lastBucketSec;
    if (diff <= 0) return false;
    if (diff >= 60) {
      rxBuckets.fill(0);
      txBuckets.fill(0);
    } else {
      for (let i = 0; i < diff; i++) {
        rxBuckets.shift();
        rxBuckets.push(0);
        txBuckets.shift();
        txBuckets.push(0);
      }
    }
    lastBucketSec = nowSec;
    return true;
  }

  function recordBytes(ev: TrafficEvent): void {
    const nowSec = Math.floor(Date.now() / 1000);
    advanceByteBuckets(nowSec);
    const evSec = Math.floor(ev.ts / 1000);
    const offset = nowSec - evSec;
    if (offset >= 0 && offset < 60) {
      const dir = resolveEventDirection(ev);
      const rx = typeof ev.rxBytes === 'number' ? ev.rxBytes : dir === 'inbound' ? ev.bytes : 0;
      const tx = typeof ev.txBytes === 'number' ? ev.txBytes : dir === 'outbound' ? ev.bytes : 0;
      rxBuckets[59 - offset] += rx;
      txBuckets[59 - offset] += tx;
      sparklineDirty = true;
    }
  }

  function mergeInto24h(ev: TrafficEvent): void {
    const cityNorm = (ev.city || '').trim();
    const isGenericCity =
      !cityNorm ||
      cityNorm === 'Unknown' ||
      cityNorm === 'Resolving' ||
      cityNorm === ev.country ||
      cityNorm === 'China' ||
      cityNorm === 'United States';
    const key = isGenericCity
      ? `${ev.lat.toFixed(1)},${ev.lon.toFixed(1)}-${ev.country}`
      : `${cityNorm}-${ev.country}`;
    const existing = history24hMap.get(key);
    const isThreat = ev.threatLevel === 'high' || ev.threatLevel === 'critical';
    if (existing) {
      existing.totalBytes += ev.bytes;
      existing.requestCount += 1;
      existing.lastSeenTs = ev.ts;
      if (isThreat) existing.threatCount += 1;
      if (ev.threatLevel === 'critical') existing.maxThreatLevel = 'critical';
      else if (ev.threatLevel === 'high' && existing.maxThreatLevel !== 'critical') {
        existing.maxThreatLevel = 'high';
      }
    } else {
      history24hMap.set(key, {
        id: `24h-${key}`,
        ip: ev.ip,
        lat: ev.lat,
        lon: ev.lon,
        city: ev.city,
        country: ev.country,
        totalBytes: ev.bytes,
        requestCount: 1,
        threatCount: isThreat ? 1 : 0,
        maxThreatLevel: ev.threatLevel,
        lastSeenTs: ev.ts,
        topPath: ev.path,
      });
      dirty24hRender = true;
    }
  }

  function passesFilter(ev: TrafficEvent): boolean {
    if (directionFilter !== 'all' && resolveEventDirection(ev) !== directionFilter) {
      return false;
    }
    if (feedFilter === 'threat') return ev.threatLevel === 'high' || ev.threatLevel === 'critical' || ev.threatLevel === 'medium';
    if (feedFilter === 'large') return ev.bytes >= 1024 * 1024;
    return true;
  }

  function createFeedRow(ev: TrafficEvent, nowMs: number): HTMLLIElement {
    const tier = classifyTrafficTier(ev.bytes, ev.threatLevel);
    const visual = resolveArcVisualStyle(ev);
    const isThreat = ev.threatLevel === 'high' || ev.threatLevel === 'critical';
    const li = el('li', isThreat ? 'feed-item feed-item--threat' : 'feed-item');
    const inspectKey = `ev:${ev.id}`;
    li.style.setProperty('--tier-color', visual.hex);
    li.dataset.eventTs = String(ev.ts);
    li.dataset.persistent = ev.persistent ? '1' : '0';
    li.dataset.inspectKey = inspectKey;
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    if (activeInspect?.key === inspectKey) {
      li.classList.add('is-selected');
    }

    const top = el('div', 'feed-item__top');
    const left = el('div', 'feed-item__head');
    left.append(
      el('span', 'feed-item__ip', ev.ip),
      el('span', 'feed-item__city', `${localizeCity(ev.city)}·${ev.country}`),
      el(
        'span',
        visual.direction === 'outbound' ? 'dir-badge dir-badge--out' : 'dir-badge dir-badge--in',
        visual.direction === 'outbound' ? t('dirOutbound') : t('dirInbound'),
      ),
    );
    if (ev.source === 'cloudflare_edge') {
      left.append(el('span', 'feed-item__cf-badge', t('badgeCfEdge')));
    }
    const ttlBadge = el('span', 'feed-item__ttl');
    updateTtlBadge(ttlBadge, ev.ts, Boolean(ev.persistent), nowMs);
    top.append(left, ttlBadge);

    const mid = el('div', 'feed-item__mid');
    mid.append(
      el('span', 'feed-item__path', `${ev.method} ${ev.path} · ${ev.status}`),
      el('span', 'feed-item__bytes', formatBytes(ev.bytes)),
    );

    const metaRow = el('div', 'feed-item__meta');
    const formattedTs = formatDateTime(ev.ts);
    const timeEl = el('time', 'feed-item__time', formattedTs);
    const evDate = new Date(ev.ts);
    if (!Number.isNaN(evDate.getTime())) {
      timeEl.dateTime = evDate.toISOString();
    }
    timeEl.title = t('eventTimeTitle', { t: formattedTs });
    metaRow.append(timeEl, el('span', 'feed-item__tier', getTierLabel(tier.key)));

    li.append(top, mid, metaRow);
    if (ev.threatReason) {
      li.append(el('div', 'feed-item__reason', ev.threatReason));
    }

    const triggerInspect = (): void => {
      toggleInspectEvent(ev);
    };
    li.addEventListener('click', triggerInspect);
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerInspect();
      }
    });
    return li;
  }

  function syncSelectedRows(): void {
    const key = activeInspect?.key ?? '';
    for (const child of feedList.children) {
      const li = child as HTMLLIElement;
      li.classList.toggle('is-selected', Boolean(key) && li.dataset.inspectKey === key);
    }
    for (const child of burstList.children) {
      const li = child as HTMLLIElement;
      li.classList.toggle('is-selected', Boolean(key) && li.dataset.inspectKey === key);
    }
  }

  function makeInspectorKv(label: string, value: string): HTMLDivElement {
    const wrap = el('div', 'ip-inspector__kv');
    const dt = el('dt', undefined, label);
    const dd = el('dd', undefined, value);
    dd.title = value;
    wrap.append(dt, dd);
    return wrap;
  }

  function renderInspectorContent(): void {
    if (!activeInspect) return;
    const insp = activeInspect;
    const { target } = insp;

    ipInspector.style.setProperty('--inspector-accent', insp.accentHex);
    inspectorDot.style.background = insp.accentHex;
    setText(inspectorIpEl, target.ip);

    const isThreat = target.threatLevel === 'high' || target.threatLevel === 'critical';
    inspectorDirBadge.className = isThreat
      ? 'dir-badge dir-badge--threat'
      : target.direction === 'outbound'
        ? 'dir-badge dir-badge--out'
        : 'dir-badge dir-badge--in';
    setText(
      inspectorDirBadge,
      isThreat ? t('tierThreat') : target.direction === 'outbound' ? t('dirOutbound') : t('dirInbound'),
    );

    if (insp.kind === 'event' && insp.event) {
      const ev = insp.event;
      const hasDual = typeof ev.rxBytes === 'number' && typeof ev.txBytes === 'number' && ev.rxBytes > 0 && ev.txBytes > 0;
      const sz = hasDual ? `↓${formatBytes(ev.rxBytes!)} / ↑${formatBytes(ev.txBytes!)}` : formatBytes(ev.bytes);
      setText(
        inspectorContext,
        `${ev.method} ${ev.path} · HTTP ${ev.status} · ${sz} · ${formatDateTime(ev.ts)}`,
      );
      if (ev.threatReason) {
        inspectorThreat.hidden = false;
        setText(inspectorThreat, ev.threatReason);
      } else {
        inspectorThreat.hidden = true;
      }
    } else if (insp.burst) {
      const b = insp.burst;
      const statsStr = t('inspBurstMeta', {
        req: b.reqCount,
        sec: b.spanSec,
        bytes: formatBytes(b.totalBytes),
      });
      const rateTag = b.rate429 > 0 ? ` · 429×${b.rate429}` : '';
      setText(inspectorContext, `${b.topPath} · ${statsStr}${rateTag} · ${formatDateTime(b.lastTs)}`);
      if (b.threatReason) {
        inspectorThreat.hidden = false;
        setText(inspectorThreat, b.threatReason);
      } else {
        inspectorThreat.hidden = true;
      }
    }

    // 渲染公开情报状态与详细字段
    inspectorGrid.replaceChildren();
    if (insp.loading) {
      inspectorStatus.hidden = false;
      inspectorStatus.className = 'ip-inspector__status is-loading';
      setText(inspectorStatus, t('inspLoading'));
      inspectorGrid.append(
        makeInspectorKv(t('inspGeo'), `${localizeCity(target.city)} (${target.country})`),
        makeInspectorKv(t('inspCoordTz'), formatCoord(target.lat, target.lon)),
      );
    } else if (insp.intel?.status === 'private') {
      inspectorStatus.hidden = false;
      inspectorStatus.className = 'ip-inspector__status';
      setText(inspectorStatus, t('inspPrivateNote'));
      inspectorGrid.append(
        makeInspectorKv(t('inspGeo'), `${localizeCity(target.city)} (${target.country})`),
        makeInspectorKv(t('inspDomainProto'), `${insp.intel.ipVersion ?? 'IP'} · ${insp.intel.provider}`),
      );
    } else if (insp.intel?.status === 'ok') {
      inspectorStatus.hidden = true;
      const d = insp.intel;
      const locParts = [d.country, d.region, d.city].filter((x, idx, arr) => x && arr.indexOf(x) === idx);
      const locText = `${d.flagEmoji ? `${d.flagEmoji} ` : ''}${locParts.join(' · ') || `${localizeCity(target.city)} (${target.country})`}`;
      const asnText = d.asn || t('inspUnknown');
      const ispText = d.isp || d.org || t('inspUnknown');
      const orgText = d.org || d.isp || t('inspUnknown');
      const domainProto = [d.domain, d.ipVersion].filter(Boolean).join(' · ') || t('inspUnknown');
      const coordStr =
        typeof d.lat === 'number' && typeof d.lon === 'number'
          ? formatCoord(d.lat, d.lon)
          : formatCoord(target.lat, target.lon);
      const tzStr = [d.timezone, d.utcOffset ? `UTC${d.utcOffset}` : ''].filter(Boolean).join(' ');
      const coordTz = tzStr ? `${coordStr} · ${tzStr}` : coordStr;

      inspectorGrid.append(
        makeInspectorKv(t('inspGeo'), locText),
        makeInspectorKv(t('inspAsn'), `${asnText} (${d.provider})`),
        makeInspectorKv(t('inspIsp'), ispText),
        makeInspectorKv(t('inspOrg'), orgText),
        makeInspectorKv(t('inspDomainProto'), domainProto),
        makeInspectorKv(t('inspCoordTz'), coordTz),
      );
    } else {
      inspectorStatus.hidden = false;
      inspectorStatus.className = 'ip-inspector__status';
      setText(inspectorStatus, t('inspErrorNote'));
      inspectorGrid.append(
        makeInspectorKv(t('inspGeo'), `${localizeCity(target.city)} (${target.country})`),
        makeInspectorKv(t('inspCoordTz'), formatCoord(target.lat, target.lon)),
      );
    }

    // 公开权威网站一键深度查询链接
    inspectorLinks.replaceChildren();
    const links = buildPublicIpLinks(target.ip);
    for (const item of links) {
      const a = document.createElement('a');
      a.className = 'ip-ext-link';
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `${item.label} ↗`;
      inspectorLinks.append(a);
    }
  }

  function closeInspector(): void {
    if (intelAbortCtrl) {
      intelAbortCtrl.abort();
      intelAbortCtrl = null;
    }
    activeInspect = null;
    globe.clearInspection();
    void hideAnimatedPanel(ipInspector);
    lastBurstSignature = '';
    syncSelectedRows();
  }

  function openInspector(next: Omit<ActiveInspection, 'intel' | 'loading'>): void {
    if (activeInspect?.key === next.key) {
      closeInspector();
      return;
    }
    if (intelAbortCtrl) {
      intelAbortCtrl.abort();
    }
    const ctrl = new AbortController();
    intelAbortCtrl = ctrl;

    activeInspect = {
      ...next,
      intel: null,
      loading: true,
    };

    globe.inspectArc(next.target, true);
    showAnimatedPanel(ipInspector);
    renderInspectorContent();
    lastBurstSignature = '';
    syncSelectedRows();

    const targetKey = next.key;
    void lookupPublicIpIntel(next.target.ip, ctrl.signal)
      .then((intel) => {
        if (ctrl.signal.aborted || !activeInspect || activeInspect.key !== targetKey) return;
        activeInspect.intel = intel;
        activeInspect.loading = false;
        // 若公开情报源返回更高精度的真实物理坐标（偏差 >0.22°），立即同步迁移 3D 弧线与列表城市
        if (intel.status === 'ok' && typeof intel.lat === 'number' && typeof intel.lon === 'number') {
          const delta = Math.abs(intel.lat - activeInspect.target.lat) + Math.abs(intel.lon - activeInspect.target.lon);
          const resolvedCity = intel.city || intel.region || activeInspect.target.city;
          const resolvedCountry = intel.countryCode || activeInspect.target.country;
          if (delta > 0.22) {
            applyGeoRefinement(activeInspect.target.ip, intel.lat, intel.lon, resolvedCity, resolvedCountry, undefined, true);
          }
        }
        renderInspectorContent();
      })
      .catch(() => {
        if (ctrl.signal.aborted || !activeInspect || activeInspect.key !== targetKey) return;
        activeInspect.intel = { ip: next.target.ip, status: 'error', provider: 'fallback' };
        activeInspect.loading = false;
        renderInspectorContent();
      });
  }

  /** 将服务端 geo_update 或公开 IP 情报接口查到的高精度坐标实时回写至 3D 弧线、高频列表与事件缓存 */
  function applyGeoRefinement(
    ip: string,
    baseLat: number,
    baseLon: number,
    city: string,
    country: string,
    prefix?: string,
    refocusPinned = false,
  ): void {
    const matchIp = (cand: string): boolean => cand === ip || Boolean(prefix && ipSubnetKey(cand) === prefix);
    globe.relocateIp(ip, baseLat, baseLon, city, country, prefix, refocusPinned);

    let burstChanged = false;
    for (const [bIp, rec] of ipBurstMap) {
      if (!matchIp(bIp)) continue;
      const spread = applyDeterministicIpSpread(bIp, baseLat, baseLon, 0.03, 0.13);
      rec.lat = spread.lat;
      rec.lon = spread.lon;
      if (city) rec.city = city;
      if (country) rec.country = country;
      burstChanged = true;
    }

    for (let i = 0; i < recentEvents.length; i++) {
      const ev = recentEvents[i];
      if (!matchIp(ev.ip)) continue;
      const spread = applyDeterministicIpSpread(ev.ip, baseLat, baseLon, 0.03, 0.13);
      ev.lat = spread.lat;
      ev.lon = spread.lon;
      if (city) ev.city = city;
      if (country) ev.country = country;
    }

    if (activeInspect && matchIp(activeInspect.target.ip)) {
      const spread = applyDeterministicIpSpread(activeInspect.target.ip, baseLat, baseLon, 0.025, 0.11);
      activeInspect.target.lat = spread.lat;
      activeInspect.target.lon = spread.lon;
      if (city) activeInspect.target.city = city;
      if (country) activeInspect.target.country = country;
    }

    if (burstChanged) {
      lastBurstSignature = '';
    }
  }

  function toggleInspectEvent(ev: TrafficEvent): void {
    const visual = resolveArcVisualStyle(ev);
    openInspector({
      key: `ev:${ev.id}`,
      kind: 'event',
      accentHex: visual.hex,
      target: {
        id: ev.id,
        ip: ev.ip,
        lat: ev.lat,
        lon: ev.lon,
        city: ev.city,
        country: ev.country,
        direction: visual.direction,
        bytes: ev.bytes,
        threatLevel: ev.threatLevel,
      },
      event: ev,
    });
  }

  function toggleInspectBurst(item: {
    rec: IpBurstRecord;
    reqCount: number;
    totalBytes: number;
    rate429: number;
    spanSec: number;
    firstTs: number;
    lastTs: number;
    topPath: string;
    color: string;
  }): void {
    const threatLevel: ThreatLevel =
      item.rate429 >= 6
        ? 'critical'
        : item.rec.maxThreatLevel !== 'none'
          ? item.rec.maxThreatLevel
          : item.rate429 >= 2
            ? 'high'
            : 'none';
    const visual = resolveArcVisualStyle({
      id: `burst-${item.rec.ip}`,
      ts: item.lastTs,
      ip: item.rec.ip,
      lat: item.rec.lat,
      lon: item.rec.lon,
      city: item.rec.city,
      country: item.rec.country,
      bytes: item.totalBytes,
      direction: threatLevel === 'high' || threatLevel === 'critical' ? 'inbound' : item.rec.lastDirection,
      method: 'POST',
      path: item.topPath,
      status: item.rate429 > 0 ? 429 : 200,
      ua: '',
      threatLevel,
    });
    openInspector({
      key: `burst:${item.rec.ip}`,
      kind: 'burst',
      accentHex: visual.hex,
      target: {
        id: `burst-${item.rec.ip}`,
        ip: item.rec.ip,
        lat: item.rec.lat,
        lon: item.rec.lon,
        city: item.rec.city,
        country: item.rec.country,
        direction: visual.direction,
        bytes: item.totalBytes,
        threatLevel,
      },
      burst: {
        reqCount: item.reqCount,
        spanSec: item.spanSec,
        totalBytes: item.totalBytes,
        rate429: item.rate429,
        topPath: item.topPath,
        firstTs: item.firstTs,
        lastTs: item.lastTs,
        threatReason:
          item.rec.lastThreatReason ||
          (item.rate429 >= 4 ? t('reasonFlood429', { n: item.rate429 }) : undefined),
      },
    });
  }

  function updateTtlBadge(badge: HTMLElement, ts: number, persistent: boolean, nowMs: number): void {
    if (persistent) {
      setText(badge, t('ttlPersistent'));
      badge.classList.remove('is-expired');
      return;
    }
    const ageSec = Math.max(0, (nowMs - ts) / 1000);
    if (ageSec >= 60) {
      setText(badge, t('ttlFaded'));
      badge.classList.add('is-expired');
      return;
    }
    const fade = computeOneMinuteFade(ageSec);
    const remain = Math.ceil(60 - ageSec);
    setText(badge, `${remain}s · ${Math.round(fade.opacity * 100)}%`);
    badge.classList.remove('is-expired');
  }

  function rebuildFeedList(): void {
    const nowMs = Date.now();
    const frag = document.createDocumentFragment();
    let shown = 0;
    for (const ev of recentEvents) {
      if (!passesFilter(ev)) continue;
      frag.append(createFeedRow(ev, nowMs));
      shown++;
      if (shown >= 55) break;
    }
    feedList.replaceChildren(frag);
  }

  function recordIpBurst(ev: TrafficEvent): void {
    const dir = resolveEventDirection(ev);
    let rec = ipBurstMap.get(ev.ip);
    if (!rec) {
      rec = {
        ip: ev.ip,
        city: ev.city,
        country: ev.country,
        lat: ev.lat,
        lon: ev.lon,
        lastDirection: dir,
        maxThreatLevel: ev.threatLevel,
        lastThreatReason: ev.threatReason,
        entries: [],
      };
      ipBurstMap.set(ev.ip, rec);
    }
    rec.lat = ev.lat;
    rec.lon = ev.lon;
    rec.city = ev.city;
    rec.country = ev.country;
    rec.lastDirection = dir;
    if (ev.threatLevel === 'critical') rec.maxThreatLevel = 'critical';
    else if (ev.threatLevel === 'high' && rec.maxThreatLevel !== 'critical') rec.maxThreatLevel = 'high';
    else if (ev.threatLevel === 'medium' && rec.maxThreatLevel === 'none') rec.maxThreatLevel = 'medium';
    if (ev.threatReason) rec.lastThreatReason = ev.threatReason;
    rec.entries.push({ ts: ev.ts, bytes: ev.bytes, status: ev.status, path: ev.path });
    if (rec.entries.length > 300) rec.entries.shift();
  }

  function renderBurstList(nowMs: number): void {
    const candidates: Array<{
      rec: IpBurstRecord;
      reqCount: number;
      totalBytes: number;
      rate429: number;
      spanSec: number;
      firstTs: number;
      lastTs: number;
      topPath: string;
      score: number;
    }> = [];

    for (const [ip, rec] of ipBurstMap) {
      while (rec.entries.length > 0 && nowMs - rec.entries[0].ts > 60_000) {
        rec.entries.shift();
      }
      if (rec.entries.length === 0) {
        ipBurstMap.delete(ip);
        continue;
      }
      const reqCount = rec.entries.length;
      let totalBytes = 0;
      let rate429 = 0;
      const pathCounts = new Map<string, number>();
      for (const e of rec.entries) {
        totalBytes += e.bytes;
        if (e.status === 429) rate429++;
        pathCounts.set(e.path, (pathCounts.get(e.path) ?? 0) + 1);
      }

      if (reqCount < 4 && totalBytes < 2 * 1024 * 1024) continue;

      let topPath = rec.entries[rec.entries.length - 1].path;
      let maxCnt = 0;
      for (const [p, c] of pathCounts) {
        if (c > maxCnt) {
          maxCnt = c;
          topPath = p;
        }
      }
      const firstTs = rec.entries[0].ts;
      const lastTs = rec.entries[rec.entries.length - 1].ts;
      const spanSec = Math.max(1, Math.round((lastTs - firstTs) / 1000));
      const score = totalBytes + reqCount * 350_000 + rate429 * 500_000;
      candidates.push({ rec, reqCount, totalBytes, rate429, spanSec, firstTs, lastTs, topPath, score });
    }

    candidates.sort((a, b) => b.score - a.score);
    const top = candidates.slice(0, 12);
    setText(burstCountTag, t('burstTagCount', { n: candidates.length }));

    // 签名去重：高频源列表数据、语言与选中状态未变化时跳过 DOM 重建，杜绝周期性重排与文本闪烁
    let sig = `${getLocale()}|${candidates.length}|${activeInspect?.key ?? ''}`;
    for (let i = 0; i < top.length; i++) {
      const it = top[i];
      sig += `|${it.rec.ip}:${it.reqCount}:${it.totalBytes}:${it.rate429}:${it.lastTs}`;
    }
    if (sig === lastBurstSignature) return;
    lastBurstSignature = sig;

    if (top.length === 0) {
      burstList.replaceChildren(el('li', 'burst-empty', t('burstEmpty')));
      return;
    }

    const maxScore = Math.max(1, top[0].score);
    const frag = document.createDocumentFragment();
    for (const item of top) {
      let tagText = t('burstSteady');
      let tagClass = 'burst-item__tag burst-item__tag--steady';
      let color = '#38bdf8';

      if (item.rate429 >= 6) {
        tagText = t('burstFlood', { n: item.rate429 });
        tagClass = 'burst-item__tag burst-item__tag--flood';
        color = '#f43f5e';
      } else if (item.totalBytes >= 5 * 1024 * 1024) {
        tagText = t('burstHeavy');
        tagClass = 'burst-item__tag burst-item__tag--heavy';
        color = '#f97316';
      } else if (item.reqCount >= 10) {
        tagText = t('burstRapid');
        tagClass = 'burst-item__tag';
        color = '#f59e0b';
      }

      const li = el('li', 'burst-item');
      const inspectKey = `burst:${item.rec.ip}`;
      li.style.setProperty('--burst-color', color);
      li.dataset.inspectKey = inspectKey;
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      if (activeInspect?.key === inspectKey) {
        li.classList.add('is-selected');
      }

      const row1 = el('div', 'burst-item__row1');
      const idWrap = el('div', 'burst-item__id');
      idWrap.append(
        el('span', 'burst-item__ip', item.rec.ip),
        el('span', 'burst-item__loc', `${localizeCity(item.rec.city)}·${item.rec.country}`),
      );
      row1.append(idWrap, el('span', tagClass, tagText));

      const row2 = el('div', 'burst-item__row2');
      row2.append(
        el('span', 'burst-item__path', item.topPath),
        el(
          'span',
          'burst-item__stats',
          t('burstPktStat', { req: item.reqCount, sec: item.spanSec, bytes: formatBytes(item.totalBytes) }),
        ),
      );

      const row3 = el('div', 'burst-item__row3');
      const burstTimeEl = el('time', 'burst-item__time', `${t('burstLatestPrefix')} ${formatDateTime(item.lastTs)}`);
      const lastDate = new Date(item.lastTs);
      if (!Number.isNaN(lastDate.getTime())) {
        burstTimeEl.dateTime = lastDate.toISOString();
      }
      burstTimeEl.title = t('burstWindowTitle', {
        start: formatDateTime(item.firstTs),
        end: formatDateTime(item.lastTs),
      });
      row3.append(burstTimeEl);
      if (item.firstTs !== item.lastTs) {
        row3.append(el('span', 'burst-item__window', `${t('burstStartPrefix')} ${formatTimeOnly(item.firstTs)}`));
      }

      const bar = el('div', 'burst-item__bar');
      bar.style.width = `${Math.max(12, Math.round((item.score / maxScore) * 100))}%`;

      li.append(row1, row2, row3, bar);
      const triggerBurstInspect = (): void => {
        toggleInspectBurst({ ...item, color });
      };
      li.addEventListener('click', triggerBurstInspect);
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerBurstInspect();
        }
      });
      frag.append(li);
    }
    const prevScroll = burstList.scrollTop;
    burstList.replaceChildren(frag);
    burstList.scrollTop = prevScroll;
  }

  function handleTrafficEvent(rawEvent: TrafficEvent): void {
    const ev = detector.evaluate(rawEvent);
    globe.addLiveEvent(ev);
    recordBytes(ev);
    recordIpBurst(ev);
    mergeInto24h(ev);

    recentEvents.unshift(ev);
    if (recentEvents.length > 160) recentEvents.length = 160;

    if (!feedPaused && passesFilter(ev)) {
      if (globe.isInteracting()) {
        deferredFeedRows.unshift(ev);
        if (deferredFeedRows.length > 25) deferredFeedRows.length = 25;
        return;
      }
      const row = createFeedRow(ev, Date.now());
      feedList.prepend(row);
      while (feedList.children.length > 55) {
        feedList.lastElementChild?.remove();
      }
    }
  }

  function apply24hArcsToGlobe(): void {
    const list = Array.from(history24hMap.values());
    globe.set24hArcs(list);
    kpi24hNodes.textContent = String(list.length);
    const total24hBytes = list.reduce((acc, item) => acc + item.totalBytes, 0);
    history24hMeta.textContent = toggle24h.checked
      ? t('toggle24hOnMeta', { n: list.length, bytes: formatBytes(total24hBytes) })
      : t('toggle24hOffMeta', { n: list.length });
    dirty24hRender = false;
  }

  function updateServerMetricsUI(m: ServerMetrics, pushHistory = true): void {
    lastMetricsSnapshot = m;
    setText(metricLoadTag, `Load ${m.load1m.toFixed(2)} · ${m.cpuCores}C`);
    setText(metricCpuText, `${m.cpuPct.toFixed(1)}%`);
    metricCpuBar.style.width = `${Math.min(100, Math.max(0, m.cpuPct))}%`;
    const cpuCls = m.cpuPct >= 85 ? 'meter-fill is-danger' : m.cpuPct >= 68 ? 'meter-fill is-warn' : 'meter-fill';
    if (metricCpuBar.className !== cpuCls) metricCpuBar.className = cpuCls;

    const swapHint = m.swapUsedMB > 0 ? ` · Swp ${m.swapUsedMB}M` : '';
    setText(metricMemText, `${m.memPct.toFixed(1)}% (${m.memUsedMB}/${m.memTotalMB}M${swapHint})`);
    metricMemBar.style.width = `${Math.min(100, Math.max(0, m.memPct))}%`;
    const memCls = m.memPct >= 85 ? 'meter-fill is-danger' : m.memPct >= 72 ? 'meter-fill is-warn' : 'meter-fill';
    if (metricMemBar.className !== memCls) metricMemBar.className = memCls;

    setText(metricDiskR, `${t('lblRead')} ${formatRateBps(m.diskReadBps)}`);
    setText(metricDiskW, `${t('lblWrite')} ${formatRateBps(m.diskWriteBps)}`);
    setText(metricNetRx, `↓ ${m.netRxMbps.toFixed(2)} Mbps`);
    setText(metricNetTx, `↑ ${m.netTxMbps.toFixed(2)} Mbps`);

    if (pushHistory) {
      metricsHistory.push({ rx: m.netRxMbps, tx: m.netTxMbps, cpu: m.cpuPct });
      if (metricsHistory.length > 30) metricsHistory.shift();
      sparklineDirty = true;
    }
  }

  const feedController = new TrafficFeedController(feedConfig, {
    onTraffic: handleTrafficEvent,
    on24hSnapshot: (arcs) => {
      history24hMap.clear();
      for (const a of arcs) {
        history24hMap.set(`${a.city}-${a.country}`, a);
      }
      apply24hArcsToGlobe();
    },
    onGeoUpdate: (upd: GeoUpdateMessage) => {
      const baseLat = typeof upd.baseLat === 'number' ? upd.baseLat : upd.lat;
      const baseLon = typeof upd.baseLon === 'number' ? upd.baseLon : upd.lon;
      applyGeoRefinement(upd.ip, baseLat, baseLon, upd.city, upd.country, upd.prefix, false);
    },
    onServerInfo: (srv) => {
      serverNode = srv;
      try {
        localStorage.setItem(STORAGE_KEY_SERVER, JSON.stringify(serverNode));
        localStorage.setItem(STORAGE_KEY_SERVER_CUSTOM, '1');
      } catch {
        // ignore
      }
      syncServerLabels();
      globe.updateServerNode(srv);
      apply24hArcsToGlobe();
      syncStatusPill();
    },
    onServerMetrics: (m) => updateServerMetricsUI(m, true),
    onStatusChange: (status, message) => {
      currentStatusKind = status;
      feedStatusText.textContent = message;
      syncStatusPill();
    },
  });

  function drawSparkline(): void {
    const ctx = sparklineCanvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = sparklineCanvas.clientWidth || 276;
    const cssH = sparklineCanvas.clientHeight || 58;
    if (sparklineCanvas.width !== Math.round(cssW * dpr) || sparklineCanvas.height !== Math.round(cssH * dpr)) {
      sparklineCanvas.width = Math.round(cssW * dpr);
      sparklineCanvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const y = (cssH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    }

    const padTop = 6;
    const padBottom = 5;
    const plotH = cssH - padTop - padBottom;

    const useTelemetry = metricsHistory.length >= 2;
    const rxSeries = useTelemetry ? metricsHistory.map((p) => p.rx) : rxBuckets.map((b) => (b * 8) / 1_000_000);
    const txSeries = useTelemetry ? metricsHistory.map((p) => p.tx) : txBuckets.map((b) => (b * 8) / 1_000_000);
    const cpuSeries = useTelemetry ? metricsHistory.map((p) => p.cpu) : [];

    const peakVal = Math.max(0, ...rxSeries, ...(txSeries.length ? txSeries : [0]));
    const maxBw = Math.max(0.5, peakVal);
    setText(sparklinePeakEl, t('lblPeak', { v: peakVal.toFixed(1) }));
    sparklineDirty = false;
    const stepX = rxSeries.length > 1 ? cssW / (rxSeries.length - 1) : cssW;

    const grad = ctx.createLinearGradient(0, padTop, 0, cssH);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.01)');
    ctx.beginPath();
    rxSeries.forEach((v, i) => {
      const x = i * stepX;
      const y = padTop + plotH * (1 - v / maxBw);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo((rxSeries.length - 1) * stepX, cssH);
    ctx.lineTo(0, cssH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    rxSeries.forEach((v, i) => {
      const x = i * stepX;
      const y = padTop + plotH * (1 - v / maxBw);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (txSeries.length >= 2) {
      ctx.beginPath();
      txSeries.forEach((v, i) => {
        const x = i * stepX;
        const y = padTop + plotH * (1 - v / maxBw);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    if (cpuSeries.length >= 2) {
      ctx.beginPath();
      cpuSeries.forEach((v, i) => {
        const x = i * stepX;
        const y = padTop + plotH * (1 - Math.min(100, v) / 100);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
      ctx.lineWidth = 1.15;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function refreshPeriodicUI(nowMs: number): void {
    syncHudClock(nowMs);
    const shifted = advanceByteBuckets(Math.floor(nowMs / 1000));
    if (shifted && metricsHistory.length < 2) sparklineDirty = true;

    // 用户正在高频拖拽/缩放 3D 地球时，暂缓侧栏大块 DOM 销毁重建与 2D Canvas 重绘，保障 120Hz 满帧丝滑旋转
    if (globe.isInteracting()) return;

    setText(kpiLiveArcs, String(globe.getLiveArcCount()));

    let recent5sRx = 0;
    let recent5sTx = 0;
    for (let i = 55; i < 60; i++) {
      recent5sRx += rxBuckets[i];
      recent5sTx += txBuckets[i];
    }
    const rxMbps = (recent5sRx * 8) / 5 / 1_000_000;
    const txMbps = (recent5sTx * 8) / 5 / 1_000_000;
    setText(kpiThroughput, `↓${rxMbps.toFixed(1)} / ↑${txMbps.toFixed(1)} Mbps`);

    const stats = detector.getStats(nowMs);
    setText(kpiThreats1m, String(stats.totalThreats1m));
    kpiThreatCell.classList.toggle('is-alert', stats.totalThreats1m > 0);
    setText(cntScanner, String(stats.scannerCount));
    setText(cntRateFlood, String(stats.rateFloodCount));
    setText(cntAiBot, String(stats.aiBotCount));
    setText(cntWafBlock, String(stats.wafBlockCount));
    setText(threatBlockedIps, t('abnormalIps', { n: stats.blockedIps.size }));

    const levelKey = `${getLocale()}:${stats.globalLevel}`;
    if (levelKey !== lastThreatLevel) {
      lastThreatLevel = levelKey;
      threatBanner.className = 'threat-banner';
      if (stats.globalLevel === 'CRITICAL') {
        threatBanner.classList.add('threat-banner--critical');
        setText(threatGlobalLevel, t('levelCritical'));
      } else if (stats.globalLevel === 'HIGH') {
        threatBanner.classList.add('threat-banner--high');
        setText(threatGlobalLevel, t('levelHigh'));
      } else if (stats.globalLevel === 'ELEVATED') {
        threatBanner.classList.add('threat-banner--elevated');
        setText(threatGlobalLevel, t('levelElevated'));
      } else {
        setText(threatGlobalLevel, t('levelNormal'));
      }
    }

    for (const child of feedList.children) {
      const li = child as HTMLLIElement;
      const badge = li.querySelector('.feed-item__ttl') as HTMLElement | null;
      if (!badge || badge.classList.contains('is-expired')) continue;
      const ts = Number(li.dataset.eventTs || 0);
      const persistent = li.dataset.persistent === '1';
      updateTtlBadge(badge, ts, persistent, nowMs);
    }

    if (dirty24hRender && toggle24h.checked) {
      apply24hArcsToGlobe();
    }

    renderBurstList(nowMs);
    if (sparklineDirty) {
      drawSparkline();
    }
  }

  const uiTimer = window.setInterval(() => refreshPeriodicUI(Date.now()), 1000);

  // 语言切换实时重绘全部文本与动态数据列表（支持 auto 跟随浏览器系统语言）
  langSelect.addEventListener('change', () => {
    setLocalePreference(langSelect.value as LocalePreference);
  });

  onLocaleChange(() => {
    if (feedConfig.mode === 'sim' && !hasCustomServerSaved()) {
      serverNode = resolvePreviewServerByEnv();
      globe.updateServerNode(serverNode);
    }
    lastBurstSignature = '';
    lastThreatLevel = '';
    sparklineDirty = true;
    renderTierLegend();
    syncHudClock(Date.now(), true);
    syncServerLabels();
    syncStatusPill();
    feedController.refreshLocalizedStatus();
    apply24hArcsToGlobe();
    if (lastMetricsSnapshot) updateServerMetricsUI(lastMetricsSnapshot, false);
    setText(btnPauseFeed, feedPaused ? t('btnResume') : t('btnPause'));
    rebuildFeedList();
    if (activeInspect) renderInspectorContent();
    refreshPeriodicUI(Date.now());
  });

  btnInspectorFocus.addEventListener('click', () => {
    globe.focusInspectedArc();
  });

  btnInspectorClose.addEventListener('click', () => {
    closeInspector();
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && activeInspect && !configDialog.open) {
      closeInspector();
    }
  });

  toggle24h.addEventListener('change', () => {
    globe.setShow24h(toggle24h.checked);
    apply24hArcsToGlobe();
  });

  toggleRotate.addEventListener('change', () => {
    globe.setAutoRotate(toggleRotate.checked);
  });

  const dirFilterBtns = document.querySelectorAll<HTMLButtonElement>('[data-dir-filter]');
  dirFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      directionFilter = (btn.dataset.dirFilter as DirectionFilter) || 'all';
      dirFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      globe.setDirectionFilter(directionFilter);
      rebuildFeedList();
    });
  });

  const intensityBtns = document.querySelectorAll<HTMLButtonElement>('[data-intensity]');
  function syncIntensityButtons(): void {
    intensityBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.intensity === feedConfig.simIntensity);
    });
  }
  syncIntensityButtons();
  intensityBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.intensity as FeedConfig['simIntensity'];
      feedConfig.simIntensity = val;
      syncIntensityButtons();
      localStorage.setItem(STORAGE_KEY_FEED, JSON.stringify(feedConfig));
      feedController.updateSimIntensity(val);
    });
  });

  const filterBtns = document.querySelectorAll<HTMLButtonElement>('[data-filter]');
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      feedFilter = (btn.dataset.filter as typeof feedFilter) || 'all';
      filterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      rebuildFeedList();
    });
  });

  btnPauseFeed.addEventListener('click', () => {
    feedPaused = !feedPaused;
    btnPauseFeed.setAttribute('aria-pressed', String(feedPaused));
    btnPauseFeed.textContent = feedPaused ? t('btnResume') : t('btnPause');
    if (!feedPaused) rebuildFeedList();
  });

  btnFocusServer.addEventListener('click', () => {
    globe.focusServer();
  });

  btnAttackDrill.addEventListener('click', () => {
    feedController.triggerAttackDrill();
  });

  btnToggleHud.addEventListener('click', () => {
    const minimal = appEl.classList.toggle('is-minimal');
    btnToggleHud.setAttribute('aria-pressed', String(minimal));
  });

  function populateConfigForm(): void {
    cfgServerLabel.value = serverNode.label;
    cfgServerIp.value = serverNode.ip;
    cfgServerCity.value = serverNode.city;
    cfgServerLat.value = String(serverNode.lat);
    cfgServerLon.value = String(serverNode.lon);
    cfgFeedMode.value = feedConfig.mode;
    cfgFeedEndpoint.value = feedConfig.endpoint;
    cfgFeedToken.value = feedConfig.token;
    quickKeyInput.value = '';
    quickKeyFeedback.hidden = true;
  }

  btnOpenConfig.addEventListener('click', () => {
    populateConfigForm();
    configDialog.showModal();
  });

  btnCloseConfig.addEventListener('click', () => configDialog.close());
  btnCancelConfig.addEventListener('click', () => configDialog.close());

  // 一键密钥解析与立即连接
  function handleQuickKeyConnect(): void {
    const parsed = decodeConnectionKey(quickKeyInput.value);
    if (!parsed) {
      quickKeyFeedback.hidden = false;
      quickKeyFeedback.className = 'quick-key-feedback is-error';
      quickKeyFeedback.textContent = t('qkInvalid');
      return;
    }

    feedConfig = {
      ...feedConfig,
      mode: parsed.m,
      endpoint: parsed.u,
      token: parsed.t,
    };
    if (parsed.n || parsed.ip) {
      serverNode = {
        ...serverNode,
        label: parsed.n || serverNode.label,
        ip: parsed.ip || serverNode.ip,
      };
    }

    localStorage.setItem(STORAGE_KEY_FEED, JSON.stringify(feedConfig));
    localStorage.setItem(STORAGE_KEY_SERVER, JSON.stringify(serverNode));
    localStorage.setItem(STORAGE_KEY_SERVER_CUSTOM, '1');

    syncServerLabels();
    globe.updateServerNode(serverNode);
    feedController.start(feedConfig);

    quickKeyInput.value = '';
    quickKeyFeedback.hidden = false;
    quickKeyFeedback.className = 'quick-key-feedback';
    quickKeyFeedback.textContent = t('qkConnectedToast');
    configDialog.close();
  }

  btnQuickConnect.addEventListener('click', handleQuickKeyConnect);
  quickKeyInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      handleQuickKeyConnect();
    }
  });

  // 导出复制当前配置的一键接入密钥
  btnCopyKey.addEventListener('click', async () => {
    const mode = feedConfig.mode === 'sse' ? 'sse' : 'ws';
    const key = encodeConnectionKey({
      v: 1,
      m: mode,
      u: feedConfig.endpoint.trim() || 'wss://monitor.example.com/traffic-monitor/ws',
      t: feedConfig.token.trim(),
      n: serverNode.label,
      ip: serverNode.ip,
    });
    try {
      await navigator.clipboard.writeText(key);
      const orig = t('qkBtnCopy');
      btnCopyKey.textContent = t('qkCopied');
      window.setTimeout(() => {
        btnCopyKey.textContent = orig;
      }, 1800);
    } catch {
      quickKeyInput.type = 'text';
      quickKeyInput.value = key;
      quickKeyInput.select();
    }
  });

  // 部署命令一键复制按钮
  document.querySelectorAll<HTMLButtonElement>('.btn-copy-cmd').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.copyTarget;
      const codeEl = targetId ? document.getElementById(targetId) : null;
      if (!codeEl) return;
      try {
        await navigator.clipboard.writeText(codeEl.textContent || '');
        btn.textContent = t('cmdCopied');
        window.setTimeout(() => {
          btn.textContent = t('btnCopyCmd');
        }, 1600);
      } catch {
        // ignore
      }
    });
  });

  let resettingToAutoPreview = false;
  [cfgServerLabel, cfgServerIp, cfgServerCity, cfgServerLat, cfgServerLon].forEach((inp) => {
    inp.addEventListener('input', () => {
      resettingToAutoPreview = false;
    });
  });

  btnResetDefault.addEventListener('click', () => {
    const autoSrv = resolvePreviewServerByEnv();
    cfgServerLabel.value = autoSrv.label;
    cfgServerIp.value = autoSrv.ip;
    cfgServerCity.value = localizeCity(autoSrv.city);
    cfgServerLat.value = String(autoSrv.lat);
    cfgServerLon.value = String(autoSrv.lon);
    cfgFeedMode.value = 'sim';
    resettingToAutoPreview = true;
  });

  configForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const lat = Number(cfgServerLat.value);
    const lon = Number(cfgServerLon.value);
    const nextMode = cfgFeedMode.value as FeedConfig['mode'];
    if (resettingToAutoPreview && nextMode === 'sim') {
      serverNode = resolvePreviewServerByEnv();
      localStorage.removeItem(STORAGE_KEY_SERVER_CUSTOM);
      localStorage.removeItem(STORAGE_KEY_SERVER);
    } else {
      serverNode = {
        label: cfgServerLabel.value.trim() || t('serverDefaultLabel'),
        ip: cfgServerIp.value.trim() || DEFAULT_SERVER.ip,
        city: cfgServerCity.value.trim() || t('serverDefaultCity'),
        country: serverNode.country || 'HK',
        lat: Number.isFinite(lat) ? Math.max(-90, Math.min(90, lat)) : DEFAULT_SERVER.lat,
        lon: Number.isFinite(lon) ? Math.max(-180, Math.min(180, lon)) : DEFAULT_SERVER.lon,
      };
      localStorage.setItem(STORAGE_KEY_SERVER, JSON.stringify(serverNode));
      localStorage.setItem(STORAGE_KEY_SERVER_CUSTOM, '1');
    }
    resettingToAutoPreview = false;

    feedConfig = {
      ...feedConfig,
      mode: nextMode,
      endpoint: cfgFeedEndpoint.value.trim(),
      token: cfgFeedToken.value.trim(),
    };

    localStorage.setItem(STORAGE_KEY_FEED, JSON.stringify(feedConfig));

    syncServerLabels();
    globe.updateServerNode(serverNode);
    globe.focusServer();
    apply24hArcsToGlobe();
    feedController.start(feedConfig);
    configDialog.close();
  });

  feedController.start(feedConfig);
  window.setTimeout(() => globe.focusServer(), 150);

  window.addEventListener('beforeunload', () => {
    window.clearInterval(uiTimer);
    feedController.stop();
    globe.dispose();
  });
}

main();
