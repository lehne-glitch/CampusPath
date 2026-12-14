// The only way the pipeline talks to PSU. One instance per run.
//  - one request at a time, at least polite.minGapMs apart across all hosts (robots.txt and retries count too)
//  - robots.txt checked per host before the first request (404/410 → allowed; 5xx, timeout or network error → host skipped this run;
//    a host's known catch-all 403 page, config.polite.robotsMissing403, counts as a 404)
//  - conditional GETs: the ETag / Last-Modified of every cached response is sent back as If-None-Match / If-Modified-Since,
//    and a 304 returns the cached body unchanged
//  - 429 / 5xx / network errors: exponential backoff (Retry-After respected), and too many failures in a row stop the run
//  - never sends credentials: no Authorization header, and only the session cookie a public page sets is kept (per jar)
'use strict';
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { parseRobots, allowed } = require('./robots');

class HostSkipped extends Error { constructor(host, why) { super(`Skipping ${host} this run: ${why}`); this.host = host; this.code = 'HOST_SKIPPED'; } }
class RunAborted extends Error { constructor(why) { super(`Run stopped: ${why}`); this.code = 'RUN_ABORTED'; } }
class Disallowed extends Error { constructor(url) { super(`robots.txt disallows ${url}`); this.code = 'DISALLOWED'; } }

// HTTP cache on disk: <dir>/<key>.json (validators + meta) and <key>.body (raw bytes)
class DiskCache {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); }
  key(method, url, body) { return crypto.createHash('sha1').update(`${method} ${url} ${body || ''}`).digest('hex'); }
  get(k) {
    const m = path.join(this.dir, k + '.json'), b = path.join(this.dir, k + '.body');
    if (!fs.existsSync(m) || !fs.existsSync(b)) return null;
    return { ...JSON.parse(fs.readFileSync(m, 'utf8')), body: fs.readFileSync(b) };
  }
  set(k, meta, body) { fs.writeFileSync(path.join(this.dir, k + '.body'), body); fs.writeFileSync(path.join(this.dir, k + '.json'), JSON.stringify(meta)); }
}
class MemoryCache { constructor() { this.m = new Map(); } key(a, b, c) { return `${a} ${b} ${c || ''}`; } get(k) { return this.m.get(k) || null; } set(k, meta, body) { this.m.set(k, { ...meta, body }); } }

