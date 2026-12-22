#!/usr/bin/env node
// The one place CampusPath fetches PSU data. Started once a day inside the off-peak window (see pipeline/schedule/).
//   node pipeline/run.js                 run the jobs that are due (refuses outside 2–4 am Pacific)
//   node pipeline/run.js --plan          show which jobs are due and why; no network
//   node pipeline/run.js --job sections  run one job even if it isn't due (still only inside the window)
//   add --now to run outside the window by hand (keep it rare: PSU's sites are busiest in the daytime)
// After a run where every job succeeded, the publish step (pipeline/publish.js, config.publish) pushes the data files.
'use strict';
const path = require('path');
const cfg = require('./config');
const { PoliteFetcher, DiskCache } = require('./lib/polite-fetch');
const { loadAdapter } = require('./adapters/interface');
const makeStore = require('./lib/store');
const { jobs, catalogYears } = require('./jobs');
const { publish, clean } = require('./publish');

const ORDER = ['sections', 'restrictions', 'projections', 'bulletinCheck', 'newYear', 'catalog', 'bulletinFull'];
const DAY = 864e5;

function pacificHour(d = new Date(), tz = cfg.schedule.timezone) {
  return +new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d);
}
function inWindow(d = new Date(), c = cfg) { const h = pacificHour(d, c.schedule.timezone); return h >= c.schedule.window.startHour && h < c.schedule.window.endHour; }
// due: last success is older than everyDays (minus 2 h, so a run at 2:05 isn't skipped because yesterday's ran at 2:10)
function whyDue(job, runs, d = new Date(), c = cfg, years = { latest: c.catalog.year, built: {} }) {
  const last = runs[job] && runs[job].lastOk, s = c.schedule[job] || {};
  if (job === 'catalog') {
    const y = years.latest;
    if (years.built && years.built[y]) return null;
    if (y !== c.catalog.year) return `new catalog year ${y} found; pulling its course pages`;
    const m = +new Intl.DateTimeFormat('en-US', { timeZone: c.schedule.timezone, month: 'numeric' }).format(d), start = +y.slice(0, 4);
    if (d.getFullYear() < start || (d.getFullYear() === start && m < s.month)) return null;
    return `catalog year ${y} hasn't been pulled from the website yet`;
  }
  if (job === 'bulletinFull') {
    const y = years.latest, done = (runs.bulletinFull && (runs.bulletinFull.years || [runs.bulletinFull.catalogYear])) || [];
    if (done.includes(y) || !(years.built && years.built[y])) return null;
    return `catalog year ${y} has its catalog but not its degree maps and program pages`;
  }
  if (!last) return 'never run';
  const age = d - new Date(last);
  return age >= s.everyDays * DAY - 2 * 3600e3 ? `last ran ${Math.round(age / 36e5)} h ago (every ${s.everyDays} day${s.everyDays > 1 ? 's' : ''})` : null;
}

async function runJobs(list, ctx) {
  const { http, runs, store, log, summary } = ctx, skipped = [];
  for (const j of list) {
    const t0 = Date.now(), before = http.stats.requests;
    runs[j] = { ...(runs[j] || {}), lastAttempt: new Date().toISOString() };
    try {
      const res = await jobs[j]({ ...ctx, now: new Date().toISOString() });
      if (!res || !res.partial) {
        runs[j].lastOk = new Date().toISOString();
        if (j === 'bulletinFull') runs[j].years = [...new Set([...(runs[j].years || [runs[j].catalogYear].filter(Boolean)), res.year])];
      }
      summary.jobs[j] = { ok: true, requests: http.stats.requests - before, minutes: +((Date.now() - t0) / 6e4).toFixed(1), ...res };
      log(`✓ ${j}: ${http.stats.requests - before} requests${res && res.partial ? ' (more next night)' : ''}`);
    } catch (e) {
      summary.jobs[j] = { ok: false, error: e.message, requests: http.stats.requests - before };
      log(`✗ ${j}: ${e.message}`);
      if (e.code === 'RUN_ABORTED') { summary.stopped = e.message; store.saveState('runs', runs); return { aborted: true, skipped }; }
      if (e.code === 'HOST_SKIPPED') skipped.push({ job: j, host: e.host, at: +ctx.clock() });
    }
    store.saveState('runs', runs);
  }
  return { skipped };
}

