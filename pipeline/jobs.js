// The pipeline's jobs. Each reads the cache, asks the adapter for fresh data, logs what changed and writes the store.
// A job that fails (host skipped, run stopped) writes nothing, so the app keeps the last good data.
'use strict';
const fs = require('fs'), path = require('path');
const { catalogLines } = require('./lib/catalog-lines');
const { diffCourses, diffMap, short } = require('./lib/diff');
const seats = require('./lib/seats');

const OFFERINGS = ['psu-offerings.js', 'CAMPUSPATH_OFFERINGS'];
const offeringsNote = (now, data) => `PSU class sections, meeting times and course projections for CampusPath. Written by pipeline/run.js on ${now.slice(0, 10)}. ${Object.values(data.schedule || {}).some(s => s.seatsAt) ? 'Seat status only (open, filling up, waitlist, full), never seat counts' : 'No seat counts'}: students check live seats in PSU's class search.`;
const readOfferings = store => store.readData(...OFFERINGS) || { schedule: {}, projections: {} };
// which catalog years exist and which have been pulled: pipeline/state/catalog-years.json
const catalogYears = (store, cfg) => ({ latest: cfg.catalog.year, built: {}, ...store.state('catalog-years', {}) });
const catalogCodes = (store, cfg) => Object.keys(((store.readData(cfg.catalog.file, 'CAMPUSPATH_CATALOGS') || {}).courses) || {});

