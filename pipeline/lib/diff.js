// What changed between the cached data and a fresh pull, in a form that's short enough to log every night.
'use strict';
const KEYS = ['type', 'meth', 'm', 'days', 'b', 'e', 'sd', 'ed', 'link', 'cr'];
const secSig = x => KEYS.map(k => x[k] ?? '').join('|') + '|' + (x.f || []).join(',');

// one term's courses: { code: { x: [sections] } }
function diffCourses(oldC = {}, newC = {}) {
  const out = { coursesAdded: [], coursesRemoved: [], sectionsAdded: [], sectionsRemoved: [], sectionsChanged: [] };
  for (const code of Object.keys(newC)) if (!oldC[code]) out.coursesAdded.push(code);
  for (const code of Object.keys(oldC)) if (!newC[code]) out.coursesRemoved.push(code);
  for (const code of Object.keys(newC)) {
    const a = new Map(((oldC[code] || {}).x || []).map(x => [String(x.crn), x])), b = new Map((newC[code].x || []).map(x => [String(x.crn), x]));
    if (!oldC[code] || !(oldC[code].x)) continue;                 // a course new to the data, or old data without sections: counted above
    for (const [crn, x] of b) {
      const o = a.get(crn);
      if (!o) out.sectionsAdded.push(`${code} ${crn}`);
      else if (secSig(o) !== secSig(x)) out.sectionsChanged.push({ section: `${code} ${crn}`, fields: KEYS.filter(k => (o[k] ?? '') !== (x[k] ?? '')).concat((o.f || []).join() !== (x.f || []).join() ? ['f'] : []) });
    }
    for (const crn of a.keys()) if (!b.has(crn)) out.sectionsRemoved.push(`${code} ${crn}`);
  }
  out.total = out.coursesAdded.length + out.coursesRemoved.length + out.sectionsAdded.length + out.sectionsRemoved.length + out.sectionsChanged.length;
  return out;
}
// flat { key: value } maps (projections, page fingerprints)
function diffMap(oldM = {}, newM = {}) {
  const added = Object.keys(newM).filter(k => !(k in oldM)), removed = Object.keys(oldM).filter(k => !(k in newM));
  const changed = Object.keys(newM).filter(k => k in oldM && JSON.stringify(oldM[k]) !== JSON.stringify(newM[k]));
  return { added, removed, changed, total: added.length + removed.length + changed.length };
}
const short = (d, n = 40) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) && v.length > n ? [...v.slice(0, n), `… ${v.length - n} more`] : v]));
module.exports = { diffCourses, diffMap, short };
