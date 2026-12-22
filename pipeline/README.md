# CampusPath data pipeline

The app never contacts PSU. Students' browsers only load `data/*.js`. This pipeline is the one place CampusPath reads PSU's sites. It runs once a night off-peak and writes those files.

```
pipeline/
  config.js              every schedule, limit, address and flag (edit this, not the code)
  run.js                 the nightly runner: runs the jobs that are due
  publish.js             after a good run and green tests: commits and pushes only the data files the site reads
  jobs.js                sections · restrictions · projections · bulletinCheck · bulletinFull
  adapters/interface.js  the data-source contract (getTerms, getSections, getProjections, getPages, getDegreeMaps, getCatalog, …)
  adapters/psu-scraper.js  today's adapter: PSU's public pages, through the polite fetcher
  lib/polite-fetch.js    rate limit, robots.txt, conditional requests, backoff, stop-on-errors
  lib/seats.js           seat status, snapshots, fill speed (only with seats.SEAT_DATA_ENABLED)
  state/                 HTTP cache (ETags + bodies), last-run times, restriction checks, seat snapshots (not served to users)
  logs/                  one JSON log per run: requests, 304s, retries, what changed
```

## How often each job runs (`config.schedule`)
| Job | When | What |
|---|---|---|
| sections | every night | every section of the **current and next term**: days, times, dates, format, instructors. No seat counts. |
| restrictions | every night, 120 at most | next term's registration restrictions, only for courses not checked yet this term |
| projections | every 30 days | Course Projections Guide, as conditional requests |
| bulletinCheck | every 30 days | conditional requests for the Bulletin and degree-map pages our data came from; logs which pages changed |
| newYear | every 30 days | one request: has PSU published next year's Bulletin (`/en/2027-2028/bulletin/`)? |
| catalog | once per catalog year (from July, or as soon as a new year is found) | the course catalog from the Bulletin website's course pages (no PDF): about 5,400 pages, at most 1,200 a night, so about 5 nights; resumes where it stopped |
| bulletinFull | once per catalog year, after its catalog | degree maps and every minor/major/certificate page's text |

A new catalog year is detected and pulled automatically into `data/psu-YYYY-YY-catalog.js`. The app keeps its own year (`config.catalog.year`) until you switch on purpose, because students keep their own catalog year's requirements and the hand-checked minors and programs are per year.

If a host is skipped (robots.txt 403, 5xx or timeout, such as Banner's "Load Balancing Maintenance"), the run tries it once more 60 minutes later, if that's still before 4 am. Otherwise it waits for the next night.

## Politeness (`config.polite`)
- At most 1 request every 3 s across all PSU hosts, counting robots.txt and retries. A longer robots.txt `Crawl-delay` wins.
- robots.txt is checked per host before the first request:
  - 404 or 410: allowed, with the same rate limits.
  - 5xx, timeout or network error: the host is skipped for the rest of the run.
  - 401 or 403: also skipped (`robotsOther4xx`), except a host listed in `robotsMissing403` whose 403 page matches exactly. Banner's load balancer answers every unknown address, robots.txt included, with "403 Load Balancing Maintenance", so for it that page means "no robots.txt" (allowed, same rate limits).
- GETs send `If-None-Match` / `If-Modified-Since`; a 304 keeps the cached body.
- 429 and 5xx back off exponentially (10 s, 20 s, 40 s…, or Retry-After if longer). After 6 failed attempts in a row the run stops.
- The User-Agent is `CampusPath/1.0 (student project; contact: $CAMPUSPATH_CONTACT)`. Without that variable nothing is fetched.
- The pipeline never sends credentials. The only cookie is the anonymous session cookie the public class search sets, kept in memory only.

## Running it
```powershell
[Environment]::SetEnvironmentVariable('CAMPUSPATH_CONTACT', '<your email>', 'User')   # once
node pipeline/run.js --plan          # what's due; no network
powershell -File pipeline/schedule/register-windows-task.ps1   # nightly at 2:15 am
node tools/tests/pipeline.js         # tests against a fake PSU; no network
```

## Publishing (`config.publish`)
After a run where every job succeeded, `run.js` publishes the nightly data so the live site gets it without a hand commit:
- It runs `node tools/tests/pipeline.js`. If they fail, nothing is committed.
- It commits only `data/psu-offerings.js` and `data/psu-updated.js`, by path (`git commit --only`). Your other edits, staged or not, stay out. Unchanged files make no commit.
- It pushes only when `main` is checked out and differs from `origin/main` in nothing but those two files. Your own unpushed commits, or a remote that's ahead, hold publishing until you push or pull.
- A failed push is logged and the commit stays. The next good night pushes it.
- The outcome goes in the run's log and in `state/runs.json` under `publish`. It makes no PSU requests.
- It needs a saved GitHub sign-in on this PC. Git never prompts from the task; a missing sign-in shows up as a failed push.

## Swapping the data source
Write `adapters/<name>.js` with the methods in `adapters/interface.js` and set `config.adapter`. Jobs, the store and the app stay as they are.

## Seat data (off)
`config.seats.SEAT_DATA_ENABLED` is `false`. When it's on, the sections job takes the seat fields that come in the **same** class-search rows, with no extra requests:
- Raw counts go only to `state/seat-snapshots/<term>.jsonl`, written only when a row changed, keeping `retainTerms` terms.
- The app gets one coarse status per section (`open`, `filling`, `full` or `wait`), the capture time, and fill-speed labels.
- Fill-speed labels need `seats.registrationOpens` dates and at least 2 past terms of history.