class PoliteFetcher {
  constructor(opts) {
    const o = this.o = { minGapMs: 3000, timeoutMs: 30000, robotsTimeoutMs: 15000, maxRetries: 4, backoffBaseMs: 10000, backoffMaxMs: 300000, maxConsecutiveErrors: 6, robotsOther4xx: 'disallow', ...opts };
    if (!o.userAgent) throw new Error('No User-Agent: set CAMPUSPATH_CONTACT (see pipeline/config.js)');
    this.fetch = o.fetchImpl || globalThis.fetch;
    this.now = o.now || (() => Date.now());
    this.sleep = o.sleep || (ms => new Promise(r => setTimeout(r, ms)));
    this.log = o.log || (() => {});
    this.cache = o.cache || new MemoryCache();
    this.robots = new Map();           // host → { ok, parsed?, why? }
    this.lastAt = -Infinity; this.errorsInRow = 0;
    this.stats = { requests: 0, notModified: 0, retries: 0, byHost: {}, skippedHosts: [] };
  }
  async gate(host) {
    const r = this.robots.get(host), extra = r && r.parsed ? r.parsed.crawlDelay * 1000 : 0;
    const wait = this.lastAt + Math.max(this.o.minGapMs, extra) - this.now();
    if (wait > 0) await this.sleep(wait);
    this.lastAt = this.now();
  }
  async raw(url, init, timeoutMs) {
    const host = new URL(url).host;
    await this.gate(host);
    this.stats.requests++; this.stats.byHost[host] = (this.stats.byHost[host] || 0) + 1;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try { return await this.fetch(url, { ...init, redirect: 'follow', signal: ctl.signal }); } finally { clearTimeout(t); }
  }
  async checkRobots(origin) {
    const host = new URL(origin).host;
    if (this.robots.has(host)) return this.robots.get(host);
    let res;
    try {
      const r = await this.raw(new URL('/robots.txt', origin).href, { headers: { 'User-Agent': this.o.userAgent } }, this.o.robotsTimeoutMs);
      if (r.status === 200) res = { ok: true, parsed: parseRobots(await r.text(), 'CampusPath') };
      else if (r.status === 404 || r.status === 410) res = { ok: true, parsed: { rules: [], crawlDelay: 0 }, why: `robots.txt ${r.status}: treated as allowed` };
      else if (r.status >= 500) res = { ok: false, why: `robots.txt answered ${r.status}` };
      else if (r.status === 403 && this.missing403(host, await r.text())) res = { ok: true, parsed: { rules: [], crawlDelay: 0 }, why: 'no robots.txt (the load balancer answers 403 for every unknown address): treated as allowed' };
      else res = this.o.robotsOther4xx === 'allow' ? { ok: true, parsed: { rules: [], crawlDelay: 0 }, why: `robots.txt ${r.status}: treated as allowed` } : { ok: false, why: `robots.txt answered ${r.status}` };
    } catch (e) { res = { ok: false, why: `robots.txt ${e.name === 'AbortError' ? 'timed out' : 'failed: ' + e.message}` }; }
    this.robots.set(host, res);
    if (!res.ok) { this.stats.skippedHosts.push({ host, why: res.why }); this.log(`! ${host}: ${res.why}; skipping this host for the rest of the run`); }
    else if (res.why) this.log(`  ${host}: ${res.why}`);
    return res;
  }
  // request(url, { method, body, headers, jar, as: 'text' | 'json' | 'buffer', conditional }) → { status, body, notModified, fromCache, headers }
  async request(url, opts = {}) {
    const u = new URL(url), method = (opts.method || 'GET').toUpperCase();
    const rb = await this.checkRobots(u.origin);
    if (!rb.ok) throw new HostSkipped(u.host, rb.why);
    if (!allowed(rb.parsed, u.pathname + u.search)) throw new Disallowed(url);
    const headers = { 'User-Agent': this.o.userAgent, Accept: opts.accept || '*/*', ...(opts.headers || {}) };
    for (const h of Object.keys(headers)) if (/^(authorization|proxy-authorization)$/i.test(h)) throw new Error('Credentials are never sent');
    if (opts.jar && opts.jar.cookie) headers.Cookie = opts.jar.cookie;
    const conditional = method === 'GET' && opts.conditional !== false;
    const ck = this.cache.key(method, url, opts.body), cached = conditional ? this.cache.get(ck) : null;
    if (cached && cached.etag) headers['If-None-Match'] = cached.etag;
    if (cached && cached.lastModified) headers['If-Modified-Since'] = cached.lastModified;
    for (let attempt = 0; ; attempt++) {
      let r, err;
      try { r = await this.raw(url, { method, headers, body: opts.body }, this.o.timeoutMs); } catch (e) { err = e; }
      const retryable = err || r.status === 429 || r.status >= 500;
      if (!retryable) {
        this.errorsInRow = 0;
        if (opts.jar) keepCookies(opts.jar, r);
        if (r.status === 304 && cached) { this.stats.notModified++; return { status: 304, notModified: true, fromCache: true, body: decode(cached.body, opts.as), headers: r.headers }; }
        const buf = Buffer.from(await r.arrayBuffer());
        if (r.ok && conditional && (r.headers.get('etag') || r.headers.get('last-modified')))
          this.cache.set(ck, { url, etag: r.headers.get('etag'), lastModified: r.headers.get('last-modified'), savedAt: new Date(this.now()).toISOString() }, buf);
        if (!r.ok) { const e = new Error(`${r.status} ${method} ${url}`); e.status = r.status; throw e; }
        return { status: r.status, notModified: false, fromCache: false, body: decode(buf, opts.as), headers: r.headers };
      }
      this.errorsInRow++;
      const why = err ? (err.name === 'AbortError' ? 'timeout' : err.message) : `HTTP ${r.status}`;
      if (this.errorsInRow >= this.o.maxConsecutiveErrors) throw new RunAborted(`${this.errorsInRow} failed attempts in a row (last: ${why} on ${url})`);
      if (attempt >= this.o.maxRetries) { const e = new Error(`gave up after ${attempt + 1} tries: ${why} ${url}`); e.status = r && r.status; throw e; }
      const ra = r && retryAfterMs(r.headers.get('retry-after'), this.now());
      const wait = Math.min(this.o.backoffMaxMs, Math.max(ra || 0, this.o.backoffBaseMs * 2 ** attempt));
      this.stats.retries++; this.log(`  ${why} on ${url}; waiting ${Math.round(wait / 1000)} s (try ${attempt + 2} of ${this.o.maxRetries + 1})`);
      await this.sleep(wait);
    }
  }
  get(url, opts) { return this.request(url, { ...opts, method: 'GET' }); }
  // config.polite.robotsMissing403: { host: RegExp } — that host's catch-all 403 page means "no such file"
  missing403(host, body) { const re = (this.o.robotsMissing403 || {})[host]; return !!re && re.test(String(body)); }
  // ask a skipped host's robots.txt again (the runner's one retry, an hour later)
  forgetRobots(host) { this.robots.delete(host); this.stats.skippedHosts = this.stats.skippedHosts.filter(s => s.host !== host); }
}
function decode(buf, as) { if (as === 'buffer') return buf; const t = buf.toString('utf8'); return as === 'json' ? JSON.parse(t) : t; }
function retryAfterMs(v, now) { if (!v) return 0; if (/^\d+$/.test(v)) return +v * 1000; const d = Date.parse(v); return isNaN(d) ? 0 : Math.max(0, d - now); }
// a public page's session cookie only (Banner's class search needs JSESSIONID to remember the term); nothing is saved to disk
function keepCookies(jar, r) {
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')].filter(Boolean);
  for (const c of sc) { const kv = c.split(';')[0], k = kv.split('=')[0]; jar.cookie = (jar.cookie || '').split('; ').filter(x => x && !x.startsWith(k + '=')).concat(kv).join('; '); }
}
module.exports = { PoliteFetcher, DiskCache, MemoryCache, HostSkipped, RunAborted, Disallowed };
