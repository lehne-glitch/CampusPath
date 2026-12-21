// Data-source adapter: PSU's public websites, read through the polite fetcher.
//   Banner class search (app.banner.pdx.edu/StudentRegistrationSsb): public "Browse Classes", no login. Sections and meeting times only.
//   Course Projections Guide (app.banner.pdx.edu/cpg): public JSON.
//   Bulletin (pdx.smartcatalogiq.com) and degree maps (www.pdx.edu): public pages.
// Swap this file for an official-feed adapter with the same methods (see interface.js); nothing else changes.
'use strict';
const { text, mainText, sha, unent } = require('../lib/html');

const fatal = e => e.code === 'HOST_SKIPPED' || e.code === 'RUN_ABORTED';
const SEASON = { '01': 'Winter', '02': 'Spring', '03': 'Summer', '04': 'Fall' };
const CODE = { Winter: '01', Spring: '02', Summer: '03', Fall: '04' };
// the term a date falls in (rough PSU quarter boundaries are enough to pick "current"), and the one after it
function currentAndNext(date = new Date()) {
  const y = date.getFullYear(), md = (date.getMonth() + 1) * 100 + date.getDate();
  const cur = md < 401 ? [y, 'Winter'] : md < 616 ? [y, 'Spring'] : md < 921 ? [y, 'Summer'] : [y, 'Fall'];
  const order = ['Winter', 'Spring', 'Summer', 'Fall'], i = order.indexOf(cur[1]);
  const nxt = i === 3 ? [y + 1, 'Winter'] : [y, order[i + 1]];
  return [cur, nxt].map(([yy, s]) => `${yy}${CODE[s]}`);
}
const num = v => v == null || v === '' || isNaN(+v) ? null : +v;
const isoDate = s => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(s || ''); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
const flipName = n => String(n || '').split(',').map(x => x.trim()).reverse().join(' ').replace(/\s+/g, ' ').trim();
const fmtOf = im => /online/i.test(im) ? 'O' : /hybrid/i.test(im) ? 'H' : /in-person/i.test(im) ? 'P' : 'A';

// one Banner search row → a section, without seat counts, enrollment or waitlists
function toSection(s, withSeats) {
  const mt = (s.meetingsFaculty || []).map(x => x.meetingTime || {}).find(t => t.beginTime) || ((s.meetingsFaculty || [])[0] || {}).meetingTime || {};
  const days = [['monday', 'M'], ['tuesday', 'T'], ['wednesday', 'W'], ['thursday', 'R'], ['friday', 'F'], ['saturday', 'S'], ['sunday', 'U']].filter(([k]) => mt[k]).map(([, d]) => d).join('');
  const im = s.instructionalMethodDescription || '';
  const f = (s.faculty || []).slice().sort((a, b) => (b.primaryIndicator ? 1 : 0) - (a.primaryIndicator ? 1 : 0)).map(x => flipName(x.displayName)).filter(n => n && !/^(TBA|Staff)$/i.test(n));
  const x = { crn: String(s.courseReferenceNumber), type: s.scheduleTypeDescription || null, meth: im || null, m: fmtOf(im), days, b: mt.beginTime || null, e: mt.endTime || null,
    sd: isoDate(mt.startDate), ed: isoDate(mt.endDate), hpw: mt.hoursWeek != null ? +mt.hoursWeek : null, f, link: s.linkIdentifier || null, cr: s.creditHourLow ?? s.creditHours ?? null };
  for (const k of Object.keys(x)) if (x[k] == null || (Array.isArray(x[k]) && !x[k].length)) delete x[k];
  // seat fields come in this same row; kept only when the caller asks (config.seats.SEAT_DATA_ENABLED)
  if (withSeats) x.seats = { cap: num(s.maximumEnrollment), enr: num(s.enrollment), avail: num(s.seatsAvailable), wcap: num(s.waitCapacity), wl: num(s.waitCount) };
  return x;
}
// "Must be enrolled in one of the following Classes: Sophomore (45-89) …" → { min: 1 } (0 fr … 3 sr), plus colleges / majors
function parseRestrictions(t) {
  const LV = ['Freshman', 'Sophomore', 'Junior', 'Senior'], r = {};
  const seg = re => { const m = re.exec(t); return m ? m[1] : null; }, stop = '(?=Must be|Cannot be|$)';
  const inCls = seg(new RegExp('Must be enrolled in one of the following Classes:(.*?)' + stop, 'i'));
  const notCls = seg(new RegExp('Cannot be enrolled in the following Classes:(.*?)' + stop, 'i'));
  let ok = [0, 1, 2, 3];
  if (inCls) ok = LV.map((l, i) => new RegExp('\\b' + l + '\\b', 'i').test(inCls) ? i : -1).filter(i => i >= 0);
  if (notCls) ok = ok.filter(i => !new RegExp('\\b' + LV[i] + '\\b', 'i').test(notCls));
  if (ok.length && ok[0] > 0) r.min = ok[0];
  const list = s => s ? s.split(/\(\w+\)/).map(x => x.trim()).filter(x => x && !/^(and|or)$/i.test(x)).slice(0, 4) : null;
  const col = list(seg(new RegExp('Must be enrolled in one of the following Colleges:(.*?)' + stop, 'i'))); if (col) r.col = col;
  const maj = list(seg(new RegExp('Must be enrolled in one of the following (?:Majors|Fields of Study \\(Major, Minor or Concentration\\)):(.*?)' + stop, 'i'))); if (maj) r.maj = maj;
  return Object.keys(r).length ? r : null;
}

