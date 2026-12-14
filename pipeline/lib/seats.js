// Seat status, nightly snapshots and fill speed. Used only when config.seats.SEAT_DATA_ENABLED is on.
// Everything here works on data the sections job already fetched: it never makes a request.
'use strict';
const fs = require('fs'), path = require('path');
const DAY = 864e5;

// raw counts → one coarse status. Raw numbers stay in the pipeline's state; the app only ever sees this.
function seatStatus(s, th) {
  if (!s || s.avail == null) return null;
  if (s.avail <= 0) return (s.wcap > 0 && (s.wl == null || s.wl < s.wcap)) || s.wl > 0 ? 'wait' : 'full';
  if (s.avail <= th.fillingSeats || (s.cap > 0 && s.avail / s.cap <= th.fillingPct)) return 'filling';
  return 'open';
}
const isFull = r => r.av != null ? r.av <= 0 : r.cap > 0 && r.enr >= r.cap;

// pipeline/state/seat-snapshots/<term>.jsonl: one line per section per night, only when something changed since its last line
function appendSnapshots(dir, termCode, courses, capturedAt) {
  fs.mkdirSync(dir, { recursive: true });
  const lastF = path.join(dir, `${termCode}.last.json`);
  let last = {}; try { last = JSON.parse(fs.readFileSync(lastF, 'utf8')); } catch (e) { /* first night */ }
  const lines = [];
  for (const [code, c] of Object.entries(courses)) {
    const [subj, num] = code.split(' ');
    for (const x of c.x || []) {
      if (!x.seats) continue;
      const row = { term: termCode, crn: x.crn, subj, num, f: (x.f || [])[0] || '', days: x.days || '', b: x.b || '', e: x.e || '', cap: x.seats.cap, enr: x.seats.enr, av: x.seats.avail, wl: x.seats.wl };
      const sig = JSON.stringify(row);
      if (last[x.crn] === sig) continue;
      last[x.crn] = sig; lines.push(JSON.stringify({ ...row, at: capturedAt }));
    }
  }
  if (lines.length) fs.appendFileSync(path.join(dir, `${termCode}.jsonl`), lines.join('\n') + '\n');
  fs.writeFileSync(lastF, JSON.stringify(last));
  return lines.length;
}
// keep the newest `keep` terms' snapshot files
function pruneSnapshots(dir, keep) {
  if (!fs.existsSync(dir)) return [];
  const terms = [...new Set(fs.readdirSync(dir).map(f => (/^(\d{6})\./.exec(f) || [])[1]).filter(Boolean))].sort();
  const old = terms.slice(0, Math.max(0, terms.length - keep));
  for (const t of old) for (const f of fs.readdirSync(dir)) if (f.startsWith(t + '.')) fs.unlinkSync(path.join(dir, f));
  return old;
}
const readSnapshots = (dir, termCode) => { const f = path.join(dir, `${termCode}.jsonl`); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; };

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function label(days, fc) { const m = median(days); return m <= fc.fastDays ? 'fast' : m <= fc.twoWeeksDays ? 'twoWeeks' : 'seats'; }
const patternKey = r => [r.f || '', r.days || '', r.b || ''].join('|');            // course + instructor + time slot (CRNs change between terms)

// For each past term with a known registration-open date: days until each section first had no seats (Infinity = never filled).
// A section already full on the first night we saw it, when that night was after registration opened, is left out (we can't tell when it filled).
function fillStats(dir, cfg, now = new Date()) {
  const fc = cfg.seats.fill, opens = cfg.seats.registrationOpens || {}, out = {}, termsUsed = [];
  if (!fs.existsSync(dir)) return { fill: out, termsUsed };
  const terms = [...new Set(fs.readdirSync(dir).map(f => (/^(\d{6})\.jsonl$/.exec(f) || [])[1]).filter(Boolean))].sort();
  const per = {};                                                                  // code → { terms: Set, days: [], pat: { key → { terms: Set, days: [] } } }
  for (const t of terms) {
    const open = /^\d{4}-\d{2}-\d{2}$/.test(opens[t] || '') ? Date.parse(opens[t] + 'T00:00:00-08:00') : null;
    if (!open || now - open < fc.settleDays * DAY) continue;                       // no date yet (TODO), or still too new to judge
    const rows = readSnapshots(dir, t), first = new Map(), seen = new Map();
    for (const r of rows.sort((a, b) => a.at.localeCompare(b.at))) {
      if (!seen.has(r.crn)) seen.set(r.crn, r);
      if (isFull(r) && !first.has(r.crn)) first.set(r.crn, r);
    }
    if (!seen.size) continue;
    termsUsed.push(t);
    for (const [crn, s0] of seen) {
      const f = first.get(crn), firstAt = Date.parse(s0.at);
      if (f && f === s0 && firstAt - open > DAY) continue;                         // already full when we first saw it, too late to know when
      const days = f ? Math.max(0, Math.floor((Date.parse(f.at) - open) / DAY)) : Infinity;
      const code = `${s0.subj} ${s0.num}`, c = per[code] || (per[code] = { terms: new Set(), days: [], pat: {} });
      c.terms.add(t); c.days.push(days);
      const k = patternKey(s0), p = c.pat[k] || (c.pat[k] = { terms: new Set(), days: [] });
      p.terms.add(t); p.days.push(days);
    }
  }
  for (const [code, c] of Object.entries(per)) {
    if (c.terms.size < fc.minTerms) continue;                                      // not enough history: no label at all
    const e = { c: label(c.days, fc), n: c.terms.size };
    const pats = Object.entries(c.pat).filter(([, p]) => p.terms.size >= fc.minTerms);
    if (pats.length) e.p = Object.fromEntries(pats.map(([k, p]) => [k, label(p.days, fc)]));
    out[code] = e;
  }
  return { fill: out, termsUsed };
}
module.exports = { seatStatus, appendSnapshots, pruneSnapshots, readSnapshots, fillStats, patternKey };