async function main(argv, deps = {}) {
  const arg = k => argv.includes(k), val = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const root = deps.root || path.join(__dirname, '..'), store = makeStore(root, cfg), runs = store.state('runs', {});
  const now = deps.now ? deps.now() : new Date(), years = catalogYears(store, cfg);
  const picked = val('--job') ? [val('--job')] : ORDER.filter(j => whyDue(j, runs, now, cfg, years));
  for (const j of picked) if (!jobs[j]) throw new Error(`No job "${j}". Jobs: ${ORDER.join(', ')}`);
  if (arg('--plan')) {
    for (const j of ORDER) console.log(`${j.padEnd(14)} ${whyDue(j, runs, now, cfg, years) || 'not due'}${runs[j] && runs[j].lastOk ? `  (last ok ${runs[j].lastOk})` : ''}`);
    console.log(`Catalog year: app uses ${cfg.catalog.year}; newest found ${years.latest}`);
    console.log(`Off-peak window now: ${inWindow(now) ? 'yes' : 'no'} (${cfg.schedule.window.startHour}:00–${cfg.schedule.window.endHour}:00 ${cfg.schedule.timezone})`);
    return 0;
  }
  if (!picked.length) { console.log('Nothing is due.'); return 0; }
  if (!inWindow(now) && !arg('--now')) { console.log(`Outside the off-peak window (${cfg.schedule.window.startHour}–${cfg.schedule.window.endHour} am Pacific); not contacting PSU. Use --now to override by hand.`); return 0; }
  const ua = cfg.userAgent(); if (!ua) { console.error('CAMPUSPATH_CONTACT is not set, so there is no contact for the User-Agent. See pipeline/config.js.'); return 2; }

  const log = deps.log || (m => console.log(m)), sleep = deps.sleep || (ms => new Promise(r => setTimeout(r, ms))), clock = deps.now || (() => new Date());
  const http = deps.http || new PoliteFetcher({ ...cfg.polite, userAgent: ua, cache: new DiskCache(path.join(store.dir('state'), 'http-cache')), log });
  const adapter = deps.adapter || loadAdapter(cfg, { http, log });
  const summary = { started: now.toISOString(), adapter: adapter.name, jobs: {} };
  const ctx = { cfg, adapter, store, log, http, runs, summary, clock };
  let res = await runJobs(picked, ctx);
  // a host that was skipped (robots.txt 403 / 5xx / timeout) gets one more try an hour later, if that's still off-peak
  if (!res.aborted && res.skipped.length) {
    const wait = cfg.polite.retrySkippedHostAfterMinutes * 6e4, retryAt = Math.max(...res.skipped.map(s => s.at)) + wait;
    const startAt = new Date(Math.max(retryAt, +clock()));
    if (inWindow(startAt) || arg('--now')) {
      const hosts = [...new Set(res.skipped.map(s => s.host))];
      log(`Trying ${hosts.join(', ')} again at ${startAt.toLocaleTimeString('en-US', { timeZone: cfg.schedule.timezone })} Pacific`);
      const ms = startAt - clock(); if (ms > 0) await sleep(ms);
      for (const h of hosts) http.forgetRobots(h);
      summary.retry = { hosts, jobs: res.skipped.map(s => s.job) };
      res = await runJobs(res.skipped.map(s => s.job), ctx);
    } else { log('A skipped host would be retried after the off-peak window ends; it waits for tomorrow night instead.'); summary.retry = 'after window: not retried'; }
  }
  summary.http = http.stats;
  const code = Object.values(summary.jobs).some(j => !j.ok) ? 1 : 0;
  // only a good run publishes; the command line passes the real publish step, tests pass one with a fake git
  if (!code && deps.publish) {
    try { summary.publish = deps.publish({ cfg, root, log }); } catch (e) { summary.publish = { outcome: 'failed', why: clean(e.message) }; log(`publish failed: ${summary.publish.why}`); }
    runs.publish = { at: new Date().toISOString(), ...summary.publish };
    store.saveState('runs', runs);
  }
  summary.finished = new Date().toISOString();
  log(`Log: ${path.relative(root, store.logRun('run', summary))}  ·  ${http.stats.requests} requests (${http.stats.notModified} not modified, ${http.stats.retries} retries)`);
  return code;
}
if (require.main === module) main(process.argv.slice(2), { publish }).then(c => process.exit(c), e => { console.error(e); process.exit(1); });
module.exports = { main, whyDue, inWindow, pacificHour, ORDER };
