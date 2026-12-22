/* =====================================================================
   THREE GRADUATION PATHS: Faster · Standard · Relaxed
   Instead of asking when to graduate, the map shows three versions, the
   same way the next-term planner shows options. Picking one makes it the
   student's map; drag and drop, the helper and minors work on it.
   · Each path keeps its own edits (moves, added classes, edited term
     credits, credits per term, summers) while the page is open.
   · Choices ("Choose a class") and placeholders are the student's facts,
     so they're shared by all three paths, as are pending claims.
   Limits come from PSU's Office of the Registrar (see PSU_LIMITS); they
   are cited in the app. Nothing here is sent anywhere.
   ===================================================================== */
'use strict';
// PSU's published limits, from the 2026–27 Bulletin (pdx.smartcatalogiq.com), retrieved 2026-12-03; the Registrar's pages say the same.
const PSU_LIMITS = {
  maxNoApproval: 21,           // Bulletin, Academic Credit: "more than 21 credits per term are considered to be in academic overload"
  overloadAdviser: 25,         // 22–25: academic program adviser, Overload Approval Form, before the term; 26+: ARC petition
  fullTime: 12,                // Bulletin, Enrollment: part-time is "fewer than 12 credit hours for undergraduates"
  halfTimeMax: 8,              // half-time 6–8 (Registrar, Enrollment Status)
  retrieved: '2026-12-03',
  overloadUrl: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/academic-records-and-credit/academic-credit',
  statusUrl: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/enrollment',
};
const PATHS = [
  { id: 'faster', name: 'Faster', blurb: 'Heavier terms and summers, prerequisite chains started as early as possible.' },
  { id: 'standard', name: 'Standard', blurb: 'About 15 credits a term, no summers: PSU’s usual four-year pace (180 credits over 12 terms).' },
  { id: 'relaxed', name: 'Relaxed', blurb: 'Lighter terms with room for work and life, harder classes spread apart.' },
];
const PATH_FIELDS = ['moves', 'added', 'termCr', 'perTerm', 'summer'];
const pathSnap = () => JSON.parse(JSON.stringify(Object.fromEntries(PATH_FIELDS.map(f => [f, M[f]]))));
const blankEdits = () => ({ moves: {}, added: [], termCr: {} });
const RELAXED_CR = () => M.partTime ? PSU_LIMITS.halfTimeMax : PSU_LIMITS.fullTime;
// a class counted as "hard" for spreading out on the Relaxed path: upper-division major or option core
const isHardClass = it => (it.kind === 'major' || it.kind === 'option') && !!it.code && num(it.code) >= 300;

/* ---------- each path's starting settings ---------- */
function pathKey() {
  const P = S.profile;
  return JSON.stringify([P && (P.major || '') + (P.earned || 0) + (P.nextTerm ? tKey(P.nextTerm) : ''), M.picks, M.holders, M.overload, M.target, M.start, M.dm, M.minorLate,
    (P && P.claims || []).map(c => c.label), [...(P && P.out || [])], S.langAnyPath, (P && P.minors || []).length, S.nowOnly, S.modes, M.spreadHard]);
}
let FAST_MEMO = { key: null, val: null };
// Faster: the earliest finish CampusPath can find within PSU's no-approval maximum (or the adviser-approved maximum with
// "I'll request an overload"), then the lightest load that still gets there. Summers are used only when they help.
function fasterDefaults() {
  const key = pathKey(); if (FAST_MEMO.key === key) return { ...blankEdits(), ...FAST_MEMO.val };
  const max = M.overload ? PSU_LIMITS.overloadAdviser : PSU_LIMITS.maxNoApproval, saved = pathSnap(), oldPath = M.path, runs = [];
  try {
    for (const summer of [true, false]) {
      Object.assign(M, blankEdits(), { perTerm: max, summer }); M.path = 'faster';
      const ctx = mapCtx(), at = n => { const r = placeMap(ctx, 99, { perTerm: n, moves: {}, termCr: {} }); return { n, summer, end: r.unplaced.length || r.creditShort ? Infinity : tkey(ctx.terms[Math.max(0, r.gradIdx)]) }; };
      const best = at(max); let pick = best;
      if (best.end < Infinity) for (let n = 15; n < max; n++) { const r = at(n); if (r.end <= best.end) { pick = r; break; } }
      runs.push(pick);
    }
  } finally { Object.assign(M, saved); M.path = oldPath; }
  runs.sort((a, b) => a.end - b.end || a.n - b.n || a.summer - b.summer);              // earliest finish, then the lightest terms, then no summers
  FAST_MEMO = { key, val: { perTerm: runs[0].n, summer: runs[0].summer } };
  return { ...blankEdits(), ...FAST_MEMO.val };
}
function pathDefaults(p) {
  if (p === 'faster') return fasterDefaults();
  if (p === 'relaxed') return { ...blankEdits(), perTerm: RELAXED_CR(), summer: false };
  return { ...blankEdits(), perTerm: 15, summer: false };
}

