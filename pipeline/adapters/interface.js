// The data-source contract. Everything in the pipeline (and nothing in the app) talks to PSU through an object with these methods.
// To switch to an official PSU feed or API later, write pipeline/adapters/<name>.js with the same methods and set config.adapter.
// Every method returns plain data in the shapes below; none of them writes files (jobs do that).
'use strict';
const CONTRACT = {
  // [{ code: '202701', label: 'Winter 2027', season: 'Winter', year: 2027 }]: the current and next term only
  getTerms: 'required',
  // { 'WR 121Z': { t?, cr?, m: 'PHO…', f: [instructors], x: [ { crn, type, meth, m, days, b, e, sd, ed, hpw, f, link, cr } ] } }
  // Section times and formats. Only when called with { withSeats: true } (config.seats.SEAT_DATA_ENABLED), each section also has
  //   seats: { cap, enr, avail, wcap, wl }   (capacity, enrolled, seats available, waitlist capacity, waitlist count; null = not given)
  // and a feed must supply them from the same response as the sections, never with extra requests.
  getSections: 'required',             // (term, { withSeats })
  // { min?: 0–3 class standing, col?: [colleges], maj?: [majors] } or null
  getRestrictions: 'optional',         // (term, crn)
  // { 'WR 121Z': 'Fa27:o,Wi28:t…' } from the Course Projections Guide
  getProjections: 'required',          // (subjects)
  // [{ url, status: 'changed' | 'same' | 'gone', text?, sha }]: re-reads pages our hand-written data came from (monthly check)
  getPages: 'required',                // (urls)
  // { maps: [...] } PSU's four-year degree maps
  getDegreeMaps: 'required',
  // the course catalog for a catalog year ('2026-2027'), a request budget at a time. `progress` is a plain object the job saves
  // between nights; the adapter fills progress.records = { key: { code, title, cr, desc, pre, co } } and returns { done, left, requests }
  getCourseCatalog: 'required',        // (year, progress, budget)
  // true once PSU has published that catalog year (one request)
  catalogYearExists: 'required',       // (year)
  // Map(url → { t, kind }) of Bulletin pages whose slug matches (full pull once per catalog year)
  crawlBulletin: 'optional',           // ({ match, skip, maxPages })
};
function assertAdapter(a, name = 'adapter') {
  const missing = Object.entries(CONTRACT).filter(([k, need]) => need === 'required' && typeof a[k] !== 'function').map(([k]) => k);
  if (missing.length) throw new Error(`${name} is missing ${missing.join(', ')}`);
  return a;
}
function loadAdapter(cfg, deps) {
  const make = require(`./${cfg.adapter}`);
  return assertAdapter(make(cfg, deps), cfg.adapter);
}
module.exports = { CONTRACT, assertAdapter, loadAdapter };
