// Builds data/psu-2026-27-catalog.js from text extracted from the PSU 2026–27 Bulletin PDF.
// Usage: node tools/build-catalog.js <bulletin.txt> data/psu-2026-27-catalog.js
//   (bulletin.txt comes from tools/extract-pdf.js)
// Output: window.CAMPUSPATH_CATALOGS.psu = { year, courses: { "BA 211Z": [title, minCr, maxCr, desc, preText, preRules, notes] } }
//   preRules: array of clauses (ALL must hold); each clause = { any:[codes], conc:bool } (ANY one code satisfies; conc = may be taken concurrently)
// As a module: require('./build-catalog').buildCatalog(lines, { fromPdf: false }) → { courses, kept, headers, subjects }
//   (the nightly pipeline builds its lines from the Bulletin website's course pages: "Actg 335 - Title (4)" then one body line)
const fs = require('fs');
function buildCatalog(L, { fromPdf = true } = {}) {

const HEAD = /^([A-Z][A-Za-z]{0,4}) (\d{3}[A-Z]{0,3}) - (.+?) \((\d+(?:\.\d+)?)?(?:\s?-\s?(\d+(?:\.\d+)?))?\)$/;
const SOFT = /placement|score|standing|consent|instructor|approval|permission|equivalent|admission|declared|major/i;
const SKIP = /^=== page \d+ ===$|^COURSES\|\s*\d+$|^\d+\s*\|\s*COURSES$/;
const start = !fromPdf ? 0 : L.findIndex(l => /^[A-Z][A-Za-z]{0,4} \d{3}[A-Z]{0,3} - .*\(\d/.test(l) && /^Actg|^[A-Z]/.test(l) && L.indexOf(l) > 40000);

const raw = [];
let cur = null;
for (let i = start; i < L.length; i++) {
  let l = L[i].trim().replace(/\s*\d+\s*\|\s*PORTLAND STATE UNIVERSITY \d{4}-\d{4} BULLETIN\s*/i, ' ').replace(/\s*PORTLAND STATE UNIVERSITY \d{4}-\d{4} BULLETIN\s*\|\s*\d+\s*/i, ' ').trim();
  if (!l || SKIP.test(l)) continue;
  let m = HEAD.exec(l);
  if (!m && /^[A-Z][A-Za-z]{0,4} \d{3}[A-Z]{0,3} - /.test(l) && L[i + 1] && /\(\d[^)]*\)$/.test(L[i + 1].trim())) {
    m = HEAD.exec(l + ' ' + L[i + 1].trim()); if (m) i++;           // title wrapped onto the next line
  }
  if (m) { cur = { subj: m[1].toUpperCase(), num: m[2], title: m[3].trim(), min: m[4] ? +m[4] : 0, max: +(m[5] || m[4] || 0), body: [] }; raw.push(cur); continue; }
  if (cur) cur.body.push(l);
}

const SUBJECTS = new Set(raw.map(c => c.subj));
const CODE = /\b([A-Z][A-Za-z]{0,4})\s?(\d{3}[A-Z]{0,3})\b/g;

// Prerequisite text → clauses that must ALL hold; inside a clause ANY one code is enough ("conc": may be taken the same term; "soft": a non-course route exists).
//   "A, B and C" = all · "A or B" = any · "A, B, or C" (comma before "or") = any · "A, or B" = any · "A or (B and C)" = (A or B) and (A or C)
// Bare numbers inherit the last subject seen ("BA 300, 301, 302").
let lastSubj = null;
function codesIn(part) {
  const out = [], re = /\b(?:([A-Z][A-Za-z]{0,4})\s)?(\d{3}[A-Z]{0,3})\b(?!\s*-\s*level)/g; let m;
  while ((m = re.exec(part))) {
    let s = m[1] ? m[1].toUpperCase() : lastSubj;
    if (m[1] && !SUBJECTS.has(s)) s = null;
    if (!s) continue;
    lastSubj = s; out.push(`${s} ${m[2]}`);
  }
  return [...new Set(out)];
}
// split outside parentheses; keeps the separator that came before each piece
function pieces(text, re) {
  const out = []; let depth = 0, buf = '', sep = '';
  for (let i = 0; i < text.length;) {
    const ch = text[i]; if (ch === '(') depth++; if (ch === ')') depth = Math.max(0, depth - 1);
    const m = depth === 0 && (i === 0 || !/\w/.test(text[i - 1]) || /[;,]/.test(ch)) && re.exec(text.slice(i));
    if (m && m.index === 0) { out.push({ sep, text: buf.trim() }); sep = m[0].trim().toLowerCase(); buf = ''; i += m[0].length; } else { buf += ch; i++; }
  }
  out.push({ sep, text: buf.trim() }); return out.filter(p => p.text);
}
const both = (a, b) => [...a, ...b];                                                                  // A and B
const either = (a, b) => a.flatMap(x => b.map(y => ({ any: [...new Set([...x.any, ...y.any])], conc: x.conc || y.conc, soft: x.soft || y.soft })));   // A or B
function alternative(text) {                                                                          // one side of an "or": codes and/or a ( … ) group
  const groups = []; let rest = text;
  rest = rest.replace(/\(([^()]*)\)/g, (all, g) => { if (/\d{3}/.test(g)) groups.push(g.trim()); return ' '; });
  let cl = codesIn(rest).length ? [{ any: codesIn(rest), conc: /concurrent/i.test(text), soft: false }] : [];
  for (const g of groups) { const inner = parseExpr(g.replace(/^or\b(?:\s+equivalently:?)?/i, '')); if (!inner.length) continue; cl = !cl.length ? inner : /^or\b/i.test(g) || codesIn(g).length === 1 ? either(cl, inner) : both(cl, inner); }   // "Ph 223 (Ph 213)" = either
  return cl;
}
function parseExpr(text) {
  const ps = pieces(text.replace(/\band\/or\b/gi, ' or '), /^(?:;|,\s*and\b|,|\band\b)/i).map(p => ({ ...p, or: /^or\b/i.test(p.text), has: /\b\d{3}/.test(p.text), single: codesIn(p.text).length === 1 && !/\bor\b/i.test(p.text.replace(/^or\b/i, '')) && !/[()]/.test(p.text) }));
  // join "A, B, or C" into one any-of list, and ", or B" onto what comes before it
  const joined = [];
  for (const p of ps) {
    if (p.or && p.has && joined.length && p.sep !== ';') {
      let k = joined.length - 1;
      if (p.sep === ',' && p.single) while (k > 0 && joined[k].sep === ',' && joined[k].single && joined[k - 1].single) k--;
      const list = joined.splice(k).map(x => x.text); joined.push({ sep: ps.length ? (joined.length ? ',' : '') : '', text: list.concat(p.text.replace(/^or\b\s*/i, '')).join(' or '), single: false, has: true, or: false });
    } else if (p.or && !p.has && SOFT.test(p.text) && joined.length) joined[joined.length - 1].soft = true;  // ", or a satisfactory placement score"
    else joined.push({ ...p });
  }
  let out = [];
  for (const p of joined) {
    const alts = pieces(p.text.replace(/^or\b\s*/i, ''), /^or\b/i);
    let cl = null, soft = !!p.soft;
    for (const a of alts) { const c = alternative(a.text); if (!c.length) { if (SOFT.test(a.text)) soft = true; continue; } cl = cl ? either(cl, c) : c; }
    if (!cl) continue;
    // soft = the clause also allows a non-course route ("or a placement score", "or instructor consent")
    const conc = /concurrent/i.test(p.text), sf = soft || (/\bor\b/i.test(p.text) && SOFT.test(p.text));
    out = both(out, cl.map(c => ({ any: c.any, conc: c.conc || conc, soft: c.soft || sf })));
  }
  return out;
}
function parsePre(text, self) {
  lastSubj = null; text = text.replace(/,?\s*in place of [A-Z][A-Za-z]{0,4} \d{3}[A-Z]{0,3}/g, '');
  if (self) text = text.replace(new RegExp('\\s*(?:with|in)\\s+' + self.replace(' ', '\\s') + '(?:/\\d{3})?', 'gi'), ' ');   // "may be taken concurrently with EAS 211" inside EAS 211
  // "CmpE students: …. EE students: …" — either list will do (the catalog can't know which the student is)
  const forWho = text.split(/(?:^|\.\s*)[A-Z][A-Za-z]* students?:/).map(x => x.trim()).filter(Boolean);
  if (forWho.length > 1) return forWho.map(x => { lastSubj = null; return parseExpr(x); }).filter(x => x.length).reduce((a, b) => either(a, b)).filter((r, i, all) => !all.some((q, j) => j !== i && q.any.every(c => r.any.includes(c)) && (q.any.length < r.any.length || j < i)));
  // "Ch 221Z and Ch 227Z, or concurrent enrollment in Ch 221Z and Ch 227Z": the same courses, which may be taken together
  let concAll = null; const m = /,?\s*\bor\s+(?:be\s+)?concurrent(?:ly)?\s+(?:enroll\w*|registr\w*)(?:\s+(?:in|with))?\s+(.*)$/i.exec(text);
  if (m) { const head = codesIn(text.slice(0, m.index)), tail = codesIn(m[1].split(/[;]/)[0]); lastSubj = null; if (tail.length && tail.every(c => head.includes(c))) { concAll = new Set(tail); text = text.slice(0, m.index); } }
  const rules = parseExpr(text).filter(r => !r.any.includes(self)), seen = new Set();                 // "may be taken concurrently with EAS 211" inside EAS 211
  return rules.map(r => concAll && r.any.some(c => concAll.has(c)) ? { ...r, conc: true } : r).filter(r => { const k = r.any.slice().sort().join(); if (seen.has(k)) return false; seen.add(k); return true; });
}

const courses = {};
let kept = 0;
for (const c of raw) {
  const n = parseInt(c.num, 10);
  if (n >= 500) continue;                                           // undergraduate only
  const code = `${c.subj} ${c.num}`;
  let body = c.body.join(' ').replace(/\s+/g, ' ').replace(/\s*\(?https?:\/\/[^\s)]+\)?/g, '').trim();
  let preText = '', notes = [], prep = [];
  const em = /Expected preparation:\s*(.+?)(?:\.\s+(?=[A-Z][a-z])|\.$|$)/.exec(body);
  if (em) { prep = [...em[1].matchAll(/\b([A-Z][A-Za-z]{0,4})\s(\d{3}[A-Z]{0,3})\b/g)].map(x => `${x[1].toUpperCase()} ${x[2]}`).filter(x => SUBJECTS.has(x.split(' ')[0])); body = body.replace(em[0], ' ').trim(); }
  const pm = /Prerequisites?:\s*(.+?)(?:\.\s+(?=[A-Z][a-z])|\.$|$)/.exec(body);
  if (pm) { preText = pm[1].trim(); body = body.replace(pm[0], ' ').trim(); }
  const cm = /Corequisites?:\s*(.+?)(?:\.\s+(?=[A-Z][a-z])|\.$|$)/.exec(body);
  if (cm) { notes.push('Corequisite: ' + cm[1].trim()); body = body.replace(cm[0], ' ').trim(); }
  if (/Also offered for graduate-level credit/i.test(body)) body = body.replace(/Also offered for graduate-level credit[^.]*\./i, '').trim();
  const rules = preText ? parsePre(preText, code) : [];
  const nm = preText && preText.match(/[^,;]*(standing|admission|approval|consent|instructor|placement|score|major|declared|permission)[^,;]*/i);
  if (nm) notes.push('Check: ' + nm[0].replace(/^\s*(or|and)\s+/i, '').trim());
  const desc = body.length > 420 ? body.slice(0, 417).replace(/\s\S*$/, '') + '…' : body;
  if (courses[code] && courses[code][3].length >= desc.length) continue;   // keep the fullest duplicate
  // class standing named in the Bulletin text ("Prerequisite: junior standing") → 1 so, 2 jr, 3 sr
  const sm = /\b(sophomore|junior|senior|upper[- ]division)\s+standing/i.exec(c.body.join(' '));
  const standing = sm ? { sophomore: 1, junior: 2, 'upper-division': 2, 'upper division': 2, senior: 3 }[sm[1].toLowerCase()] : 0;
  // rule flags: 1 = may be concurrent, 2 = soft (non-course route exists), 3 = both
  courses[code] = [c.title, c.min, c.max, desc, preText, rules.map(r => { const f = (r.conc ? 1 : 0) + (r.soft ? 2 : 0); return f ? [r.any, f] : [r.any]; }), notes, prep, standing];
  kept++;
}
return { courses, kept, headers: raw.length, subjects: SUBJECTS.size };
}
function writeCatalog(out, courses, year = '2026–27', source = `PSU ${year} Bulletin`) {
  const js = `/* PSU ${year} Bulletin course catalog for CampusPath — generated by tools/build-catalog.js. Do not edit by hand. */\n` +
  `window.CAMPUSPATH_CATALOGS=window.CAMPUSPATH_CATALOGS||{};\nwindow.CAMPUSPATH_CATALOGS.psu=${JSON.stringify({ year, source, courses })};\n`;
  fs.mkdirSync(require('path').dirname(out), { recursive: true });
  fs.writeFileSync(out, js);
  return js.length;
}
module.exports = { buildCatalog, writeCatalog };
if (require.main === module) {
  const [, , inp, out] = process.argv;
  const r = buildCatalog(fs.readFileSync(inp, 'utf8').split('\n'));
  const bytes = writeCatalog(out, r.courses);
  console.log('headers', r.headers, 'undergrad courses', Object.keys(r.courses).length, 'subjects', r.subjects, 'bytes', bytes);
}