const jobs = {
  // daily: every section of the current and next term (times, days, format, instructors). Never seats.
  async sections({ cfg, adapter, store, log, now }) {
    const old = readOfferings(store), inCatalog = new Set(catalogCodes(store, cfg));
    const terms = await adapter.getTerms();
    if (!terms.length) throw new Error('Neither the current nor the next term is in the class search yet');
    const rs = store.state('restrictions', {}), schedule = {}, changes = {};
    const S = cfg.seats || {}, withSeats = S.SEAT_DATA_ENABLED === true, snapDir = path.join(store.dir('state'), 'seat-snapshots'), snaps = {};
    for (const t of terms) {
      log(`Sections: ${t.label}`);
      const courses = await adapter.getSections(t, { withSeats });                // seat fields, if on, come in this same response
      const capturedAt = new Date().toISOString();
      if (withSeats) snaps[t.label] = seats.appendSnapshots(snapDir, t.code, courses, capturedAt);
      for (const [code, c] of Object.entries(courses)) {
        c.s = c.x.length; if (!c.f.length) delete c.f;
        for (const x of c.x) { if (withSeats) { const st = seats.seatStatus(x.seats, S.status); if (st) x.ss = st; } delete x.seats; }   // raw counts never reach the app
        if (inCatalog.has(code)) { delete c.t; delete c.cr; }     // the Bulletin already has the title and credits
        const r = (rs[t.code] || {})[code]; if (r) c.r = r;
      }
      changes[t.label] = short(diffCourses((old.schedule[t.code] || {}).courses, courses));
      schedule[t.code] = { label: t.label, season: t.season, year: t.year, updated: now, ...(withSeats ? { seatsAt: capturedAt } : {}), courses };
    }
    const data = { ...old, generated: now, updated: { ...(old.updated || {}), sections: now }, liveSearchUrl: cfg.liveClassSearch, schedule };
    delete data.seatsAsOf;
    let fillNote;
    if (withSeats) {
      const pruned = seats.pruneSnapshots(snapDir, S.retainTerms), fs2 = seats.fillStats(snapDir, cfg);
      data.fill = fs2.fill; data.seatStaleHours = S.staleHours;
      fillNote = { snapshotRowsAdded: snaps, pruned, fillTerms: fs2.termsUsed, labeledCourses: Object.keys(fs2.fill).length };
    } else { delete data.fill; delete data.seatStaleHours; }
    store.writeData(...OFFERINGS, data, offeringsNote(now, data));
    store.markUpdated('sections', now);
    return { seatData: withSeats ? fillNote : 'off', terms: terms.map(t => t.label), courses: Object.fromEntries(terms.map(t => [t.label, Object.keys(schedule[t.code].courses).length])), changes };
  },

  // nightly, a few at a time: registration restrictions for next term's courses that haven't been checked yet this term
  async restrictions({ cfg, adapter, store, log, now }) {
    if (typeof adapter.getRestrictions !== 'function') return { skipped: 'adapter has no getRestrictions' };
    const data = readOfferings(store), codes = Object.keys(data.schedule).sort();
    const code = codes[codes.length - 1]; if (!code) return { skipped: 'no sections yet' };
    const term = { code, ...data.schedule[code] }, rs = store.state('restrictions', {});
    for (const k of Object.keys(rs)) if (!data.schedule[k]) delete rs[k];       // forget terms that left the data
    const done = rs[code] = rs[code] || {};
    const todo = Object.keys(term.courses).filter(c => !(c in done) && (term.courses[c].x || []).length).slice(0, cfg.schedule.restrictions.maxPerRun);
    let found = 0;
    try {
      for (const c of todo) {
        done[c] = await adapter.getRestrictions(term, term.courses[c].x[0].crn) || null;
        if (done[c]) { term.courses[c].r = done[c]; found++; }
      }
    } finally {
      store.saveState('restrictions', rs);                                       // keep what was checked even if the run stops
      if (todo.length) { data.updated = { ...(data.updated || {}), restrictions: now }; store.writeData(...OFFERINGS, data, offeringsNote(now, data)); }
    }
    const left = Object.keys(term.courses).filter(c => !(c in done)).length;
    log(`Restrictions: checked ${todo.length}, ${found} have one, ${left} left for later nights`);
    return { term: term.label, checked: todo.length, withRestriction: found, left };
  },

  // monthly: Course Projections Guide
  async projections({ cfg, adapter, store, log, now }) {
    const subjects = [...new Set(catalogCodes(store, cfg).map(c => c.split(' ')[0]))].sort();
    if (!subjects.length) throw new Error('No course catalog to take subjects from');
    log(`Projections: ${subjects.length} subjects`);
    const proj = await adapter.getProjections(subjects), data = readOfferings(store);
    const changes = short(diffMap(data.projections || {}, proj));
    data.projections = proj; data.updated = { ...(data.updated || {}), projections: now };
    store.writeData(...OFFERINGS, data, offeringsNote(now, data));
    store.markUpdated('projections', now);
    return { courses: Object.keys(proj).length, changes };
  },

  // monthly, light: conditional requests for the pages our hand-written data was checked against; mostly 304s
  async bulletinCheck({ cfg, adapter, store, log, now }) {
    const urls = sourcePages(store, cfg), seen = store.state('pages', {});
    log(`Bulletin check: ${urls.length} pages`);
    const res = await adapter.getPages(urls.map(u => u.url)), changed = [], gone = [], errors = [];
    for (const r of res) {
      const src = urls.find(u => u.url === r.url);
      if (r.status === 'gone') { gone.push(r.url); continue; }
      if (r.status === 'error') { errors.push(r.url); continue; }
      const before = seen[r.url] || src.sha;                                    // the fingerprint our data was written from
      if (before && r.sha !== before) changed.push({ page: r.url, what: src.what, was: before, now: r.sha });
      seen[r.url] = r.sha;
    }
    store.saveState('pages', seen);
    store.markUpdated('bulletinCheck', now);
    return { pages: urls.length, notModified: res.filter(r => r.notModified).length, changed, gone, errors,
      next: changed.length ? 'Re-check these by hand: node tools/check-minors.js / check-programs.js, then update data/psu-minors.js or psu-programs.js' : 'Nothing to update' };
  },

  // monthly, one request: has PSU published the next catalog year's Bulletin? Then the yearly jobs pull it.
  async newYear({ cfg, adapter, store, log, now }) {
    const ys = catalogYears(store, cfg), next = cfg.catalog.nextYear(ys.latest);
    const found = await adapter.catalogYearExists(next);
    ys.checkedAt = now;
    if (found) { ys.latest = next; ys.foundAt = ys.foundAt || {}; ys.foundAt[next] = now; log(`New catalog year found: ${next}`); }
    store.saveState('catalog-years', ys);
    return { checked: next, found, latest: ys.latest,
      next: found ? `The ${next} course catalog will be pulled over the next nights (job catalog). The app keeps using ${cfg.catalog.year} until you switch it.` : 'Not published yet' };
  },

  // once per catalog year, a few nights in a row: the course catalog from the Bulletin website's course pages (no PDF needed)
  async catalog({ cfg, adapter, store, log, now }) {
    const ys = catalogYears(store, cfg), year = ys.latest, key = `catalog-crawl-${year}`;
    const progress = store.state(key, {});
    let r;
    try { r = await adapter.getCourseCatalog(year, progress, cfg.schedule.catalog.pagesPerNight); }
    finally { store.saveState(key, progress); }                                   // resume tomorrow night where this one stopped
    log(`Catalog ${year}: ${r.courses} course pages read, ${r.left} pages left`);
    if (!r.done) return { year, partial: true, ...r };
    const { buildCatalog, writeCatalog } = require(path.join(__dirname, '..', 'tools', 'build-catalog.js'));
    const built = buildCatalog(catalogLines(Object.values(progress.records)), { fromPdf: false });
    const file = cfg.catalog.fileFor(year), label = `${year.slice(0, 4)}–${year.slice(7, 9)}`;
    const before = Object.keys(((store.readData(file, 'CAMPUSPATH_CATALOGS') || {}).courses) || {});
    const n = Object.keys(built.courses).length;
    if (before.length && n < before.length * 0.8) throw new Error(`Only ${n} courses parsed (the ${file} on disk has ${before.length}); not overwriting it`);
    writeCatalog(path.join(store.dir('data'), file), built.courses, label, `PSU ${label} Bulletin website`);
    ys.built = ys.built || {}; ys.built[year] = now; store.saveState('catalog-years', ys);
    store.markUpdated('catalog', now);
    fs.rmSync(path.join(store.dir('state'), key + '.json'), { force: true });
    return { year, file, courses: n, changes: short(diffMap(Object.fromEntries(before.map(c => [c, 1])), Object.fromEntries(Object.keys(built.courses).map(c => [c, 1])))),
      next: year === cfg.catalog.year ? 'Catalog refreshed.' : `New catalog ${year} is ready in data/${file}. The app still uses ${cfg.catalog.year}: switching is a deliberate step (index.html script tag, config catalog.year, hand-checked minors/programs).` };
  },

  // once per catalog year, after its catalog: PSU's degree maps and the text of every minor / major / certificate page
  async bulletinFull({ cfg, adapter, store, log, now }) {
    const year = catalogYears(store, cfg).latest, out = { year };
    log('Degree maps…');
    const dm = await adapter.getDegreeMaps(), oldMaps = (store.readData('psu-degree-maps.js', 'CAMPUSPATH_DEGREE_MAPS') || {}).maps || [];
    out.degreeMaps = { maps: dm.maps.length, notReadable: dm.odd.length, changes: short(diffMap(Object.fromEntries(oldMaps.map(m => [m.title, m.terms])), Object.fromEntries(dm.maps.map(m => [m.title, m.terms])))) };
    store.writeData('psu-degree-maps.js', 'CAMPUSPATH_DEGREE_MAPS', { generated: now, maps: dm.maps }, `PSU degree maps for CampusPath, copied by pipeline/run.js on ${now.slice(0, 10)} from pdx.edu/registration.`);
    if (typeof adapter.crawlBulletin === 'function') {
      log('Bulletin program pages…');
      const dir = path.join(store.dir('state'), 'bulletin', year);
      out.programPages = await savePages(adapter, programMatch, dir, cfg, year);
      out.next = `Page texts are in ${path.relative(store.root, dir)}. Run tools/check-minors.js and tools/check-programs.js on that folder, then update the hand-written data.`;
    }
    store.markUpdated('bulletinFull', now);
    return out;
  },
};

