// CampusPath data pipeline: every schedule, limit and address in one place.
// The app never talks to PSU. Only pipeline/run.js does, on the schedule below, and it writes data/*.js for the app to read.
'use strict';
module.exports = {
  // ---------- who we are ----------
  // The contact address is read from an environment variable so it isn't stored in the code. Set it once, e.g.
  //   PowerShell:  [Environment]::SetEnvironmentVariable('CAMPUSPATH_CONTACT', 'you@pdx.edu', 'User')
  // The pipeline refuses to contact PSU without it.
  userAgent() {
    const c = (process.env.CAMPUSPATH_CONTACT || '').trim();
    return c ? `CampusPath/1.0 (student project; contact: ${c})` : null;
  },

  // ---------- politeness (all PSU hosts together, not per host) ----------
  polite: {
    minGapMs: 3000,              // at most 1 request every 3 seconds, counting robots.txt and retries
    timeoutMs: 30000,            // one request
    robotsTimeoutMs: 15000,      // robots.txt; a timeout means "skip this host this run"
    maxRetries: 4,               // per request, on 429 / 5xx / network errors
    backoffBaseMs: 10000,        // 10 s, 20 s, 40 s, 80 s … (or Retry-After, if PSU sends a longer one)
    backoffMaxMs: 5 * 60000,
    maxConsecutiveErrors: 6,     // this many failed attempts in a row (across requests) stops the whole run
    // robots.txt answers: 404/410 → allowed (rate limits still apply); 5xx or timeout → host skipped this run.
    // Any other 4xx (e.g. 401/403) isn't covered by the rules we were given; we treat it as "skip the host" to stay safe.
    robotsOther4xx: 'disallow',
    // Hosts whose front door answers EVERY unknown address with the same 403 page (checked Dec 13, 2026: robots.txt and a
    // made-up file both got "403 Load Balancing Maintenance" from awselb, while the class search page itself answered 200).
    // For these, that exact 403 means "there is no robots.txt" and is treated like a 404: allowed, with all rate limits.
    // Any other 403, 5xx or timeout still skips the host. A real robots.txt (200) is always followed.
    robotsMissing403: {
      'app.banner.pdx.edu': /^\s*Load Balancing Maintenance\s*$/i,
    },
    // A host skipped this run (robots.txt 403 / 5xx / timeout, e.g. Banner's "Load Balancing Maintenance") gets one more try
    // this long after it was skipped, if that's still inside the off-peak window. Otherwise it waits for tomorrow night.
    retrySkippedHostAfterMinutes: 60,
  },

  // ---------- when each job runs ----------
  // run.js --due is meant to be started once a day by the OS scheduler inside the off-peak window below;
  // it then runs only the jobs that are due. Change a number here to change how often a job runs.
  schedule: {
    timezone: 'America/Los_Angeles',
    window: { startHour: 2, endHour: 4 },       // jobs refuse to start outside 2:00–3:59 am Pacific (use --now to override by hand)
    sections: { everyDays: 1 },                  // class sections + meeting times, current and next term only. No seat counts.
    restrictions: { everyDays: 1, maxPerRun: 120 }, // registration restrictions: only courses not checked yet this term, a few per night
    projections: { everyDays: 30 },              // Course Projections Guide (which terms a course is planned for)
    bulletinCheck: { everyDays: 30 },            // light monthly check: conditional requests for the pages our data came from
    newYear: { everyDays: 30 },                  // one request: has PSU published next year's Bulletin yet?
    catalog: { month: 7, pagesPerNight: 1200 },  // course catalog from the Bulletin website, once per catalog year: ~5,400 pages over ~5 nights
                                                 // (starts in this month for the current year, or as soon as a new year is found)
    bulletinFull: {},                            // degree maps + every minor/major/certificate page, once per catalog year, after its catalog
  },

  // ---------- seat status and fill trends (OFF until PSU's Registrar says yes) ----------
  // Uses only the seat fields already in the class-search rows the nightly sections job reads: no extra requests.
  // Off: seat fields are dropped as soon as they're read; nothing is stored or shown.
  seats: {
    SEAT_DATA_ENABLED: true,   // on (decision E5): the nightly run keeps coarse seat status, and the nightly publish step (publish, below) puts data/psu-offerings.js on the live site. Don't commit it by hand.
    // shown status: 'open' | 'filling' (≤ fillingPct of capacity OR ≤ fillingSeats left) | 'full' (0 seats, no waitlist) | 'wait' (0 seats, waitlist open or in use)
    status: { fillingPct: 0.20, fillingSeats: 5 },
    staleHours: 36,                              // the app hides statuses older than this and shows only the live-seats link
    retainTerms: 6,                              // nightly snapshots kept for this many terms (pipeline/state/seat-snapshots/)
    fill: {
      fastDays: 3,                               // median days to full ≤ this → "Usually fills fast"
      twoWeeksDays: 14,                          // ≤ this → "Usually fills within 2 weeks"; later or never → "Usually has seats"
      minTerms: 2,                               // fewer past terms of history → no label at all
      settleDays: 28,                            // a term counts as "past" for fill history this many days after registration opened
    },
    // TODO (you): the date registration opened for each term, 'YYYY-MM-DD'. Terms left as TODO get no fill-speed history.
    // From PSU's registration calendar (https://www.pdx.edu/registration/academic-calendar). Use the first day any student could register.
    registrationOpens: {
      '202604': 'TODO-YYYY-MM-DD',              // Fall 2026
      '202701': 'TODO-YYYY-MM-DD',              // Winter 2027
      '202702': 'TODO-YYYY-MM-DD',              // Spring 2027
      '202703': 'TODO-YYYY-MM-DD',              // Summer 2027
      '202704': 'TODO-YYYY-MM-DD',              // Fall 2027
    },
  },

  // ---------- what to read ----------
  catalog: {
    // The catalog year the APP uses. The pipeline finds and pulls newer years by itself (job newYear), but switching the app to a new
    // year stays a deliberate step: students keep their own catalog year's requirements, and the hand-checked minors/programs are per year.
    year: '2026-2027',
    get file() { return this.fileFor(this.year); },
    get bulletinBase() { return this.baseFor(this.year); },
    fileFor: y => `psu-${y.slice(0, 4)}-${y.slice(7, 9)}-catalog.js`,   // 2026-2027 → psu-2026-27-catalog.js
    baseFor: y => `https://pdx.smartcatalogiq.com/en/${y}/bulletin`,
    nextYear: y => `${+y.slice(0, 4) + 1}-${+y.slice(5, 9) + 1}`,                  // 2026-2027 → 2027-2028
  },
  banner: {
    root: 'https://app.banner.pdx.edu',
    pageSize: 500,
    terms: 'current+next',                       // never older terms, never further out
    undergraduateOnly: true,
  },
  degreeMaps: { root: 'https://www.pdx.edu', listing: '/export-academic-program-listings/2021' },
  // Students check seats here themselves; CampusPath doesn't fetch seat counts.
  liveClassSearch: 'https://app.banner.pdx.edu/StudentRegistrationSsb/ssb/term/termSelection?mode=search',

  // ---------- publishing the nightly data (decision E9) ----------
  // After a run where every job succeeded and `node tools/tests/pipeline.js` passes, pipeline/publish.js commits ONLY these
  // files, by path (your other edits, staged or not, stay out), and pushes them to remote/branch for the live site.
  // It needs a saved GitHub sign-in on this PC. It pushes nothing when the repo has another branch checked out, or when
  // branch differs from the remote in any other file. A failed push is logged and tried again the next night.
  publish: {
    enabled: true,
    paths: ['data/psu-offerings.js', 'data/psu-updated.js'],
    remote: 'origin',
    branch: 'main',
  },

  // ---------- where things go ----------
  adapter: 'psu-scraper',                        // pipeline/adapters/<name>.js; swap for an official PSU feed later
  paths: {
    data: 'data',                                // what the app reads
    state: 'pipeline/state',                     // HTTP cache (ETag / Last-Modified + bodies), last-run times
    logs: 'pipeline/logs',                       // one JSON change log per job run
  },
};