/* ---------- switching, resetting ---------- */
function switchPath(p) {
  if (p === M.path) return;
  M.pathState[M.path] = pathSnap();
  Object.assign(M, M.pathState[p] || pathDefaults(p)); M.path = p;
  render(); toast(`${PATHS.find(x => x.id === p).name} path${M.pathState[p] ? ', with your edits' : ''}`);
}
function pathEdited() { const d = pathDefaults(M.path); return Object.keys(M.moves).length || M.added.length || Object.keys(M.termCr).length || (M.perTerm != null && M.perTerm !== d.perTerm) || !!M.summer !== !!d.summer; }
function resetPath() { Object.assign(M, pathDefaults(M.path)); delete M.pathState[M.path]; render(); toast(`${PATHS.find(x => x.id === M.path).name} path reset`); }
function pathRun(p) {
  if (p === M.path && MAP) return { ctx: MAP.ctx, R: MAP, st: pathSnap() };
  const st = M.pathState[p] || pathDefaults(p), saved = pathSnap(), oldPath = M.path;
  try { Object.assign(M, JSON.parse(JSON.stringify(st))); M.path = p; const ctx = mapCtx(); return { ctx, R: p === 'faster' ? placeMap(ctx, 99) : pickMap(ctx), st }; }
  finally { Object.assign(M, saved); M.path = oldPath; }
}
function pathStats(p) {
  const { ctx, R, st } = pathRun(p), g = Math.max(0, R.gradIdx), terms = ctx.terms;
  // a term's load = its required classes plus the open credits filled with electives; the final term holds only what's left
  const load = terms.slice(0, g + 1).map((t, k) => ({ t, k, cr: k < g || R.creditIdx >= g ? Math.max(R.used[k], R.cap[k]) : R.used[k] })).filter(x => x.cr > 0);
  const crs = load.map(x => x.cr), heavy = Math.max(0, ...crs);
  return { p, ctx, R, st, grad: terms[g], short: R.unplaced.length > 0 || R.creditShort, terms: load.length, avg: crs.length ? Math.round(crs.reduce((s, x) => s + x, 0) / crs.length) : 0,
    heavy, heavyN: crs.filter(x => x >= 18).length, summers: load.filter(x => x.t.season === 'Summer').length, over: crs.filter(x => x > PSU_LIMITS.maxNoApproval).length,
    under: crs.filter(x => x < PSU_LIMITS.fullTime).length, perTerm: st.perTerm || ctx.perTerm };
}
// regular (fall, winter, spring) terms between two graduation terms
function termsBetween(a, b) { let n = 0, t = { ...a }; const end = tkey(b); while (tkey(t) < end && n < 60) { t = nextAny(t); if (t.season !== 'Summer') n++; } return n; }
// what sets the earliest possible graduation, in plain words
function whyEarliest(s) {
  const R = s.R, ctx = s.ctx;
  if (R.creditIdx >= 0 && R.creditIdx >= R.reqIdx) return `reaching PSU’s ${ctx.total}-credit total`;
  const last = R.items.filter(i => R.placed.get(i.id) === R.reqIdx && !i.optional && !i.holder);
  const chainOf = it => { const out = [it]; let cur = it; for (let guard = 0; cur.deps.length && guard < 12; guard++) { const d = cur.deps.map(x => R.byId.get(x)).filter(x => x && R.placed.has(x.id)).sort((a, b) => R.placed.get(b.id) - R.placed.get(a.id))[0]; if (!d) break; out.unshift(d); cur = d; } return out; };
  const best = last.map(chainOf).sort((a, b) => b.length - a.length)[0];
  if (best && best.length >= 3) { const subj = (best[best.length - 1].code || '').split(' ')[0]; return `your ${subj ? subj + ' ' : ''}prerequisite chain (${best.filter(x => x.code).map(x => x.code).slice(-5).join(' → ')})`; }
  const it = last[0];
  if (it && it.season && it.label) return `the ${it.label.replace(/ \d.*$/, '')} sequence, which runs in set terms`;
  if (it && it.code && seasonsLabel(it.code)) return `${it.code} running ${seasonsLabel(it.code).replace(' only', '')} only`;
  if (it && it.minStand) return `${itemTitle(it)} needing ${LEVELS[it.minStand].toLowerCase()} standing`;
  return 'when your last required classes are offered';
}
function deadlineOpts() { const out = []; let t = { ...S.profile.nextTerm }; for (let i = 0; i < 32; i++) { out.push(t); t = nextAny(t); } return out; }
function bindPaths() { document.querySelectorAll('[data-path]').forEach(b => b.onclick = () => switchPath(b.dataset.path)); }
// one line on the advisor copy (and Part 4's printout): the chosen path and what the other two would give
function pathLine() {
  const others = PATHS.filter(x => x.id !== M.path).map(x => { const s = pathStats(x.id); return `${x.name} would finish ${s.short ? 'later than the map shows' : tKey(s.grad)} (about ${s.avg} cr./term${s.summers ? `, ${s.summers} summer${s.summers > 1 ? 's' : ''}` : ''})`; });
  return `Path: ${PATHS.find(x => x.id === M.path).name}. ${others.join('; ')}.`;
}
