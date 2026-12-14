import { t } from './i18n';
import type { ThreatLevel, TrafficEvent } from './types';

const SCANNER_PATH_RE = /(\/\.env|^\/env$|\/\.git|wp-login\.php|wp-admin|xmlrpc\.php|phpinfo|\/vendor\/phpunit|\/@fs\/)/i;
const SCANNER_UA_RE = /(sqlmap|nuclei|nikto|wpscan|acunetix|masscan|zgrab|coincreatorscanner|l9scan|gobuster)/i;
const AI_BOT_UA_RE = /(gptbot|claudebot|bytespider|ccbot|perplexitybot|amazonbot|deepseekbot|crawl4ai|firecrawl)/i;

export interface ThreatStats {
  globalLevel: 'NORMAL' | 'ELEVATED' | 'HIGH' | 'CRITICAL';
  totalThreats1m: number;
  scannerCount: number;
  rateFloodCount: number;
  aiBotCount: number;
  wafBlockCount: number;
  blockedIps: Set<string>;
}

export class ThreatDetector {
  private readonly ipWindows = new Map<string, number[]>();
  private readonly threatHistory: Array<{ ts: number; category: string; ip: string; level: ThreatLevel }> = [];

  /** 对尚未打标的真实日志自动执行前端威胁判定，或采纳服务端已判定标签 */
  public evaluate(event: TrafficEvent): TrafficEvent {
    const now = event.ts;
    const win = this.ipWindows.get(event.ip) ?? [];
    win.push(now);
    while (win.length > 0 && now - win[0] > 60_000) win.shift();
    this.ipWindows.set(event.ip, win);
    if (this.ipWindows.size > 2000) {
      for (const [k, v] of this.ipWindows) {
        if (v.length === 0 || now - v[v.length - 1] > 60_000) this.ipWindows.delete(k);
      }
    }

    let level: ThreatLevel = event.threatLevel;
    let category = event.threatCategory;
    let reason = event.threatReason;

    if (level === 'none') {
      if (SCANNER_UA_RE.test(event.ua) || SCANNER_PATH_RE.test(event.path)) {
        level = 'critical';
        category = 'scanner';
        reason = t('reasonScanner', { path: event.path });
      } else if (AI_BOT_UA_RE.test(event.ua)) {
        level = 'high';
        category = 'ai_bot';
        reason = t('reasonAiBot', { ua: event.ua.slice(0, 32) || 'Bot' });
      } else if (event.status === 403 || event.status === 444) {
        level = 'high';
        category = 'waf_block';
        reason = t('reasonWafStatus', { code: event.status });
      } else if (event.status === 429 && win.length >= 4) {
        level = 'high';
        category = 'rate_flood';
        reason = t('reasonFlood429', { n: win.length });
      } else if (event.status === 429) {
        level = 'medium';
        category = 'rate_flood';
        reason = t('reasonRate429');
      } else if (event.status >= 500) {
        level = 'medium';
        category = 'anomaly';
        reason = t('reasonServerErr', { code: event.status });
      }
    }

    const enriched: TrafficEvent = {
      ...event,
      threatLevel: level,
      threatCategory: category,
      threatReason: reason,
    };

    if (level === 'high' || level === 'critical') {
      this.threatHistory.push({
        ts: now,
        category: category ?? 'anomaly',
        ip: event.ip,
        level,
      });
    }
    this.prune(now);
    return enriched;
  }

  private prune(now: number): void {
    while (this.threatHistory.length > 0 && now - this.threatHistory[0].ts > 60_000) {
      this.threatHistory.shift();
    }
  }

  public getStats(now: number): ThreatStats {
    this.prune(now);
    let scannerCount = 0;
    let rateFloodCount = 0;
    let aiBotCount = 0;
    let wafBlockCount = 0;
    const blockedIps = new Set<string>();
    let criticalHits = 0;

    for (const item of this.threatHistory) {
      blockedIps.add(item.ip);
      if (item.level === 'critical') criticalHits++;
      if (item.category === 'scanner') scannerCount++;
      else if (item.category === 'rate_flood') rateFloodCount++;
      else if (item.category === 'ai_bot') aiBotCount++;
      else wafBlockCount++;
    }

    const total = this.threatHistory.length;
    let globalLevel: ThreatStats['globalLevel'] = 'NORMAL';
    if (criticalHits >= 4 || total >= 16) globalLevel = 'CRITICAL';
    else if (criticalHits >= 2 || total >= 8) globalLevel = 'HIGH';
    else if (total >= 3) globalLevel = 'ELEVATED';

    return {
      globalLevel,
      totalThreats1m: total,
      scannerCount,
      rateFloodCount,
      aiBotCount,
      wafBlockCount,
      blockedIps,
    };
  }
}