// PSU degree map page → { title, url, program, degree, catalog, terms: [{ y, s, items: [[text, credits]], total }], notes }
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
const dmText = h => String(h).replace(/<(br|\/p|\/li|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(\w+);/g, (m, n) => ({ amp: '&', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', quot: '"', lt: '<', gt: '>', eacute: 'é' }[n] || m)).replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n+/g, '\n').trim();
function parseDegreeMap(html, url) {
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || /<title>([\s\S]*?)<\/title>/i.exec(html); if (!h1) return null;
  const title = dmText(h1[1]).split('|')[0].replace(/\s+/g, ' ').trim();
  const m = /^(.*?)\s*[-–]\s*(Bachelor of [A-Za-z ]+?)\s*(?:\(.*?\))?\s*(20\d\d-\d\d)?\s*Degree Map/i.exec(title);
  const out = { title, url, program: m ? m[1].trim() : title.replace(/\s*(20\d\d-\d\d)?\s*Degree Map.*/i, ''), degree: m ? m[2].trim() : null, catalog: (/(20\d\d-\d\d)/.exec(title) || [])[1] || null, terms: [], notes: '' };
  const re = /<(h[2-5])[^>]*>([\s\S]*?)<\/\1>|<table[^>]*>([\s\S]*?)<\/table>/gi; let x, year = null, stop = false;
  while ((x = re.exec(html))) {
    if (x[1]) {
      const t = dmText(x[2]), y = /^(first|second|third|fourth|fifth)[ -]year\b/i.exec(t);
      if (y) { const n = ORD[y[1].toLowerCase()]; if (out.terms.some(q => q.y === n)) stop = true; year = n; }
      else if (/map notes/i.test(t)) { const rest = html.slice(x.index + x[0].length), end = rest.search(/<h[1-3][^>]*>\s*(?:<[^>]+>\s*)*Resources/i); out.notes = dmText(rest.slice(0, end > 0 ? end : 6000)).slice(0, 4000); }
      continue;
    }
    if (!year || stop) continue;
    const rows = [...x[3].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(r => [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => dmText(c[1])));
    if (!rows.length) continue;
    const cols = rows[0].map((c, i) => ({ i, s: (/(Fall|Winter|Spring|Summer)/i.exec(c) || [])[1], cr: /credit/i.test(c) }));
    for (const c of cols) {
      if (!c.s || c.cr) continue;
      const crCol = cols.find(d => d.cr && d.s === c.s);
      const items = rows.slice(1).map(r => [(r[c.i] || '').replace(/\n/g, ' '), crCol ? (r[crCol.i] || '').replace(/\n/g, ' ') : '']).filter(([t]) => t && !/^total\b/i.test(t));
      const tot = rows.slice(1).map(r => [(r[c.i] || ''), crCol ? r[crCol.i] : '']).find(([t]) => /^total\b/i.test(t));
      out.terms.push({ y: year, s: c.s[0].toUpperCase() + c.s.slice(1).toLowerCase(), items, total: tot ? tot[1] : '' });
    }
  }
  return out;
}

// a Bulletin course page → { code: 'Actg 335', title, cr: '4' | '1-12', desc, pre, co }
function parseCoursePage(h) {
  const m = /<h1[^>]*>\s*<span>([^<]+)<\/span>([\s\S]*?)<\/h1>/i.exec(h); if (!m) return null;
  const block = cls => { const b = new RegExp(`<div class="${cls}">([\\s\\S]*?)</div>`, 'i').exec(h); return b ? text(b[1].replace(/<h\d[^>]*>[\s\S]*?<\/h\d>/gi, '')).replace(/\s+/g, ' ').trim() : ''; };
  const nums = (block('credits').match(/\d+(?:\.\d+)?/g) || []).map(Number);
  return { code: text(m[1]).replace(/\s+/g, ' ').trim(), title: text(m[2]).replace(/\s+/g, ' ').trim(), cr: nums.length ? (Math.min(...nums) === Math.max(...nums) ? String(nums[0]) : `${Math.min(...nums)}-${Math.max(...nums)}`) : '',
    desc: block('desc'), pre: block('sc_prereqs'), co: block('sc_coreqs') };
}
module.exports = function psuScraper(cfg, { http, log = () => {}, today = () => new Date() }) {
  const B = cfg.banner.root, SSB = B + '/StudentRegistrationSsb/ssb/';
  const form = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
  let termList = null; const jar = {};                                  // one anonymous session cookie for the run (never saved)
  async function bannerTerms() {
    if (termList) return termList;
    await http.get(SSB + 'term/termSelection?mode=search', { jar, conditional: false });
    termList = (await http.get(SSB + 'classSearch/getTerms?searchTerm=&offset=1&max=10', { jar, as: 'json', conditional: false })).body;
    return termList;
  }
  let selected = null;                                                    // the term this session is set to: picked once, not per request
  async function selectTerm(code) { await bannerTerms(); if (selected === code) return; await http.request(SSB + 'term/search?mode=search', { method: 'POST', headers: form, jar, body: `term=${code}&studyPath=&studyPathText=&startDatepicker=&endDatepicker=` }); selected = code; }
  const label = d => String(d).replace(/\s*\(view only\)\s*/i, '').replace(/\s*Quarter.*$/i, '').trim();

  return {
    name: 'psu-scraper',
    async getTerms() {
      const want = currentAndNext(today()), list = await bannerTerms();
      return want.map(code => list.find(t => t.code === code)).filter(Boolean)
        .map(t => ({ code: t.code, label: label(t.description), season: SEASON[t.code.slice(4)], year: +t.code.slice(0, 4) }));
    },
    async getSections(term, { withSeats = false } = {}) {
      await selectTerm(term.code);
      await http.request(SSB + 'classSearch/resetDataForm', { method: 'POST', jar });
      const courses = {}; let offset = 0, total = Infinity;
      while (offset < total) {
        const j = (await http.get(SSB + `searchResults/searchResults?txt_term=${term.code}&pageOffset=${offset}&pageMaxSize=${cfg.banner.pageSize}&sortColumn=subjectDescription&sortDirection=asc`, { jar, as: 'json', conditional: false })).body;
        total = j.totalCount; const rows = j.data || []; if (!rows.length) break;
        for (const s of rows) {
          if (cfg.banner.undergraduateOnly && parseInt(s.courseNumber, 10) >= 500) continue;
          const code = `${s.subject} ${s.courseNumber}`, x = toSection(s, withSeats);
          const c = courses[code] || (courses[code] = { t: unent(s.courseTitle), m: '', f: [], x: [] });
          c.x.push(x); if (!c.m.includes(x.m)) c.m += x.m;
          for (const n of x.f || []) if (!c.f.includes(n)) c.f.push(n);
          if (c.cr == null && x.cr != null) c.cr = +x.cr;
        }
        offset += rows.length; log(`  ${term.label}: ${offset}/${total} sections read`);
      }
      return courses;
    },
    async getRestrictions(term, crn) {
      await selectTerm(term.code);
      const html = (await http.request(SSB + 'searchResults/getRestrictions', { method: 'POST', headers: form, jar, body: `term=${term.code}&courseReferenceNumber=${crn}` })).body;
      return parseRestrictions(html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' '));
    },
    async getProjections(subjects) {
      const out = {};
      for (const subj of subjects) {
        const j = (await http.get(`${B}/cpg/offeringServices/browse/?search=${encodeURIComponent(subj)}&dedup=`, { as: 'json' })).body || [];
        for (const c of j) {
          if (!c.courseCode.startsWith(subj + ' ') || !c.dist.length || parseInt(c.courseCode.split(' ')[1], 10) >= 500) continue;
          const toks = [];
          for (const y of c.dist[0].years || []) for (const t of y.terms || []) if (t.active) toks.push(`${t.term}${String(t.year).slice(2)}:${t.cancelled ? 'x' : t.tentative ? 't' : 'o'}${t.online ? 'n' : ''}${t.evenings ? 'e' : ''}`);
          out[c.courseCode] = toks.join(',');
        }
      }
      return out;
    },
    async getPages(urls) {
      const out = [];
      for (const url of urls) {
        try {
          const r = await http.get(url);
          const body = /smartcatalogiq/.test(url) ? mainText(r.body) : text(r.body);
          out.push({ url, notModified: r.notModified, sha: sha(body), text: body });
        } catch (e) { if (e.code === 'HOST_SKIPPED' || e.code === 'RUN_ABORTED') throw e; out.push({ url, status: e.status === 404 || e.status === 410 ? 'gone' : 'error', error: e.message }); }
      }
      return out;
    },
    async getDegreeMaps() {
      const root = cfg.degreeMaps.root, get = async u => (await http.get(new URL(u, root).href)).body;
      const feed = await get(cfg.degreeMaps.listing);
      const pages = [...new Set([...feed.replace(/\\\//g, '/').replace(/\\u0022/g, '"').matchAll(/(?:https:\/\/www\.pdx\.edu)?(\/(?:[\w-]+\/)?academics\/programs\/undergraduate\/[\w-]+)/g)].map(m => m[1]))];
      const urls = new Set();
      for (const p of pages) { try { for (const m of (await get(p)).matchAll(/href="([^"#?]*degree-map[^"#?]*)/g)) urls.add(new URL(m[1], root).href); } catch (e) { if (fatal(e)) throw e; log('  skip ' + e.message); } }
      const maps = [], odd = [];
      for (const u of urls) {
        try { const d = parseDegreeMap(await get(u), u); if (!d || !d.terms.length) { odd.push(u); continue; } if (!maps.some(q => q.title === d.title)) maps.push(d); }
        catch (e) { if (fatal(e)) throw e; odd.push(`${u} (${e.message})`); }
      }
      return { maps: maps.sort((a, b) => a.title.localeCompare(b.title)), odd };
    },
    // has PSU published this catalog year's Bulletin? (one request; 404 = not yet)
    async catalogYearExists(year) {
      try { await http.get(cfg.catalog.baseFor(year) + '/', { conditional: false }); return true; }
      catch (e) { if (e.status === 404 || e.status === 410) return false; throw e; }
    },
    // the Bulletin website's course pages, a budget of requests at a time; `progress` is saved by the job between nights.
    // Index → subject pages (undergraduate levels 100–400 only) → one page per course.
    async getCourseCatalog(year, progress, budget) {
      const base = cfg.catalog.baseFor(year), origin = new URL(base).origin, root = new URL(base).pathname + '/courses';
      let used = 0;
      const get = async u => { used++; return (await http.get(origin + u)).body; };
      if (!progress.subjects) {
        const h = await get(root + '/');
        progress.subjects = [...new Set([...h.matchAll(/href="([^"#?]+)"/gi)].map(m => m[1].replace(origin, '').replace(/\/$/, '')).filter(u => u.startsWith(root + '/') && u.slice(root.length + 1).split('/').length === 1))];
        progress.si = 0; progress.courseUrls = []; progress.records = {};
      }
      while (progress.si < progress.subjects.length && used < budget) {
        const s = progress.subjects[progress.si];
        try {
          const h = await get(s);
          for (const m of h.matchAll(/href="([^"#?]+)"/gi)) {
            const u = m[1].replace(origin, '').replace(/\/$/, ''), parts = u.slice(s.length + 1).split('/');
            if (u.startsWith(s + '/') && parts.length === 2 && +parts[0] >= 100 && +parts[0] < 500 && !progress.courseUrls.includes(u)) progress.courseUrls.push(u);
          }
        } catch (e) { if (fatal(e)) throw e; log(`  skip ${s}: ${e.message}`); }
        progress.si++;
      }
      for (const u of progress.courseUrls) {
        if (used >= budget) break;
        if (progress.records[u] !== undefined) continue;
        try { progress.records[u] = parseCoursePage(await get(u)); } catch (e) { if (fatal(e)) throw e; progress.records[u] = null; log(`  skip ${u}: ${e.message}`); }
      }
      const left = progress.subjects.length - progress.si + progress.courseUrls.filter(u => progress.records[u] === undefined).length;
      return { done: left === 0, left, requests: used, courses: Object.values(progress.records).filter(Boolean).length };
    },
    async crawlBulletin({ match, skip, maxPages = 1400, year = cfg.catalog.year }) {
      const base = cfg.catalog.baseFor(year), origin = new URL(base).origin, B0 = new URL(base).pathname.replace(/\/$/, '');
      const seen = new Set(), queue = [B0, B0 + '/undergraduate-studies/undergraduate-programs'], found = new Map(); let n = 0;
      while (queue.length && n < maxPages) {
        const u = queue.shift(); if (seen.has(u)) continue; seen.add(u); n++;
        let h = ''; try { h = (await http.get(origin + u)).body; } catch (e) { if (fatal(e)) throw e; continue; }
        const hit = found.get(u); if (hit) { hit.text = mainText(h); hit.sha = sha(hit.text); }   // keep a matched page's text: no second download
        for (const m of h.matchAll(/<a[^>]+href="([^"#?]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
          const x = m[1].replace(origin, '').toLowerCase().replace(/\/$/, ''); if (!x.startsWith(B0) || seen.has(x)) continue;
          const kind = match(x.split('/').pop(), x); if (kind && !found.has(x)) found.set(x, { t: text(m[2]), kind });
          if (x.slice(B0.length).split('/').length - 1 <= 5 && !(skip && skip.test(x.replace(/undergraduate/g, 'ug')))) queue.push(x);
        }
        if (n % 25 === 0) log(`  ${n} Bulletin pages read, ${found.size} matches`);
      }
      return new Map([...found].map(([p, v]) => [origin + p, v]));
    },
  };
};
module.exports.currentAndNext = currentAndNext;
module.exports.toSection = toSection;
module.exports.parseRestrictions = parseRestrictions;
module.exports.parseDegreeMap = parseDegreeMap;
module.exports.parseCoursePage = parseCoursePage;
