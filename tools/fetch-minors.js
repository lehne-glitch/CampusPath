// Text of every minor page in the PSU Bulletin website, for checking data/psu-minors.js by hand.
// Usage: node tools/fetch-minors.js <out-folder>      (polite: 1 request every 3 s, robots.txt respected, so about an hour)
// The nightly pipeline's yearly full pull (pipeline/run.js, job bulletinFull) saves these pages too; use this only by hand.
'use strict';
const { context } = require('../pipeline/cli');
const { savePages } = require('../pipeline/jobs');
const [, , OUT] = process.argv; if (!OUT) { console.error('Give an output folder'); process.exit(1); }
const ctx = context();
savePages(ctx.adapter, (slug, url) => /\bminors?\b/.test(slug.replace(/-/g, ' ')) && !/graduate-school/.test(url) ? 'minor' : null, OUT, ctx.cfg)
  .then(n => console.log(`${n.minor} minor pages saved to ${OUT} · ${ctx.http.stats.requests} requests`), e => { console.error(e.message); process.exit(1); });
