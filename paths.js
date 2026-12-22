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
// a limit setting changed: the paths that depend on it start from their new settings (edits to classes stay)
function refreshPathLoad(p) {
  const d = pathDefaults(p), set = st => { st.perTerm = d.perTerm; st.summer = d.summer; };
  if (M.path === p) set(M); else if (M.pathState[p]) set(M.pathState[p]);
}

/* ---------- running a path that isn't on screen ---------- */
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
const numWord = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][n] || String(n);
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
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
function tradeoff(s) {
  if (s.p === 'faster') {
    const parts = [s.heavyN ? `${capFirst(numWord(s.heavyN))} ${s.heavy}-credit term${s.heavyN > 1 ? 's' : ''}` : `Terms up to ${s.heavy} credits`];
    if (s.summers) parts.push(`${numWord(s.summers)} summer${s.summers > 1 ? 's' : ''}`);
    return `${parts.join(' and ')}${s.summers ? '; summer classes may be fewer and aid can work differently, so check with Financial Aid' : ''}.${s.over ? ` ${s.over > 1 ? 'Terms' : 'A term'} over ${PSU_LIMITS.maxNoApproval} credits need${s.over > 1 ? '' : 's'} overload approval from your adviser.` : ''}${M.overload && !s.over && s.perTerm <= PSU_LIMITS.maxNoApproval ? ` An overload wouldn’t get you there sooner, so Faster stays at ${PSU_LIMITS.maxNoApproval} or fewer.` : ''}`;
  }
  if (s.p === 'relaxed') return `${s.avg < 15 ? 'Below 15 credits a term; stay at full-time (12+) if you rely on financial aid, a visa, or insurance that requires it.' : 'Lighter terms than Standard.'}${s.under ? ` ${capFirst(numWord(s.under))} term${s.under > 1 ? 's are' : ' is'} part-time (under ${PSU_LIMITS.fullTime} credits), which can affect aid, a student visa, insurance or housing.` : ''} Upper-division major classes are spread out, at most two a term.`;
  return `${s.summers ? `Uses ${numWord(s.summers)} summer${s.summers > 1 ? 's' : ''}` : 'No summers'}; about ${s.avg} credits a term.${s.over ? ` ${capFirst(numWord(s.over))} term${s.over > 1 ? 's' : ''} over ${PSU_LIMITS.maxNoApproval} credits need${s.over > 1 ? '' : 's'} overload approval.` : ''}`;
}

