/* =====================================================================
   PSU DEGREE MAPS — match the student's program to PSU's official four-year
   degree map (data/psu-degree-maps.js) and find which term PSU suggests for
   each class the DARS still requires. The DARS decides WHAT is required; the
   PSU map only suggests WHEN. No match → no suggestion (never a guess).
   ===================================================================== */
'use strict';
const DEG_WORDS = { 'B.A.': 'bachelor of arts', 'B.S.': 'bachelor of science', 'B.F.A.': 'bachelor of fine arts', 'B.M.': 'bachelor of music' };
const dmNorm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(major|option|the|in)\b/g, ' ').replace(/\s+/g, ' ').trim();

// { map, how, candidates }: map is set only for an exact program + degree match, or the student's own choice (M.dm)
function degreeMapFor(P) {
  const D = campus().degreeMaps && campus().degreeMaps(); if (!D) return { map: null, candidates: [] };
  const deg = DEG_WORDS[P.degree], same = D.maps.filter(m => m.degree && m.degree.toLowerCase() === deg);
  const major = dmNorm(P.major), option = dmNorm(P.option), title = dmNorm(P.programTitle);
  const split = m => { const [a, b] = m.program.split(/:\s*/); return { a: dmNorm(a), b: dmNorm(b), all: dmNorm(m.program) }; };
  const cands = same.filter(m => { const s = split(m); return s.a === major || s.all === title || s.b && (s.b === option || s.b === title) || s.all === option; });
  if (M.dm === 'none') return { map: null, how: 'off', candidates: cands };
  if (M.dm) { const m = D.maps.find(x => x.title === M.dm); if (m) return { map: m, how: 'chosen', candidates: cands }; }
  const exact = same.filter(m => { const s = split(m); return option ? (s.a === major && s.b === option) || s.all === option : s.all === major || s.all === title || (s.a === major && s.b === title); });
  if (exact.length === 1) return { map: exact[0], how: 'exact', candidates: cands };
  // the option has no map of its own, but the major has exactly one
  const only = same.filter(m => split(m).all === major);
  if (option && !exact.length && only.length === 1) return { map: only[0], how: 'major', candidates: cands };
  return { map: null, how: exact.length > 1 ? 'several' : 'none', candidates: cands };
}

// "STAT 241 or 243Z" → [STAT 241, STAT 243Z] · "ECE 101/101L" → [ECE 101, ECE 101L]
function dmCodes(text) {
  const out = []; let subj = null;
  for (const m of text.matchAll(/\b([A-Z]{1,5})?\s?(\d{3}[A-Z]{0,2})\b/g)) { if (m[1]) subj = m[1]; if (subj) out.push(`${subj} ${m[2]}`); }
  return out;
}
function dmKind(t) {
  if (/(first|freshman)[ -]year inquiry|freshman inquiry/i.test(t)) return 'fyi';
  if (/sophomore inquiry/i.test(t)) return 'sinq';
  if (/upper[ -]division cluster|^cluster/i.test(t)) return 'cluster';
  if (/capstone|honors thesis/i.test(t)) return 'cap';
  if (/second language|language \d{3}/i.test(t)) return 'lang';
  if (/race (and|&) ethnic|RESR/i.test(t)) return 'resr';
  if (/fine (&|and) performing/i.test(t)) return 'fpa';
  if (/arts (&|and) letters\s*\/\s*social/i.test(t)) return 'alssc';
  if (/science\s*\/\s*social/i.test(t)) return 'sssc';
  if (/^(BA|BS)\b.*science\s*\/\s*math|^(BA|BS)\b.*math\s*\/\s*science|^BA Science$/i.test(t)) return 'scimath';
  if (/^BS.*science with lab/i.test(t)) return 'lab';
  if (/^BS science/i.test(t)) return 'science';
  if (/^BS.*math/i.test(t)) return 'math';
  if (/writing/i.test(t) && !/elective/i.test(t)) return 'writing';
  if (/general/i.test(t)) return 'free';
  if (/elective|approved|concentration|course/i.test(t)) return 'majorel';
  return 'other';
}
const AREA_KIND = [[/Race & Ethnic/, ['resr']], [/Fine & Performing/, ['fpa']], [/Arts & Letters \/ Social/, ['alssc']], [/Arts & Letters/, ['alssc', 'sssc']], [/Science \/ Social/, ['sssc']], [/Science distribution/, ['scimath', 'science', 'sssc']], [/Year of science/, ['lab', 'science']], [/Lab science/, ['lab']], [/Math \/ Stat/, ['math']], [/writing/i, ['writing']]];

// Give each still-required item the term PSU's map suggests, lined up so the map's last term is the student's target term.
function assignPrefs(items, map, terms, target) {
  items.forEach(i => { i.pref = null; i.prefKey = null; });
  if (!map) return;
  const lastY = Math.max(...map.terms.map(t => t.y)), y1 = ayEnd(target) - lastY;                      // calendar year of the map's first Fall
  const cells = map.terms.flatMap(t => t.items.map(([text]) => ({ text, codes: dmCodes(text), kind: dmKind(text), term: { season: t.s, year: t.s === 'Fall' ? y1 + t.y - 1 : y1 + t.y } })))
    .sort((a, b) => tkey(a.term) - tkey(b.term));
  cells.forEach(c => { if (c.codes.length && c.kind !== 'lang') c.kind = 'code'; });
  const bare = c => c.replace(/Z$/, '');
  const setPref = (it, cell) => { cell.used = true; it.prefKey = tKey(cell.term); const k = terms.findIndex(t => tkey(t) >= tkey(cell.term)); it.pref = k < 0 ? terms.length - 1 : k; };
  for (const it of items) {                                                                             // classes PSU's map names
    if (!it.code || it.reg) continue;
    const cell = cells.find(c => !c.used && c.codes.some(x => bare(x) === bare(it.code))); if (cell) setPref(it, cell);
  }
  // sequences and areas: a student with 1 of 2 left takes the LAST matching slot (the earlier ones are behind them)
  const fill = (list, kinds) => { const open = cells.filter(c => !c.used && kinds.includes(c.kind)); const use = open.slice(Math.max(0, open.length - list.length)); list.forEach((it, i) => { const cell = use[i + Math.max(0, use.length - list.length)] || use[Math.min(i, use.length - 1)]; if (cell) setPref(it, cell); }); };
  const left = f => items.filter(i => i.pref == null && !i.reg && !i.fixed && f(i));
  const STAGE = { fyi: 'fyi', sinq: 'sinq', cluster: 'cluster', cap: 'cap', methods: 'sinq', junior: 'cluster', senior: 'cap' };
  for (const k of Object.keys(STAGE)) fill(left(i => i.stage && i.stage.key === k), [STAGE[k]]);
  fill(left(i => i.kind === 'lang'), ['lang']);
  for (const [re, kinds] of AREA_KIND) fill(left(i => i.area && i.kind === 'gened' && re.test(i.label)), kinds);
  fill(left(i => i.kind === 'majorel'), ['majorel']);
}
