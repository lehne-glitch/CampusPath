// Shared setup for the one-off tools in tools/: the same polite fetcher, cache and adapter the nightly job uses.
'use strict';
const path = require('path');
const cfg = require('./config');
const { PoliteFetcher, DiskCache } = require('./lib/polite-fetch');
const { loadAdapter } = require('./adapters/interface');
const makeStore = require('./lib/store');
function context() {
  const ua = cfg.userAgent();
  if (!ua) { console.error('CAMPUSPATH_CONTACT is not set, so there is no contact for the User-Agent. See pipeline/config.js.'); process.exit(2); }
  const root = path.join(__dirname, '..'), store = makeStore(root, cfg), log = m => console.log(m);
  const http = new PoliteFetcher({ ...cfg.polite, userAgent: ua, cache: new DiskCache(path.join(store.dir('state'), 'http-cache')), log });
  return { cfg, store, http, log, adapter: loadAdapter(cfg, { http, log }) };
}
module.exports = { context };