/* ---------- the cards above the map ---------- */
function pathCards() {
  const all = PATHS.map(x => pathStats(x.id)), by = Object.fromEntries(all.map(s => [s.p, s])), std = by.standard;
  const dl = M.target ? fromKey(M.target) : null;
  const note = s => {
    if (s.short) return `<b>Doesn’t finish within the terms this map can show.</b>`;
    if (s.p === 'standard' || std.short) return '';
    const d = tkey(s.grad) - tkey(std.grad), n = termsBetween(d < 0 ? s.grad : std.grad, d < 0 ? std.grad : s.grad);
    if (s.p === 'faster') return d < 0 ? `<b>Graduates ${n} term${n > 1 ? 's' : ''} earlier</b> (${tKey(s.grad)} instead of ${tKey(std.grad)}).` : `<b>Matches Standard.</b> ${esc(capFirst(whyEarliest(s)))} means ${tKey(s.grad)} is the earliest CampusPath can find, so Faster matches Standard.`;
    return d > 0 ? `<b>Adds ${n || 1} term${n > 1 ? 's' : ''}</b> (${tKey(s.grad)}).` : `<b>Matches Standard.</b> Even at lighter terms, everything still fits by ${tKey(s.grad)}, so Relaxed graduates at the same time as Standard, with lighter terms.`;
  };
  const card = s => { const x = PATHS.find(y => y.id === s.p), on = s.p === M.path, miss = dl && (s.short || tkey(s.grad) > tkey(dl));
    return `<button class="ptab${on ? ' on' : ''}" role="tab" aria-selected="${on}" data-path="${s.p}">
     <span class="row"><span class="h3">${x.name}</span>${on ? chip('Your map', 'ok') : ''}${miss ? chip(`Misses ${tKey(dl)}`, 'bad') : dl ? chip(`Meets ${tKey(dl)}`, 'teal') : ''}</span>
     <span class="pgrad"><b>${s.short ? 'Later than shown' : tKey(s.grad)}</b><span class="small">graduation</span></span>
     <span class="pfacts small">${s.terms} term${s.terms === 1 ? '' : 's'} left · about ${s.avg} cr. a term, up to ${s.heavy} · ${s.summers ? `${s.summers} summer${s.summers > 1 ? 's' : ''}` : 'no summers'}</span>
     ${note(s) ? `<span class="pnote small">${note(s)}</span>` : ''}
     <span class="ptrade small">${esc(tradeoff(s))}</span></button>`; };
  const fullNote = !M.partTime ? `Relaxed stays at ${PSU_LIMITS.fullTime}+ credits (full-time)` : `Relaxed plans ${PSU_LIMITS.halfTimeMax} credits a term (PSU’s half-time range is 6–8)`;
  return `<section class="paths" aria-label="Graduation paths">
   <div class="phead"><h2 class="h2">Pick a path</h2><p class="small" style="margin:0">Three versions of your map. The one you pick is your Graduation Map; each keeps its own changes while this page is open. Your class choices and placeholders apply to all three.</p></div>
   <div class="ptabs" role="tablist">${all.map(card).join('')}</div>
   <div class="psets">
    <label class="target"><span class="small">I need to graduate by… (optional)</span><select class="ctl" id="mTarget"><option value="">No deadline</option>${deadlineOpts().map(t => `<option ${M.target === tKey(t) ? 'selected' : ''}>${tKey(t)}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" id="mOverload" ${M.overload ? 'checked' : ''}><span><b>I’ll request an overload</b><span class="small"> Faster may plan up to ${PSU_LIMITS.overloadAdviser} credits</span></span></label>
    <label class="check"><input type="checkbox" id="mPartTime" ${M.partTime ? 'checked' : ''}><span><b>Part-time is OK</b><span class="small"> Relaxed may go below ${PSU_LIMITS.fullTime} credits</span></span></label>
   </div>
   <details class="small psrc"><summary>PSU credit limits</summary><p class="small" style="margin:4px 0 0">More than ${PSU_LIMITS.maxNoApproval} credits a term is an <a href="${PSU_LIMITS.overloadUrl}" target="_blank" rel="noopener">academic overload ↗</a>; 22–25 credits need your academic program adviser’s approval on PSU’s Overload Approval Form before the term, and 26 or more need an Academic Requirements Committee petition. Below ${PSU_LIMITS.fullTime} credits is part-time (<a href="${PSU_LIMITS.statusUrl}" target="_blank" rel="noopener">Enrollment ↗</a>). The Bulletin doesn’t list a separate summer credit limit for degree students; summer is optional (“non-compulsory”) for federal aid reporting, per PSU’s Registrar. Source: PSU 2026–27 Bulletin, retrieved ${PSU_LIMITS.retrieved}. Faster never plans above ${PSU_LIMITS.maxNoApproval} unless you check “I’ll request an overload”; ${fullNote}.</p></details>
  </section>`;
}
function deadlineOpts() { const out = []; let t = { ...S.profile.nextTerm }; for (let i = 0; i < 32; i++) { out.push(t); t = nextAny(t); } return out; }
function bindPaths() {
  document.querySelectorAll('[data-path]').forEach(b => b.onclick = () => switchPath(b.dataset.path));
  const mt = $('#mTarget'); if (mt) mt.onchange = e => { M.target = e.target.value || null; render(); };
  const ov = $('#mOverload'); if (ov) ov.onchange = () => { M.overload = ov.checked; refreshPathLoad('faster'); render(); };
  const pt = $('#mPartTime'); if (pt) pt.onchange = () => { M.partTime = pt.checked; refreshPathLoad('relaxed'); render(); };
  const rp = $('#mResetPath'); if (rp) rp.onclick = resetPath;
}
// one line on the advisor copy (and Part 4's printout): the chosen path and what the other two would give
function pathLine() {
  const others = PATHS.filter(x => x.id !== M.path).map(x => { const s = pathStats(x.id); return `${x.name} would finish ${s.short ? 'later than the map shows' : tKey(s.grad)} (about ${s.avg} cr./term${s.summers ? `, ${s.summers} summer${s.summers > 1 ? 's' : ''}` : ''})`; });
  return `Path: ${PATHS.find(x => x.id === M.path).name}. ${others.join('; ')}.`;
}
