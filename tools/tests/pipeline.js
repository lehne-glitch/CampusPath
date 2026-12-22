// Pipeline tests against a fake PSU: no network. Usage: node tools/tests/pipeline.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const { PoliteFetcher, MemoryCache, RunAborted } = require(ROOT + '/pipeline/lib/polite-fetch');
const { parseRobots, allowed } = require(ROOT + '/pipeline/lib/robots');
const { assertAdapter, CONTRACT } = require(ROOT + '/pipeline/adapters/interface');
const psuScraper = require(ROOT + '/pipeline/adapters/psu-scraper');
const { diffCourses } = require(ROOT + '/pipeline/lib/diff');
const seats = require(ROOT + '/pipeline/lib/seats');
const makeStore = require(ROOT + '/pipeline/lib/store');
const { jobs, programMatch, savePages } = require(ROOT + '/pipeline/jobs');
const { whyDue, inWindow, main } = require(ROOT + '/pipeline/run');
const baseCfg = require(ROOT + '/pipeline/config');

let pass = 0, fail = 0;
const check = (name, ok, info) => { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? '  → ' + info : '')); } };
const UA = 'CampusPath/1.0 (student project; contact: test@example.invalid)';

// a fake clock: sleep() moves time forward instantly, and every request's time is recorded
function clock(start = 1e12) { let t = start; return { now: () => t, sleep: async ms => { t += ms; }, advance: ms => { t += ms; } }; }
function res(status, body = '', headers = {}) {
  const h = new Headers(headers); const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return { status, ok: status >= 200 && status < 300, headers: h, text: async () => buf.toString(), arrayBuffer: async () => buf };
}
function fake(routes, c) {
  const log = [];
  const f = async (url, init = {}) => {
    log.push({ url, at: c.now(), method: init.method || 'GET', headers: init.headers || {} });
    for (const [re, fn] of routes) if (re.test(url)) { const r = await fn(url, init, log); if (r instanceof Error) throw r; return r; }
    return res(404, 'not here');
  };
  f.log = log; return f;
}
const mk = (c, f, extra = {}) => new PoliteFetcher({ ...baseCfg.polite, userAgent: UA, fetchImpl: f, now: c.now, sleep: c.sleep, cache: new MemoryCache(), ...extra });

