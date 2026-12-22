/* =====================================================================
   GRADUATION MAP (step 4) — a term-by-term draft through graduation
   Skeleton: what the DARS still requires (major/option core, University Studies or
   Honors, second language when the degree needs it, gen-ed areas), placed in
   prerequisite order. Chains get "slack": how far a course can slip before it
   delays graduation. Flesh: open credits each term for electives / a minor.
   Uses the same helpers as the next-term planner (app.js): course(), offering(),
   requirements(), languagePlan(), minStanding(), have(), etc.
   ===================================================================== */
'use strict';
const M_BLANK = () => ({ target: null, perTerm: null, summer: false, moves: {}, added: [], picks: {}, termCr: {}, start: null, dm: null, minorLate: false, holders: [],
  path: 'standard', pathState: {}, overload: false, partTime: false });                                            // paths.js: the chosen path, the others' edits, PSU-limit switches
const M = M_BLANK();                                                                          // the student's choices (termCr: credits edited for one term; holders: placeholders, choices.js)
let MAP = null;                                                                               // last computed map

const tKey = t => `${t.season} ${t.year}`;
const fromKey = k => { const [season, year] = k.split(' '); return { season, year: +year }; };
function nextAny(t) { return t.season === 'Fall' ? { season: 'Winter', year: t.year + 1 } : t.season === 'Winter' ? { season: 'Spring', year: t.year } : t.season === 'Spring' ? { season: 'Summer', year: t.year } : { season: 'Fall', year: t.year }; }
const ayOf = t => t.season === 'Fall' ? `${t.year}–${String(t.year + 1).slice(2)}` : `${t.year - 1}–${String(t.year).slice(2)}`;
const ayEnd = t => t.season === 'Fall' ? t.year + 1 : t.year;
function mapStoreKey() { const P = S.profile; return 'cp-map-' + (P.sample ? 'sample-' : '') + (P.programCode || P.major || 'plan'); }
function loadMapPrefs() {
  Object.assign(M, M_BLANK()); offMemo.clear();
  try { const v = JSON.parse(localStorage.getItem(mapStoreKey()) || 'null'); if (v) Object.assign(M, v); } catch (e) { /* no saved map */ }
}
function saveMapPrefs(quiet) { try { localStorage.setItem(mapStoreKey(), JSON.stringify(M)); if (!quiet) toast('Graduation map saved in this browser'); } catch (e) { if (!quiet) toast('Couldn’t save in this browser — use Copy for my advisor'); } }
/* The 4-year finish: Spring, four academic years after the student started. PSU's "catalog year" is typically the year a student
   began, so it's the starting point, and the student can correct it on the map. Unknown → no 4-year check (never a guess). */
// PSU classes on the DARS from a term before the catalog year: the student may have started then (or took them in high school,
// e.g. dual credit). The DARS doesn't say which, so it's offered as a choice, never picked for the student.
function firstPsuTerm() {
  const P = S.profile, c = /^(Fall|Winter|Spring|Summer) (20\d\d)$/.exec((P && P.catalog) || ''); if (!P || !c) return null;
  const first = [...(P.completed || []), ...(P.inProgress || [])].filter(r => r.src === 'psu' && r.term).sort((a, b) => tkey(a.term) - tkey(b.term))[0];
  return first && tkey(first.term) < tkey({ season: c[1], year: +c[2] }) ? tKey(first.term) : null;
}
function startTerm() {
  if (M.start) return fromKey(M.start);
  const m = /^(Fall|Winter|Spring|Summer) (20\d\d)$/.exec(S.profile.catalog || ''); return m ? { season: m[1], year: +m[2] } : null;
}
function fourYearTerm() { const s = startTerm(); return s ? { season: 'Spring', year: (s.season === 'Summer' ? s.year + 1 : ayEnd(s)) + 3 } : null; }
function defaultTarget() {
  const P = S.profile, byStanding = { season: 'Spring', year: ayEnd(P.nextTerm) + Math.max(0, 3 - (P.year || 0)) }, four = fourYearTerm();
  if (!four || tkey(four) < tkey(P.nextTerm)) return byStanding;
  return M.start || (P.year || 0) < 2 ? four : tkey(byStanding) < tkey(four) ? byStanding : four;       // juniors and seniors finish sooner
}

/* ---------- when a course runs, beyond the posted schedule ---------- */
function projTokens(code) {
  const O = campus().offerings && campus().offerings(); if (!O) return null;
  const vs = [code, code.replace(/Z$/, ''), /\d$/.test(code) ? code + 'Z' : code];
  for (const v of vs) if (O.projections[v] != null) return O.projections[v];
  const lettered = Object.keys(O.projections).filter(k => vs.some(v => k.length === v.length + 1 && k.startsWith(v) && /[A-Y]$/.test(k)));
  return lettered.length ? lettered.map(k => O.projections[k]).join(',') : null;
}
const SEASON_TOK = { Fall: 'FA', Winter: 'WI', Spring: 'SP', Summer: 'SU' };
const offMemo = new Map();
function offeredIn(code, term) {
  if (!code) return true;
  const key = code + '|' + tKey(term) + '|' + tKey(S.profile.nextTerm); if (!offMemo.has(key)) offMemo.set(key, offeredRaw(code, term));
  return offMemo.get(key);
}
function offeredRaw(code, term) {
  const P = S.profile;
  if (tKey(term) === tKey(P.nextTerm)) { const o = offering(code); if (o.st !== 'unknown') return o.st !== 'not'; }
  const toks = projTokens(code);
  if (!toks) return term.season !== 'Summer';                                        // no data: assume regular terms only
  const tok = SEASON_TOK[term.season] + String(term.year).slice(2);
  const m = new RegExp(tok + ':(\\w)').exec(toks);
  // the projection window ends at its last TERM (Summer 2028, say), so Fall 2028 is beyond it even though it's the same year
  const order = x => +x.slice(2, 4) * 10 + ['WI', 'SP', 'SU', 'FA'].indexOf(x.slice(0, 2)), all = toks.split(',').filter(Boolean).map(order);
  if (order(tok) <= Math.max(...all)) return !!m && m[1] !== 'x';                       // inside the projection window
  return new RegExp(SEASON_TOK[term.season] + '\\d\\d:[ot]').test(toks);               // beyond it: same season pattern
}
function seasonsLabel(code) {
  const toks = projTokens(code); if (!toks) return '';
  const s = ['Fall', 'Winter', 'Spring', 'Summer'].filter(x => new RegExp(SEASON_TOK[x] + '\\d\\d:[ot]').test(toks));
  return s.length && s.length < 3 ? `${s.join(' & ')} only` : '';
}

