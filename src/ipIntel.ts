export interface IpIntelRecord {
  ip: string;
  status: 'ok' | 'private' | 'error';
  provider: string;
  ipVersion?: string;
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  postal?: string;
  lat?: number;
  lon?: number;
  asn?: string;
  org?: string;
  isp?: string;
  domain?: string;
  timezone?: string;
  utcOffset?: string;
  isProxy?: boolean;
  flagEmoji?: string;
  errorMessage?: string;
}

export interface PublicIpSiteLink {
  label: string;
  url: string;
}

const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV6_RE = /^[0-9a-fA-F:]{2,45}$/;

export function isValidIpAddress(raw: string): boolean {
  const ip = raw.trim();
  if (!ip) return false;
  if (IPV4_RE.test(ip)) return true;
  if (ip.includes(':') && IPV6_RE.test(ip)) return true;
  return false;
}

export function isPrivateOrReservedIp(raw: string): boolean {
  const ip = raw.trim().toLowerCase();
  if (!ip) return true;
  if (IPV4_RE.test(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b, c] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && c === 2) return true; // RFC 5737 TEST-NET-1
    if (a === 198 && b === 51 && c === 100) return true; // RFC 5737 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // RFC 5737 TEST-NET-3
    if (a >= 224) return true;
    return false;
  }
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true;
  }
  return false;
}

export function buildPublicIpLinks(rawIp: string): PublicIpSiteLink[] {
  const ip = rawIp.trim();
  if (!isValidIpAddress(ip)) return [];
  const enc = encodeURIComponent(ip);
  return [
    { label: 'ipinfo.io', url: `https://ipinfo.io/${enc}` },
    { label: 'BGP.HE', url: `https://bgp.he.net/ip/${enc}` },
    { label: 'AbuseIPDB', url: `https://www.abuseipdb.com/check/${enc}` },
    { label: 'VirusTotal', url: `https://www.virustotal.com/gui/ip-address/${enc}` },
    { label: 'IP.SB', url: `https://ip.sb/ip/${enc}` },
  ];
}

const intelCache = new Map<string, { ts: number; data: IpIntelRecord }>();
const CACHE_TTL_MS = 10 * 60_000;