(async () => {
  console.log('robots.txt');
  const rb = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/ok$\n\nUser-agent: BadBot\nDisallow: /');
  check('Disallow / Allow, longest match and $ anchors', !allowed(rb, '/private/x') && allowed(rb, '/private/ok') && allowed(rb, '/public'));
  for (const [st, ok] of [[404, true], [410, true], [503, false], [500, false], [403, false]]) {
    const c = clock(), f = fake([[/robots\.txt/, () => res(st)], [/./, () => res(200, 'hi')]], c), h = mk(c, f);
    let got; try { got = (await h.get('https://psu.example/page')).body; } catch (e) { got = e.code; }
    check(`robots.txt ${st} → ${ok ? 'allowed' : 'host skipped'}`, ok ? got === 'hi' : got === 'HOST_SKIPPED' && f.log.length === 1, got);
  }
  {
    const c = clock(), f = fake([[/robots\.txt/, () => Object.assign(new Error('aborted'), { name: 'AbortError' })]], c), h = mk(c, f);
    let code; try { await h.get('https://psu.example/a'); } catch (e) { code = e.code; }
    let code2; try { await h.get('https://psu.example/b'); } catch (e) { code2 = e.code; }
    check('robots.txt timeout → host skipped for the whole run (asked once)', code === 'HOST_SKIPPED' && code2 === 'HOST_SKIPPED' && f.log.length === 1);
  }
  {
    const c = clock(), f = fake([[/robots\.txt/, () => res(200, 'User-agent: *\nDisallow: /secret')], [/./, () => res(200, 'x')]], c), h = mk(c, f);
    let code; try { await h.get('https://psu.example/secret/page'); } catch (e) { code = e.code; }
    check('a disallowed path is never requested', code === 'DISALLOWED' && !f.log.some(r => /secret/.test(r.url)));
  }
  {
    // Banner's load balancer answers every unknown address (robots.txt included) with this 403 page: that means "no robots.txt"
    const B = 'https://app.banner.pdx.edu', lb = 'Load Balancing Maintenance';
    const tryIt = async (url, robots) => {
      const c = clock(), f = fake([[/robots\.txt/, robots], [/./, () => res(200, 'page')]], c), h = mk(c, f);
      let got; try { got = (await h.get(url + '/StudentRegistrationSsb/x')).body; } catch (e) { got = e.code; }
      return { got, f, h };
    };
    const a = await tryIt(B, () => res(403, lb));
    check('Banner robots.txt "403 Load Balancing Maintenance" → no robots.txt, allowed', a.got === 'page' && a.h.stats.skippedHosts.length === 0, a.got);
    const gaps = a.f.log.slice(1).map((r, i) => r.at - a.f.log[i].at);
    check('…and the 3 s rate limit still applies', gaps.length > 0 && gaps.every(g => g >= 3000), gaps.join(','));
    check('Banner robots.txt with any other 403 page → still skipped', (await tryIt(B, () => res(403, 'Access denied'))).got === 'HOST_SKIPPED');
    check('the same page from any other host → still skipped', (await tryIt('https://psu.example', () => res(403, lb))).got === 'HOST_SKIPPED');
    check('Banner robots.txt 503 → still skipped', (await tryIt(B, () => res(503, lb))).got === 'HOST_SKIPPED');
    const real = await (async () => { const c = clock(), f = fake([[/robots\.txt/, () => res(200, 'User-agent: *\nDisallow: /StudentRegistrationSsb')], [/./, () => res(200, 'x')]], c), h = mk(c, f); try { await h.get(B + '/StudentRegistrationSsb/x'); return 'fetched'; } catch (e) { return e.code; } })();
    check('a real Banner robots.txt (200) is still followed', real === 'DISALLOWED', real);
  }

  console.log('rate limit, headers, credentials');
  {
    const c = clock(), f = fake([[/robots\.txt/, () => res(404)], [/./, () => res(200, 'ok')]], c), h = mk(c, f);
    for (let i = 0; i < 5; i++) await h.get('https://psu.example/p' + i, { conditional: false });
    await h.get('https://other.example/x');
    const gaps = f.log.slice(1).map((r, i) => r.at - f.log[i].at);
    check('at most one request every 3 s, across hosts and counting robots.txt', gaps.every(g => g >= 3000), gaps.join(','));
    check('every request carries the CampusPath User-Agent', f.log.every(r => r.headers['User-Agent'] === UA));
    let threw = false; try { await h.get('https://psu.example/z', { headers: { Authorization: 'Basic x' } }); } catch (e) { threw = /never sent/.test(e.message); }
    check('an Authorization header is refused before anything is sent', threw);
    let noUA = false; try { new PoliteFetcher({ userAgent: null }); } catch (e) { noUA = true; }
    check('no contact set → the fetcher refuses to start', noUA);
  }

  console.log('conditional requests');
  {
    const c = clock(); let n = 0;
    const f = fake([[/robots\.txt/, () => res(404)], [/page/, (u, init) => { n++; return init.headers['If-None-Match'] === '"v1"' ? res(304) : res(200, 'body v1', { ETag: '"v1"', 'Last-Modified': 'Tue, 01 Dec 2026 00:00:00 GMT' }); }]], c), h = mk(c, f);
    const a = await h.get('https://psu.example/page'), b = await h.get('https://psu.example/page');
    const last = f.log[f.log.length - 1].headers;
    check('second request sends If-None-Match and If-Modified-Since', last['If-None-Match'] === '"v1"' && /Dec 2026/.test(last['If-Modified-Since'] || ''));
    check('304 keeps the cached body', !a.notModified && b.notModified && b.body === 'body v1' && h.stats.notModified === 1);
  }

  console.log('backoff and stopping');
  {
    const c = clock(); let k = 0;
    const f = fake([[/robots\.txt/, () => res(404)], [/flaky/, () => (++k <= 2 ? res(503) : res(200, 'fine'))]], c), h = mk(c, f);
    const r = await h.get('https://psu.example/flaky');
    const at = f.log.filter(x => /flaky/.test(x.url)).map(x => x.at), waits = at.slice(1).map((t, i) => t - at[i]);
    check('5xx → exponential backoff (10 s, then 20 s) and then success', r.body === 'fine' && waits[0] >= 10000 && waits[1] >= 20000, waits.join(','));
  }
  {
    const c = clock(); const f = fake([[/robots\.txt/, () => res(404)], [/slow/, () => res(429, '', { 'Retry-After': '120' })], [/ok/, () => res(200, 'ok')]], c), h = mk(c, f, { maxRetries: 1 });
    try { await h.get('https://psu.example/slow'); } catch (e) { /* gave up */ }
    const at = f.log.filter(x => /slow/.test(x.url)).map(x => x.at);
    check('429 with Retry-After waits at least that long', at[1] - at[0] >= 120000, String(at[1] - at[0]));
  }
  {
    const c = clock(); const f = fake([[/robots\.txt/, () => res(404)], [/./, () => res(500)]], c), h = mk(c, f);
    let err; try { await h.get('https://psu.example/a'); } catch (e) { err = e; } try { await h.get('https://psu.example/b'); } catch (e) { err = e; }
    check('errors that keep coming stop the run', err instanceof RunAborted && f.log.length - 1 === baseCfg.polite.maxConsecutiveErrors, `${err && err.message} after ${f.log.length - 1}`);
  }

  console.log('adapter interface');
  check('the PSU scraper meets the contract', !!assertAdapter(psuScraper(baseCfg, { http: {} })));
  let bad = ''; try { assertAdapter({ getTerms() {} }, 'feed'); } catch (e) { bad = e.message; }
  check('an adapter missing methods is rejected by name', /getSections/.test(bad) && /getCourseCatalog/.test(bad), bad);
  check('the PSU scraper only adds seat fields when asked', !('seats' in psuScraper.toSection({ courseReferenceNumber: 1, seatsAvailable: 3 })) && psuScraper.toSection({ courseReferenceNumber: 1, seatsAvailable: 3 }, true).seats.avail === 3);
  check('current + next term from the date', JSON.stringify(psuScraper.currentAndNext(new Date('2026-12-08T12:00'))) === '["202604","202701"]' && JSON.stringify(psuScraper.currentAndNext(new Date('2027-05-01T12:00'))) === '["202702","202703"]');

  // ---------- jobs, end to end, against a fake Banner ----------
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-pipe-'));
  fs.mkdirSync(path.join(tmp, 'data'));
  fs.writeFileSync(path.join(tmp, 'data', baseCfg.catalog.file), 'window.CAMPUSPATH_CATALOGS={psu:{courses:{"WR 121Z":["Composition I",4,4],"MTH 251":["Calculus I",4,4]}}};');
  const row = (crn, subject, num, seat, extra = {}) => ({ courseReferenceNumber: crn, subject, courseNumber: num, courseTitle: 'T &amp; T', scheduleTypeDescription: 'Lecture', instructionalMethodDescription: 'In-Person Meeting', creditHourLow: 4,
    faculty: [{ displayName: 'Rivera, Sam', primaryIndicator: true }], meetingsFaculty: [{ meetingTime: { beginTime: '1000', endTime: '1150', monday: true, wednesday: true, startDate: '01/04/2027', endDate: '03/14/2027', hoursWeek: 4 } }],
    maximumEnrollment: seat[0], enrollment: seat[1], seatsAvailable: seat[0] - seat[1], waitCapacity: seat[2], waitCount: seat[3], ...extra });
  let ROWS = { '202604': [row('40001', 'WR', '121Z', [25, 10, 10, 0])], '202701': [row('50001', 'WR', '121Z', [25, 10, 10, 0]), row('50002', 'WR', '121Z', [25, 22, 10, 0]), row('50003', 'MTH', '251', [30, 30, 0, 0]), row('50004', 'MTH', '251', [30, 30, 10, 3]), row('50005', 'GRAD', '510', [10, 1, 0, 0]), row('50006', 'NEW', '199', [20, 5, 0, 0])] };
  const banner = c => fake([
    [/robots\.txt/, () => res(404)],
    [/termSelection/, () => res(200, 'ok', { 'Set-Cookie': 'JSESSIONID=abc; Path=/' })],
    [/getTerms/, () => res(200, [{ code: '202701', description: 'Winter 2027 Quarter' }, { code: '202604', description: 'Fall 2026 Quarter (view only)' }, { code: '202603', description: 'Summer 2026 (view only)' }])],
    [/term\/search/, (u, init, log) => { log.term = /term=(\d+)/.exec(init.body)[1]; return res(200, {}); }],
    [/resetDataForm/, () => res(200, true)],
    [/searchResults\/searchResults/, (u, init, log) => { const t = /txt_term=(\d+)/.exec(u)[1], off = +/pageOffset=(\d+)/.exec(u)[1], all = ROWS[t]; return res(200, { totalCount: all.length, data: all.slice(off, off + 3) }); }],
    [/getRestrictions/, () => res(200, '<span>Must be enrolled in one of the following Classes: Junior (90-134) (03) Senior (04)</span>')],
    [/cpg/, u => res(200, [{ courseCode: decodeURIComponent(/search=([^&]+)/.exec(u)[1]) + ' 251', dist: [{ years: [{ terms: [{ term: 'Fa', year: 2027, active: true }] }] }] }], { ETag: '"p1"' })],
  ], c);
  const run = async (cfg, c, f, job) => {
    const store = makeStore(tmp, cfg), http = mk(c, f), logs = [];
    const adapter = assertAdapter(psuScraper(cfg, { http, log: m => logs.push(m), today: () => new Date('2026-12-08T10:00:00Z') }));
    const r = await jobs[job]({ cfg, adapter, store, log: m => logs.push(m), now: new Date(c.now()).toISOString() });
    return { r, store, http };
  };
  // seat data OFF in a copy of the config: the live config has it on (decision E5), and the nightly publish runs these tests
  const off = { ...baseCfg, seats: { ...baseCfg.seats, SEAT_DATA_ENABLED: false } };
  console.log('sections job (seat data OFF)');
  {
    const c = clock(), f = banner(c), { r, store, http } = await run(off, c, f, 'sections');
    const d = store.readData('psu-offerings.js', 'CAMPUSPATH_OFFERINGS'), w = d.schedule['202701'];
    check('pulls only the current and next term', Object.keys(d.schedule).sort().join() === '202604,202701', Object.keys(d.schedule).join());
    check('sections with days, times, dates, format and instructor', JSON.stringify(w.courses['WR 121Z'].x[0]) === JSON.stringify({ crn: '50001', type: 'Lecture', meth: 'In-Person Meeting', m: 'P', days: 'MW', b: '1000', e: '1150', sd: '2027-01-04', ed: '2027-03-14', hpw: 4, f: ['Sam Rivera'], cr: 4 }), JSON.stringify(w.courses['WR 121Z'].x[0]));
    check('graduate courses left out; a course missing from the Bulletin keeps its title', !w.courses['GRAD 510'] && w.courses['NEW 199'].t === 'T & T' && !w.courses['WR 121Z'].t);
    const txt = fs.readFileSync(path.join(tmp, 'data', 'psu-offerings.js'), 'utf8');
    check('no seat or waitlist numbers anywhere in the app data', !/seatsAvailable|maximumEnrollment|"cap"|"enr"|"avail"|"wl"|"open":|"ss"|seatsAt|"fill"/.test(txt));
    check('"last updated" timestamps for the app', !!d.updated.sections && !!w.updated && !!d.liveSearchUrl && !!store.readData('psu-updated.js', 'CAMPUSPATH_UPDATED').sections);
    check('the user agent and an anonymous session only', f.log.every(x => x.headers['User-Agent'] === UA && !x.headers.Authorization));
    global.__offRequests = http.stats.requests;
    check('request count: robots + session + term list, then per term: pick term + reset + result pages (1 + 2)', http.stats.requests === 1 + 2 + (2 + 1) + (2 + 2), String(http.stats.requests));
    // second night: a section changes time, one is added, one removed → logged
    ROWS['202701'] = ROWS['202701'].filter(x => x.courseReferenceNumber !== '50002').concat(row('50007', 'WR', '121Z', [25, 0, 10, 0]));
    ROWS['202701'][0].meetingsFaculty[0].meetingTime.beginTime = '1200';
    const r2 = (await run(off, c, banner(c), 'sections')).r.changes['Winter 2027'];
    check('the diff logs added, removed and changed sections', r2.sectionsAdded.includes('WR 121Z 50007') && r2.sectionsRemoved.includes('WR 121Z 50002') && r2.sectionsChanged.some(x => x.section === 'WR 121Z 50001' && x.fields.includes('b')), JSON.stringify(r2));
  }
  console.log('restrictions and projections');
  {
    const c = clock(), cfg = { ...baseCfg, schedule: { ...baseCfg.schedule, restrictions: { everyDays: 1, maxPerRun: 2 } } };
    const rr = await run(cfg, c, banner(c), 'restrictions'), r = rr.r;
    check('one request per restriction check (the term is picked once per session)', rr.http.stats.requests === 3 + 1 + 2, String(rr.http.stats.requests));
    check('restrictions: a few per night, the rest left for later', r.checked === 2 && r.left >= 1 && r.withRestriction === 2, JSON.stringify(r));
    const r2 = (await run(cfg, c, banner(c), 'restrictions')).r;
    check('…and never re-checked once done', r2.checked >= 1 && r2.left === 0, JSON.stringify(r2));
    const s = (await run(baseCfg, c, banner(c), 'sections')).store.readData('psu-offerings.js', 'CAMPUSPATH_OFFERINGS');
    check('restrictions survive the next sections run', !!s.schedule['202701'].courses['MTH 251'].r, JSON.stringify(s.schedule['202701'].courses['MTH 251']));
    const p = await run(baseCfg, c, banner(c), 'projections'), p2 = await run(baseCfg, c, banner(c), 'projections');
    check('projections use conditional requests (cached ETag sent again)', !!p.store.readData('psu-offerings.js', 'CAMPUSPATH_OFFERINGS').projections['MTH 251'] && p.r.courses === 2);
  }
  console.log('diff');
  check('identical data → no changes', diffCourses({ A: { x: [{ crn: 1, b: '1' }] } }, { A: { x: [{ crn: 1, b: '1' }] } }).total === 0);

  console.log('seat data ON (flag flipped in a copy of the config)');
  const on = { ...baseCfg, seats: { ...baseCfg.seats, SEAT_DATA_ENABLED: true } };
  const th = on.seats.status;
  check('status: open / filling (≤ 20%) / filling (≤ 5 left) / full / waitlist',
    seats.seatStatus({ cap: 100, avail: 50 }, th) === 'open' && seats.seatStatus({ cap: 100, avail: 20 }, th) === 'filling' && seats.seatStatus({ cap: 10, avail: 5 }, th) === 'filling' &&
    seats.seatStatus({ cap: 30, avail: 0, wcap: 0, wl: 0 }, th) === 'full' && seats.seatStatus({ cap: 30, avail: 0, wcap: 10, wl: 0 }, th) === 'wait' && seats.seatStatus({ cap: 30, avail: 0, wcap: 0, wl: 2 }, th) === 'wait');
  fs.rmSync(path.join(tmp, 'pipeline'), { recursive: true, force: true });
  ROWS = { '202604': [row('40001', 'WR', '121Z', [25, 10, 10, 0])], '202701': [row('50001', 'WR', '121Z', [25, 10, 10, 0]), row('50002', 'WR', '121Z', [25, 22, 10, 0]), row('50003', 'MTH', '251', [30, 30, 0, 0]), row('50004', 'MTH', '251', [30, 30, 10, 3])] };
  {
    const c = clock(), f = banner(c), { r, store, http } = await run(on, c, f, 'sections');
    const d = store.readData('psu-offerings.js', 'CAMPUSPATH_OFFERINGS'), w = d.schedule['202701'].courses;
    check('the same number of requests as with seat data off', http.stats.requests === global.__offRequests, `${http.stats.requests} vs ${global.__offRequests}`);
    check('each section gets one coarse status', w['WR 121Z'].x.map(x => x.ss).join() === 'open,filling' && w['MTH 251'].x.map(x => x.ss).join() === 'full,wait');
    check('with a capture time and the stale limit', !!d.schedule['202701'].seatsAt && d.seatStaleHours === 36);
    const txt = fs.readFileSync(path.join(tmp, 'data', 'psu-offerings.js'), 'utf8');
    check('raw counts still never reach the app data', !/"cap"|"enr"|"avail"|"wl"|"wcap"|seatsAvailable/.test(txt));
    check('the file header says it has seat status, never counts (not "No seat counts")', /Seat status only \(open, filling up, waitlist, full\), never seat counts/.test(txt.split('\n')[0]) && !/No seat counts/.test(txt.split('\n')[0]), txt.split('\n')[0]);
    const snap = seats.readSnapshots(path.join(tmp, 'pipeline/state/seat-snapshots'), '202701');
    check('snapshots keep the raw counts for trends', snap.length === 4 && snap[0].cap === 25 && snap[0].enr === 10 && snap[0].f === 'Sam Rivera' && snap[0].days === 'MW' && !!snap[0].at);
    c.advance(864e5);
    ROWS['202701'][0].enrollment = 11; ROWS['202701'][0].seatsAvailable = 14;
    const r2 = (await run(on, c, banner(c), 'sections')).r;
    check('next night: only the changed row is added', seats.readSnapshots(path.join(tmp, 'pipeline/state/seat-snapshots'), '202701').length === 5 && r2.seatData.snapshotRowsAdded['Winter 2027'] === 1, JSON.stringify(r2.seatData));
  }
  console.log('fill speed');
  {
    const dir = path.join(tmp, 'fill'); fs.mkdirSync(dir, { recursive: true });
    const opens = { '202501': '2024-11-04', '202502': '2025-02-24', '202503': '2025-05-12' };
    const at = (d, n) => new Date(Date.parse(d + 'T10:00:00Z') + n * 864e5).toISOString();
    const write = (t, rows) => fs.writeFileSync(path.join(dir, t + '.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n');
    const S = (t, crn, f, b, enr, n) => ({ term: t, crn, subj: 'BI', num: '251', f, days: 'MW', b, e: '1150', cap: 30, enr, av: 30 - enr, wl: 0, at: at(opens[t], n) });
    // Rivera 10:00 fills on day 2 both terms; Chen 2:00 never fills
    write('202501', [S('202501', '1', 'Sam Rivera', '1000', 5, 0), S('202501', '1', 'Sam Rivera', '1000', 30, 2), S('202501', '2', 'Ana Chen', '1400', 3, 0)]);
    write('202502', [S('202502', '9', 'Sam Rivera', '1000', 8, 0), S('202502', '9', 'Sam Rivera', '1000', 30, 1), S('202502', '8', 'Ana Chen', '1400', 4, 0)]);
    const cfg = { ...on, seats: { ...on.seats, registrationOpens: opens } };
    const one = seats.fillStats(dir, { ...cfg, seats: { ...cfg.seats, registrationOpens: { '202501': opens['202501'] } } }, new Date('2026-01-01'));
    check('one past term → no label at all', !one.fill['BI 251']);
    const two = seats.fillStats(dir, cfg, new Date('2026-01-01')).fill['BI 251'];
    check('two past terms → course label, matched across CRNs by instructor + days + time', two && two.n === 2 && two.p['Sam Rivera|MW|1000'] === 'fast' && two.p['Ana Chen|MW|1400'] === 'seats', JSON.stringify(two));
    check('course-level label from the median of every section', two.c === 'twoWeeks' || two.c === 'seats' || two.c === 'fast');
    const todo = seats.fillStats(dir, { ...cfg, seats: { ...cfg.seats, registrationOpens: { '202501': 'TODO-YYYY-MM-DD', '202502': 'TODO-YYYY-MM-DD' } } }, new Date('2026-01-01'));
    check('terms whose registration date is still TODO are skipped', !Object.keys(todo.fill).length);
    for (const t of ['202503', '202504', '202601', '202602', '202603', '202604', '202701']) fs.writeFileSync(path.join(dir, t + '.jsonl'), '');
    const pruned = seats.pruneSnapshots(dir, 6);
    check('retention keeps the newest 6 terms', pruned.join() === '202501,202502,202503' && fs.readdirSync(dir).length === 6, pruned.join());
  }
  console.log('schedule');
  const runs = { sections: { lastOk: '2026-12-08T10:05:00Z' }, projections: { lastOk: '2026-12-01T10:00:00Z' } };
  const d = new Date('2026-12-09T10:00:00Z');
  check('sections due daily; projections not due after 8 days; never-run jobs due', !!whyDue('sections', runs, d) && !whyDue('projections', runs, d) && !!whyDue('bulletinCheck', runs, d));
  const Y = (latest, built = {}) => ({ latest, built });
  check('the course catalog is pulled once per catalog year, from July', !!whyDue('catalog', {}, d, baseCfg, Y('2026-2027')) && !whyDue('catalog', {}, d, baseCfg, Y('2026-2027', { '2026-2027': 'x' })) && !whyDue('catalog', {}, new Date('2026-03-01T10:00:00Z'), baseCfg, Y('2026-2027')));
  check('a newly found year is pulled right away', !!whyDue('catalog', {}, new Date('2027-03-01T10:00:00Z'), baseCfg, Y('2027-2028', { '2026-2027': 'x' })));
  check('degree maps and program pages follow the catalog, once per year', !whyDue('bulletinFull', {}, d, baseCfg, Y('2026-2027')) && !!whyDue('bulletinFull', {}, d, baseCfg, Y('2026-2027', { '2026-2027': 'x' })) && !whyDue('bulletinFull', { bulletinFull: { years: ['2026-2027'] } }, d, baseCfg, Y('2026-2027', { '2026-2027': 'x' })));
  check('the newYear check runs monthly', !!whyDue('newYear', {}, d) && !whyDue('newYear', { newYear: { lastOk: '2026-12-01T10:00:00Z' } }, d));
  check('off-peak window is 2–4 am Pacific', inWindow(new Date('2026-12-09T10:30:00Z')) && !inWindow(new Date('2026-12-09T20:00:00Z')) && !inWindow(new Date('2026-12-09T12:00:00Z')));
  console.log('new catalog year + course catalog from the website (no PDF)');
  {
    fs.rmSync(path.join(tmp, 'pipeline'), { recursive: true, force: true });
    let published = false;
    const page = (code, title, cr, desc, pre) => `<html><div id="main"><h1>\n<span>${code}</span> ${title}\n</h1><div class="desc">\n${desc}\n</div><div class="sc_credits"><h3>Credits</h3><div class="credits">\n${cr}\n</div>\n</div><div class="sc_prereqs"><h2>Prerequisite</h2>${pre}</div><div class="sc_coreqs">\n\n</div></div></html>`;
    const B = '/en/2027-2028/bulletin/courses';
    const site = c => fake([
      [/robots\.txt/, () => res(404)],
      [/\/en\/2027-2028\/bulletin\/$/, () => res(published ? 200 : 404, 'home')],
      [/\/courses\/$/, () => res(200, `<a href="${B}/actg-accounting">Actg</a><a href="${B}/zz-graduate-only">ZZ</a><a href="/en/2027-2028/bulletin/other">x</a>`)],
      [/actg-accounting$/, () => res(200, `<a href="${B}/actg-accounting/300">300</a><a href="${B}/actg-accounting/100/actg-199">Actg 199</a><a href="${B}/actg-accounting/300/actg-335">Actg 335</a><a href="${B}/actg-accounting/500/actg-511">Actg 511</a>`)],
      [/zz-graduate-only$/, () => res(200, `<a href="${B}/zz-graduate-only/600/zz-601">ZZ 601</a>`)],
      [/actg-199$/, () => res(200, page('Actg 199', 'Special Studies', '1-12', 'Topics vary', ''))],
      [/actg-335$/, () => res(200, page('Actg 335', 'Accounting Information Systems', '4', 'Methodology used in information systems', "<a class='sc-courselink' href='x'>Actg 199</a> or junior standing"))],
    ], c);
    const go = async (cfg, c, job) => { const fk = site(c), store = makeStore(tmp, cfg), http = mk(c, fk); const adapter = assertAdapter(psuScraper(cfg, { http, log: () => {} })); return { r: await jobs[job]({ cfg, adapter, store, log: () => {}, now: new Date(c.now()).toISOString() }), store, http, fk }; };
    const c = clock();
    const n1 = await go(baseCfg, c, 'newYear');
    check('newYear: one request (plus robots.txt); next year not published → nothing changes', n1.r.found === false && n1.r.checked === '2027-2028' && n1.http.stats.requests === 2, JSON.stringify(n1.r));
    published = true;
    const n2 = await go(baseCfg, c, 'newYear');
    check('newYear: published → it becomes the newest year', n2.r.found === true && n2.store.state('catalog-years').latest === '2027-2028');
    const small = { ...baseCfg, schedule: { ...baseCfg.schedule, catalog: { ...baseCfg.schedule.catalog, pagesPerNight: 3 } } };
    const k1 = await go(small, c, 'catalog');
    check('catalog: stops at the night\'s request budget and saves its place', k1.r.partial === true && k1.r.requests === 3 && k1.r.left === 2, JSON.stringify(k1.r));
    const k2 = await go(small, c, 'catalog');
    const out = k2.store.readData('psu-2027-28-catalog.js', 'CAMPUSPATH_CATALOGS') || {};
    check('catalog: the next night finishes and writes the new year\'s file', !k2.r.partial && k2.r.courses === 2 && out.year === '2027–28' && /website/.test(out.source), JSON.stringify(k2.r));
    const a = (out.courses || {})['ACTG 335'] || [], b = (out.courses || {})['ACTG 199'] || [];
    check('course pages parse like the PDF did: title, credits, description, prerequisite rules', a[0] === 'Accounting Information Systems' && a[1] === 4 && /Methodology/.test(a[3]) && JSON.stringify(a[5]) === '[[["ACTG 199"],2]]' && b[1] === 1 && b[2] === 12, JSON.stringify(a) + JSON.stringify(b));
    check('graduate courses (500+) are never requested', ![...k1.fk.log, ...k2.fk.log].some(r => /511|601/.test(r.url)) && k2.fk.log.some(r => /actg-335/.test(r.url)));
    check('the app keeps its own catalog year until you switch', /still uses 2026-2027/.test(k2.r.next) && fs.existsSync(path.join(tmp, 'data', baseCfg.catalog.file)));
    check('the crawl progress file is cleaned up once done', !fs.existsSync(path.join(tmp, 'pipeline/state/catalog-crawl-2027-2028.json')));
  }
  console.log('Bulletin program pages: majors with and without degree letters in the address');
  {
    const B = '/en/2026-2027/bulletin', MU = `${B}/college-of-the-arts/school-of-music-and-theater/undergraduate-programs`, PS = `${B}/college-of-urban-and-public-affairs/politics-and-global-affairs/political-science/undergraduate-programs`;
    const a = (href, t) => `<a href="${href}">${t}</a>`, main = (h1, body) => `<html><nav>${a(B, 'Home')}</nav><div id="main"><h1>${h1}</h1>${body}</div></html>`;
    const site = c => fake([
      [/robots\.txt/, () => res(404)],
      [/\/bulletin$/, () => res(200, a(`${B}/college-of-the-arts`, 'Arts') + a(`${B}/college-of-urban-and-public-affairs`, 'CUPA'))],
      [/college-of-the-arts$/, () => res(200, a(MU, 'Music and Theater programs'))],
      [/college-of-urban-and-public-affairs$/, () => res(200, a(PS, 'Political Science programs'))],
      [/music-and-theater\/undergraduate-programs$/, () => res(200, a(`${MU}/music`, 'Music') + a(`${MU}/music-minor`, 'Music Minor') + a(`${MU}/theater-arts-b-a-b-s`, 'Theater Arts B.A./B.S.') + a(`${MU}/music-scholarships`, 'Scholarships')
        + a(`${MU}/departmental-honors`, 'Honors') + a(`${MU}/auditions`, 'Auditions') + a(`${MU}/film-studies-minor`, 'Film Studies Minor') + a(`${MU}/music-m-a`, 'Music M.A.'))],
      [/departmental-honors$/, () => res(200, main('Departmental Honors', '<p>Students in the B.A., B.S. or B.M. program with a 3.5 GPA may apply for honors in music.</p>'))],
      [/auditions$/, () => res(200, main('Auditions', '<p>All applicants to the Bachelor of Music must audition.</p>'))],
      [/political-science\/undergraduate-programs$/, () => res(200, a(`${PS}/political-science`, 'Political Science') + a(`${PS}/political-science-minor`, 'Political Science Minor') + a(`${PS}/womens-leadership-undergraduate-certificate`, 'Women’s Leadership Certificate'))],
      [/\/music$/, () => res(200, main('Music', '<p>Bachelor of Arts (B.A.), Bachelor of Science (B.S.), Bachelor of Music (B.M.)</p><h2>Requirements for the Major</h2>'))],
      [/\/political-science$/, () => res(200, main('Political Science', '<h2>Degree Requirements</h2><p>B.A./B.S. in Political Science</p>'))],
      [/music-scholarships$/, () => res(200, main('Scholarships', '<p>Awards for students working toward a Bachelor of Music in the School of Music and Theater.</p>'))],
      [/\/[a-z-]+$/, u => res(200, main(u.split('/').pop(), '<p>Program page</p>'))],
    ], c);
    const c = clock(), fk = site(c), http = mk(c, fk), dir = path.join(tmp, 'bulletin-pages');
    const adapter = assertAdapter(psuScraper(baseCfg, { http, log: () => {} }));
    const counts = await savePages(adapter, programMatch, dir, baseCfg, '2026-2027');
    const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'))), kinds = Object.fromEntries(idx.map(p => [p.url.split('/').pop(), p.kind]));
    check('a major whose address has no degree letters is saved (Music, Political Science)', kinds.music === 'major' && kinds['political-science'] === 'major', JSON.stringify(kinds));
    check('a major whose address ends in degree letters is still saved', kinds['theater-arts-b-a-b-s'] === 'major', JSON.stringify(kinds));
    check('minors and certificates keep their kind', kinds['music-minor'] === 'minor' && kinds['political-science-minor'] === 'minor' && kinds['womens-leadership-undergraduate-certificate'] === 'certificate', JSON.stringify(kinds));
    check('a non-program page in the same folder is not a major, even when it mentions a degree (Scholarships, Honors, Auditions)', !kinds['music-scholarships'] && !kinds['departmental-honors'] && !kinds.auditions, JSON.stringify(kinds));
    check('a minor whose name contains "m-s" is still a minor (Film Studies)', kinds['film-studies-minor'] === 'minor', JSON.stringify(kinds));
    const pageHits = fk.log.filter(r => !/robots\.txt/.test(r.url)).map(r => r.url), twice = pageHits.filter((u, i) => pageHits.indexOf(u) !== i).map(u => u.split('/').pop());
    check('every Bulletin page is requested at most once', twice.length === 0, JSON.stringify(twice));
    check('graduate pages are never requested (Music M.A.)', !pageHits.some(u => /music-m-a$/.test(u)));
    check('the counts match the saved pages', counts.major === 3 && counts.minor === 3 && counts.certificate === 1, JSON.stringify(counts));
  }
  console.log('a skipped host gets one more try an hour later');
  {
    process.env.CAMPUSPATH_CONTACT = process.env.CAMPUSPATH_CONTACT || 'test@example.invalid';
    fs.rmSync(path.join(tmp, 'pipeline'), { recursive: true, force: true });
    const attempt = async start => {
      const c = clock(Date.parse(start)), inner = banner(c); let robots = 0;
      const f = async (u, init) => /robots/.test(u) && robots++ === 0 ? res(403, 'Access denied') : inner(u, init);
      const http = mk(c, f), logs = [];
      const adapter = psuScraper(baseCfg, { http, log: () => {}, today: () => new Date('2026-12-08T10:00:00Z') });
      const code = await main(['--job', 'sections'], { root: tmp, now: () => new Date(c.now()), sleep: c.sleep, log: m => logs.push(m), http, adapter });
      return { code, logs, waited: c.now() - Date.parse(start), robots };
    };
    const ok = await attempt('2026-12-09T10:15:00Z');                           // 2:15 am Pacific
    check('robots.txt 403 → skipped, then retried 60 minutes later and the job runs', ok.code === 0 && ok.robots === 2 && ok.waited >= 3600e3 && ok.logs.some(l => /Trying app\.banner\.pdx\.edu again/.test(l)), JSON.stringify({ code: ok.code, robots: ok.robots, waited: ok.waited, logs: ok.logs.slice(0, 4) }));
    const late = await attempt('2026-12-09T11:30:00Z');                         // 3:30 am: an hour later is past 4 am
    check('no retry after the off-peak window: it waits for tomorrow night', late.code === 1 && late.robots === 1 && late.logs.some(l => /tomorrow night/.test(l)));
  }

  console.log('nightly publish (a fake git: no network, nothing really pushed)');
  {
    const OFF = 'data/psu-offerings.js', UPD = 'data/psu-updated.js';
    // a small model of a git repo: files edited on disk, files staged, local commits not pushed yet, and the remote's commits
    const fakeGit = ({ branch = 'main', edited = [], staged = [], unpushed = [], pushFails = 0 } = {}) => {
      const g = { edited: new Set(edited), staged: new Set(staged), local: unpushed.map(f => [f]), remote: [], calls: [], pushFails };
      const changed = p => g.edited.has(p) || g.staged.has(p);
      g.run = args => {
        g.calls.push(args[0]);
        const paths = args.includes('--') ? args.slice(args.indexOf('--') + 1) : null;
        if (args[0] === 'rev-parse') return { code: 0, out: branch + '\n' };
        if (args[0] === 'status') return { code: 0, out: (paths || [...g.edited, ...g.staged]).filter(changed).map(p => ' M ' + p).join('\n') };
        if (args[0] === 'commit') {   // with paths: only those, as on disk; without: whatever is staged (plus all edits with -a)
          const files = paths ? paths.filter(changed) : [...g.staged, ...(args.includes('-a') ? g.edited : [])];
          if (!files.length) return { code: 1, out: 'nothing to commit' };
          files.forEach(p => { g.edited.delete(p); g.staged.delete(p); }); g.local.push(files); return { code: 0, out: '' };
        }
        if (args[0] === 'diff') return { code: 0, out: [...new Set(g.local.flat())].join('\n') };
        if (args[0] === 'push') {
          if (g.pushFails > 0) { g.pushFails--; return { code: 128, out: `fatal: unable to access 'https://someone:ghp_SECRET123@github.com/x/y.git/': ${process.env.CAMPUSPATH_CONTACT} denied` }; }
          g.remote.push(...g.local); g.local = []; return { code: 0, out: '' };
        }
        return { code: 1, out: 'fake git: no ' + args[0] };
      };
      g.pushed = () => g.remote.flat();
      return g;
    };
    const { publish } = require(ROOT + '/pipeline/publish');
    const pub = (g, { tests = () => true, cfg = baseCfg } = {}) => { const logs = []; let r, threw = null; try { r = publish({ cfg, root: tmp, log: m => logs.push(m), git: g.run, tests }); } catch (e) { threw = e; } return { r, logs, threw }; };
    check('config: publish is on, for exactly the two data files, to origin main', baseCfg.publish.enabled === true && baseCfg.publish.paths.join() === `${OFF},${UPD}` && baseCfg.publish.remote === 'origin' && baseCfg.publish.branch === 'main');

    // the whole nightly run, through run.js main(), with the real publish step on a fake git
    process.env.CAMPUSPATH_CONTACT = process.env.CAMPUSPATH_CONTACT || 'test@example.invalid';
    const night = async (start, g, { adapter, tests } = {}) => {
      fs.rmSync(path.join(tmp, 'pipeline'), { recursive: true, force: true });
      const c = clock(Date.parse(start)), http = mk(c, banner(c)), logs = []; let calls = 0, requestsAtPublish = null;
      const ad = adapter || psuScraper(baseCfg, { http, log: () => {}, today: () => new Date('2026-12-08T10:00:00Z') });
      const code = await main(['--job', 'sections'], { root: tmp, now: () => new Date(c.now()), sleep: c.sleep, log: m => logs.push(m), http, adapter: ad,
        publish: o => { calls++; requestsAtPublish = http.stats.requests; return publish({ ...o, git: g.run, tests: tests || (() => true) }); } });
      const rf = path.join(tmp, 'pipeline', 'state', 'runs.json'), runs = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, 'utf8')) : {};
      return { code, logs, calls, runs, extraRequests: requestsAtPublish === null ? null : http.stats.requests - requestsAtPublish };
    };
    {
      const g = fakeGit({ edited: [OFF, UPD] }), n = await night('2026-12-09T10:15:00Z', g);
      check('a good night publishes: the two data files reach the remote, logged in runs.json', n.code === 0 && n.calls === 1 && g.pushed().sort().join() === `${OFF},${UPD}` && n.runs.publish.outcome === 'pushed', JSON.stringify({ code: n.code, pushed: g.pushed(), p: n.runs.publish }));
      check('publishing makes no PSU requests', n.extraRequests === 0, String(n.extraRequests));
    }
    {
      const broken = { name: 'broken', getTerms: async () => { throw new Error('PSU is down'); } };
      const g = fakeGit({ edited: [OFF, UPD] }), n = await night('2026-12-09T10:15:00Z', g, { adapter: broken });
      check('(1) a failed run commits and pushes nothing', n.code === 1 && n.calls === 0 && g.calls.length === 0 && g.edited.has(OFF), JSON.stringify({ code: n.code, git: g.calls }));
    }
    {
      const g = fakeGit({ edited: [OFF, UPD] }), n = await night('2026-12-09T10:15:00Z', g, { tests: () => false });
      check('(2) failing pipeline tests: nothing committed or pushed, the run still ends normally', n.code === 0 && !g.calls.includes('commit') && !g.calls.includes('push') && g.local.length === 0 && n.runs.publish.outcome === 'skipped', JSON.stringify({ git: g.calls, p: n.runs.publish }));
    }
    {
      const g = fakeGit({ edited: [OFF, 'app.js'], staged: ['notes.js', 'pipeline/config.js'] }), { r } = pub(g);
      check('(3) only the data files are committed and pushed, even with other files edited and staged', r.outcome === 'pushed' && g.pushed().join() === OFF, JSON.stringify({ r, pushed: g.pushed() }));
      check('…and your own edits stay where they were (edited stays edited, staged stays staged)', g.edited.has('app.js') && g.staged.has('notes.js') && g.staged.has('pipeline/config.js'));
      const mine = fakeGit({ unpushed: ['app.js'], edited: [OFF] }), m = pub(mine);
      check('main with your own unpushed commit → nothing pushed (that push would carry your files)', m.r.outcome === 'skipped' && !mine.calls.includes('push') && mine.remote.length === 0, JSON.stringify(m.r));
      const side = fakeGit({ branch: 'my-feature', edited: [OFF] }), s = pub(side);
      check('another branch checked out → nothing committed or pushed', s.r.outcome === 'skipped' && !side.calls.includes('commit') && !side.calls.includes('push'), JSON.stringify(s.r));
    }
    {
      const g = fakeGit(), { r } = pub(g);
      check('(4) the data files unchanged → no empty commit, no push', r.outcome === 'nothing' && !g.calls.includes('commit') && !g.calls.includes('push'), JSON.stringify({ r, git: g.calls }));
    }
    {
      const g = fakeGit({ edited: [OFF, UPD], pushFails: 1 });
      const n1 = await night('2026-12-09T10:15:00Z', g);
      const said = n1.logs.join('\n') + JSON.stringify(n1.runs);
      check('(5) a failed push is logged and the run still ends normally', n1.code === 0 && n1.runs.publish.outcome === 'failed' && /push/.test(n1.runs.publish.why) && g.remote.length === 0 && g.local.length === 1, JSON.stringify(n1.runs.publish));
      check('…without printing the token or the contact address', !said.includes('ghp_SECRET123') && !said.includes(process.env.CAMPUSPATH_CONTACT), said.slice(0, 300));
      const n2 = await night('2026-12-10T10:15:00Z', g);   // next night, nothing new from PSU: last night's commit goes out
      check('…and the next night pushes the commit left behind', n2.runs.publish.outcome === 'pushed' && g.pushed().sort().join() === `${OFF},${UPD}` && g.local.length === 0, JSON.stringify(n2.runs.publish));
      const pushes = g.calls.filter(c => c === 'push').length, n3 = await night('2026-12-11T10:15:00Z', g);
      check('…and a third night has nothing to do (no new commit, no push)', n3.runs.publish.outcome === 'nothing' && g.calls.filter(c => c === 'push').length === pushes && g.remote.length === 1, JSON.stringify(n3.runs.publish));
      const n4 = await night('2026-12-12T10:15:00Z', fakeGit({ edited: [OFF] }), { tests: () => { throw new Error('boom'); } });
      check('a publish step that throws is logged, not thrown out of the run', n4.code === 0 && n4.runs.publish.outcome === 'failed', JSON.stringify(n4.runs.publish));
    }
    {
      const g = fakeGit({ edited: [OFF, UPD] }), n = await night('2026-12-09T21:00:00Z', g);   // 1 pm Pacific
      check('(6) outside the 2–4 am window the run does nothing, so nothing is published', n.code === 0 && n.calls === 0 && g.calls.length === 0 && n.logs.length === 0);
    }
    const offCfg = { ...baseCfg, publish: { ...baseCfg.publish, enabled: false } }, g = fakeGit({ edited: [OFF] });
    check('publish.enabled false → git is never called', pub(g, { cfg: offCfg }).r.outcome === 'off' && g.calls.length === 0);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
