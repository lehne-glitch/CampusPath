// Our own store: the data/*.js files the app loads (one global each), plus the pipeline's state and change logs.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

module.exports = function makeStore(root, cfg) {
  const P = k => path.join(root, cfg.paths[k]);
  for (const k of ['state', 'logs']) fs.mkdirSync(P(k), { recursive: true });
  const json = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return dflt; } };
  const atomic = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', s); fs.renameSync(f + '.tmp', f); };
  return {
    root, dir: P,
    // window.<global>.psu from data/<file>
    readData(file, global) {
      const f = path.join(P('data'), file); if (!fs.existsSync(f)) return null;
      const box = { window: {} }; vm.runInNewContext(fs.readFileSync(f, 'utf8'), box);
      return (box.window[global] || {}).psu || null;
    },
    writeData(file, global, obj, comment) {
      atomic(path.join(P('data'), file), `/* ${comment} */\nwindow.${global}=window.${global}||{};\nwindow.${global}.psu=${JSON.stringify(obj)};\n`);
    },
    state(name, dflt = {}) { return json(path.join(P('state'), name + '.json'), dflt); },
    saveState(name, obj) { atomic(path.join(P('state'), name + '.json'), JSON.stringify(obj, null, 1)); },
    // one file per run: pipeline/logs/2026-12-09T10-00-00Z-sections.json
    logRun(job, entry) {
      const f = path.join(P('logs'), `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}Z-${job}.json`);
      atomic(f, JSON.stringify(entry, null, 1)); return f;
    },
    // "last updated" times the app shows: data/psu-updated.js → window.CAMPUSPATH_UPDATED.psu
    markUpdated(key, iso = new Date().toISOString()) {
      const cur = this.readData('psu-updated.js', 'CAMPUSPATH_UPDATED') || {};
      cur[key] = iso;
      this.writeData('psu-updated.js', 'CAMPUSPATH_UPDATED', cur, 'When CampusPath last refreshed each kind of PSU data (written by pipeline/run.js). Times are UTC.');
    },
  };
};