/* ---------- skeleton: everything the DARS still requires ---------- */
let skipped = [], coveredBy = [], overlap = [];                                                             // requirements left out because an amount is unknown
function medianCr(codes) { const v = codes.map(course).filter(c => c && c.min > 0).map(c => c.min).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 4; }
function skeleton() {
  const P = S.profile, C = campus(), H = have(), items = [], R = requirements();
  const A = (P.answers && P.answers.unst) || {}; overlap = [];
  skipped = R.unknownGroups.map(g => `${g.label} (how many courses are left wasn’t in your report)`);
  const add = o => { const it = { deps: [], conc: [], minStand: 0, cr: 4, ...o }; items.push(it); return it; };
  // 0. classes already registered for hold their term
  for (const r of regKept(P)) { const c = courseOfRow(r); add({ id: `reg:${r.code || r.subj + r.num}`, code: c.fromDars ? null : c.code, label: `${r.asCode || r.code || r.subj} — ${c.t}`, sub: r.asCode ? `You’re registered for this class · PSU counts it as ${r.code}` : 'You’re registered for this class', schedCode: r.asCode || null, cr: r.cr, kind: 'reg', reg: true, fixed: tKey(r.term), rcode: r.code }); }
  // 1. major / option / minor courses
  for (const g of R.groups) {
    let pick = g.courses.filter(c => course(c));
    // "1 of these 6 courses": CampusPath still suggests one, but it's labeled Suggested and the student can change it (choices.js)
    const pool = pick.slice(), choice = g.need < pool.length ? { label: g.label, need: g.need, pool } : null;
    for (const [a, b] of (g.alts || [])) if (pick.includes(a) && pick.includes(b)) pick = pick.filter(c => c !== b);
    if (g.need < pick.length) pick = pick.map(c => ({ c, ok: !!projTokens(c) && /:[ot]/.test(projTokens(c)) || !projTokens(c), r: course(c).rules.length }))
      .sort((x, y) => (y.ok - x.ok) || x.r - y.r).slice(0, g.need).map(x => x.c);
    for (const code of pick) if (items.some(i => i.code === code)) { if (g.sec.kind === 'minor') overlap.push(code); } else add({ id: code, code, cr: course(code).cr, kind: g.sec.kind === 'option' ? 'option' : g.sec.kind === 'minor' ? 'minor' : 'major', minor: g.sec.kind === 'minor' ? g.sec.minorName || 'minor' : null, group: g.label, others: g.courses.filter(c => c !== code && !pick.includes(c)), choice, suggested: !!choice });
  }
  // 2. University Studies or Honors sequence
  const honors = P.sections.some(s => /UNIVERSITY HONORS/i.test(s.name));
  const blockUnmet = s => s.status ? !/complete/i.test(s.status) : !!(s.needsSG || s.needsCr || s.needsCourses || s.subs.some(b => !b.done && !b.ip));
  const secFor = re => P.sections.filter(s => re.test(s.name.toUpperCase()) && blockUnmet(s));
  const chainIds = (arr, opts) => arr.map((x, i) => add({ ...opts(i), deps: i ? [arr[i - 1]] : (opts(i).deps || []) }));
  let prevStage = [];
  if (honors) {
    for (const st of C.honorsStages) {
      const secs = secFor(st.re); if (!secs.length || claimed('unst:' + st.key)) continue;
      let parts = [];
      if (st.key === 'fyi') parts = st.seq.filter(c => !H.cover.has(c)).map(c => ({ code: c, cr: 5, season: ['Fall', 'Winter', 'Spring'][st.seq.indexOf(c)] }));
      // counts come from the audit, or the student's answer; when neither, the stage is left out (never assumed)
      if (st.key === 'methods') {
        const n = secs.flatMap(s => s.subs).reduce((m, b) => Math.max(m, b.needsCourses || 0), 0) || (typeof A.methods === 'number' ? A.methods : 0);
        if (!n) { skipped.push('Honors methods courses (how many are left wasn’t in your report)'); continue; }
        parts = Array.from({ length: n }, () => ({ cr: medianCr(st.codes) }));
      }
      if (st.key === 'junior') {
        const auditCr = secs.flatMap(s => s.subs).reduce((m, b) => m + (b.needsCr || 0), 0), each = medianCr(['HON 360', 'HON 407']);
        const n = auditCr ? Math.ceil(auditCr / each) : (typeof A.junior === 'number' ? A.junior : 0);
        if (!n) { skipped.push('Honors junior courses (how many are left wasn’t in your report)'); continue; }
        parts = Array.from({ length: n }, (_, i) => ({ cr: each, code: i === 0 ? 'HON 407' : null }));
      }
      if (st.key === 'senior') parts = [{ cr: 2, code: 'HON 403', label: 'Honors thesis prospectus' }, { cr: 4, code: 'HON 403', label: 'Honors thesis' }];
      const ids = parts.map((p, i) => `hon:${st.key}:${i}`);
      parts.forEach((p, i) => add({ id: ids[i], code: p.code || null, cr: p.cr, kind: 'unst', seq: 'unst', season: p.season, label: p.label || (st.key === 'fyi' ? `Honors Global City ${i + 1}` : st.name(i + 1)), sub: st.sub, stage: st, minStand: st.year >= 2 ? st.year : 0, deps: i ? [ids[i - 1]] : prevStage.slice(-1) }));
      prevStage = ids;
    }
  } else if (C.unst) {
    const pool = P.sections.filter(s => s.kind === 'unst' || /INQUIRY|CLUSTER|UNIVERSITY STUDIES|CAPSTONE/i.test(s.name));
    for (const st of C.unst) {
      const secs = pool.filter(s => st.re.test(s.name.toUpperCase()) && blockUnmet(s)); if (!secs.length || claimed('unst:' + st.key)) continue;
      // classes in this block the student is trying the plan without
      const reopened = new Set(secs.flatMap(s => [...(s.taken || []), ...s.subs.flatMap(b => b.taken || [])]).filter(r => r.code && r.st === 'ip' && P.out.has(r.code)).map(r => r.code)).size;
      const ansN = typeof A[st.key] === 'number' ? A[st.key] : null;
      if (st.key === 'fyi') {
        // Freshman Inquiry is a year-long theme: finish the one already started, in its own terms (UNST 124B in Fall → 125 Winter → 126 Spring).
        // The DARS names the courses left; their place in the theme fixes the season. Never pushed into a new Fall.
        const left = fyiRemaining(secs);
        const begun = [...H.cover].filter(st.match).length;
        const codes = left.length ? left : null, n = codes ? codes.length : 3 - begun;
        const ids = Array.from({ length: Math.max(0, n) }, (_, i) => `unst:fyi:${i}`);
        ids.forEach((id, i) => { const code = codes ? codes[i] : null, pos = code ? fyiPos(code) : 3 - n + i + 1;
          add({ id, code, cr: code && course(code) ? course(code).cr : st.cr, kind: 'unst', seq: 'unst', label: `Freshman Inquiry ${pos} of 3`, sub: st.sub, stage: st, fyi: true,
            season: pos ? ['Fall', 'Winter', 'Spring'][pos - 1] : null, minStand: 0, deps: i ? [ids[i - 1]] : [] }); });
        if (ids.length) prevStage = ids;
        continue;
      }
      let n = st.key === 'sinq' ? (secs[0].needsSG ?? ansN)
        : st.key === 'cluster' ? (secs[0].needsCr != null ? Math.ceil(secs[0].needsCr / st.cr) : secs[0].needsSG != null ? 3 * secs[0].needsSG : ansN) : 1;
      if (n == null) { skipped.push(`${st.name(1)} (how many are left wasn’t in your report)`); continue; }
      n += reopened;
      const ids = Array.from({ length: Math.max(0, n) }, (_, i) => `unst:${st.key}:${i}`);
      ids.forEach((id, i) => add({ id, code: null, cr: st.cr, kind: 'unst', seq: 'unst', label: st.name(i + 1), sub: st.sub, stage: st,
        season: null, minStand: st.key === 'cluster' ? 2 : st.key === 'cap' ? 3 : 0, deps: st.key === 'cluster' ? prevStage : prevStage.slice(-1) }));
      if (ids.length) prevStage = ids;
    }
  }
  // 3. second language — only when the degree requires it (BA, some majors); 101/201 Fall, 102/202 Winter, 103/203 Spring
  const L = languagePlan();
  if (L) {
    const seq = []; let lv = L.next ? +L.next.split(' ')[1][0] : 1, p = L.next ? L.pos : 1;
    while (lv * 10 + p <= 23 && (L.limit == null || seq.length < L.limit)) { seq.push({ lv, p }); p++; if (p > 3) { p = 1; lv++; } }
    const ids = seq.map((x, i) => `lang:${i}`);
    seq.forEach((x, i) => { const code = L.subj ? langCode(L.subj, x.lv, x.p) : null;
      add({ id: ids[i], code, cr: code ? course(code).cr : medianCr(campus().languages.map(s => langCode(s, x.lv, x.p)).filter(Boolean)), kind: 'lang', seq: 'lang', label: code ? null : `Second language ${x.lv}0${x.p}`, sub: L.subj ? `${L.subj} sequence` : 'Choose a language — sequences start in Fall',
        season: S.langAnyPath ? null : ['Fall', 'Winter', 'Spring'][x.p - 1], deps: i ? [ids[i - 1]] : [] }); });
  }
  // 4. gen-ed and major elective areas (flexible but required); credits a planned course already covers are subtracted
  const specific = items.filter(i => i.code);
  // University Writing: PSU's DARS says first-year students satisfy it by finishing FRINQ and SINQ. When this student's map
  // already finishes both, a separate writing course isn't added (the DARS text is the source, not an assumption).
  const writingByInquiry = P.sections.some(s => s.kind === 'writing' && /completion of FRINQ and SINQ/i.test(s.desc.join(' ')))
    && (items.some(i => i.fyi) || [...H.cover].some(c => C.unst && C.unst[0].match(c))) && items.some(i => i.stage && i.stage.key === 'sinq');
  coveredBy = [];
  for (const e of R.electives) {
    if (e.name === 'Second language' || /SGRN/.test(e.name) || /UNIVERSITY HONORS/i.test(e.sec.name)) continue;
    if (writingByInquiry && e.sec.kind === 'writing') { coveredBy.push(`${e.name}: your DARS says finishing Freshman and Sophomore Inquiry satisfies University Writing`); continue; }
    if (C.unst && C.unst.some(st => st.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')))) continue;
    let need = electiveNeedCr(e);                                            // from the audit or the student's answer
    if (need == null) { skipped.push(`${e.name} (how much is left wasn’t in your report)`); continue; }
    const chunk = typicalCr(e) || (e.sub.advisor ? 4 : need);                                      // usual credits of the courses on its list
    // a planned course can also count toward a gen-ed area (STAT 243Z → science); major electives are counted separately by the DARS
    const covered = e.program ? 0 : specific.filter(i => e.codes.some(c => isWild(c) ? wildMatch(c, i.code) : c === i.code)).reduce((s, i) => s + i.cr, 0);
    // a placeholder the student marked as filling this area (an internship toward a major elective): pending, but not planned twice
    const held = (M.holders || []).filter(h => h.req === e.id).reduce((s, h) => s + (h.cr || 0), 0);
    need = Math.max(0, need - covered - held); if (!need) continue;
    const upperOnly = e.codes.length && e.codes.every(c => /^\S+ [34]/.test(c));
    // a slot is never smaller than the smallest class that can fill it: 3 credits left of 4-credit classes is still one 4-credit class
    const fill = slotCodes({ area: e, cr: need }).map(c => course(c).cr).filter(n => n > 0), smallest = fill.length ? Math.min(...fill) : 0;
    let i = 0; while (need > 0) { const cr = Math.max(Math.min(chunk, need), smallest); need -= cr;
      add({ id: `area:${e.id}:${i}`, code: null, cr, kind: e.sec.kind === 'minor' ? 'minor' : e.program ? 'majorel' : 'gened', minor: e.sec.kind === 'minor' ? e.sec.minorName || 'minor' : null, upper: upperOnly, label: e.name, sub: e.sub.advisor ? 'Minor — choose with the minor’s advisor' : e.sec.kind === 'minor' ? 'Minor elective — pick any course from the list' : e.program ? 'Major elective — pick any course from the list' : 'Requirement area — pick any course that counts', area: e, minStand: e.program && e.sec.kind !== 'minor' && upperOnly ? 2 : 0 });
      i++; }
  }
  // PSU: a B.A. student who shows language proficiency without credit still needs 3 more Arts & Letters credits
  const lc = langClaim(); if (lc && lc.extraAL) add({ id: 'area:lang-al', code: null, cr: 3, kind: 'gened', label: 'Arts & Letters (3 extra credits)', sub: 'PSU asks for these when a language is met without credit', minStand: 0 });
  // 5. classes the student added to a specific term
  for (const a of M.added) if (course(a.code)) add({ id: `add:${a.code}`, code: a.code, cr: course(a.code).cr, kind: 'added', fixed: a.term });
  // 6. placeholders the student added (internship, study abroad…): hold their term and its credits, no course
  for (const h of M.holders || []) { const e = h.req && R.electives.find(x => x.id === h.req);
    add({ id: h.id, code: null, cr: Math.max(0, +h.cr || 0), kind: 'holder', fixed: h.term, holder: h, label: h.name, sub: holderType(h.type).label, reqName: e ? e.name : null }); }
  // the student's choices: an open "Choose a class" slot gets a course; a Suggested course is kept or swapped for another on its list
  for (const it of items) {
    const p = M.picks[it.id]; if (!p || it.holder || !course(p) || items.some(o => o !== it && o.code === p)) continue;
    if (!it.code) { it.code = p; it.cr = course(p).cr; it.picked = true; }
    else if (it.choice && p === it.code) { it.picked = true; it.suggested = false; }
    else if (it.choice && it.choice.pool.includes(p)) { it.suggestedCode = it.code; it.code = p; it.cr = course(p).cr; it.picked = true; it.suggested = false; }
  }
  // prerequisite links between planned courses
  const byCode = new Map(items.filter(i => i.code).map(i => [i.code, i]));
  for (const it of items) {
    if (!it.code) continue;
    const c = course(it.code); it.minStand = Math.max(it.minStand || 0, minStanding(it.code));
    for (const cl of c.rules) {
      if (cl.any.some(x => H.all.has(x))) continue;
      const dep = cl.any.map(x => byCode.get(x)).find(d => d && (it.minor || !d.minor));          // required classes never wait on an optional minor class
      if (dep && dep !== it) (cl.conc ? it.conc : it.deps).push(dep.id);
      else if (!cl.soft) it.missing = (it.missing || []).concat([cl.any.join(' or ')]);
    }
  }
  // a class and its lab (or other corequisite) share a term, so they aren't prerequisites of each other
  const together = togetherIn([...byCode.keys()]);
  for (const it of items) {
    it.mates = it.code && byCode.get(it.code) === it ? (together.get(it.code) || []).map(c => byCode.get(c).id) : [];
    if (it.mates.length) { it.deps = it.deps.filter(d => !it.mates.includes(d)); it.conc = it.conc.filter(d => !it.mates.includes(d)); }
  }
  return items;
}

/* ---------- place the skeleton term by term ---------- */
// ctx: everything that doesn't change while trying placements (requirements, terms, limits)
function mapCtx() {
  const P = S.profile, perTerm = M.perTerm || (M.path === 'relaxed' ? RELAXED_CR() : 15), target = M.target ? fromKey(M.target) : defaultTarget();
  const items = skeleton(), regSummer = new Set(items.filter(i => (i.reg || i.holder) && /^Summer/.test(i.fixed)).map(i => i.fixed));   // a summer the student is registered in, or put a placeholder in, shows even with summers off
  const terms = []; let t = { ...P.nextTerm };
  while (terms.length < 40) { if (t.season !== 'Summer' || M.summer || regSummer.has(tKey(t))) terms.push(t); t = nextAny(t); if (t.year > Math.max(target.year, P.nextTerm.year) + 5) break; }
  let targetIdx = terms.findIndex(x => tKey(x) === tKey(target)); if (targetIdx < 0) targetIdx = terms.length - 1;
  const dm = degreeMapFor(P); assignPrefs(items, dm.map, terms, target);
  // earned credits from the report or the student's answer; if only a standing was picked, start from that standing's floor
  const base = P.earned != null ? P.earned : LEVEL_CR[P.year] || 0;
  return { P, perTerm, target, items, terms, targetIdx, dm, base, total: P.total || campus().defaults.total, spread: M.path === 'relaxed' || !!M.spreadHard };   // spreadHard: setup's "spread hard classes out"
}
// One placement. lead = how many terms before PSU's suggested term a class may go (0 = never early, 99 = as early as possible);
// margin = extra terms of room kept for prerequisite chains, which start in time to finish by the target even if that's early.
// ov = what-if overrides { moves, termCr, perTerm } used by dragging and the 4-year check.
function placeMap(ctx, opt, ov = {}) {
  const lead = typeof opt === 'number' ? opt : opt.lead, margin = opt.margin || 0;
  const { P, terms, targetIdx, base, total } = ctx, perTerm = ov.perTerm || ctx.perTerm, termCr = ov.termCr || M.termCr, moves = ov.moves || M.moves;
  const items = ctx.items.map(i => ({ ...i, deps: i.deps, conc: i.conc, warn: null })), byId = new Map(items.map(i => [i.id, i]));
  items.forEach(i => { i.optional = !!i.minor && i.mates.every(d => byId.get(d).minor); });               // a minor's class; its lab partner may be required
  // placeholders hold their own term only: never placed by the filler, and they don't decide graduation
  const nReq = items.filter(i => !i.optional && !i.holder).length;
  const cap = terms.map(t => termCr[tKey(t)] != null ? termCr[tKey(t)] : perTerm), maxCap = Math.max(...cap);
  const placed = new Map(), used = terms.map(() => 0), seqUsed = terms.map(() => ({})), hardUsed = terms.map(() => 0);
  const tooHard = (it, k) => ctx.spread && isHardClass(it) && hardUsed[k] >= 2;          // Relaxed path: at most two upper-division major classes a term
  const before = []; let cum = base + (P.ip || 0); cap.forEach((c, k) => { before[k] = cum; cum += c; });
  const standAt = k => levelOf(before[k] == null ? cum : before[k]);
  const hard = (it, k) => {                                                  // why a term can never hold this class ('' = it can)
    const term = terms[k];
    if (k === 0 && it.code && (P.regNow || []).some(r => r.code === it.code && P.out.has(r.code))) return `You’re trying ${tKey(term)} without ${it.code}`;
    if (it.season && term.season !== it.season) return `${itemTitle(it)} runs as a sequence and belongs in ${it.season}`;
    if (it.code && !it.fyi && !it.reg && !offeredIn(it.code, term)) return `${it.code} isn’t offered in ${tKey(term)} according to PSU’s schedule or projections`;   // Freshman Inquiry stays in year 1 even if unlisted (flagged below)
    // next term only (PSU posts sections one term ahead): setup's register-now-only and class-format answers
    if (k === 0 && it.code && !it.reg && !it.fyi && S.nowOnly && offering(it.code).st !== 'sched') return `${it.code} isn’t open for registration in ${tKey(term)} yet`;
    if (k === 0 && it.code && !it.reg && !it.fyi && formatFit(it.code) === 'no') return `${it.code} has no ${tKey(term)} section in the formats you picked`;
    if ((it.minStand || 0) > standAt(k)) return `${itemTitle(it)} needs ${LEVELS[it.minStand].toLowerCase()} standing (${LEVEL_CR[it.minStand]}+ credits), and you’d have about ${Math.round(before[k])} by then`;
    return '';
  };
  const okAt = (it, k, ignoreDeps) => {
    if (hard(it, k)) return false;
    if (!ignoreDeps) {
      if (it.deps.some(d => !placed.has(d) || placed.get(d) >= k)) return false;
      if (it.conc.some(d => !placed.has(d) || placed.get(d) > k)) return false;
    }
    return true;
  };
  // heights: how many courses still depend on this one (critical path first)
  const dependents = new Map(items.map(i => [i.id, []]));
  items.forEach(i => [...i.deps, ...i.conc].forEach(d => dependents.get(d) && dependents.get(d).push(i.id)));
  const hMemo = new Map(); const height = id => { if (hMemo.has(id)) return hMemo.get(id); hMemo.set(id, 0); const h = 1 + Math.max(0, ...dependents.get(id).map(height)); hMemo.set(id, h); return h; };
  const prio = it => ({ unst: 90, lang: 85, major: 50, option: 48, added: 40, majorel: 20, gened: 15 }[it.kind] || 10) + height(it.id) * 12 - (it.minStand || 0);
  // 1) fixed: registered classes, added classes and moved classes
  for (const it of items) {
    const key = moves[it.id] || it.fixed || it.mates.map(d => (byId.get(d).fixed || moves[d])).find(Boolean); if (!key) continue;
    const k = terms.findIndex(x => tKey(x) === key); if (k < 0) continue;
    placed.set(it.id, k); used[k] += it.cr; if (isHardClass(it)) hardUsed[k]++; if (it.seq) seqUsed[k][it.seq] = (seqUsed[k][it.seq] || 0) + 1; it.moved = !it.fixed && !!moves[it.id];
  }
  // a class and its lab are placed as one unit, led by the larger class
  const unit = it => [it, ...it.mates.map(d => byId.get(d)).filter(x => !placed.has(x.id))];
  const leads = it => !it.mates.some(d => { const x = byId.get(d); return !placed.has(d) && (x.cr > it.cr || (x.cr === it.cr && items.indexOf(x) < items.indexOf(it))); });
  // 2) fill term by term
  const unitCr = it => unit(it).reduce((n, x) => n + x.cr, 0);
  const fits = (it, k) => used[k] + unitCr(it) <= cap[k] || (used[k] === 0 && cap[k] > 0 && unitCr(it) > maxCap);
  const dueBy = new Map(items.map(it => [it.id, targetIdx - height(it.id) + 1 - margin]));                 // last safe start for its chain
  for (let k = 0; k < terms.length; k++) {
    let room = -cap[k]; for (let j = k; j <= targetIdx; j++) room += cap[j];                              // credits left after this term
    for (;;) {
      const todo = items.reduce((n, it) => n + (placed.has(it.id) || it.optional || it.holder ? 0 : it.cr), 0), tight = todo > room - 4 * (margin + 1);
      const ready = items.filter(it => !placed.has(it.id) && !it.optional && !it.holder && (it.pref == null || k >= it.pref - lead || k >= dueBy.get(it.id) || tight) && leads(it) && unit(it).every(x => okAt(x, k) && !tooHard(x, k)) && !(it.seq && seqUsed[k][it.seq]) && fits(it, k));
      if (!ready.length) break;
      // due by PSU's map (or its chain has to start) first, then the longest prerequisite chain; a class running late moves up a little
      const score = it => { const due = lead >= 99 || it.pref == null || k >= it.pref || k >= dueBy.get(it.id); return (due ? 1000 : -(it.pref - k) * 20) + prio(it) + (lead < 99 && it.pref != null ? Math.min(3, Math.max(0, k - it.pref)) * 10 : 0); };
      const it = ready.sort((a, b) => score(b) - score(a))[0];
      for (const x of unit(it)) { placed.set(x.id, k); used[k] += x.cr; if (isHardClass(x)) hardUsed[k]++; if (x.seq) seqUsed[k][x.seq] = 1; }
    }
    if (items.filter(i => !i.optional && !i.holder && placed.has(i.id)).length === nReq && k >= targetIdx) break;
  }
  const unplaced = items.filter(i => !placed.has(i.id) && !i.optional && !i.holder);
  const reqIdx = Math.max(-1, ...items.filter(i => placed.has(i.id) && !i.optional && !i.holder).map(i => placed.get(i.id)));
  // graduating needs every requirement AND the total credits
  let sum = base + (P.ip || 0) + pendingCr(), creditIdx = -1;
  if (sum < total) { creditIdx = terms.length - 1; for (let k = 0; k < terms.length; k++) { sum += Math.max(used[k], cap[k]); if (sum >= total) { creditIdx = k; break; } } }
  const creditShort = sum < total, baseGrad = Math.max(reqIdx, creditIdx);
  // 3) a minor fills the space that's left; required classes don't move for it, and it doesn't delay graduation unless the student says so
  const last = M.minorLate ? terms.length - 1 : Math.min(terms.length - 1, Math.max(targetIdx, baseGrad));
  for (let k = 0; k <= last; k++) for (;;) {
    const ready = items.filter(it => it.optional && !placed.has(it.id) && leads(it) && unit(it).every(x => okAt(x, k)) && used[k] + unitCr(it) <= cap[k]);
    if (!ready.length) break;
    const lv = it => it.code ? num(it.code) : it.upper ? 350 : 250, it = ready.sort((a, b) => height(b.id) - height(a.id) || lv(a) - lv(b))[0];
    for (const x of unit(it)) { placed.set(x.id, k); used[k] += x.cr; }
  }
  const minorLeft = items.filter(i => i.optional && !placed.has(i.id));
  const gradIdx = Math.max(baseGrad, ...items.filter(i => i.optional && placed.has(i.id)).map(i => placed.get(i.id)));
  return { items, byId, placed, used, cap, okAt, hard, standAt, dependents, unplaced, reqIdx, creditIdx, creditShort, gradIdx, baseGrad, minorLeft, perTerm, lead: opt };
}
// The arrangement to show: follow PSU's degree map as closely as possible without delaying graduation past the target (or past
// the fastest plan), and among those, one that leaves the most room for a minor.
function pickMap(ctx, ov = {}) {
  const { terms, targetIdx } = ctx, fast = placeMap(ctx, 99, ov); let R = fast, best = -1, left = Infinity;
  const follows = r => r.items.filter(i => i.prefKey && r.placed.has(i.id) && tKey(terms[r.placed.get(i.id)]) === i.prefKey).length;
  if (ctx.dm.map) for (const margin of [0, 1, 2, 3]) for (const lead of [0, 1, 2]) {
    const r = placeMap(ctx, { lead, margin }, ov), n = follows(r);
    if (r.unplaced.length > fast.unplaced.length || r.baseGrad > Math.max(targetIdx, fast.baseGrad) || r.reqIdx > Math.max(targetIdx, fast.reqIdx) || (r.baseGrad > fast.baseGrad && tooLate(terms[r.baseGrad]))) continue;
    if (r.minorLeft.length < left || (r.minorLeft.length === left && n > best)) { R = r; best = n; left = r.minorLeft.length; }
  }
  return R !== fast && fast.minorLeft.length < R.minorLeft.length ? fast : R;
}
function buildMap() {
  // Faster starts every class as early as it can go; Standard and Relaxed follow PSU's degree map where they can
  const ctx = mapCtx(), { P, terms, targetIdx, total, base } = ctx, R = M.path === 'faster' ? placeMap(ctx, 99) : pickMap(ctx);
  const { items, byId, placed, used, cap, okAt, standAt, dependents, unplaced, gradIdx } = R;
  // 3) slack: latest term each course can sit in without delaying what depends on it
  const order = items.filter(i => placed.has(i.id)).sort((a, b) => placed.get(b.id) - placed.get(a.id));
  const latest = new Map();
  for (const it of order) {
    let lt = targetIdx >= placed.get(it.id) ? targetIdx : placed.get(it.id);
    for (const d of dependents.get(it.id)) if (latest.has(d)) lt = Math.min(lt, latest.get(d) - (byId.get(d).conc.includes(it.id) ? 0 : 1));
    while (lt > placed.get(it.id) && !okAt(it, lt, true)) lt--;
    latest.set(it.id, Math.max(lt, placed.get(it.id)));
    it.slack = latest.get(it.id) - placed.get(it.id);
    for (const d of it.mates) if (byId.get(d).slack != null) it.slack = byId.get(d).slack = Math.min(it.slack, byId.get(d).slack);
    it.chain = it.deps.length + it.conc.length + dependents.get(it.id).length > 0;
  }
  orderWarnings(R, terms);
  // Freshman Inquiry belongs in the first year; if it can only land later, say so rather than present it as normal
  for (const it of items) if (it.fyi && placed.has(it.id)) {
    const tm = terms[placed.get(it.id)];
    if (ayOf(tm) !== ayOf(P.nextTerm)) it.warn = (it.warn || []).concat('falls after your first year (ask an advisor how to finish Freshman Inquiry)');
    else if (it.code && !offeredIn(it.code, tm)) it.warn = (it.warn || []).concat(`isn’t listed for ${tm.season} ${tm.year} in PSU’s schedule data (ask an advisor how to finish your Freshman Inquiry theme)`);
  }
  const endIdx = Math.max(targetIdx, gradIdx);
  const reqCr = items.filter(i => placed.has(i.id)).reduce((s, i) => s + i.cr, 0);
  const open = terms.map((_, k) => k <= gradIdx ? Math.max(0, cap[k] - used[k]) : 0);
  const openCr = open.reduce((s, x) => s + x, 0);
  const upperReq = P.upperReq || campus().defaults.upper;
  const upperDone = P.upperNeeds != null ? Math.max(0, upperReq - P.upperNeeds) : 0;
  const upperPlanned = items.filter(i => placed.has(i.id) && (i.code ? num(i.code) >= 300 : (i.minStand || 0) >= 2 || i.kind === 'majorel' || i.minor && i.upper)).reduce((s, i) => s + i.cr, 0);
  const projected = base + (P.ip || 0) + pendingCr() + reqCr + openCr;
  const four = fourYearTerm(), prefItems = items.filter(i => i.prefKey && placed.has(i.id) && !i.reg && !i.fixed && tkey(fromKey(i.prefKey)) >= tkey(terms[0]));
  const onMap = prefItems.filter(i => tKey(terms[placed.get(i.id)]) === i.prefKey).length;
  MAP = { ...R, ctx, overlap: [...new Set(overlap)], skipped: skipped.slice(), covered: coveredBy.slice(), terms, targetIdx, endIdx, open, openCr, reqCr, target: ctx.target, total, projected, upperReq, upperDone, upperPlanned, dm: ctx.dm, onMap, prefItems, four, fourLate: tooLate(terms[gradIdx]) || (!!four && tkey(four) >= tkey(P.nextTerm) && (unplaced.length > 0 || R.creditShort)) };
  return MAP;
}
// past the 4-year finish? (only when that finish is known and still ahead)
function tooLate(t) { const four = fourYearTerm(); return !!(t && four && tkey(four) >= tkey(S.profile.nextTerm) && tkey(t) > tkey(four)); }
// warnings for moved/added courses that break an order rule
function orderWarnings(R, terms) {
  for (const it of R.items) if (R.placed.has(it.id) && (it.fixed || it.moved) && !it.reg) {
    const k = R.placed.get(it.id), w = [];
    if (it.deps.some(d => !R.placed.has(d) || R.placed.get(d) >= k)) w.push('comes before a prerequisite');
    if (R.dependents.get(it.id).some(d => R.placed.has(d) && R.placed.get(d) <= k && !R.byId.get(d).conc.includes(it.id))) w.push('a later course needs this first');
    if (it.code && !offeredIn(it.code, terms[k])) w.push(`not offered ${terms[k].season}`);
    if ((it.minStand || 0) > R.standAt(k)) w.push(`needs ${LEVELS[it.minStand].toLowerCase()} standing`);
    if (it.missing) w.push(`needs ${it.missing.join(', ')}`);
    it.warn = w;
  }
}
/* What happens if this class moves to that term? Tries the whole map again with the move made.
   → { st: 'here' | 'ok' | 'credits' (that term goes over its credits) | 'later' (graduation slips) | 'no' (can't go there), why, … } */
function dropEffect(id, k, withFix) {
  const m = MAP, it = m.byId.get(id), key = tKey(m.terms[k]); if (m.placed.get(id) === k) return { st: 'here' };
  if (it.holder && k > Math.max(0, m.gradIdx)) return { st: 'no', why: `${key} is after your projected graduation (${tKey(m.terms[Math.max(0, m.gradIdx)])})` };
  const pals = it.mates.map(d => m.byId.get(d)), held = pals.find(x => x.reg); if (held) return { st: 'no', why: `${itemTitle(it)} goes with ${itemTitle(held)}, which you’re registered for in ${held.fixed}` };
  for (const x of [it, ...pals]) { const hardWhy = m.hard(x, k); if (hardWhy) return { st: 'no', why: x === it ? hardWhy : `${itemTitle(it)} and ${itemTitle(x)} go in the same term, and ${hardWhy[0].toLowerCase() === hardWhy[0] ? hardWhy : hardWhy}` }; }
  const mv = Object.fromEntries([it, ...pals].map(x => [x.id, key]));
  // keep following PSU's map if that works; otherwise see whether rearranging the other classes makes room
  const slipsIn = q => q.gradIdx > Math.max(m.gradIdx, m.targetIdx) || q.unplaced.length > m.unplaced.length || (tooLate(m.terms[q.gradIdx]) && q.gradIdx > m.gradIdx) || q.reqIdx > Math.max(m.reqIdx, m.targetIdx);
  let r = null; for (const opt of [m.lead, { lead: 0, margin: 2 }, { lead: 1, margin: 3 }, 99]) { const q = placeMap(m.ctx, opt, { moves: { ...M.moves, ...mv } }); if (!r) r = q; if (!slipsIn(q)) { r = q; break; } }
  const early = [it, ...pals].map(x => r.byId.get(x.id)).flatMap(me => [...me.deps.filter(d => !r.placed.has(d) || r.placed.get(d) >= k), ...me.conc.filter(d => !r.placed.has(d) || r.placed.get(d) > k)]).map(d => itemTitle(r.byId.get(d)));
  if (early.length) return { st: 'no', why: `${itemTitle(it)} has to come after ${early.join(' and ')}. To take it in ${key}, you’d have to fit ${early.length > 1 ? 'those' : 'that'} in earlier, with more credits in those terms` };
  // classes the student pinned to a term that now come too soon
  const broke = r.items.filter(x => (x.moved || x.fixed && !x.reg) && x.id !== id && !it.mates.includes(x.id) && (x.deps.includes(id) || x.conc.includes(id)) && r.placed.get(x.id) < k + (x.conc.includes(id) ? 0 : 1)).map(itemTitle);
  if (broke.length) return { st: 'no', why: `You placed ${broke.join(' and ')} in an earlier term, and ${broke.length > 1 ? 'they need' : 'it needs'} ${itemTitle(it)} first. Move ${broke.length > 1 ? 'those' : 'that'} later first` };
  const res = { key, credits: r.used[k], cap: r.cap[k], grad: m.terms[Math.max(r.gradIdx, r.reqIdx)], unplaced: r.unplaced.length };
  if (slipsIn(r)) { if (withFix) for (let n = m.perTerm + 1; n <= 21; n++) { const q = placeMap(m.ctx, 99, { moves: { ...M.moves, ...mv }, perTerm: n }); if (q.gradIdx <= Math.max(m.gradIdx, m.targetIdx) && q.unplaced.length <= m.unplaced.length) { res.fixCr = n; break; } } return { st: 'later', ...res }; }
  if (r.used[k] > r.cap[k]) return { st: 'credits', ...res };
  if (r.minorLeft.length > m.minorLeft.length) return { st: 'minor', ...res, lost: r.minorLeft.filter(x => !m.minorLeft.some(y => y.id === x.id)).map(itemTitle) };
  return { st: 'ok', ...res };
}
/* fewest credits per term (above the current load) that finish by the 4-year term; null if credits alone can't do it */
function creditsForFour() {
  const m = MAP, four = m.four; if (!four) return null;
  for (let n = m.perTerm + 1; n <= 21; n++) { const r = placeMap(m.ctx, 99, { perTerm: n }); if (!r.unplaced.length && !r.creditShort && tkey(m.terms[r.gradIdx]) <= tkey(four)) return n; }
  return null;
}

/* ---------- view ---------- */
const KIND = { reg: ['Registered', 'var(--success)'], major: ['Major core', 'var(--primary)'], option: ['Option / concentration', 'var(--red)'], unst: ['University Studies / Honors', 'var(--purple)'], lang: ['Second language', 'var(--teal)'],
  gened: ['Gen-ed area', 'var(--slate)'], majorel: ['Major elective', 'var(--warning)'], minor: ['Minor', '#f08bd0'], added: ['Added by you', 'var(--violet)'], holder: ['Placeholder (dotted)', '#8fb4ff'] };
function itemTitle(it) { if (it.reg) return it.schedCode || it.rcode || it.label;   // FIN 218, the class registered for, even when PSU processed it as FIN 318
  return it.code ? `${it.code}${it.label && it.kind === 'unst' ? ' · ' + it.label : ''}` : it.label; }
function itemSub(it) { const c = it.code && course(it.code); if (it.reg) return (c ? c.t : it.label) + (it.schedCode ? ` · counts as ${it.rcode}` : ''); return c ? c.t : (it.sub || ''); }
// a Suggested or chosen class carries that label next to its usual badge
function itemBadge(it) {
  const st = slotState(it), pre = st === 'suggested' ? '<span class="mb sugg">Suggested</span>' : st === 'picked' ? '<span class="mb ok">Your choice</span>' : '', b = itemBadge0(it);
  return pre && b ? `<span class="mbs">${pre}${b}</span>` : pre || b;
}
function itemBadge0(it) {
  if (it.reg) return '<span class="mb ok">✓ registered</span>';
  if (it.warn && it.warn.length) return `<span class="mb warn">${ic('alert')} ${esc(it.warn[0])}</span>`;
  if (it.minor && it.missing) return `<span class="mb warn">needs ${esc(it.missing[0])}</span>`;
  if (it.mates && it.mates.length && MAP) return `<span class="mb">${ic('link')} with ${it.mates.map(d => esc(MAP.byId.get(d).code)).join(', ')}</span>`;
  if (it.chain && (it.kind === 'major' || it.kind === 'option')) return it.slack === 0 ? '<span class="mb hard" title="Part of a prerequisite chain: delaying this class delays graduation">' + ic('link') + ' no slack</span>' : `<span class="mb" title="Part of a prerequisite chain: it can move ${it.slack} term${it.slack > 1 ? 's' : ''} later without delaying graduation">${ic('link')} can slip ${it.slack}</span>`;
  if (it.prefKey && MAP && MAP.placed.has(it.id) && tKey(MAP.terms[MAP.placed.get(it.id)]) !== it.prefKey && tkey(fromKey(it.prefKey)) >= tkey(MAP.terms[0])) return `<span class="mb">PSU map: ${it.prefKey}</span>`;
  if (!it.code) return '<span class="mb soft">◌ choose a course</span>';
  if (it.season && it.kind === 'lang') return `<span class="mb">${it.season} on path</span>`;
  const sl = it.code && seasonsLabel(it.code); return sl ? `<span class="mb">${sl}</span>` : '';
}
function dmPicker(opts, D) { return opts.length || D.how === 'off' ? `<select class="ctl" id="mDm" aria-label="PSU degree map">${D.map ? '' : `<option value="">${D.how === 'off' ? 'Map off' : 'Choose a PSU map'}</option>`}${opts.map(x => `<option value="${esc(x.title)}" ${D.map === x ? 'selected' : ''}>${esc(x.program)}</option>`).join('')}<option value="none" ${D.how === 'off' ? 'selected' : ''}>Don’t use a PSU map</option></select>` : ''; }
function viewMap() {
  const P = S.profile, C = campus(), m = buildMap(), T = m.perTerm;
  const L = languagePlan();
  // "late" only means something against a deadline the student set (or classes that don't fit at all)
  const grad = m.gradIdx >= 0 ? m.terms[m.gradIdx] : P.nextTerm, late = (M.target && m.gradIdx > m.targetIdx) || m.unplaced.length;
  const oc = openChoices(m), nOpen = oc.open + oc.sugg, short = Math.max(0, m.total - m.projected), upShort = Math.max(0, m.upperReq - m.upperDone - m.upperPlanned);
  const cy = startTerm(), startOpts = [['', P.catalog && /^\w+ 20\d\d$/.test(P.catalog) ? `${P.catalog} (catalog year)` : 'Not set']]; const fp = firstPsuTerm(); if (fp) startOpts.push([fp, `${fp} (first PSU classes)`]);
  for (let y = P.nextTerm.year; y >= P.nextTerm.year - 8; y--) if (`Fall ${y}` !== P.catalog && `Fall ${y}` !== fp) startOpts.push([`Fall ${y}`, `Fall ${y}`]);   // the catalog year is already the first option
  const D = m.dm, dmOpts = D.map && !D.candidates.includes(D.map) ? [D.map, ...D.candidates] : D.candidates;
  const years = []; m.terms.slice(0, m.endIdx + 1).forEach((t, k) => { const ay = ayOf(t); let y = years.find(x => x.ay === ay); if (!y) years.push(y = { ay, terms: [] }); y.terms.push(k); });
  const card = k => {
    const t = m.terms[k], list = m.items.filter(i => m.placed.get(i.id) === k).sort((a, b) => Object.keys(KIND).indexOf(a.kind) - Object.keys(KIND).indexOf(b.kind));
    const cap = m.cap[k], edited = M.termCr[tKey(t)] != null, over = m.used[k] > cap, done = k > m.gradIdx;
    return `<div class="mterm${k > m.targetIdx ? ' past' : ''}${t.season === 'Summer' ? ' summer' : ''}${done ? ' after' : ''}" data-term="${k}"><div class="mth"><b>${tKey(t)}</b><span class="small mcap">${m.used[k]} / <input type="number" min="0" max="24" value="${cap}" data-termcr="${tKey(t)}" class="${edited ? 'edited' : ''}" aria-label="Credits for ${tKey(t)}" title="Edit this term’s credits"> cr.${edited ? `<button data-termreset="${tKey(t)}" title="Back to ${T} credits" aria-label="Reset ${tKey(t)} to ${T} credits">↺</button>` : ''}${termNoteBtn(tKey(t))}</span></div>${k === 0 ? `<div class="mnext"><span class="small">Next term</span><button class="btn primary mweek" id="mWeek">Plan my ${tKey(t)} schedule →</button></div>` : ''}${termNoteText(tKey(t))}
      ${list.map(it => slotState(it) === 'open' ? slotCard(it) : it.holder ? holderCard(it) : `<button class="mitem${it.reg && !it.rcode ? ' locked' : ''}${it.reg ? ' regd' : ''}" data-mid="${esc(it.id)}" style="--k:${KIND[it.kind][1]}"><span class="mt"><b>${esc(itemTitle(it))}</b><small>${esc(itemSub(it))}</small>${itemBadge(it)}${noteMark('item:' + it.id)}</span><span class="mcr">${it.cr}</span></button>`).join('')}
      ${m.open[k] > 0 ? `<button class="mopen" data-addterm="${tKey(t)}">+ ${m.open[k]} open credit${m.open[k] > 1 ? 's' : ''} · add a class</button>` : over ? `<div class="small" style="color:var(--warning)">${m.used[k] - cap} over your ${cap} credits</div>` : cap === 0 && !list.length ? '<div class="small">No classes this term</div>' : done && !list.length ? '<div class="small">After your projected graduation</div>' : ''}
      ${k <= Math.max(0, m.gradIdx) ? `<button class="mopen mhold" data-holdterm="${tKey(t)}" aria-label="Add a placeholder to ${tKey(t)}">+ Placeholder <span class="small">internship, study abroad…</span></button>` : ''}</div>`;
  };
  const notes = [gapNotes(), staleNote(), `${m.fourLate ? `<div class="note" style="background:var(--danger-bg);flex-wrap:wrap"><span>${ic('cap')}</span><span style="flex:1;min-width:220px"><b>This map doesn’t graduate you in 4 years.</b> Four years from ${tKey(cy)} is ${tKey(m.four)}; at these credits you’d finish ${m.unplaced.length || m.creditShort ? 'later than this map can show' : `in ${tKey(grad)}`}.</span><button class="btn soft" id="mFour">See my options</button></div>` : ''}
 ${D.map ? `<div class="note" style="flex-wrap:wrap"><span>${ic('map')}</span><span style="flex:1;min-width:220px"><b>Follows PSU’s degree map:</b> <a href="${esc(D.map.url)}" target="_blank" rel="noopener">${esc(D.map.program)}, ${esc(D.map.degree)} (${esc(D.map.catalog || '')}) ↗</a>. ${m.onMap} of ${m.prefItems.length} classes it lists are in PSU’s suggested term; the rest moved for prerequisites, offerings, your credits or what you’ve already taken.${D.how === 'major' ? ` PSU has no separate map for your ${esc(P.option)} option, so this is the map for the major.` : ''}${P.catalog && D.map.catalog && !P.catalog.includes(D.map.catalog.slice(0, 4)) ? ` Your catalog year is ${esc(P.catalog)}, so some suggestions may differ.` : ''}${new Set(D.map.terms.filter(t => t.s !== 'Summer').map(t => t.y + t.s)).size < 12 ? ' PSU’s page doesn’t list every term for this program, so later terms are CampusPath’s own.' : ''} PSU calls it one possible plan.</span>${dmPicker(dmOpts, D)}</div>` : `<div class="note" style="flex-wrap:wrap"><span>${ic('map')}</span><span style="flex:1;min-width:220px">${D.how === 'off' ? 'You turned off PSU’s degree map, so this map places classes as early as they fit.' : `<b>No PSU degree map matched for certain${P.major ? ` (${esc(P.major)}${P.option ? ': ' + esc(P.option) : ''}${P.degree ? ', ' + P.degree : ''})` : ''}</b>, so the order of classes here is CampusPath’s own.${dmOpts.length ? ' If one of these is yours, choose it.' : ' Some PSU maps have several versions on one page that CampusPath can’t read. Ask your advisor for yours.'}`}</span>${dmPicker(dmOpts, D)}</div>`}
 ${minorMapNote()}
 ${m.skipped.length ? `<div class="note" style="background:var(--warning-bg)"><span>${ic('help')}</span><span><b>Not in this map:</b> ${m.skipped.map(esc).join('; ')}. CampusPath won’t guess these amounts, so the projected graduation term doesn’t include them. Check your DARS or ask your advisor.</span></div>` : ''}
 ${m.covered.length ? `<div class="note"><span>${ic('note')}</span><span><b>Covered by planned courses:</b> ${m.covered.map(esc).join('; ')}. If you leave University Studies, you’ll need that course after all.</span></div>` : ''}
 ${late && !m.fourLate ? `<div class="note" style="background:var(--danger-bg)"><span>${ic('clock')}</span><span>${m.unplaced.length ? `${m.unplaced.length} required class${m.unplaced.length > 1 ? 'es don’t' : ' doesn’t'} fit before ${tKey(m.terms[m.terms.length - 1])}` : `This path runs past your ${tKey(m.target)} deadline`}. Try the Faster path, more credits per term, or summer terms under “Adjust my plan.”</span></div>` : ''}
 ${upShort ? `<div class="note" style="background:var(--warning-bg)"><span>${ic('up')}</span><span>Plan ${upShort} more upper-division credits (300/400-level) in your open space to reach ${m.upperReq}.</span></div>` : ''}
 ${short ? `<div class="note" style="background:var(--warning-bg)"><span>${ic('plus')}</span><span>This map reaches ${m.projected} of ${m.total} credits. Add ${short} credits with heavier terms or another term.</span></div>` : ''}`,
   typeof setupNotes === 'function' ? setupNotes() : '',
   '<p class="small" style="margin:0">This is a draft to discuss with your advisor, not an official plan. Offerings beyond PSU’s 3-year projections assume the same seasonal pattern.</p>'].join('').trim();
  const nNotes = (notes.match(/class="(note|advisor|pend)/g) || []).length;
  const finish = m.four && tkey(m.four) >= tkey(P.nextTerm) ? (tooLate(grad) ? `4 years is ${tKey(m.four)}` : 'within 4 years') : '';
  // every way to reshape the map, folded away until the student wants it
  const adjust = `<details class="gnote gadjust"${S.adjustOpen ? ' open' : ''}><summary>Adjust my plan</summary>
   <div class="ctrls" style="margin:12px 0">${planTermPicker()}
    <label class="target"><span class="small">Started college</span><select class="ctl" id="mStart">${startOpts.map(([v, l]) => `<option value="${v}" ${v === (M.start || '') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <span class="small">Credits / term</span>${[12, 15, 18].map(n => `<button class="pill lg ${T === n ? 'on' : ''}" data-mcr="${n}">${n}</button>`).join('')}<input class="ctl numin" id="mCr" type="number" min="4" max="${M.overload ? PSU_LIMITS.overloadAdviser : PSU_LIMITS.maxNoApproval}" value="${T}" aria-label="Custom credits per term">
    <label class="check"><input type="checkbox" id="mSummer" ${M.summer ? 'checked' : ''}><span><b>Include summer terms</b></span></label>
    ${L ? `<label class="check"><input type="checkbox" id="mLang" ${S.langAnyPath ? 'checked' : ''}><span><b>Language off the standard path</b></span></label>` : ''}
   </div>
   ${pathCards()}
   <div class="acts" style="margin-top:12px;gap:20px"><button class="tlink" id="mEvening">Can I finish with only evening or online classes?</button>${pathEdited() ? `<button class="tlink" id="mResetPath">Undo my map changes</button>` : ''}</div>
  </details>`;
  return `<section class="wrap">
 <div class="head"><div><h1>Your graduation map</h1><p>${esc(P.major || 'Your program')}${P.degree ? ', ' + P.degree : ''}${P.option ? ' · ' + esc(P.option) + ' option' : ''}</p></div></div>
 <div class="gstats">
  <div class="stat"><b style="color:${late ? 'var(--danger)' : 'var(--success)'}">${m.unplaced.length || m.creditShort ? 'Later than shown' : tKey(grad)}</b><span>Projected graduation${finish ? ' · ' + finish : ''}</span></div>
  <div class="stat"><b>${Math.min(m.total, m.projected)} / ${m.total}</b><span>Credits by graduation</span></div>
  <button class="stat statbtn" id="mNextOpen" data-jumpopen ${nOpen ? '' : 'disabled'} title="Go to the next class to choose"><b>${nOpen}</b><span>Class choices still open${nOpen ? ` · ${oc.open} to choose${oc.sugg ? `, ${oc.sugg} suggested` : ''} · show me →` : ''}</span></button>
 </div>
 <ol class="nextsteps" aria-label="Next steps">
  <li class="${nOpen ? '' : 'done'}"><button class="tlink" data-jumpopen ${nOpen ? '' : 'disabled'}>Choose your open classes</button><span class="small">${nOpen ? `${nOpen} left` : 'Done'}</span></li>
  <li><a class="tlink" href="#plan/current-term">Plan your ${tKey(P.nextTerm)} schedule</a><span class="small">Pick sections and times</span></li>
  <li><a class="tlink" href="#plan/advising">Send it to your advisor</a><span class="small">A summary to review together</span></li>
 </ol>
 ${adjust}
 <details class="gnote"${nNotes && (late || m.fourLate) ? ' open' : ''}><summary>Notes${nNotes ? ` (${nNotes})` : ''}</summary>${notes}${planNotesCard()}</details>
 <div class="mlegend">${Object.entries(KIND).map(([k, [n, c]]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}<span><i class="lslot"></i>Choose a class</span><span>${ic('link')} can slip N: it can move N terms later without delaying graduation · “no slack”: delaying it delays graduation</span></div>
 <p class="small mhint">Drag a class to another term, or click it to swap it or see details. Edit a term’s credits at its top right.</p>
 ${years.map((y, i) => `<div class="myear"><div class="cap">Year ${i + 1} · ${y.ay}</div><div class="mgridrow">${y.terms.map(card).join('')}</div></div>`).join('')}
 ${m.unplaced.length ? `<div class="card"><h2 class="h2">Not placed yet</h2><div class="chips" style="margin-top:8px">${m.unplaced.map(i => `<button class="chip bad" data-mid="${esc(i.id)}">${esc(itemTitle(i))}</button>`).join('')}</div></div>` : ''}
 <div class="acts" style="margin-top:24px;align-items:center;gap:20px"><button class="tlink" id="mSave">Save in this browser</button></div>
</section>`;
}

/* ---------- 4 years: warn when the map runs past them ---------- */
function fourPopup() {
  const m = MAP, P = S.profile, grad = m.terms[Math.max(0, m.gradIdx)], n = creditsForFour(), st = startTerm();
  let summer = null; if (!M.summer) { M.summer = true; const c = mapCtx(), r = placeMap(c, 99); M.summer = false; if (!r.unplaced.length && !r.creditShort && tkey(c.terms[r.gradIdx]) <= tkey(m.four)) summer = c.terms[r.gradIdx]; }
  const creditCause = m.creditIdx >= m.reqIdx || n;
  openModal(`<div class="mhead"><div>${chip('4-year graduation', 'warn')}<h2>${creditCause ? 'You’re not taking enough credits per term to graduate in 4 years. Is this okay?' : 'This plan takes longer than 4 years. Is this okay?'}</h2></div></div>
   <p class="small" style="margin:0">At ${m.perTerm} credits a term${Object.keys(M.termCr).length ? ' (with the terms you edited)' : ''}, this map projects graduation ${m.unplaced.length || m.creditShort ? 'later than it can show' : `in <b>${tKey(grad)}</b>`}. Four years from ${tKey(st)}${M.start ? '' : ' (your catalog year)'} is <b>${tKey(m.four)}</b>.${P.year >= 2 && !M.start ? ' If you started college at a different time, set “Started college” on the map.' : ''}</p>
   ${n ? `<p class="small" style="margin:0">About <b>${n} credits a term</b> would finish by ${tKey(m.four)}.${n > 18 ? ' That’s a heavy load, so talk with your advisor first.' : ''}</p>` : `<p class="small" style="margin:0">Adding credits alone doesn’t get there${m.reqIdx > m.creditIdx ? ', because some required classes have to be taken in order' : ''}. An advisor can tell you whether there’s another way.</p>`}
   <div class="acts">${n ? `<button class="btn primary" id="f4cr">Take ${n} credits a term</button>` : ''}${summer ? `<button class="btn soft" id="f4su">Include summer terms (${tKey(summer)})</button>` : ''}<button class="btn ghost" id="f4ok">Yes, keep my plan</button></div>`);
  $('#scrim').onclick = null;
  const b = $('#f4cr'); if (b) b.onclick = () => { M.perTerm = n; if (!M.start && M.target && tkey(fromKey(M.target)) > tkey(m.four)) M.target = null; closeModal(); render(); toast(`Planning ${n} credits a term`); };
  const u = $('#f4su'); if (u) u.onclick = () => { M.summer = true; closeModal(); render(); toast('Summer terms included'); };
  $('#f4ok').onclick = () => { S.fourOk = true; closeModal(); };
}

/* ---------- moving a class: straight in when it fits, a warning when it doesn't ---------- */
let settleId = null;                                                        // the class just dropped: it settles into its new term once
function applyMove(id, key) { settleId = id; const it = MAP.byId.get(id); if (it.holder) { const h = M.holders.find(x => x.id === id); if (h) h.term = key; return; } for (const d of it.mates) { const x = MAP.byId.get(d); if (x.kind === 'added') M.added.find(a => `add:${a.code}` === d).term = key; else if (!x.reg) M.moves[d] = key; } if (it.kind === 'added') M.added.find(a => `add:${a.code}` === id).term = key; else M.moves[id] = key; }
/* ---------- moving a registered class: the student has to drop it in myPSU first ---------- */
function unregMove(id, k) {
  const it = MAP.byId.get(id), key = tKey(MAP.terms[k]), code = it.rcode; if (!code || it.fixed === key) return;
  openModal(`<div class="mhead"><div>${chip('Registered', 'warn')}<h2>Move ${esc(code)} to ${key}?</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   <p class="small" style="margin:0">You’re registered for <b>${esc(code)}</b> in ${esc(it.fixed)}. To take it in ${key} instead, <b>you’ll have to unregister (drop) it in <a href="https://my.pdx.edu" target="_blank" rel="noopener">myPSU ↗</a></b> and register for it again when ${key} registration opens. CampusPath can’t change your registration.</p>
   <p class="small" style="margin:0">Before you drop, check PSU’s drop and refund deadlines, and whether dropping changes your financial aid (some aid needs full-time enrollment, 12+ credits). Your advisor can help.</p>
   <div class="acts"><button class="btn primary" id="uGo">Move it — I’ll unregister</button><button class="btn ghost" data-close>Keep it in ${esc(it.fixed)}</button></div>`);
  $('#uGo').onclick = () => {
    closeModal(); setOut(code, true); render();                                                  // the map now plans it like any class still to take
    const base = code.replace(/[A-Y]$/, ''), m = MAP, j = m.terms.findIndex(t => tKey(t) === key);
    let nx = [...m.byId.values()].find(x => !x.reg && (x.code === code || x.code === base));
    if (!nx) { const ph = [...m.byId.values()].find(x => !x.code && x.area && x.area.codes && listHas(x.area.codes, x.area.not || [], base)); if (ph && course(base)) { M.picks[ph.id] = base; render(); nx = MAP.byId.get(ph.id); } }
    if (!nx && course(base)) { M.added = M.added.filter(a => a.code !== base); M.added.push({ code: base, term: key }); render(); toast(`${code} moved to ${key}. Remember to drop it in myPSU`); return; }
    if (nx && j >= 0) { tryMove(nx.id, j); toast(`${code} is out of ${it.fixed}. Remember to drop it in myPSU`); }
    else toast(`Map without ${code}. Remember to drop it in myPSU`);
  };
}
function tryMove(id, k) {
  if (MAP.byId.get(id).reg) return unregMove(id, k);
  const m = MAP, it = m.byId.get(id), key = tKey(m.terms[k]), e = dropEffect(id, k, true), name = itemTitle(it);
  if (e.st === 'here') return;
  const from = m.placed.has(id) ? tKey(m.terms[m.placed.get(id)]) : null;
  if (e.st === 'ok') { applyMove(id, key); render(); toast(`Moved ${[name, ...it.mates.map(d => itemTitle(m.byId.get(d)))].join(' and ')} to ${key}`); return; }
  if (e.st === 'no') { openModal(`<div class="mhead"><div>${chip('Can’t move here', 'bad')}<h2>${esc(name)} can’t go in ${key}</h2></div><button class="x" data-close aria-label="Close">✕</button></div><p class="small" style="margin:0">${esc(e.why)}.</p><p class="small" style="margin:0">If you think PSU would allow it, ask your advisor.</p><div class="acts"><button class="btn primary" data-close>Keep it ${from ? 'in ' + from : 'where it is'}</button></div>`); return; }
  if (e.st === 'minor') { openModal(`<div class="mhead"><div>${chip('Minor', 'warn')}<h2>Moving ${esc(name)} here leaves less room for your minor</h2></div><button class="x" data-close aria-label="Close">✕</button></div><p class="small" style="margin:0">${esc(e.lost.join(', '))} would no longer fit by your graduation with these credits. Your projected graduation stays ${tKey(e.grad)}.</p><div class="acts"><button class="btn soft" id="dGo">Move it anyway</button><button class="btn ghost" data-close>Cancel</button></div>`); $('#dGo').onclick = () => { applyMove(id, key); closeModal(); render(); }; return; }
  if (e.st === 'credits') {
    openModal(`<div class="mhead"><div>${chip('More credits', 'warn')}<h2>Moving ${esc(name)} here means more credits in ${key}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
     <p class="small" style="margin:0">${key} would have <b>${e.credits} credits</b> instead of ${e.cap}, because the classes you placed or registered for there can’t move. Your projected graduation stays ${tKey(e.grad)}.</p>
     <div class="acts"><button class="btn primary" id="dGo">Take ${e.credits} credits in ${key}</button><button class="btn ghost" data-close>Cancel</button></div>`);
    $('#dGo').onclick = () => { M.termCr[key] = e.credits; applyMove(id, key); closeModal(); render(); };
    return;
  }
  openModal(`<div class="mhead"><div>${chip('Later graduation', 'bad')}<h2>Moving ${esc(name)} to ${key} means graduating later</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   <p class="small" style="margin:0">${e.unplaced > m.unplaced.length ? 'Some required classes would no longer fit in this map.' : `Your projected graduation would move from <b>${tKey(m.terms[Math.max(0, m.gradIdx)])}</b> to <b>${tKey(e.grad)}</b>.`}${m.dependents.get(id).length ? ` ${m.dependents.get(id).map(d => esc(itemTitle(m.byId.get(d)))).slice(0, 4).join(', ')} ${m.dependents.get(id).length > 1 ? 'have' : 'has'} to come after it.` : ''}${e.credits > e.cap ? ` ${key} would also have ${e.credits} credits instead of ${e.cap}.` : ''}</p>
   ${e.fixCr ? `<p class="small" style="margin:0">Taking about ${e.fixCr} credits every term would keep your graduation on time.${e.fixCr > 18 ? ' That’s a heavy load, so talk with your advisor first.' : ''}</p>` : '<p class="small" style="margin:0">Taking more credits wouldn’t make up for it.</p>'}
   <div class="acts">${e.fixCr ? `<button class="btn primary" id="dCr">Move it and take ${e.fixCr} credits a term</button>` : ''}<button class="btn soft" id="dGo">Move it and graduate later</button><button class="btn ghost" data-close>Cancel</button></div>`);
  const go = extra => { if (extra) M.perTerm = extra; if (e.credits > e.cap && !extra) M.termCr[key] = e.credits; applyMove(id, key); closeModal(); S.fourOk = !extra; render(); };
  $('#dGo').onclick = () => go(null);
  const c = $('#dCr'); if (c) c.onclick = () => go(e.fixCr);
}
/* ---------- click and hold to drag a class to another term ---------- */
const DRAG = { id: null, timer: null, ghost: null, justDropped: false };
const DROP_TEXT = e => e.st === 'unreg' ? 'Move here · you’d drop it in myPSU' : e.st === 'ok' ? 'Drop here' : e.st === 'here' ? 'Where it is now' : e.st === 'credits' ? `Would need ${e.credits} credits this term` : e.st === 'later' ? 'Would graduate later' : e.st === 'minor' ? 'Your minor wouldn’t all fit' : 'Can’t go here';
function bindDrag() {
  document.querySelectorAll('#view .mitem[data-mid]').forEach(el => {
    if (el.classList.contains('locked')) return;
    el.addEventListener('contextmenu', e => { if (DRAG.id || DRAG.timer) e.preventDefault(); });      // long-press menus on phones
    el.addEventListener('pointerdown', e => {
      if (e.button) return; const id = el.dataset.mid, x0 = e.clientX, y0 = e.clientY; let x = x0, y = y0;
      const start = () => { clearTimeout(DRAG.timer); DRAG.timer = null; if (!DRAG.id) dragStart(id, el, x, y); };
      DRAG.timer = setTimeout(start, 250);
      const move = ev => { x = ev.clientX; y = ev.clientY;
        if (DRAG.id) { ev.preventDefault(); dragMove(x, y); return; }
        const far = Math.hypot(x - x0, y - y0);
        if (ev.pointerType === 'touch') { if (far > 10) stop(); } else if (far > 6) start(); };
      const noScroll = ev => { if (DRAG.id) ev.preventDefault(); };
      const stop = () => { clearTimeout(DRAG.timer); DRAG.timer = null; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('touchmove', noScroll); removeEventListener('keydown', key); };
      const up = ev => { stop(); if (DRAG.id) dragEnd(ev.clientX, ev.clientY); };
      const cancel = () => { stop(); dragClear(); };
      const key = ev => { if (ev.key === 'Escape') cancel(); };
      addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('touchmove', noScroll, { passive: false }); addEventListener('keydown', key);
    });
  });
}
function dragStart(id, el, x, y) {
  DRAG.id = id; DRAG.fx = new Map(); document.body.classList.add('mdrag'); el.classList.add('lifting');
  const it = MAP.byId.get(id);                                                                    // a registered class can leave its term, once the student agrees to drop it
  document.querySelectorAll('#view .mterm[data-term]').forEach(t => { const k = +t.dataset.term, e = it.reg ? (MAP.placed.get(id) === k ? { st: 'here' } : { st: 'unreg' }) : dropEffect(id, k); DRAG.fx.set(k, e); t.classList.add(e.st === 'ok' ? 'can' : e.st === 'here' ? 'here' : e.st === 'unreg' ? 'unreg' : 'cannot'); });
  const g = el.cloneNode(true); g.className = 'mitem mghost'; g.removeAttribute('data-mid'); g.style.width = el.offsetWidth + 'px'; g.insertAdjacentHTML('beforeend', '<span class="mdrop"></span>');
  document.body.appendChild(g); DRAG.ghost = g; dragMove(x, y);
}
function dragTermAt(x, y) { const t = document.elementsFromPoint(x, y).map(e => e.closest && e.closest('.mterm[data-term]')).find(Boolean); return t || null; }
function dragMove(x, y) {
  const g = DRAG.ghost; if (!g) return; g.style.transform = `translate(${x - 20}px,${y - 18}px)`;
  const edge = 70; if (y < edge) scrollBy(0, -14); else if (y > innerHeight - edge) scrollBy(0, 14);
  const t = dragTermAt(x, y), e = t && DRAG.fx.get(+t.dataset.term);
  document.querySelectorAll('.mterm.over').forEach(o => o.classList.remove('over')); if (t) t.classList.add('over');
  const d = g.querySelector('.mdrop'); d.textContent = e ? DROP_TEXT(e) : ''; d.className = 'mdrop ' + (e ? e.st : '');
}
function dragClear() {
  DRAG.id = null; if (DRAG.ghost) DRAG.ghost.remove(); DRAG.ghost = null; document.body.classList.remove('mdrag');
  document.querySelectorAll('.mterm').forEach(t => t.classList.remove('can', 'cannot', 'here', 'over', 'unreg')); document.querySelectorAll('.lifting').forEach(e => e.classList.remove('lifting'));
}
function dragEnd(x, y) {
  const id = DRAG.id, t = dragTermAt(x, y); dragClear();
  DRAG.justDropped = true; setTimeout(() => { DRAG.justDropped = false; }, 50);                       // the click that ends a drag doesn't open the class
  if (t) tryMove(id, +t.dataset.term);
}

/* ---------- interactions ---------- */
function mapItemModal(id) {
  const m = MAP, it = m.byId.get(id); if (!it) return;
  const k = m.placed.get(id), c = it.code && course(it.code);
  if (it.reg) { openModal(`<div class="mhead"><div>${chip('Registered', 'teal')}<h2>${esc(itemTitle(it))}</h2></div><button class="x" data-close aria-label="Close">✕</button></div><p class="small" style="margin:0">${esc(itemSub(it))} · ${it.cr} credits · ${esc(it.fixed)}</p><p class="small" style="margin:0">Your DARS shows you’re registered for this class, so it holds its term. CampusPath can’t change your registration.${it.rcode ? ' To plan it for another term, drag it there; you’d have to unregister for it in myPSU.' : ''}</p>${noteField('item:' + id, itemAbout(it, m))}<div class="acts">${it.rcode ? '<button class="btn soft" id="mWithout">Try the map without it</button>' : ''}${c ? `<button class="btn ghost" data-course="${it.code}">Course details</button>` : ''}</div>`);
    bindNoteFields($('#modalRoot'));
    const w = $('#mWithout'); if (w) w.onclick = () => { setOut(it.rcode, true); closeModal(); render(); toast(`Map without ${it.rcode}. Put it back from the Plan screen or Reset`); };
    document.querySelectorAll('#modalRoot [data-course]').forEach(b => b.onclick = () => courseModal(b.dataset.course)); return; }
  if (it.holder) return holderModal(it.holder.term, it.id);
  const deps = it.deps.map(d => m.byId.get(d)).filter(Boolean), after = m.dependents.get(id).map(d => m.byId.get(d)).filter(Boolean);
  const sb = slotState(it) ? slotBlock(it, k) : null;
  openModal(`<div class="mhead"><div>${chip(sb ? (slotState(it) === 'open' ? 'Choose a class' : slotState(it) === 'suggested' ? 'Suggested' : 'Your choice') : KIND[it.kind][0], 'violet')}<h2>${esc(slotState(it) === 'open' ? slotName(it) : itemTitle(it))}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   ${c ? `<p class="small" style="margin:0">${esc(c.t)} · ${it.cr} credits${seasonsLabel(it.code) ? ' · ' + seasonsLabel(it.code) : ''}</p>` : `<p class="small" style="margin:0">${esc(it.sub || '')} · ${it.cr} credits</p>`}
   ${k != null ? `<div class="srow"><span>Planned for <b>${tKey(m.terms[k])}</b></span>${it.chain && (it.kind === 'major' || it.kind === 'option') ? (it.slack === 0 ? chip('No slack — delaying this delays graduation', 'bad') : chip(`Can slip ${it.slack} term${it.slack > 1 ? 's' : ''}`, 'teal')) : chip('Flexible', 'slate')}</div>` : `<div class="pre bad"><b class="h3">Not placed</b><p class="small" style="margin:0">It doesn’t fit before your target with these settings.</p></div>`}
   ${c && typeof fillHint === 'function' ? fillHint(it.code) : ''}
   ${it.warn && it.warn.length ? `<div class="pre bad"><b class="h3">Check this placement</b><p class="small" style="margin:0">This term ${esc(it.warn.join('; '))}.</p></div>` : ''}
   ${deps.length || after.length ? `<div class="blk"><div class="cap">Prerequisite chain</div><p class="small" style="margin:0">${deps.length ? `Comes after ${deps.map(d => `<b>${esc(itemTitle(d))}</b> (${tKey(m.terms[m.placed.get(d.id)] || m.terms[0])})`).join(', ')}. ` : ''}${after.length ? `Must come before ${after.map(d => `<b>${esc(itemTitle(d))}</b>`).join(', ')}.` : ''}</p></div>` : ''}
   ${sb ? sb.html : ''}
   ${c ? `<div class="cdetails">${courseInfoHTML(it.code)}</div>` : ''}
   ${noteField('item:' + id, itemAbout(it, m))}
   <div class="acts">${M.moves[id] ? '<button class="btn ghost" id="mUnmove">Put back where CampusPath placed it</button>' : ''}${it.kind === 'added' ? '<button class="btn ghost" id="mRemove">Remove from map</button>' : ''}</div>`);
  const redo = () => { closeModal(); render(); };                         // saved only when the student clicks Save
  if (sb) bindSlotBlock(it, sb);
  bindNoteFields($('#modalRoot'));
  const um = $('#mUnmove'); if (um) um.onclick = () => { delete M.moves[id]; it.mates.forEach(d => delete M.moves[d]); redo(); };
  const rm = $('#mRemove'); if (rm) rm.onclick = () => { M.added = M.added.filter(a => `add:${a.code}` !== id); redo(); };
  document.querySelectorAll('#modalRoot .cdetails [data-course]').forEach(b => b.onclick = () => courseModal(b.dataset.course));
}
function mapAddModal(termKey) {
  openModal(`<div class="mhead"><h2 style="margin:0;font:800 24px/30px 'Open Sans',sans-serif">Add a class to ${esc(termKey)}</h2><button class="x" data-close aria-label="Close">✕</button></div>
   <p class="small" style="margin:0">Electives, minor courses, or anything else you want to try. CampusPath warns you if the term doesn’t work for it.</p>
   <input id="mq" class="sinput" type="search" autocomplete="off" placeholder="Try “PSY 2”, “marketing”, or “film”" aria-label="Search the course catalog"><div id="mres" class="sresults"></div>`);
  const q = $('#mq'), res = $('#mres'), term = fromKey(termKey);
  const draw = () => {
    const list = searchCatalog(q.value);
    res.innerHTML = list.map(c => { const ok = offeredIn(c.code, term), pre = preStatus(c);
      return `<div class="sres"><div class="info"><b>${c.code} — ${esc(c.t)}</b><div class="chips">${chip(`${c.min === c.max ? c.min : c.min + '–' + c.max} cr.`, 'slate')}${ok ? chip(`Runs ${term.season}`, 'ok') : chip(`Not usually ${term.season}`, 'warn')}${c.rules.length && !pre.ok ? chip(`Needs ${pre.missing.map(a => a.join(' or ')).join(', ')}`.slice(0, 40), 'warn') : ''}</div></div><button class="btn soft" data-addc="${c.code}">Add</button></div>`; }).join('') || (q.value.trim().length > 1 ? '<p class="small">No matches.</p>' : '');
    res.querySelectorAll('[data-addc]').forEach(b => b.onclick = () => { M.added = M.added.filter(a => a.code !== b.dataset.addc); M.added.push({ code: b.dataset.addc, term: termKey }); closeModal(); render(); toast(`Added ${b.dataset.addc} to ${termKey}`); });
  };
  let tm; q.oninput = () => { clearTimeout(tm); tm = setTimeout(draw, 120); }; q.focus();
}
﻿bind[4] = () => {
  const redo = () => render();
  if (typeof syncSetupFromMap === 'function' && syncSetupFromMap()) { render(); return; }   // changes made right on the map show in Settings too (a moved term abroad re-renders once)
  bindPlanTerm(); bindDrag(); bindMinors();
  const adj = document.querySelector('#view .gadjust'); if (adj) adj.ontoggle = () => { S.adjustOpen = adj.open; };
  $('#mStart').onchange = e => { M.start = e.target.value || null; M.target = null; S.fourOk = false; redo(); };
  const dms = $('#mDm'); if (dms) dms.onchange = e => { M.dm = e.target.value || null; render(); };
  document.querySelectorAll('[data-termcr]').forEach(i => { i.onclick = e => e.stopPropagation(); i.onchange = () => { const v = Math.max(0, Math.min(24, Math.round(+i.value))); if (i.value === '' || isNaN(v) || v === MAP.perTerm) delete M.termCr[i.dataset.termcr]; else M.termCr[i.dataset.termcr] = v; render(); }; });
  document.querySelectorAll('[data-termreset]').forEach(b => b.onclick = () => { delete M.termCr[b.dataset.termreset]; render(); });
  const mf = $('#mFour'); if (mf) mf.onclick = () => fourPopup();
  bindPaths();
  document.querySelectorAll('[data-mcr]').forEach(b => b.onclick = () => { M.perTerm = +b.dataset.mcr; S.fourOk = false; redo(); });
  $('#mCr').onchange = e => {
    const cap = M.overload ? PSU_LIMITS.overloadAdviser : PSU_LIMITS.maxNoApproval, want = +e.target.value || 15, v = Math.max(4, Math.min(cap, want));
    M.perTerm = v; S.fourOk = false; redo();
    if (want > cap) toast(M.overload ? `${cap} credits is the most CampusPath plans, even with an overload.` : `Above ${cap} credits PSU needs overload approval. Turn on “I’ll request an overload” under the paths to plan more.`);
  };
  const ms = $('#mSummer'); if (ms) ms.onchange = e => { M.summer = e.target.checked; redo(); };
  const ml = $('#mLang'); if (ml) ml.onchange = e => { S.langAnyPath = e.target.checked; redo(); };
  const rp = $('#mResetPath'); if (rp) rp.onclick = resetPath;
  document.querySelectorAll('#view [data-mid]').forEach(b => b.onclick = () => mapItemModal(b.dataset.mid));
  document.querySelectorAll('[data-addterm]').forEach(b => b.onclick = () => mapAddModal(b.dataset.addterm));
  document.querySelectorAll('[data-holdterm]').forEach(b => b.onclick = () => holderModal(b.dataset.holdterm));
  const me = $('#mEvening'); if (me) me.onclick = () => eveningCheck();     // later terms: past patterns and projections (schedule.js)
  const mw = $('#mWeek'); if (mw) mw.onclick = () => go(3, false, true);
  if (settleId) { const el = document.querySelector(`.mitem[data-mid="${CSS.escape(settleId)}"]`); if (el) el.classList.add('settle'); settleId = null; }
  // "show me": each click goes to the next class still to choose (open or suggested), top to bottom, then starts over
  let nextOpen = 0;
  document.querySelectorAll('[data-jumpopen]').forEach(b => b.onclick = () => {
    const els = MAP.items.filter(i => MAP.placed.has(i.id) && ['open', 'suggested'].includes(slotState(i))).map(i => document.querySelector(`.mitem[data-mid="${CSS.escape(i.id)}"]`)).filter(Boolean)
      .sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1);
    if (!els.length) return; const el = els[nextOpen++ % els.length];
    el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  });   // next term's weekly schedule (schedule.js)
  $('#mSave').onclick = () => saveMapPrefs(false);
  document.querySelectorAll('[data-noteterm]').forEach(b => b.onclick = e => { e.stopPropagation(); termNoteModal(b.dataset.noteterm); });
  bindNoteFields($('#view .nplan'));
};
