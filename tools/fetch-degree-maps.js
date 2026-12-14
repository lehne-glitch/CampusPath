// PSU's official four-year degree maps → data/psu-degree-maps.js
// Usage: node tools/fetch-degree-maps.js    (polite: 1 request every 3 s, robots.txt respected)
// The nightly pipeline's yearly full pull (pipeline/run.js, job bulletinFull) does this too; use this only by hand.
'use strict';
const { context } = require('../pipeline/cli');
const ctx = context();
ctx.adapter.getDegreeMaps().then(dm => {
  const now = new Date().toISOString();
  ctx.store.writeData('psu-degree-maps.js', 'CAMPUSPATH_DEGREE_MAPS', { generated: now, maps: dm.maps }, `PSU degree maps for CampusPath, copied on ${now.slice(0, 10)} from pdx.edu/registration.`);
  ctx.store.markUpdated('degreeMaps', now);
  console.log(`Wrote ${dm.maps.length} maps · ${ctx.http.stats.requests} requests`);
  if (dm.odd.length) console.log('Not readable as a term table:\n  ' + dm.odd.join('\n  '));
}, e => { console.error(e.message); process.exit(1); });