async function fetchJsonWithTimeout(url: string, timeoutMs: number, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const onParentAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    const resp = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      headers: { Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return (await resp.json()) as Record<string, unknown>;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

function strOrUndef(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return s || undefined;
}

async function queryIpSb(ip: string, signal?: AbortSignal): Promise<IpIntelRecord | null> {
  const d = await fetchJsonWithTimeout(`https://api.ip.sb/geoip/${encodeURIComponent(ip)}`, 5500, signal);
  const lat = typeof d.latitude === 'number' ? d.latitude : undefined;
  const lon = typeof d.longitude === 'number' ? d.longitude : undefined;
  if (lat === undefined && lon === undefined && !d.country_code) return null;
  const asnNum = typeof d.asn === 'number' && d.asn > 0 ? `AS${d.asn}` : strOrUndef(d.asn);
  let utcOffset: string | undefined;
  if (typeof d.offset === 'number' && Number.isFinite(d.offset)) {
    const sign = d.offset >= 0 ? '+' : '-';
    const absM = Math.round(Math.abs(d.offset) / 60);
    const hh = String(Math.floor(absM / 60)).padStart(2, '0');
    const mm = String(absM % 60).padStart(2, '0');
    utcOffset = `${sign}${hh}:${mm}`;
  }
  return {
    ip,
    status: 'ok',
    provider: 'api.ip.sb',
    ipVersion: ip.includes(':') ? 'IPv6' : 'IPv4',
    country: strOrUndef(d.country),
    countryCode: strOrUndef(d.country_code),
    region: strOrUndef(d.region),
    city: strOrUndef(d.city),
    postal: strOrUndef(d.postal_code),
    lat,
    lon,
    asn: asnNum,
    org: strOrUndef(d.asn_organization) ?? strOrUndef(d.organization),
    isp: strOrUndef(d.isp) ?? strOrUndef(d.organization),
    timezone: strOrUndef(d.timezone),
    utcOffset,
  };
}

async function queryIpWhoIs(ip: string, signal?: AbortSignal): Promise<IpIntelRecord | null> {
  const d = await fetchJsonWithTimeout(`https://ipwho.is/${encodeURIComponent(ip)}`, 5500, signal);
  if (d.success === false) return null;
  const conn = (d.connection && typeof d.connection === 'object' ? d.connection : {}) as Record<string, unknown>;
  const tz = (d.timezone && typeof d.timezone === 'object' ? d.timezone : {}) as Record<string, unknown>;
  const flag = (d.flag && typeof d.flag === 'object' ? d.flag : {}) as Record<string, unknown>;
  const asnNum = typeof conn.asn === 'number' && conn.asn > 0 ? `AS${conn.asn}` : strOrUndef(conn.asn);
  return {
    ip,
    status: 'ok',
    provider: 'ipwho.is',
    ipVersion: strOrUndef(d.type) ?? (ip.includes(':') ? 'IPv6' : 'IPv4'),
    country: strOrUndef(d.country),
    countryCode: strOrUndef(d.country_code),
    region: strOrUndef(d.region),
    city: strOrUndef(d.city),
    postal: strOrUndef(d.postal),
    lat: typeof d.latitude === 'number' ? d.latitude : undefined,
    lon: typeof d.longitude === 'number' ? d.longitude : undefined,
    asn: asnNum,
    org: strOrUndef(conn.org),
    isp: strOrUndef(conn.isp),
    domain: strOrUndef(conn.domain),
    timezone: strOrUndef(tz.id),
    utcOffset: strOrUndef(tz.utc),
    flagEmoji: strOrUndef(flag.emoji),
  };
}

async function queryFreeIpApi(ip: string, signal?: AbortSignal): Promise<IpIntelRecord | null> {
  const d = await fetchJsonWithTimeout(`https://free.freeipapi.com/api/json/${encodeURIComponent(ip)}`, 5500, signal);
  if (!d.countryName && !d.countryCode) return null;
  const asnRaw = strOrUndef(d.asn);
  const asn = asnRaw ? (asnRaw.startsWith('AS') ? asnRaw : `AS${asnRaw}`) : undefined;
  return {
    ip,
    status: 'ok',
    provider: 'freeipapi.com',
    ipVersion: typeof d.ipVersion === 'number' ? `IPv${d.ipVersion}` : ip.includes(':') ? 'IPv6' : 'IPv4',
    country: strOrUndef(d.countryName),
    countryCode: strOrUndef(d.countryCode),
    region: strOrUndef(d.regionName),
    city: strOrUndef(d.cityName),
    postal: strOrUndef(d.zipCode),
    lat: typeof d.latitude === 'number' ? d.latitude : undefined,
    lon: typeof d.longitude === 'number' ? d.longitude : undefined,
    asn,
    org: strOrUndef(d.asnOrganization),
    isp: strOrUndef(d.asnOrganization),
    timezone: Array.isArray(d.timeZones) && typeof d.timeZones[0] === 'string' ? d.timeZones[0] : strOrUndef(d.timeZone),
    isProxy: typeof d.isProxy === 'boolean' ? d.isProxy : undefined,
  };
}

async function queryIpApiCo(ip: string, signal?: AbortSignal): Promise<IpIntelRecord | null> {
  const d = await fetchJsonWithTimeout(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, 5500, signal);
  if (d.error) return null;
  return {
    ip,
    status: 'ok',
    provider: 'ipapi.co',
    ipVersion: strOrUndef(d.version) ?? (ip.includes(':') ? 'IPv6' : 'IPv4'),
    country: strOrUndef(d.country_name),
    countryCode: strOrUndef(d.country_code),
    region: strOrUndef(d.region),
    city: strOrUndef(d.city),
    postal: strOrUndef(d.postal),
    lat: typeof d.latitude === 'number' ? d.latitude : undefined,
    lon: typeof d.longitude === 'number' ? d.longitude : undefined,
    asn: strOrUndef(d.asn),
    org: strOrUndef(d.org),
    isp: strOrUndef(d.org),
    timezone: strOrUndef(d.timezone),
    utcOffset: strOrUndef(d.utc_offset),
  };
}

export async function lookupPublicIpIntel(rawIp: string, signal?: AbortSignal): Promise<IpIntelRecord> {
  const ip = rawIp.trim();
  if (!isValidIpAddress(ip)) {
    return { ip, status: 'error', provider: 'local', errorMessage: 'Invalid IP' };
  }
  if (isPrivateOrReservedIp(ip)) {
    return {
      ip,
      status: 'private',
      provider: 'RFC-Reserved',
      ipVersion: ip.includes(':') ? 'IPv6' : 'IPv4',
    };
  }

  const cached = intelCache.get(ip);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const providers = [queryIpSb, queryFreeIpApi, queryIpWhoIs, queryIpApiCo];
  let lastErr = '';
  for (const fn of providers) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const res = await fn(ip, signal);
      if (res) {
        if (intelCache.size > 256) {
          const oldestKey = intelCache.keys().next().value;
          if (oldestKey) intelCache.delete(oldestKey);
        }
        intelCache.set(ip, { ts: Date.now(), data: res });
        return res;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ip,
    status: 'error',
    provider: 'fallback',
    ipVersion: ip.includes(':') ? 'IPv6' : 'IPv4',
    errorMessage: lastErr || 'Lookup unavailable',
  };
}
