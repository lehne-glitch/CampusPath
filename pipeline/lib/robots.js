// robots.txt: parse once per host per run, then answer "may we fetch this path?"
// Supports User-agent groups, Allow / Disallow, '*' wildcards and '$' anchors; the longest matching rule wins (Allow wins a tie).
'use strict';
function parseRobots(txt, agent = 'campuspath') {
  const groups = []; let cur = null, lastWasUA = false;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!lastWasUA) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasUA = true; continue; }
    lastWasUA = false; if (!cur) continue;
    if (k === 'allow' || k === 'disallow') cur.rules.push({ allow: k === 'allow', path: v });
    if (k === 'crawl-delay' && +v > 0) cur.crawlDelay = +v;
  }
  const a = agent.toLowerCase();
  const mine = groups.filter(g => g.agents.some(x => x !== '*' && a.includes(x)));
  const use = mine.length ? mine : groups.filter(g => g.agents.includes('*'));
  return { rules: use.flatMap(g => g.rules), crawlDelay: Math.max(0, ...use.map(g => g.crawlDelay || 0)) };
}
function ruleMatches(rulePath, path) {
  if (!rulePath) return false;                                  // "Disallow:" with nothing = allow all
  const anchored = rulePath.endsWith('$'), p = anchored ? rulePath.slice(0, -1) : rulePath;
  const re = new RegExp('^' + p.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : ''));
  return re.test(path);
}
function allowed(parsed, path) {
  let best = null;
  for (const r of parsed.rules) if (ruleMatches(r.path, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  return !best || best.allow;
}
module.exports = { parseRobots, allowed };
