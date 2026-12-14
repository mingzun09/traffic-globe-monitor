import './styles.css';
import { TrafficFeedController } from './dataFeed';
import { GlobeEngine, type HoverInfo } from './globeEngine';
import { ThreatDetector } from './threatDetector';
import {
  classifyTrafficTier,
  computeOneMinuteFade,
  DEFAULT_SERVER,
  formatBytes,
  formatDateTime,
  formatHudClock,
  formatRateBps,
  formatTimeOnly,
  TRAFFIC_TIERS,
  type Aggregate24hArc,
  type FeedConfig,
  type ServerMetrics,
  type ServerNode,
  type TrafficEvent,
} from './types';

// 在尚未原生支持 <input type="checkbox" switch> 的浏览器中启用零外部请求的胶囊开关降级
if (!('switch' in HTMLInputElement.prototype)) {
  document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][switch]').forEach((el) => {
    el.setAttribute('role', 'switch');
    el.classList.add('switch-fallback');
  });
}

const STORAGE_KEY_SERVER = 'tgm_globe_server_v1';
const STORAGE_KEY_FEED = 'tgm_globe_feed_v1';

function loadServerConfig(): ServerNode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SERVER);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ServerNode>;
      if (parsed.ip && typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
        return {
          ip: parsed.ip,
          label: parsed.label || '服务器',
          city: parsed.city || '源站节点',
          country: parsed.country || 'HK',
          lat: parsed.lat,
          lon: parsed.lon,
        };
      }
    }
  } catch {
    // 忽略损坏缓存
  }
  return { ...DEFAULT_SERVER };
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
    // 忽略损坏缓存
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

