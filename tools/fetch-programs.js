// Text of every undergraduate MAJOR and CERTIFICATE page in the PSU Bulletin website, for writing data/psu-programs.js by hand.
// Usage: node tools/fetch-programs.js <out-folder>    (polite: 1 request every 3 s, robots.txt respected, so about an hour)
// The nightly pipeline's yearly full pull (pipeline/run.js, job bulletinFull) saves these pages too; use this only by hand.
'use strict';
const { context } = require('../pipeline/cli');
const { savePages, programMatch } = require('../pipeline/jobs');
const [, , OUT] = process.argv; if (!OUT) { console.error('Give an output folder'); process.exit(1); }
const ctx = context();
savePages(ctx.adapter, (slug, url) => { const k = programMatch(slug, url); return k === 'major' || k === 'maybe-major' || k === 'certificate' ? k : null; }, OUT, ctx.cfg)
  .then(n => console.log(`${n.major} major and ${n.certificate} certificate pages saved to ${OUT} · ${ctx.http.stats.requests} requests`), e => { console.error(e.message); process.exit(1); });
