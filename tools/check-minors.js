// Checks data/psu-minors.js: every course code exists in the catalog, credits add up to PSU's total, and (with a folder from
// tools/fetch-minors.js) that each Bulletin page is unchanged since it was read.   Usage: node tools/check-minors.js [folder]
'use strict';
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..');
global.window = {}; for (const f of ['psu-2026-27-catalog.js', 'psu-minors.js']) require(path.join(R, 'data', f));
const cat = window.CAMPUSPATH_CATALOGS.psu.courses, D = window.CAMPUSPATH_MINORS.psu;
const pages = process.argv[2] ? Object.fromEntries(JSON.parse(fs.readFileSync(path.join(process.argv[2], 'index.json'))).map(p => [p.url, p.sha])) : null;
let bad = 0; const say = (m, t) => { bad++; console.log(`  ${m[0]}: ${t}`); };
function parse(t) { const out = []; let s = null; for (const x of t.split(/[\s,]+/).filter(Boolean)) { if (x === 'not' || x === 'TO') { out.push(x); continue; } if (/^[A-Z]{1,5}$/.test(x)) { s = x; continue; } out.push(`${s} ${x}`); } return out; }
for (const m of D.list) {
  const [name, page, sha, total, groups, rules] = m; let sum = 0;
  for (const [label, spec] of groups) {
    const g = /^(all|pick|cr|adv)\s*(\d+)?:?\s*(.*)$/.exec(spec); if (!g) { say(m, 'bad spec ' + spec); continue; }
    const codes = parse(g[3]), known = codes.filter(c => !/^(not|TO)$/.test(c) && !/\*/.test(c));
    for (const c of known) if (!cat[c]) say(m, `${c} isn’t in the catalog (${label})`);
    const cr = parse(g[3].split(/\bnot\b/)[0]).filter(c => !/^TO$/.test(c) && !/\*/.test(c)).filter(c => cat[c]).map(c => cat[c][1] || 4).sort((a, b) => a - b);
    sum += g[1] === 'all' ? cr.reduce((a, b) => a + b, 0) : g[1] === 'pick' ? +g[2] * (cr.length ? cr[Math.floor(cr.length / 2)] : 4) : +g[2];
  }
  if (groups.length && Math.abs(sum - total) > 2) say(m, `groups add up to about ${sum}, PSU says ${total}`);
  if (pages) { const s = pages[D.base + page]; if (!s) say(m, 'page not found'); else if (s !== sha) say(m, `page changed (${sha} → ${s})`); }
}
console.log(`${D.list.length} minors, ${D.list.filter(m => !m[5].link).length} plannable, ${bad} thing(s) to check`);