function formatCoord(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

function main(): void {
  const appEl = document.getElementById('app') as HTMLDivElement;
  const globeStage = document.getElementById('globe-stage') as HTMLDivElement;
  const serverLabelEl = document.getElementById('server-label') as HTMLDivElement;
  const serverLabelName = document.getElementById('server-label-name') as HTMLSpanElement;
  const serverLabelIp = document.getElementById('server-label-ip') as HTMLSpanElement;
  const serverCoordsFooter = document.getElementById('server-coords-footer') as HTMLSpanElement;
  const hoverTooltip = document.getElementById('hover-tooltip') as HTMLDivElement;

  const feedStatusText = document.getElementById('feed-status-text') as HTMLParagraphElement;
  const feedStatusPill = document.getElementById('feed-status-pill') as HTMLSpanElement;
  const hudClockDate = document.getElementById('hud-clock-date') as HTMLSpanElement;
  const hudClockTime = document.getElementById('hud-clock-time') as HTMLTimeElement;
  const kpiLiveArcs = document.getElementById('kpi-live-arcs') as HTMLElement;
  const kpiThroughput = document.getElementById('kpi-throughput') as HTMLElement;
  const kpiThreats1m = document.getElementById('kpi-threats-1m') as HTMLElement;
  const kpi24hNodes = document.getElementById('kpi-24h-nodes') as HTMLElement;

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

  const cfgServerLabel = document.getElementById('cfg-server-label') as HTMLInputElement;
  const cfgServerIp = document.getElementById('cfg-server-ip') as HTMLInputElement;
  const cfgServerCity = document.getElementById('cfg-server-city') as HTMLInputElement;
  const cfgServerLat = document.getElementById('cfg-server-lat') as HTMLInputElement;
  const cfgServerLon = document.getElementById('cfg-server-lon') as HTMLInputElement;
  const cfgFeedMode = document.getElementById('cfg-feed-mode') as HTMLSelectElement;
  const cfgFeedEndpoint = document.getElementById('cfg-feed-endpoint') as HTMLInputElement;
  const cfgFeedToken = document.getElementById('cfg-feed-token') as HTMLInputElement;

  let serverNode = loadServerConfig();
  let feedConfig = loadFeedConfig();
  let feedFilter: 'all' | 'threat' | 'large' = 'all';
  let feedPaused = false;

  interface IpBurstRecord {
    ip: string;
    city: string;
    country: string;
    lat: number;
    lon: number;
    entries: Array<{ ts: number; bytes: number; status: number; path: string }>;
  }

  const recentEvents: TrafficEvent[] = [];
  const ipBurstMap = new Map<string, IpBurstRecord>();
  const history24hMap = new Map<string, Aggregate24hArc>();
  const bytesBuckets = new Array<number>(60).fill(0);
  const metricsHistory: Array<{ rx: number; tx: number; cpu: number }> = [];
  let lastBucketSec = Math.floor(Date.now() / 1000);
  let lastClockSec = -1;
  let dirty24hRender = false;

  function syncHudClock(nowMs: number): void {
    const sec = Math.floor(nowMs / 1000);
    if (sec === lastClockSec) return;
    lastClockSec = sec;
    const { dateText, timeText, iso } = formatHudClock(nowMs);
    hudClockDate.textContent = dateText;
    hudClockTime.textContent = timeText;
    hudClockTime.dateTime = iso;
  }
  syncHudClock(Date.now());

  // 渲染流量大小着色图例
  for (const tier of Object.values(TRAFFIC_TIERS)) {
    const li = el('li', 'tier-legend__item');
    const left = el('span', 'tier-legend__left');
    const swatch = el('span', 'tier-legend__swatch');
    swatch.style.backgroundColor = tier.hex;
    swatch.style.color = tier.hex;
    left.append(swatch, el('span', undefined, tier.label));
    li.append(left, el('span', 'tier-legend__range', tier.rangeText));
    tierLegendList.append(li);
  }

  function syncServerLabels(): void {
    serverLabelName.textContent = serverNode.label || '服务器';
    serverLabelIp.textContent = serverNode.ip;
    serverCoordsFooter.textContent = `${serverNode.label || '服务器'}：${serverNode.ip} · ${serverNode.city} (${formatCoord(serverNode.lat, serverNode.lon)})`;
  }

  function renderHoverTooltip(info: HoverInfo | null): void {
    if (!info) {
      hoverTooltip.hidden = true;
      return;
    }

    hoverTooltip.replaceChildren();

    if (info.kind === 'server' && info.server) {
      const title = el('div', 'hover-tooltip__title');
      title.append(el('span', undefined, `🛰️ ${info.server.label}`), el('span', 'hover-tooltip__mono', info.server.ip));
      const meta = el('div', 'hover-tooltip__meta');
      meta.append(
        el('span', undefined, '位置'),
        el('strong', undefined, `${info.server.city} (${info.server.country})`),
        el('span', undefined, '坐标'),
        el('strong', undefined, formatCoord(info.server.lat, info.server.lon)),
        el('span', undefined, '角色'),
        el('strong', undefined, '入站流量汇集源站'),
      );
      hoverTooltip.append(title, meta);
    } else if (info.kind === 'live' && info.event) {
      const ev = info.event;
      const tier = classifyTrafficTier(ev.bytes, ev.threatLevel);
      const title = el('div', 'hover-tooltip__title');
      title.append(
        el('span', undefined, `${ev.city} (${ev.country})`),
        el('span', 'hover-tooltip__mono', ev.ip),
      );
      const meta = el('div', 'hover-tooltip__meta');
      const remain = Math.max(0, 60 - (info.ageSec ?? 0));
      const srcLabel = ev.source === 'cloudflare_edge' ? 'Cloudflare 边缘拦截' : '源站 Nginx 实流';
      meta.append(
        el('span', undefined, '时间'),
        el('strong', undefined, formatDateTime(ev.ts)),
        el('span', undefined, '来源'),
        el('strong', undefined, srcLabel),
        el('span', undefined, '请求'),
        el('strong', undefined, `${ev.method} ${ev.path}`),
        el('span', undefined, '流量 / 状态'),
        el('strong', undefined, `${formatBytes(ev.bytes)} · HTTP ${ev.status} (${tier.label})`),
        el('span', undefined, '渐隐阶段'),
        el('strong', undefined, `${info.stageLabel ?? ''} · 剩余 ${remain.toFixed(0)}s`),
      );
      hoverTooltip.append(title, meta);
      if (ev.threatReason) {
        hoverTooltip.append(el('div', 'hover-tooltip__threat', `⚠ ${ev.threatReason}`));
      }
    } else if (info.kind === 'history24h' && info.historyArc) {
      const arc = info.historyArc;
      const title = el('div', 'hover-tooltip__title');
      title.append(
        el('span', undefined, `24h 聚合 · ${arc.city} (${arc.country})`),
        el('span', 'hover-tooltip__mono', arc.ip),
      );
      const meta = el('div', 'hover-tooltip__meta');
      meta.append(
        el('span', undefined, '最近活跃'),
        el('strong', undefined, formatDateTime(arc.lastSeenTs)),
        el('span', undefined, '累计流量'),
        el('strong', undefined, formatBytes(arc.totalBytes)),
        el('span', undefined, '请求 / 威胁'),
        el('strong', undefined, `${arc.requestCount.toLocaleString()} 次 · 威胁 ${arc.threatCount} 次`),
        el('span', undefined, '高频路径'),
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
  const globe = new GlobeEngine(globeStage, serverNode, serverLabelEl, renderHoverTooltip);
  syncServerLabels();

  function advanceByteBuckets(nowSec: number): void {
    const diff = nowSec - lastBucketSec;
    if (diff <= 0) return;
    if (diff >= 60) {
      bytesBuckets.fill(0);
    } else {
      for (let i = 0; i < diff; i++) {
        bytesBuckets.shift();
        bytesBuckets.push(0);
      }
    }
    lastBucketSec = nowSec;
  }

  function recordBytes(bytes: number, tsMs: number): void {
    const nowSec = Math.floor(Date.now() / 1000);
    advanceByteBuckets(nowSec);
    const evSec = Math.floor(tsMs / 1000);
    const offset = nowSec - evSec;
    if (offset >= 0 && offset < 60) {
      bytesBuckets[59 - offset] += bytes;
    }
  }

  function mergeInto24h(ev: TrafficEvent): void {
    const key = `${ev.city}-${ev.country}`;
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
    if (feedFilter === 'threat') return ev.threatLevel === 'high' || ev.threatLevel === 'critical' || ev.threatLevel === 'medium';
    if (feedFilter === 'large') return ev.bytes >= 1024 * 1024;
    return true;
  }

  function createFeedRow(ev: TrafficEvent, nowMs: number): HTMLLIElement {
    const tier = classifyTrafficTier(ev.bytes, ev.threatLevel);
    const isThreat = ev.threatLevel === 'high' || ev.threatLevel === 'critical';
    const li = el('li', isThreat ? 'feed-item feed-item--threat' : 'feed-item');
    li.style.setProperty('--tier-color', tier.hex);
    li.dataset.eventTs = String(ev.ts);
    li.dataset.persistent = ev.persistent ? '1' : '0';

    const top = el('div', 'feed-item__top');
    const left = el('div', 'feed-item__head');
    left.append(el('span', 'feed-item__ip', ev.ip), el('span', 'feed-item__city', `${ev.city}·${ev.country}`));
    if (ev.source === 'cloudflare_edge') {
      left.append(el('span', 'feed-item__cf-badge', 'CF 边缘'));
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
    const timeEl = el('time', 'feed-item__time', formatDateTime(ev.ts));
    const evDate = new Date(ev.ts);
    if (!Number.isNaN(evDate.getTime())) {
      timeEl.dateTime = evDate.toISOString();
    }
    timeEl.title = `发生时间: ${formatDateTime(ev.ts)}`;
    metaRow.append(timeEl, el('span', 'feed-item__tier', tier.label));

    li.append(top, mid, metaRow);
    if (ev.threatReason) {
      li.append(el('div', 'feed-item__reason', `⚠ ${ev.threatReason}`));
    }

    li.addEventListener('click', () => {
      globe.focusLatLon(ev.lat, ev.lon, 2.45);
    });
    return li;
  }

  function updateTtlBadge(badge: HTMLElement, ts: number, persistent: boolean, nowMs: number): void {
    if (persistent) {
      badge.textContent = '持续连接';
      badge.classList.remove('is-expired');
      return;
    }
    const ageSec = Math.max(0, (nowMs - ts) / 1000);
    if (ageSec >= 60) {
      badge.textContent = '已淡出';
      badge.classList.add('is-expired');
      return;
    }
    const fade = computeOneMinuteFade(ageSec);
    const remain = Math.ceil(60 - ageSec);
    badge.textContent = `${remain}s · ${Math.round(fade.opacity * 100)}%`;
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
    let rec = ipBurstMap.get(ev.ip);
    if (!rec) {
      rec = {
        ip: ev.ip,
        city: ev.city,
        country: ev.country,
        lat: ev.lat,
        lon: ev.lon,
        entries: [],
      };
      ipBurstMap.set(ev.ip, rec);
    }
    rec.lat = ev.lat;
    rec.lon = ev.lon;
    rec.city = ev.city;
    rec.country = ev.country;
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

      // 筛出连续高频发包（≥4 包/60s）或单 IP 大流量（≥2 MB/60s）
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
    burstCountTag.textContent = `${candidates.length} 个源 IP · 60s`;

    if (top.length === 0) {
      burstList.replaceChildren(el('li', 'burst-empty', '近 60 秒暂无高频连续发包或大流量源 IP'));
      return;
    }

    const maxScore = Math.max(1, top[0].score);
    const frag = document.createDocumentFragment();
    for (const item of top) {
      let tagText = '持续发包';
      let tagClass = 'burst-item__tag burst-item__tag--steady';
      let color = '#38bdf8';

      if (item.rate429 >= 6) {
        tagText = `429 连发 (${item.rate429})`;
        tagClass = 'burst-item__tag burst-item__tag--flood';
        color = '#f43f5e';
      } else if (item.totalBytes >= 5 * 1024 * 1024) {
        tagText = '超大流量';
        tagClass = 'burst-item__tag burst-item__tag--heavy';
        color = '#fb923c';
      } else if (item.reqCount >= 10) {
        tagText = '高频连发';
        tagClass = 'burst-item__tag';
        color = '#fbbf24';
      }

      const li = el('li', 'burst-item');
      li.style.setProperty('--burst-color', color);

      const row1 = el('div', 'burst-item__row1');
      const idWrap = el('div', 'burst-item__id');
      idWrap.append(
        el('span', 'burst-item__ip', item.rec.ip),
        el('span', 'burst-item__loc', `${item.rec.city}·${item.rec.country}`),
      );
      row1.append(idWrap, el('span', tagClass, tagText));

      const row2 = el('div', 'burst-item__row2');
      row2.append(
        el('span', 'burst-item__path', item.topPath),
        el('span', 'burst-item__stats', `${item.reqCount}包/${item.spanSec}s · ${formatBytes(item.totalBytes)}`),
      );

      const row3 = el('div', 'burst-item__row3');
      const burstTimeEl = el('time', 'burst-item__time', `最近 ${formatDateTime(item.lastTs)}`);
      const lastDate = new Date(item.lastTs);
      if (!Number.isNaN(lastDate.getTime())) {
        burstTimeEl.dateTime = lastDate.toISOString();
      }
      burstTimeEl.title = `发包窗口: ${formatDateTime(item.firstTs)} ~ ${formatDateTime(item.lastTs)}`;
      row3.append(burstTimeEl);
      if (item.firstTs !== item.lastTs) {
        row3.append(el('span', 'burst-item__window', `起 ${formatTimeOnly(item.firstTs)}`));
      }

      const bar = el('div', 'burst-item__bar');
      bar.style.width = `${Math.max(12, Math.round((item.score / maxScore) * 100))}%`;

      li.append(row1, row2, row3, bar);
      li.addEventListener('click', () => {
        globe.focusLatLon(item.rec.lat, item.rec.lon, 2.2);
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
    recordBytes(ev.bytes, ev.ts);
    recordIpBurst(ev);
    mergeInto24h(ev);

    recentEvents.unshift(ev);
    if (recentEvents.length > 160) recentEvents.length = 160;

    if (!feedPaused && passesFilter(ev)) {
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
      ? `已叠加 ${list.length} 个源点 · 24h 累计 ${formatBytes(total24hBytes)}`
      : `独立开关 · 已缓存 ${list.length} 个 24h 聚合源点`;
    dirty24hRender = false;
  }

  function updateServerMetricsUI(m: ServerMetrics): void {
    metricLoadTag.textContent = `Load ${m.load1m.toFixed(2)} · ${m.cpuCores}C`;
    metricCpuText.textContent = `${m.cpuPct.toFixed(1)}%`;
    metricCpuBar.style.width = `${Math.min(100, Math.max(0, m.cpuPct))}%`;
    metricCpuBar.className = 'meter-fill';
    if (m.cpuPct >= 85) metricCpuBar.classList.add('is-danger');
    else if (m.cpuPct >= 65) metricCpuBar.classList.add('is-warn');

    const swapHint = m.swapUsedMB > 0 ? ` · Swp ${m.swapUsedMB}M` : '';
    metricMemText.textContent = `${m.memPct.toFixed(1)}% (${m.memUsedMB}/${m.memTotalMB}M${swapHint})`;
    metricMemBar.style.width = `${Math.min(100, Math.max(0, m.memPct))}%`;
    metricMemBar.className = 'meter-fill';
    if (m.memPct >= 85) metricMemBar.classList.add('is-danger');
    else if (m.memPct >= 70) metricMemBar.classList.add('is-warn');

    metricDiskR.textContent = `读 ${formatRateBps(m.diskReadBps)}`;
    metricDiskW.textContent = `写 ${formatRateBps(m.diskWriteBps)}`;
    metricNetRx.textContent = `↓ ${m.netRxMbps.toFixed(2)} Mbps`;
    metricNetTx.textContent = `↑ ${m.netTxMbps.toFixed(2)} Mbps`;

    metricsHistory.push({ rx: m.netRxMbps, tx: m.netTxMbps, cpu: m.cpuPct });
    if (metricsHistory.length > 30) metricsHistory.shift();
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
    onServerInfo: (srv) => {
      serverNode = srv;
      syncServerLabels();
      globe.updateServerNode(srv);
      apply24hArcsToGlobe();
      if (feedConfig.mode !== 'sim' && feedStatusPill.classList.contains('status-pill--connected')) {
        const base = feedConfig.mode === 'ws' ? 'WS 实流' : 'SSE 实流';
        feedStatusPill.textContent = srv.cfEdgeEnabled ? `${base} + CF边缘` : base;
      }
    },
    onServerMetrics: updateServerMetricsUI,
    onStatusChange: (status, message) => {
      feedStatusText.textContent = message;
      feedStatusPill.className = 'status-pill';
      if (status === 'sim') {
        feedStatusPill.classList.add('status-pill--sim');
        feedStatusPill.textContent = 'SIM 仿真';
      } else if (status === 'connected') {
        feedStatusPill.classList.add('status-pill--connected');
        feedStatusPill.textContent = feedConfig.mode === 'ws' ? 'WS 实时' : 'SSE 实时';
      } else if (status === 'connecting' || status === 'reconnecting') {
        feedStatusPill.classList.add('status-pill--warn');
        feedStatusPill.textContent = '连接中';
      } else {
        feedStatusPill.classList.add('status-pill--error');
        feedStatusPill.textContent = '连接异常';
      }
      simIntensityWrap.style.display = feedConfig.mode === 'sim' ? 'flex' : 'none';
    },
  });

  // 绘制近 60 秒实时网卡上下行带宽与 CPU 综合趋势图
  function drawSparkline(): void {
    const ctx = sparklineCanvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = sparklineCanvas.clientWidth || 268;
    const cssH = sparklineCanvas.clientHeight || 62;
    if (sparklineCanvas.width !== Math.round(cssW * dpr) || sparklineCanvas.height !== Math.round(cssH * dpr)) {
      sparklineCanvas.width = Math.round(cssW * dpr);
      sparklineCanvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // 轻量背景网格
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const y = (cssH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    }

    const padTop = 7;
    const padBottom = 5;
    const plotH = cssH - padTop - padBottom;

    // 优先使用源站 2s 真实网卡上下行 + CPU 遥测序列；尚未收到时退回请求统计
    const useTelemetry = metricsHistory.length >= 2;
    const rxSeries = useTelemetry ? metricsHistory.map((p) => p.rx) : bytesBuckets.map((b) => (b * 8) / 1_000_000);
    const txSeries = useTelemetry ? metricsHistory.map((p) => p.tx) : [];
    const cpuSeries = useTelemetry ? metricsHistory.map((p) => p.cpu) : [];

    const maxBw = Math.max(0.5, ...rxSeries, ...(txSeries.length ? txSeries : [0]));
    sparklinePeakEl.textContent = `峰值 ${Math.max(...rxSeries, ...(txSeries.length ? txSeries : [0])).toFixed(1)} Mbps`;
    const stepX = rxSeries.length > 1 ? cssW / (rxSeries.length - 1) : cssW;

    // 1. 入站带宽面积 + 青色折线
    const grad = ctx.createLinearGradient(0, padTop, 0, cssH);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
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
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 2. 出站带宽翠绿折线
    if (txSeries.length >= 2) {
      ctx.beginPath();
      txSeries.forEach((v, i) => {
        const x = i * stepX;
        const y = padTop + plotH * (1 - v / maxBw);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // 3. CPU 占用率（0–100% 映射）琥珀折线
    if (cpuSeries.length >= 2) {
      ctx.beginPath();
      cpuSeries.forEach((v, i) => {
        const x = i * stepX;
        const y = padTop + plotH * (1 - Math.min(100, v) / 100);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 每 500ms 刷新实时时钟、KPI、威胁面板与列表每条记录的 1 分钟渐隐倒计时
  const uiTimer = window.setInterval(() => {
    const nowMs = Date.now();
    syncHudClock(nowMs);
    advanceByteBuckets(Math.floor(nowMs / 1000));

    kpiLiveArcs.textContent = String(globe.getLiveArcCount());

    // 近 5 秒滑动平均速率（Mbps）
    let recent5sBytes = 0;
    for (let i = 55; i < 60; i++) recent5sBytes += bytesBuckets[i];
    const mbps = (recent5sBytes * 8) / 5 / 1_000_000;
    kpiThroughput.textContent = `${mbps.toFixed(2)} Mbps`;

    const stats = detector.getStats(nowMs);
    kpiThreats1m.textContent = String(stats.totalThreats1m);
    cntScanner.textContent = String(stats.scannerCount);
    cntRateFlood.textContent = String(stats.rateFloodCount);
    cntAiBot.textContent = String(stats.aiBotCount);
    cntWafBlock.textContent = String(stats.wafBlockCount);
    threatBlockedIps.textContent = `${stats.blockedIps.size} 个异常 IP`;

    threatBanner.className = 'threat-banner';
    if (stats.globalLevel === 'CRITICAL') {
      threatBanner.classList.add('threat-banner--critical');
      threatGlobalLevel.textContent = 'CRITICAL · 高危攻击';
    } else if (stats.globalLevel === 'HIGH') {
      threatBanner.classList.add('threat-banner--high');
      threatGlobalLevel.textContent = 'HIGH · 威胁升高';
    } else if (stats.globalLevel === 'ELEVATED') {
      threatBanner.classList.add('threat-banner--elevated');
      threatGlobalLevel.textContent = 'ELEVATED · 轻度告警';
    } else {
      threatGlobalLevel.textContent = 'NORMAL · 正常';
    }

    // 刷新右侧列表每条记录的剩余秒数与透明度百分比
    for (const child of feedList.children) {
      const li = child as HTMLLIElement;
      const badge = li.querySelector('.feed-item__ttl') as HTMLElement | null;
      if (!badge) continue;
      const ts = Number(li.dataset.eventTs || 0);
      const persistent = li.dataset.persistent === '1';
      updateTtlBadge(badge, ts, persistent, nowMs);
    }

    if (dirty24hRender && toggle24h.checked) {
      apply24hArcsToGlobe();
    }

    renderBurstList(nowMs);
    drawSparkline();
  }, 500);

  // 独立 24 小时弧线开关
  toggle24h.addEventListener('change', () => {
    globe.setShow24h(toggle24h.checked);
    apply24hArcsToGlobe();
  });

  // 地球自转开关
  toggleRotate.addEventListener('change', () => {
    globe.setAutoRotate(toggleRotate.checked);
  });

  // 仿真强度切换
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
      localStorage.setItem(STORAGE_KEY_FEED, JSON.stringify(feedConfig));
      syncIntensityButtons();
      feedController.updateSimIntensity(val);
    });
  });

  // 流量过滤 Tab
  const filterTabs = document.querySelectorAll<HTMLButtonElement>('[data-filter]');
  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      feedFilter = tab.dataset.filter as 'all' | 'threat' | 'large';
      filterTabs.forEach((t) => t.classList.toggle('is-active', t === tab));
      rebuildFeedList();
    });
  });

  btnPauseFeed.addEventListener('click', () => {
    feedPaused = !feedPaused;
    btnPauseFeed.setAttribute('aria-pressed', String(feedPaused));
    btnPauseFeed.textContent = feedPaused ? '继续列表' : '暂停列表';
    if (!feedPaused) rebuildFeedList();
  });

  btnFocusServer.addEventListener('click', () => globe.focusServer());
  btnAttackDrill.addEventListener('click', () => feedController.triggerAttackDrill());

  btnToggleHud.addEventListener('click', () => {
    const minimal = appEl.classList.toggle('is-minimal');
    btnToggleHud.setAttribute('aria-pressed', String(minimal));
    btnToggleHud.textContent = minimal ? '展开面板' : '精简视图';
  });

  // 原生 dialog 配置弹窗（含 closedby="any" 降级回退）
  function populateConfigForm(): void {
    cfgServerLabel.value = serverNode.label;
    cfgServerIp.value = serverNode.ip;
    cfgServerCity.value = serverNode.city;
    cfgServerLat.value = String(serverNode.lat);
    cfgServerLon.value = String(serverNode.lon);
    cfgFeedMode.value = feedConfig.mode;
    cfgFeedEndpoint.value = feedConfig.endpoint;
    cfgFeedToken.value = feedConfig.token;
  }

  btnOpenConfig.addEventListener('click', () => {
    populateConfigForm();
    configDialog.showModal();
  });

  btnCloseConfig.addEventListener('click', () => configDialog.close());
  btnCancelConfig.addEventListener('click', () => configDialog.close());

  btnResetDefault.addEventListener('click', () => {
    cfgServerLabel.value = DEFAULT_SERVER.label;
    cfgServerIp.value = DEFAULT_SERVER.ip;
    cfgServerCity.value = DEFAULT_SERVER.city;
    cfgServerLat.value = String(DEFAULT_SERVER.lat);
    cfgServerLon.value = String(DEFAULT_SERVER.lon);
  });

  configDialog.addEventListener('close', () => {
    configDialog.returnValue = '';
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    let pointerDownOnBackdrop = false;
    configDialog.addEventListener('pointerdown', (e) => {
      pointerDownOnBackdrop = e.target === configDialog;
    });
    configDialog.addEventListener('pointerup', (e) => {
      if (pointerDownOnBackdrop && e.target === configDialog) {
        configDialog.close();
      }
      pointerDownOnBackdrop = false;
    });
  }

  configForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nextServer: ServerNode = {
      label: cfgServerLabel.value.trim() || '服务器',
      ip: cfgServerIp.value.trim() || DEFAULT_SERVER.ip,
      city: cfgServerCity.value.trim() || '源站节点',
      country: serverNode.country,
      lat: Number(cfgServerLat.value),
      lon: Number(cfgServerLon.value),
    };
    const nextFeed: FeedConfig = {
      mode: cfgFeedMode.value as FeedConfig['mode'],
      endpoint: cfgFeedEndpoint.value.trim(),
      token: cfgFeedToken.value.trim(),
      simIntensity: feedConfig.simIntensity,
    };

    serverNode = nextServer;
    feedConfig = nextFeed;
    localStorage.setItem(STORAGE_KEY_SERVER, JSON.stringify(serverNode));
    localStorage.setItem(STORAGE_KEY_FEED, JSON.stringify(feedConfig));

    syncServerLabels();
    globe.updateServerNode(serverNode);
    apply24hArcsToGlobe();
    globe.focusServer();
    feedController.start(feedConfig);
    configDialog.close();
  });

  // 启动实时流（默认高拟真仿真模式，开箱即用）
  feedController.start(feedConfig);

  window.addEventListener('beforeunload', () => {
    window.clearInterval(uiTimer);
    feedController.stop();
    globe.dispose();
  });
}

main();