// minor, major or certificate page, by URL slug; graduate pages are skipped. Some majors' slugs have no degree letters
// (…/undergraduate-programs/music): a page in a program folder is a 'maybe-major' until its title names a bachelor's degree
// or one of its own headings is a major's or degree's requirements. A sentence that only mentions a degree doesn't count.
const MAJOR = /-(b-a|b-s|b-f-a|b-m|b-mus|b-s-w|b-a-s|bas|b-a-b-s|b-a-b-s-b-m)$|-b-a-b-s(-|$)|bachelor/;
const DEGREE = /\bBachelor of (Arts|Science|Music|Fine Arts|Social Work|Applied Science)\b|\bB\.(A|S|M|F\.A|S\.W|A\.S)\./;
const REQ_HEADING = /^((B\.[A-Z./ ]+\s+)?Major Requirements|Requirements for the (B\.[A-Z./ ]+\s+)?Major|Degree Requirements)\s*:?$/i;
function isMajorPage(text) { const lines = text.split('\n').map(l => l.trim()).filter(Boolean); return DEGREE.test(lines[0] || '') || lines.some(l => REQ_HEADING.test(l)); }
const SKIP = /graduate-school|\/courses|master|doctor|ph-d|(^|[/-])m-[as]($|[/-])|(^|[^r])graduate-programs|graduate-certificate|post-baccalaureate|tuition|enrollment|faculty|emerit|admission|advising|student-services|learning-outcomes/;
function programMatch(slug, url) {
  if (SKIP.test(url.replace(/undergraduate/g, 'ug'))) return null;
  if (/\bminors?\b/.test(slug.replace(/-/g, ' '))) return 'minor';
  if (MAJOR.test(slug)) return 'major';
  if (/certificate/.test(slug)) return 'certificate';
  if (/\/undergraduate-programs?\/[^/]+$/.test(url)) return 'maybe-major';
  return null;
}
async function savePages(adapter, match, dir, cfg, year = cfg.catalog.year) {
  fs.mkdirSync(dir, { recursive: true });
  const found = await adapter.crawlBulletin({ match, skip: SKIP, year }), idx = [];
  const crawled = [...found].filter(([, v]) => v.text).map(([url, v]) => ({ url, text: v.text, sha: v.sha }));
  const pages = [...crawled, ...await adapter.getPages([...found.keys()].filter(u => !found.get(u).text))];   // only pages the crawl didn't read
  const B = new URL(cfg.catalog.baseFor(year)).pathname.replace(/\/$/, '');
  for (const p of pages) {
    if (!p.text) continue;
    const f0 = found.get(p.url);
    if (f0.kind === 'maybe-major') { if (!isMajorPage(p.text)) continue; f0.kind = 'major'; }
    const rel = new URL(p.url).pathname.slice(B.length + 1), f = rel.replace(/\//g, '__') + '.txt';
    fs.writeFileSync(path.join(dir, f), p.text);
    idx.push({ url: p.url, title: found.get(p.url).t || p.text.split('\n')[0], kind: found.get(p.url).kind, file: f, len: p.text.length, sha: p.sha });
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(idx, null, 1));
  return Object.fromEntries(['minor', 'major', 'certificate'].map(k => [k, idx.filter(x => x.kind === k).length]));
}
// the pages our hand-written data names, with the fingerprint each was checked against
function sourcePages(store, cfg) {
  const out = [], add = (url, sha, what) => { if (url && !out.some(u => u.url === url)) out.push({ url, sha, what }); };
  for (const [file, global] of [['psu-minors.js', 'CAMPUSPATH_MINORS'], ['psu-programs.js', 'CAMPUSPATH_PROGRAMS']]) {
    const d = store.readData(file, global) || {}, base = d.base || cfg.catalog.bulletinBase + '/';
    for (const [list, kind] of [['list', 'minor'], ['majors', 'major'], ['certificates', 'certificate']]) for (const row of d[list] || []) if (Array.isArray(row) && row[1]) add(/^https?:/.test(row[1]) ? row[1] : base.replace(/\/?$/, '/') + row[1], row[2], `${row[0]} (${kind})`);
  }
  for (const m of (store.readData('psu-degree-maps.js', 'CAMPUSPATH_DEGREE_MAPS') || {}).maps || []) add(m.url, null, m.title);
  return out;
}
module.exports = { jobs, programMatch, sourcePages, savePages, catalogYears };
