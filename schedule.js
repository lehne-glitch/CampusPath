/* =====================================================================
   CURRENT TERM (weekly schedule builder) · #plan/current-term
   Opened from the big button on the Graduation Map's next-term box. First a
   few questions in a pop-up (format, which classes, what else takes your
   time, the can't / prefer-not times, breaks and days), then this page.
   For the classes in that box, it picks
   a section of each course that fits every hard limit and scores best on
   the student's preferences, and shows two or three different weeks.

   · Sections come from data/psu-offerings.js, the per-section fields that
     seats.js documents (days, b/e times, start/end dates, link letters,
     seats). A snapshot without them says so instead of guessing times.
   · Linked sections (Banner link letters) are taken together: one section
     of each type with the same letters. Labs that are separate courses
     (CH 227Z for CH 221Z) come in as their own course, paired by the
     catalog's corequisites (app.js matesOf / togetherIn).
   · A course that doesn't fit: if the graduation map (map.js dropEffect) on
     the chosen path says it can move without delaying graduation or a
     prerequisite chain, or another course fills the same requirement, the
     change is made quietly and listed under "What changed" with Undo.
     Otherwise it stops and asks. A required course is never changed in a
     way that costs time without the student agreeing.
   · Availability stays in this page. It's saved in the browser only when
     the student clicks "Save my times", wrapped in try/catch.
   · Buildings and rooms are never shown (PSU's class search returns "NA").
   ===================================================================== */
'use strict';
const WK_DAYS = ['M', 'T', 'W', 'R', 'F', 'S'];
const WK_START = 7 * 60, WK_END = 22 * 60, WK_STEP = 30, WK_SLOTS = (WK_END - WK_START) / WK_STEP;
const WK_STORE = 'cp-week-times';
const WK_PRESETS = [
  { id: 'mornings', grid: true, label: 'Mornings only', why: 'Prefer not after noon', apply: () => wkFill(WK_DAYS, 12 * 60, WK_END, 'p') },
  { id: 'evenings', grid: true, label: 'Evenings only', why: 'Prefer not before 4 pm', apply: () => wkFill(WK_DAYS, WK_START, 16 * 60, 'p') },
  { id: 'nofri', grid: true, label: 'No Fridays', why: 'Prefer not on Fridays', apply: () => wkFill(['F'], WK_START, WK_END, 'p') },
  { id: 'online', label: 'Online when possible', why: 'Prefers online sections', apply: () => { W.fmt = 'online'; } },
  { id: 'fewdays', label: 'Fewest days on campus', why: 'Packs classes into fewer days', apply: () => { W.fewDays = true; } },
];
// grid: "M:3" (day:half-hour slot) → 'h' (hard limit, "can't") or 'p' (preference, "rather not")
const W = { grid: {}, paint: 'h', fmt: 'any', minBreak: 0, maxDays: 0, fewDays: false,
  lock: {}, relax: {}, swap: {}, out: {}, extra: [], noAuto: {}, changes: [], sel: 0, memo: null, icsNote: null };
(function wkLoad() { try { const v = JSON.parse(localStorage.getItem(WK_STORE) || 'null'); if (v && typeof v === 'object') for (const k of ['grid', 'fmt', 'minBreak', 'maxDays', 'fewDays']) if (v[k] != null) W[k] = v[k]; } catch (e) { /* nothing saved */ } })();
function wkSave() { try { localStorage.setItem(WK_STORE, JSON.stringify({ grid: W.grid, fmt: W.fmt, minBreak: W.minBreak, maxDays: W.maxDays, fewDays: W.fewDays })); toast('Your times are saved in this browser'); } catch (e) { toast('Couldn’t save in this browser. Your times stay while this page is open'); } }
function wkFill(days, from, to, kind) { for (const d of days) for (let k = 0; k < WK_SLOTS; k++) { const s = WK_START + k * WK_STEP; if (s >= from && s < to && !W.grid[`${d}:${k}`]) W.grid[`${d}:${k}`] = kind; } }
const wkHasTimes = () => Object.keys(W.grid).length > 0;
const wkTerm = () => S.profile && S.profile.nextTerm;
const wkMin = t => /^\d{3,4}$/.test(t || '') ? +String(t).slice(0, -2) * 60 + +String(t).slice(-2) : null;
const wkClock = m => clock(`${Math.floor(m / 60)}${String(m % 60).padStart(2, '0')}`);
const wkDayName = d => DAY_NAMES[d] || d;

/* ---------- the term questions: asked before the Current term page, one per screen (same pop-up style as setup.js) ---------- */
// Answers live in memory only (privacy rule). Times can be saved in this browser by an explicit click on the page.
const TQ = { done: false, step: 0, a: null, draft: null, mode: 'first' };   // mode 'edit': one answer changed from Settings
const TQ_FMT = { P: 'inperson', O: 'online', H: 'hybrid' };
function tqDefaults() { return { format: { inperson: 'P', online: 'O', hybrid: 'H' }[W.fmt] || 'mix', fmt: ['P', 'H', 'O'], reg: S.nowOnly ? 'now' : 'proj', work: ['none'], workNote: '' }; }
function tqQuestions() {
  const t = termName(wkTerm());
  return [
    { id: 'format', q: 'What class format works for you?', help: `For ${t}. CampusPath picks sections in this format first.`, opts: [
      ['P', 'Prefer in-person'], ['O', 'Prefer online'], ['H', 'Prefer hybrid'], ['mix', 'Any mix is fine'], ['other', 'Only certain formats', 'Sections in other formats are left out']] },
    { id: 'reg', q: `Which ${t} classes?`, help: 'PSU posts each term’s sections a few weeks before registration.', opts: [
      ['now', 'Only classes open for registration now'], ['proj', 'Include classes not posted yet', 'Marked “Projected”']] },
    { id: 'work', q: 'What else takes your time this term?', help: 'Pick all that apply. You’ll mark the hours on the next screen.', multi: true, opts: [
      ['none', 'Nothing else'], ['part', 'Part-time job'], ['full', 'Full-time job'], ['intern', 'An internship'], ['other', 'Other']] },
    { id: 'times', q: 'When can’t you take classes?', help: 'Drag over times. Can’t is a hard limit; Prefer not is a preference CampusPath tries to avoid.', grid: true },
    { id: 'week', q: 'Breaks and days on campus', help: 'Preferences, not limits: CampusPath picks the best fit it can.', prefs: true },
  ];
}
const tqPicked = (q, a, v) => q.multi ? workList(a).includes(v) : a[q.id] === v;
function tqExtra(q, a, v) {
  if (q.id === 'format' && v === 'other') return `<div class="sextra">${MODE_PICK.map(([m, l]) => `<label class="check"><input type="checkbox" data-tqfmt="${m}" ${a.fmt.includes(m) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  if (q.id === 'work' && (v === 'part' || v === 'full')) return '<div class="sextra"><small class="small">Mark your work hours as <b>Can’t</b> on the next screen.</small></div>';
  if (q.id === 'work' && v === 'intern') return '<div class="sextra"><small class="small">Mark its hours as <b>Can’t</b> on the next screen. If it’s for credit, add it to your Graduation Map as a placeholder so its credits count.</small></div>';
  if (q.id === 'work' && v === 'other') return `<div class="sextra"><input type="text" data-tqk="workNote" maxlength="200" placeholder="Tell us more" value="${esc(a.workNote)}" aria-label="Other: tell us more"></div>`;
  return '';
}
// the "when can't you" grid: what dragging marks, and the week
// (the quick presets, Mornings only / Evenings only / No Fridays, are off for now: WK_PRESETS stays, set TQ_PRESETS to true to show them again)
const TQ_PRESETS = false;
function tqTimesHTML() {
  const pre = TQ_PRESETS ? WK_PRESETS.filter(p => p.grid) : [];
  return `${pre.length ? `<div class="chips" role="group" aria-label="Quick presets">${pre.map(p => `<button class="pill" data-preset="${p.id}" title="${esc(p.why)}">${esc(p.label)}</button>`).join('')}</div>` : ''}
   <div class="seg wkpaint" role="radiogroup" aria-label="What dragging marks">${[['h', 'Can’t'], ['p', 'Prefer not'], ['', 'Erase']].map(([k, l]) => `<button role="radio" aria-checked="${W.paint === k}" class="${W.paint === k ? 'on' : ''}" data-paint="${k}">${l}</button>`).join('')}</div>
   ${wkGridHTML()}
   <div class="acts"><button class="btn ghost" id="wkClear">Clear my times</button></div>`;
}
function tqPrefsHTML() {
  return `<div class="wkprefs">
    <label><span class="small">Break between classes, at least</span><select class="ctl" id="wkBreak">${[[0, 'No preference'], [15, '15 min'], [30, '30 min'], [60, '1 hour']].map(([v, l]) => `<option value="${v}" ${W.minBreak === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label><span class="small">Days on campus, at most</span><select class="ctl" id="wkDays">${[[0, 'No preference'], [2, '2 days'], [3, '3 days'], [4, '4 days'], [5, '5 days']].map(([v, l]) => `<option value="${v}" ${W.maxDays === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
   </div>
   <label class="check"><input type="checkbox" id="wkFew" ${W.fewDays ? 'checked' : ''}><span>Pack my classes into as few days as possible</span></label>`;
}
function tqOpen(at, mode) {
  TQ.mode = mode || 'first';
  if (!S.profile || !wkTerm()) return;
  if (!TQ.a) TQ.a = tqDefaults();
  TQ.draft = JSON.parse(JSON.stringify(TQ.a)); TQ.draft.work = workList(TQ.draft);
  TQ.step = typeof at === 'number' ? at : 0; tqDraw();
}
function tqDraw() {
  const qs = tqQuestions(), i = TQ.step, a = TQ.draft, q = qs[i], last = i === qs.length - 1;
  const body = q.grid ? tqTimesHTML() : q.prefs ? tqPrefsHTML()
    : `<div class="sopts" role="${q.multi ? 'group' : 'radiogroup'}" aria-labelledby="sQ">${q.opts.map(([v, l, sub]) => `<label class="sopt"><input type="${q.multi ? 'checkbox' : 'radio'}" name="tv" value="${v}" ${tqPicked(q, a, v) ? 'checked' : ''}><span>${esc(l)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></label>${tqPicked(q, a, v) ? tqExtra(q, a, v) : ''}`).join('')}</div>`;
  openModal(`<div class="sprog"><div class="mhead"><span class="small">${termName(wkTerm())} · ${i + 1} of ${qs.length}</span><button class="x" data-close aria-label="Close">✕</button></div><div class="sbarx" role="progressbar" aria-valuemin="1" aria-valuemax="${qs.length}" aria-valuenow="${i + 1}"><i style="width:${(i + 1) / qs.length * 100}%"></i></div></div>
   <div class="sq"><h2 id="sQ">${esc(q.q)}</h2><p class="small" style="margin:4px 0 0">${esc(q.help)}</p></div>
   ${body}
   <p class="serr hidden" id="sErr" role="alert"></p>
   <div class="snav">${i ? '<button class="btn ghost" id="sBack">Back</button>' : '<span></span>'}<button class="btn primary" id="sNext">${TQ.mode === 'edit' ? 'Save' : last ? 'Show my schedules' : 'Next'}</button></div>`);
  const md = document.querySelector('#modalRoot .modal'); if (md && md.classList) md.classList.add('setup', 'tq');
  const root = $('#modalRoot');
  // "Nothing else" clears the rest; part-time and full-time job exclude each other
  const toggle = (v, on) => { let w = workList(a).filter(x => x !== v); if (on) { w = v === 'none' ? [] : w.filter(x => x !== 'none' && !(v === 'part' && x === 'full') && !(v === 'full' && x === 'part')); w.push(v); } return w.length ? w : ['none']; };
  root.querySelectorAll('input[name="tv"]').forEach(r => r.onchange = () => { tqRead(q); a[q.id] = q.multi ? toggle(r.value, r.checked) : r.value; tqDraw(); const f = document.querySelector(`#modalRoot input[name="tv"][value="${r.value}"]`); if (f) f.focus(); });
  if (q.grid) {
    root.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { WK_PRESETS.find(x => x.id === b.dataset.preset).apply(); W.memo = null; tqDraw(); });
    root.querySelectorAll('[data-paint]').forEach(b => b.onclick = () => { W.paint = b.dataset.paint; root.querySelectorAll('[data-paint]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); });
    wkBindGrid(() => { W.memo = null; });
    const clr = $('#wkClear'); if (clr) clr.onclick = () => { W.grid = {}; W.memo = null; tqDraw(); const f = $('#wkClear'); if (f) f.focus(); };   // empties the grid: no Can’t or Prefer not times
  }
  const bk = $('#sBack'); if (bk) bk.onclick = () => { tqRead(q); TQ.step--; tqDraw(); };
  $('#sNext').onclick = () => {
    tqRead(q); const err = tqError(q, a); if (err) { const e = $('#sErr'); e.textContent = err; e.classList.remove('hidden'); return; }
    if (last || TQ.mode === 'edit') return tqFinish();
    TQ.step++; tqDraw();
  };
}
// The Current term page opens straight to schedules built on sensible defaults; on the first visit this panel sits on
// top of them, and every change rebuilds the schedules below right away. "Looks good" folds it away (Settings keeps it all).
function tqTuneCard() {
  if (!TQ.tuneOpen) return '';
  const a = TQ.a, t = termName(wkTerm()), qs = tqQuestions(), row = id => {
    const q = qs.find(x => x.id === id);
    return `<fieldset class="qrow"><legend>${esc(q.q)}</legend><div class="qpills" role="${q.multi ? 'group' : 'radiogroup'}">${q.opts.map(([v, l, sub]) => `<label class="qpill"${sub ? ` title="${esc(sub)}"` : ''}><input type="${q.multi ? 'checkbox' : 'radio'}" name="tune-${id}" data-tune="${id}" value="${v}" ${tqPicked(q, a, v) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>${q.opts.filter(([v]) => tqPicked(q, a, v)).map(([v]) => tqExtra(q, a, v)).join('')}</fieldset>`;
  };
  const marked = Object.keys(W.grid || {}).length;
  return `<div class="card tune" id="tqTune"><div class="tunehead"><div><h2 class="h2" style="margin:0">Fit ${t} to your life</h2><p class="small" style="margin:4px 0 0">Your schedules below already work with these. Change anything and they update right away.</p></div><button class="btn primary" id="tqDone" title="Hide these questions. They stay in Settings.">Looks good</button></div>
    ${row('format')}${row('reg')}${row('work')}
    <details class="qrow"${marked || TQ.gridOpen ? ' open' : ''} id="tqGrid"><summary>Times you can’t take classes${marked ? '' : ' (work, commute, family…)'}</summary>${tqTimesHTML()}</details>
    <fieldset class="qrow"><legend>Breaks and days on campus</legend>${tqPrefsHTML()}</fieldset>
    <p class="small" style="margin:0">All of this stays in Settings, so you can change it later.</p></div>`;
}
function bindTune() {
  const box = $('#tqTune'); if (!box) return;
  const a = TQ.a, qs = tqQuestions(), keep = () => { const y = scrollY; tqApply(a); render(); scrollTo(0, y); };
  const toggle = (v, on) => { let w = workList(a).filter(x => x !== v); if (on) { w = v === 'none' ? [] : w.filter(x => x !== 'none' && !(v === 'part' && x === 'full') && !(v === 'full' && x === 'part')); w.push(v); } return w.length ? w : ['none']; };
  box.querySelectorAll('[data-tune]').forEach(r => r.onchange = () => { const q = qs.find(x => x.id === r.dataset.tune); a[q.id] = q.multi ? toggle(r.value, r.checked) : r.value; keep(); const f = document.querySelector(`[data-tune="${q.id}"][value="${r.value}"]`); if (f) f.focus(); });
  box.querySelectorAll('[data-tqfmt]').forEach(c => c.onchange = () => { a.fmt = [...box.querySelectorAll('[data-tqfmt]')].filter(x => x.checked).map(x => x.dataset.tqfmt); if (a.fmt.length) keep(); else toast('Pick at least one format'); });
  box.querySelectorAll('[data-tqk]').forEach(el => el.onchange = () => { a[el.dataset.tqk] = el.value.trim(); });
  const gd = $('#tqGrid'); if (gd) gd.ontoggle = () => { TQ.gridOpen = gd.open; };
  box.querySelectorAll('[data-paint]').forEach(b => b.onclick = () => { W.paint = b.dataset.paint; box.querySelectorAll('[data-paint]').forEach(y => { y.classList.toggle('on', y === b); y.setAttribute('aria-checked', String(y === b)); }); });
  if (box.querySelector('#tqGrid .wkgrid, #tqGrid [data-cell], #tqGrid table')) wkBindGrid(() => { W.memo = null; TQ.gridOpen = true; keep(); });
  const clr = $('#wkClear'); if (clr) clr.onclick = () => { W.grid = {}; W.memo = null; keep(); };
  const prefs = () => { W.minBreak = +$('#wkBreak').value; W.maxDays = +$('#wkDays').value; W.fewDays = !!$('#wkFew').checked; W.memo = null; keep(); };
  ['#wkBreak', '#wkDays', '#wkFew'].forEach(id => { const el = $(id); if (el) el.onchange = prefs; });
  $('#tqDone').onclick = () => { TQ.tuneOpen = false; render(); toast('Change these any time in Settings'); };
}
function tqRead(q) {
  const a = TQ.draft, root = $('#modalRoot'); if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('[data-tqk]').forEach(el => { a[el.dataset.tqk] = el.value.trim(); });
  if (q.id === 'format' && a.format === 'other') a.fmt = [...root.querySelectorAll('[data-tqfmt]')].filter(x => x.checked).map(x => x.dataset.tqfmt);
  if (q.prefs) { W.minBreak = +$('#wkBreak').value; W.maxDays = +$('#wkDays').value; W.fewDays = !!$('#wkFew').checked; W.memo = null; }
}
function tqError(q, a) {
  if (!q.grid && !q.prefs && !a[q.id]) return 'Choose an answer to continue.';
  if (q.id === 'format' && a.format === 'other' && !a.fmt.length) return 'Pick at least one format.';
  return '';
}
// answers → settings: format first, register-now only, then the page. Changing the format or register-now only can change
// which classes the map puts in this term's box, so the map is rebuilt too.
function tqApply(a) {
  S.modes = a.format === 'other' ? (MODE_PICK.map(([m]) => m).filter(m => a.fmt.includes(m)).join('') || 'PHO') : 'PHO';
  W.fmt = TQ_FMT[a.format] || 'any';
  S.nowOnly = a.reg === 'now';
  S.plans = []; S.sel = 0; if (typeof offMemo === 'object') offMemo.clear(); W.memo = null;
}
function tqFinish() {
  const first = !TQ.done; TQ.a = TQ.draft; tqApply(TQ.a); TQ.done = true; closeModal();
  if (S.step === 2 && !S.week) { render(); toast('Term answers updated'); return; }        // edited from Settings: stay there
  go(3, false, true);
  if (first) settingsNote(`Your ${termName(wkTerm())} schedules are ready`, 'Want to change an answer later, like your format or the times you can’t do? It’s all in Settings.');
}
function tqAnswerText(q, a) {
  if (q.multi) return workList(a).map(v => v === 'other' && a.workNote ? `Other: “${a.workNote.slice(0, 40)}”` : (q.opts.find(x => x[0] === v) || ['', v])[1]).join(', ');
  if (q.grid) { const h = Object.values(W.grid).filter(v => v === 'h').length, p = Object.values(W.grid).filter(v => v === 'p').length;
    return h || p ? [h ? `${h / 2} hour${h === 2 ? '' : 's'} can’t` : '', p ? `${p / 2} hour${p === 2 ? '' : 's'} prefer not` : ''].filter(Boolean).join(' · ') : 'Any time works'; }
  if (q.prefs) return [W.minBreak ? `Breaks of ${W.minBreak < 60 ? W.minBreak + ' min' : '1 hour'}` : '', W.maxDays ? `At most ${W.maxDays} days` : '', W.fewDays ? 'As few days as possible' : ''].filter(Boolean).join(' · ') || 'No preference';
  if (q.id === 'format' && a.format === 'other') return `Only ${MODE_PICK.filter(([m]) => a.fmt.includes(m)).map(([, l]) => l.toLowerCase()).join(' or ')}`;
  return (q.opts.find(x => x[0] === a[q.id]) || ['', '—'])[1];
}
// Settings: the term answers, each one editable (the Current term page only shows them)
function tqSettingsCard() {
  if (!S.profile || !wkTerm()) return '';
  const t = termName(wkTerm());
  if (!TQ.a) return `<p class="small setnote">Your ${t} class-time preferences show here once you plan them in <a href="#plan/current-term">Current term</a>.</p>`;
  return `<div class="card"><h2 class="h2">Current term · ${t}</h2><dl class="ssum">${tqQuestions().map((q, i) => `<div><dt>${esc(q.q)}</dt><dd>${esc(tqAnswerText(q, TQ.a))}</dd><button class="tlink" data-tqedit="${i}" aria-label="Edit: ${esc(q.q)}">Edit</button></div>`).join('')}</dl><div><button class="btn soft" id="tqGo">Open Current term</button></div></div>`;
}
function bindTqSettings() {
  const st = $('#tqStart'); if (st) st.onclick = () => go(3, false, true);
  const g = $('#tqGo'); if (g) g.onclick = () => go(3, false, true);
  document.querySelectorAll('[data-tqedit]').forEach(b => b.onclick = () => tqOpen(+b.dataset.tqedit, 'edit'));
}
// the page's right column: the answers at a glance (they're changed in Settings), and saving the times in this browser
// the foot of the Current term page: answers live in Settings, so the page only says where to change them
function tqFootNote(r) {
  const a = TQ.a || tqDefaults(), cr = (r.courses || []).reduce((s, c) => s + (c.cr || 0), 0);
  const heavy = workList(a).includes('full') && cr >= 16 ? ` A full-time job plus ${cr} credits is a very heavy week: you can move a class to a later term on your Graduation Map.` : '';
  return `<div class="note wkfoot"><span aria-hidden="true">${ic('sliders')}</span><span style="flex:1;min-width:220px">Want to change your format, the times you can’t do, or anything else? You can change it all in <b>Settings</b>.${heavy}</span><span class="acts" style="margin:0"><button class="btn soft" id="tqSettings">Open Settings</button><button class="btn ghost" id="wkSaveT">Save my times in this browser</button></span></div>`;
}

/* ---------- ways to take a course: one section of each type, linked sections together ---------- */
function wkOptions(code, term = wkTerm()) {
  const o = offering(code, term);
  if (o.st !== 'sched' || !o.x || !o.x.length) return { o, opts: null };
  const groups = new Map();
  for (const s of o.x) { const k = s.link || '_'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  const opts = [];
  for (const secs of groups.values()) {
    const byType = new Map(); for (const s of secs) { const t = s.type || 'Section'; if (!byType.has(t)) byType.set(t, []); byType.get(t).push(s); }
    let combos = [[]];
    for (const list of byType.values()) { const next = []; for (const c of combos) for (const s of list) if (next.length < 400) next.push([...c, s]); combos = next; }
    combos.forEach(c => opts.push(wkOpt(code, c)));
  }
  return { o, opts };
}
function wkOpt(code, secs) {
  const meets = secs.flatMap(s => s.days && wkMin(s.b) != null && wkMin(s.e) != null ? [...s.days].map(d => ({ d, b: wkMin(s.b), e: wkMin(s.e), sd: s.sd, ed: s.ed, s })) : []);
  const rank = { open: 0, unknown: 1, filling: 1, wait: 2, full: 3 }, seat = secs.map(x => sectionState(x)).sort((a, b) => rank[b] - rank[a])[0];
  return { code, secs, key: secs.map(s => String(s.crn)).sort().join('+'), meets, seat, noTime: secs.some(s => s.days && wkMin(s.b) == null), online: !meets.length };
}
const wkDatesMeet = (a, b) => !a.sd || !a.ed || !b.sd || !b.ed || (a.sd <= b.ed && b.sd <= a.ed);
const wkClash = (a, b) => a.d === b.d && a.b < b.e && b.b < a.e && wkDatesMeet(a, b);
const wkOptsClash = (x, y) => x.meets.some(a => y.meets.some(b => wkClash(a, b)));
// how many half-hour cells of a kind ('h' or 'p') a meeting covers
function wkHits(m, kind) { let n = 0; for (let k = 0; k < WK_SLOTS; k++) { const s = WK_START + k * WK_STEP; if (s < m.e && m.b < s + WK_STEP && W.grid[`${m.d}:${k}`] === kind) n++; } return n; }
const wkHard = opt => !W.relax[opt.code] && opt.meets.some(m => wkHits(m, 'h'));
function wkSoft(opt) {
  let p = opt.meets.reduce((s, m) => s + 3 * wkHits(m, 'p'), 0);
  for (const s of opt.secs) { if (W.fmt === 'online') p += s.m === 'O' ? 0 : s.m === 'H' ? 2 : 4; else if (W.fmt === 'inperson') p += s.m === 'O' ? 4 : s.m === 'H' ? 1 : 0; else if (W.fmt === 'hybrid') p += s.m === 'H' ? 0 : s.m === 'P' ? 1 : 2; }
  return p + { open: 0, unknown: 1, filling: 2, wait: 15, full: 25 }[opt.seat];
}
// whole-week preferences: days on campus, breaks between classes
function wkWeekCost(opts) {
  const ms = opts.flatMap(o => o.meets), days = new Set(ms.map(m => m.d)); let p = 0;
  if (W.fewDays) p += 6 * days.size;
  if (W.maxDays && days.size > W.maxDays) p += 20 * (days.size - W.maxDays);
  if (W.minBreak) for (const d of days) { const xs = ms.filter(m => m.d === d).sort((a, b) => a.b - b.b); for (let i = 1; i < xs.length; i++) if (xs[i].b - xs[i - 1].e < W.minBreak && xs[i].b >= xs[i - 1].e) p += 8; }
  return p;
}

/* ---------- search: every hard limit kept, best preference score, a course may be left out at a high cost ---------- */
const WK_SKIP = 1000;
function wkSolve(courses) {
  const order = courses.slice().sort((a, b) => a.opts.length - b.opts.length), top = [], cur = []; let nodes = 0;
  const keep = (opts, score) => { top.push({ opts: opts.slice(), score }); top.sort((a, b) => a.score - b.score); if (top.length > 60) top.pop(); };
  (function rec(i, score) {
    if (++nodes > 120000) return;
    if (top.length >= 60 && score >= top[top.length - 1].score) return;              // can't beat what's kept (the rest only adds)
    if (i === order.length) { const placed = cur.filter(o => !o.skip); keep(cur, score + wkWeekCost(placed)); return; }
    for (const o of order[i].opts) { if (cur.some(x => !x.skip && wkOptsClash(x, o))) continue; cur.push(o); rec(i + 1, score + o.soft); cur.pop(); }
    cur.push({ skip: true, code: order[i].code }); rec(i + 1, score + WK_SKIP); cur.pop();
  })(0, 0);
  const fewest = Math.min(...top.map(t => t.opts.filter(o => o.skip).length));
  const pool = top.filter(t => t.opts.filter(o => o.skip).length === fewest), pick = [];
  const shape = t => [...new Set(t.opts.flatMap(o => o.skip ? [] : o.meets.map(m => m.d)))].sort().join('');
  const diff = (a, b) => a.opts.filter(o => !o.skip && !b.opts.some(x => x.key === o.key)).length;
  for (const t of pool) { if (pick.length === 3) break; if (pick.every(p => shape(p) !== shape(t) || diff(p, t) >= 2)) pick.push(t); }
  for (const t of pool) { if (pick.length === 3) break; if (!pick.includes(t) && pick.every(p => diff(p, t) >= 1)) pick.push(t); }
  return { sols: pick, nodes, capped: nodes > 120000 };
}

/* ---------- the courses to schedule: exactly the classes in the Graduation Map's next-term box, plus any the student adds here ---------- */
const WK_KIND_COLOR = { reg: 'var(--success)', major: 'var(--primary)', option: 'var(--red)', unst: 'var(--purple)', degree: 'var(--teal)', minor: '#f08bd0', pin: 'var(--violet)', extra: 'var(--violet)' };
const WK_MAP_KIND = { reg: 'reg', major: 'major', option: 'option', unst: 'unst', minor: 'minor', added: 'pin', lang: 'degree', gened: 'degree', majorel: 'major' };
// a class keeps its Graduation Map color here (map.js KIND), so the two pages read the same
const wkColor = c => (c && c.it && typeof KIND === 'object' && KIND[c.it.kind] ? KIND[c.it.kind][1] : WK_KIND_COLOR[c && c.kind]) || 'var(--slate)';
// the placeholders in the map's next-term box (an internship, a job, study abroad): no class times, shown dotted, as on the map
function wkHolders() { let m; try { m = buildMap(); } catch (e) { return []; } return m.items.filter(i => m.placed.get(i.id) === 0 && i.kind === 'holder' && i.holder); }
function wkHoldersHTML() {
  return wkHolders().map(it => { const h = it.holder, T = typeof holderType === 'function' ? holderType(h.type) : { icon: '', label: 'Placeholder' };
    return `<div class="wkrow wkhold" style="--k:${KIND.holder[1]}"><div class="info"><div class="small"><span aria-hidden="true">${ic(T.icon)}</span> ${esc(T.label)} · placeholder</div><div class="t">${esc(h.name)} <span class="small">${it.cr} cr.</span></div>${h.note ? `<div class="small">${esc(h.note)}</div>` : ''}<div class="small">No class times: change it on your Graduation Map.</div></div></div>`; }).join('');
}
// the map's next-term box (map.js: the term at index 0 is the student's next term); placeholders like an internship aren't classes
function wkBox() {
  let m; try { m = buildMap(); } catch (e) { return []; }
  return m.items.filter(i => m.placed.get(i.id) === 0 && i.kind !== 'holder');
}
function wkCourses() {
  const out = [], seen = new Set();
  for (const it of wkBox()) {
    const kind = WK_MAP_KIND[it.kind] || 'major', label = it.reg ? 'Registered' : it.group || (KIND[it.kind] || [it.label || 'Class'])[0];
    // an open slot (a gen-ed area, an elective, a language not chosen yet): nothing to schedule until the student picks a class on the map
    // a registered class PSU processed as another course: look up the sections of the one the student registered for (FIN 218, not FIN 318)
    const ic = it.schedCode || it.code;
    if (!ic) { out.push({ code: null, label: it.label || label, cr: it.cr, kind, it }); continue; }
    if (W.out[ic]) continue;
    const code = W.swap[ic] || ic; if (seen.has(code)) continue; seen.add(code);
    out.push({ code, orig: ic, cr: code === ic ? it.cr : (course(code) || {}).cr || it.cr, kind, label, it, reg: !!it.reg, pinned: it.kind === 'added' });
  }
  for (const code of W.extra) if (!seen.has(code) && !W.out[code]) { seen.add(code); const c = course(code); out.push({ code, orig: code, cr: c ? c.cr : 0, kind: 'extra', label: 'Added on this screen', extra: true }); }
  // a lab that's its own course comes with its lecture (CH 221Z → CH 227Z), when it's in neither list yet
  for (const x of out.slice()) if (x.extra) for (const m of matesOf(x.code)) if (!seen.has(m) && course(m) && (LAB_TITLE.test(course(m).t) || course(m).cr <= 2)) { seen.add(m); out.push({ code: m, orig: m, cr: course(m).cr, kind: 'extra', label: `Goes with ${x.code}`, extra: true, mateOf: x.code }); }
  return out;
}

/* ---------- slack on the chosen path (map.js) ---------- */
// → { slack: true, to, id } when the class can move without delaying graduation or a prerequisite chain;
//   { slack: false, why, later: { to, grad } } otherwise (later = the first term it could go, at a cost)
function wkSlack(code) {
  const P = S.profile; if (P.earned == null && P.year == null) return { slack: false, why: 'CampusPath can’t check your graduation map without your earned credits or class standing' };
  let m; try { m = buildMap(); } catch (e) { return { slack: false, why: 'CampusPath couldn’t check your graduation map' }; }
  const it = [...m.byId.values()].find(i => i.code === code && !i.reg && !i.holder && m.placed.has(i.id)); if (!it) return { slack: false, why: `${code} isn’t on your graduation map, so CampusPath can’t tell what moving it would cost` };
  const k0 = m.placed.get(it.id);
  if (k0 > 0) return { slack: true, to: tKey(m.terms[k0]), id: it.id, already: true };
  // slack = it can move without pushing back graduation (dropEffect) AND without pushing back the required classes it gates
  // (the map's own "can slip N terms"; a class that gates nothing can go anywhere graduation allows)
  const deps = m.dependents.get(it.id).map(d => m.byId.get(d)).filter(Boolean), room = deps.length ? (it.slack || 0) : Infinity;
  let later = null;
  for (let j = 1; j <= Math.min(m.terms.length - 1, m.endIdx + 1); j++) {
    const e = dropEffect(it.id, j, false);
    if (e.st === 'ok' && j - k0 <= room) return { slack: true, to: tKey(m.terms[j]), id: it.id };
    if (!later && (e.st === 'ok' || e.st === 'later' || e.st === 'credits' || e.st === 'minor')) later = { to: tKey(m.terms[j]), grad: e.grad ? tKey(e.grad) : null, st: e.st === 'ok' ? 'chain' : e.st, credits: e.credits, cap: e.cap, j, id: it.id };
  }
  const why = later && later.st === 'later' ? `moving it pushes graduation from ${tKey(m.terms[Math.max(0, m.gradIdx)])} to ${later.grad}`
    : deps.length ? `it gates ${deps.slice(0, 3).map(itemTitle).join(', ')}, so moving it pushes ${deps.length > 1 ? 'those' : 'that'} later too` : 'no later term works for it on your map';
  return { slack: false, why, later, deps: deps.map(itemTitle) };
}

/* ---------- build: solve, then settle any course that doesn't fit (quietly when it has slack, else ask) ---------- */
function wkKey() { return JSON.stringify([S.profile && S.profile.major, wkTerm(), wkBox().map(i => i.code || i.id), W.grid, W.fmt, W.minBreak, W.maxDays, W.fewDays, W.lock, W.relax, W.swap, W.out, W.extra, W.noAuto, M.path, M.moves]); }
function wkBuild() {
  const key = wkKey(); if (W.memo && W.memo.key === key) return W.memo;
  let r = null;
  for (let round = 0; round < 6; round++) {
    r = wkRun();
    const auto = r.left.find(x => x.c.it && !x.c.reg && !x.c.pinned && !x.c.extra && !W.noAuto[x.c.orig]);
    if (!auto || !wkAutoFix(auto, r)) break;
  }
  r.asks = r.left.map(x => wkAsk(x, r));
  W.memo = { key: wkKey(), ...r };
  return W.memo;
}
function wkRun() {
  const term = wkTerm(), courses = wkCourses(), noData = [], pick = [], blocked = [];
  for (const c of courses) {
    if (!c.code) { noData.push({ c, why: 'pick' }); continue; }
    const { o, opts } = wkOptions(c.code, term);
    if (!opts) { noData.push({ c, o, why: o.st === 'sched' ? 'times' : o.st === 'not' ? 'not' : 'posted' }); continue; }
    let ok = opts.filter(x => !wkHard(x)); ok.forEach(x => { x.soft = wkSoft(x); });
    const lockKey = W.lock[c.code], locked = lockKey && opts.find(x => x.key === lockKey);
    if (locked) { locked.soft = wkSoft(locked); ok = [locked]; }
    ok.sort((a, b) => a.soft - b.soft); ok = ok.slice(0, 14);
    if (!ok.length) { blocked.push({ c, opts }); continue; }
    pick.push({ code: c.code, c, opts: ok, all: opts });
  }
  const res = pick.length ? wkSolve(pick) : { sols: [], nodes: 0 };
  const left = blocked.map(b => ({ c: b.c, kind: 'blocked', opts: b.opts }));
  const best = res.sols[0];
  if (best) for (const o of best.opts.filter(o => o.skip)) { const p = pick.find(x => x.code === o.code); left.push({ c: p.c, kind: 'clash', opts: p.all, ok: p.opts, with: wkClashWith(p, best) }); }
  return { term, courses, noData, pick, left, sols: res.sols, capped: res.capped, asOf: seatsAsOf(term) };
}
// which placed course takes the times this one needs
function wkClashWith(p, sol) {
  const n = new Map(); for (const o of p.opts) for (const x of sol.opts) if (!x.skip && wkOptsClash(o, x)) n.set(x.code, (n.get(x.code) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
// a course with slack: swap in another course for the same requirement, or move it on the map. Quietly, with Undo.
function wkAutoFix(x, r) {
  // never swap in a class the student didn't put in the term box: the quiet fix may only move this one to a later term
  const c = x.c, alts = [];
  for (const a of alts) {
    const { opts } = wkOptions(a, r.term); if (!opts || !opts.some(o => !wkHard(o))) continue;
    const prev = W.swap[c.orig]; W.swap[c.orig] = a; W.memo = null;
    const t = wkRun(); if (!t.left.some(y => y.c.code === a) && t.left.length < r.left.length) {
      wkChange(c.orig, `${c.code} → ${a}: ${a} fills the same requirement (${c.label}) and fits your times.`, () => { if (prev) W.swap[c.orig] = prev; else delete W.swap[c.orig]; });
      return true;
    }
    if (prev) W.swap[c.orig] = prev; else delete W.swap[c.orig];
  }
  const sl = wkSlack(c.code); if (!sl.slack) return false;
  const m = MAP, it = m.byId.get(sl.id), had = { ...M.moves }, mates = it.mates.map(d => m.byId.get(d)).filter(Boolean).map(y => y.code).filter(Boolean);
  if (!sl.already) applyMove(sl.id, sl.to);
  [c.orig, ...mates].forEach(k => { W.out[k] = { to: sl.to }; });
  wkChange(c.orig, `${c.code}${mates.length ? ` and ${mates.join(', ')}` : ''} moved to ${sl.to}: no section fits your times this term, and on your ${PATHS.find(p => p.id === M.path).name} path ${sl.already ? 'your map already plans it then' : 'it can go then without pushing back graduation or a prerequisite chain'}.`,
    () => { if (!sl.already) M.moves = had; [c.orig, ...mates].forEach(k => delete W.out[k]); });
  return true;
}
function wkChange(code, text, undo) { W.changes.push({ id: 'chg' + Date.now() + W.changes.length, code, text, undo }); W.memo = null; }
function wkUndo(id) {
  const ch = W.changes.find(x => x.id === id); if (!ch) return;
  ch.undo(); W.noAuto[ch.code] = true;                          // asked, not changed, from now on
  W.changes = W.changes.filter(x => x !== ch); W.memo = null; render(); toast(`Undone. CampusPath will ask about ${ch.code} instead`);
}
const wkMeetsText = opt => opt.meets.length ? [...new Set(opt.secs.filter(s => s.days).map(meetText))].join(' + ') : 'no set meeting time';
// the question for a course that doesn't fit and can't move for free
function wkAsk(x, r) {
  const c = x.c, n = x.opts.length, one = n === 1;
  let why;
  if (x.kind === 'blocked') why = one ? `${c.code}’s only ${x.opts[0].secs.length > 1 ? 'way to take it' : 'section'} is ${wkMeetsText(x.opts[0])}, during times you marked as can’t-do.`
    : `All ${n} ways to take ${c.code} meet during times you marked as can’t-do (${x.opts.slice(0, 3).map(wkMeetsText).join('; ')}${n > 3 ? '; …' : ''}).`;
  else why = `${c.code}’s sections that fit your times overlap ${x.with.length ? x.with.slice(0, 2).join(' and ') : 'your other classes'} (${x.ok.slice(0, 2).map(wkMeetsText).join('; ')}).`;
  const sl = c.reg || c.pinned || c.extra ? null : wkSlack(c.code);
  const cost = c.reg ? `You’re registered for ${c.code}, so CampusPath won’t move it.` : c.pinned || c.extra ? '' : sl && !sl.slack ? `It has little or no slack: ${sl.why}.` : '';
  const choices = [];
  if (x.kind === 'clash') for (const o of x.ok.slice(0, 3)) choices.push({ id: 'lock', key: o.key, label: `Take ${c.code} ${wkMeetsText(o)}`, sub: `CRN ${o.key.replace(/\+/g, ', ')}; CampusPath rebuilds the rest around it${x.with.length ? ` and may leave ${x.with[0]} out` : ''}` });
  if (sl && sl.slack) choices.push({ id: 'move', label: `Move it to ${sl.to}`, sub: 'Your graduation date and later classes stay the same', later: { to: sl.to, id: sl.id, st: 'ok' } });
  if (sl && sl.later) choices.push({ id: 'move', label: `Move it to ${sl.later.to}`, sub: sl.later.st === 'later' ? `Graduation would move to ${sl.later.grad}` : sl.later.st === 'chain' ? `Graduation stays ${sl.later.grad}, but ${sl.deps.slice(0, 2).join(' and ')} would move later too` : sl.later.st === 'credits' ? `${sl.later.to} would have ${sl.later.credits} credits instead of ${sl.later.cap}; graduation stays ${sl.later.grad}` : `Your minor may not all fit; graduation stays ${sl.later.grad}`, later: sl.later });
  if (x.kind === 'blocked' || x.kind === 'clash') choices.push({ id: 'relax', label: `Relax my can’t-do times for ${c.code} only`, sub: 'Its sections may then land in those times' });
  if (c.pinned || c.extra) choices.push({ id: 'out', label: `Leave ${c.code} out of ${termName(r.term)}`, sub: 'You added it, so it isn’t needed for your plan' });
  return { c, kind: x.kind, why, cost, choices };
}
function wkDecide(code, idx) {
  const a = (W.memo.asks || []).find(x => x.c.code === code), ch = a && a.choices[idx]; if (!ch) return;
  if (ch.id === 'lock') { W.lock[code] = ch.key; toast(`${code} locked to CRN ${ch.key.replace(/\+/g, ', ')}`); }
  else if (ch.id === 'relax') { W.relax[code] = true; toast(`Your can’t-do times no longer apply to ${code}`); }
  else if (ch.id === 'out') { W.out[code] = { removed: true }; wkChange(code, `${code} left out of this term’s schedule (you chose this).`, () => { delete W.out[code]; }); }
  else if (ch.id === 'move') {
    buildMap(); const it = MAP.byId.get(ch.later.id), mates = it ? it.mates.map(d => MAP.byId.get(d)).filter(Boolean).map(y => y.code).filter(Boolean) : [], had = JSON.parse(JSON.stringify({ moves: M.moves, termCr: M.termCr }));
    if (ch.later.st === 'credits') M.termCr[ch.later.to] = ch.later.credits;
    applyMove(ch.later.id, ch.later.to); [a.c.orig, ...mates].forEach(k => { W.out[k] = { to: ch.later.to }; });
    wkChange(a.c.orig, `${code} moved to ${ch.later.to} (you chose this)${ch.later.st === 'later' ? `; graduation moves to ${ch.later.grad}` : ''}.`, () => { M.moves = had.moves; M.termCr = had.termCr; [a.c.orig, ...mates].forEach(k => delete W.out[k]); });
    toast(`${code} moved to ${ch.later.to}`);
  }
  W.memo = null; render();
}

/* ---------- the screen ---------- */
function openWeek() { go(3, false, true); }
function wkGridHTML() {
  const rows = []; for (let k = 0; k < WK_SLOTS; k++) {
    const t = WK_START + k * WK_STEP;
    rows.push(`<tr><th scope="row" class="wkt">${t % 60 ? '' : wkClock(t)}</th>${WK_DAYS.map(d => { const v = W.grid[`${d}:${k}`] || ''; return `<td><button class="wkc ${v}" data-cell="${d}:${k}" aria-pressed="${!!v}" aria-label="${wkDayName(d)} ${wkClock(t)}: ${v === 'h' ? 'can’t' : v === 'p' ? 'prefer not' : 'free'}"></button></td>`; }).join('')}</tr>`);
  }
  return `<div class="wkgrid-wrap"><table class="wkgrid" id="wkGrid"><thead><tr><th></th>${WK_DAYS.map(d => `<th scope="col">${wkDayName(d)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function wkCalHTML(sol, courses) {
  const placed = sol.opts.filter(o => !o.skip), days = WK_DAYS.filter(d => d !== 'S' || placed.some(o => o.meets.some(m => m.d === 'S')));
  const all = placed.flatMap(o => o.meets), from = Math.min(8 * 60, ...all.map(m => m.b)), to = Math.max(17 * 60, ...all.map(m => m.e));
  const start = Math.floor(from / 60) * 60, end = Math.ceil(to / 60) * 60, px = 0.8, H = (end - start) * px;
  const col = code => wkColor(courses.find(c => c.code === code));
  const hours = []; for (let t = start; t <= end; t += 60) hours.push(t);
  return `<div class="wkcal-wrap"><div class="wkcal" style="--nd:${days.length}" aria-hidden="true">
    <div class="wkcol wkaxis" style="height:${H}px">${hours.map(t => `<span style="top:${(t - start) * px}px">${wkClock(t)}</span>`).join('')}</div>
    ${days.map(d => `<div class="wkday"><div class="wkdh">${wkDayName(d)}</div><div class="wkcol" style="height:${H}px">${hours.map(t => `<i style="top:${(t - start) * px}px"></i>`).join('')}
      ${[...Array(WK_SLOTS).keys()].filter(k => W.grid[`${d}:${k}`] === 'h' && WK_START + k * WK_STEP >= start && WK_START + k * WK_STEP < end).map(k => `<b class="wkblk" style="top:${(WK_START + k * WK_STEP - start) * px}px;height:${WK_STEP * px}px"></b>`).join('')}
      ${placed.flatMap(o => o.meets.filter(m => m.d === d).map(m => `<div class="wkev${o.seat === 'full' || o.seat === 'wait' ? ' full' : ''}" style="--k:${col(o.code)};top:${(m.b - start) * px}px;height:${Math.max(18, (m.e - m.b) * px)}px"><b>${esc(o.code)}</b><span>${esc(m.s.type || '')} · ${wkClock(m.b)}</span></div>`)).join('')}
    </div></div>`).join('')}
  </div></div>`;
}
function wkRowsHTML(sol, r) {
  const rows = sol.opts.filter(o => !o.skip).map(o => {
    const c = r.courses.find(x => x.code === o.code), p = r.pick.find(x => x.code === o.code), locked = W.lock[o.code] === o.key;
    const alts = p.all.filter(x => x.key !== o.key);
    return `<div class="wkrow" style="--k:${wkColor(c)}"><div class="info"><div class="t">${esc(o.code)} — ${esc((course(o.code) || { t: '' }).t)} <span class="small">${c.cr} cr.</span></div>
      <div class="small">${o.secs.map(s => `${esc(s.type || 'Section')} · CRN ${esc(String(s.crn))} · ${esc(meetText(s))}${partTerm(s, r.term) ? ` (${esc(partTerm(s, r.term))})` : ''} · ${esc(s.meth || MODES[s.m] || '')} · ${esc((s.f || []).join(', ') || 'Instructor TBA')}`).join('<br>')}</div>
      <div class="chips">${chip(c.label.length > 34 ? c.label.slice(0, 32) + '…' : c.label, 'violet')}${o.seat !== 'unknown' ? seatChip(o.seat) : liveSeatsLink(o.secs[0] && o.secs[0].crn)}${o.noTime ? chip('Time not posted', 'warn') : ''}${W.relax[o.code] ? chip('Can’t-do times relaxed', 'warn') : wkHard(o) ? chip('In your can’t-do times (you picked it)', 'warn') : ''}${o.meets.some(m => wkHits(m, 'p')) ? chip('In a “rather not” time', 'warn') : ''}</div></div>
      <div class="wkctl"><label class="sr" for="wks-${esc(o.code.replace(/\W+/g, '-'))}">Section for ${esc(o.code)}</label><select class="ctl" id="wks-${esc(o.code.replace(/\W+/g, '-'))}" data-wksec="${esc(o.code)}"><option value="${esc(o.key)}">${esc(wkMeetsText(o))}</option>${alts.slice(0, 25).map(x => `<option value="${esc(x.key)}">${esc(wkMeetsText(x))}${wkHard(x) ? ' · in your can’t-do times' : ''}${x.seat === 'full' ? ' · full' : x.seat === 'wait' ? ' · waitlist' : ''}</option>`).join('')}</select>
      <button class="btn ${locked ? 'soft' : 'ghost'}" data-wklock="${esc(o.code)}" data-key="${esc(o.key)}" aria-pressed="${locked}">${locked ? ic('lock') + ' Locked' : 'Lock'}</button><button class="link" data-course="${esc(o.code)}">Every time ›</button></div></div>`;
  });
  return rows.join('');
}
const wkDaysOn = sol => new Set(sol.opts.filter(o => !o.skip).flatMap(o => o.meets.map(m => m.d)));
const wkCredits = (sol, r) => sol.opts.filter(o => !o.skip).reduce((s, o) => s + ((r.courses.find(c => c.code === o.code) || {}).cr || 0), 0);
function wkCRNs(sol) { return sol.opts.filter(o => !o.skip).flatMap(o => o.secs.map(s => String(s.crn))); }
function weekChangesNote() {
  if (!W.changes.length) return '';
  return `<details class="wkchg"><summary>What changed (${W.changes.length}) to fit your class times</summary><ul>${W.changes.map(c => `<li>${esc(c.text)} <button class="link" data-wkundo="${c.id}">Undo</button></li>`).join('')}</ul></details>`;
}
// seat status (seats.js) is last night's copy: say how old it is, or that there's none recent for this term
function wkSeatNote(term) {
  const at = seatStatusAt(`${term.year}${TERM_CODE[term.season]}`), link = `<a class="seatlive" href="${campus().scheduleUrl}" target="_blank" rel="noopener">PSU’s class search ↗</a>`;
  return `<div class="note" style="background:var(--warning-bg)"><span>${ic('alert')}</span><span>${at ? `<b>This isn’t live.</b> Seats as of ${esc(fmtAsOf(at))}; check ${link} before you register.` : `No recent seat data for ${esc(termName(term))}. Check ${link} for seats.`}</span></div>`;
}
function viewWeek() {
  const P = S.profile, r = wkBuild(), C = campus(), term = termName(r.term);
  const sol = r.sols[Math.min(W.sel, r.sols.length - 1)];
  const head = `<div class="head"><div><h1>Current term · ${term}</h1><p>${esc(P.major || 'Your program')} · the classes in your Graduation Map’s ${term} box · sections from PSU’s Class Schedule</p></div>
   <div class="ctrls"><button class="btn ghost" id="wkBack">← Back to my map</button>${TQ.tuneOpen && sol ? `<button class="btn soft" id="wkJump">See your ${r.sols.length > 1 ? r.sols.length + ' schedules' : 'schedule'} ↓</button>` : ''}</div></div>`;
  const asOf = r.asOf ? `Sections updated ${esc(fmtAsOf(r.asOf))}` : 'Section data date unknown';
  const live = `<a href="${C.scheduleUrl}" target="_blank" rel="noopener">PSU’s live Class Schedule ↗</a>`;
  const noTimes = r.noData.filter(x => x.why === 'times' || x.why === 'posted'), others = r.noData.filter(x => x.why !== 'times' && x.why !== 'posted');
  const dataNote = noTimes.length ? `<div class="note" style="background:var(--warning-bg)"><span>${ic('clock')}</span><span>${noTimes.length === r.courses.filter(c => c.code).length ? `<b>CampusPath’s copy of PSU’s Class Schedule doesn’t have section times for ${term} yet</b>, so it can’t build a week from them.` : `<b>No section times in CampusPath’s data for ${noTimes.map(x => esc(x.c.code)).join(', ')}</b>, so ${noTimes.length > 1 ? 'they’re' : 'it’s'} not on the calendar.`} ${noTimes.some(x => x.why === 'posted') ? `PSU hasn’t posted the ${term} schedule yet. ` : ''}Look up days and times in ${live}. Your times below still work once the data has them.</span></div>` : '';
  const otherNote = others.length ? `<div class="note"><span>${ic('clipboard')}</span><span>${others.map(x => x.why === 'pick' ? `<b>${esc(x.c.label)}</b>: pick a section in the Class Schedule` : `<b>${esc(x.c.code)}</b> isn’t in the ${term} Class Schedule`).join('; ')}.</span></div>` : '';
  const asks = (r.asks || []).map(a => `<div class="card wkask" role="group" aria-labelledby="ask-${esc(a.c.code)}"><div class="chips">${chip('Needs your decision', 'bad')}</div><h2 class="h3" id="ask-${esc(a.c.code)}">${esc(a.c.code)} doesn’t fit your times</h2><p class="small" style="margin:0;color:var(--ink)">${esc(a.why)} ${esc(a.cost)}</p>
    ${a.choices.length ? `<div class="wkchoices">${a.choices.map((ch, i) => `<button class="btn ${i ? 'ghost' : 'soft'}" data-wkask="${esc(a.c.code)}" data-i="${i}"><span>${esc(ch.label)}</span>${ch.sub ? `<span class="small">${esc(ch.sub)}</span>` : ''}</button>`).join('')}</div>` : '<p class="small" style="margin:0">No other section or format fits. Ask your advisor whether another way to take it is possible.</p>'}</div>`).join('');
  const tabs = r.sols.length > 1 ? `<div class="otabs" role="tablist">${r.sols.map((s, i) => `<button class="otab ${s === sol ? 'on' : ''}" role="tab" aria-selected="${s === sol}" data-wksel="${i}"><div class="row"><span class="h3">Schedule ${i + 1}</span>${i === 0 ? chip('Best fit', 'ok') : ''}</div><span class="small">${wkCredits(s, r)} cr. · ${wkDaysOn(s).size} day${wkDaysOn(s).size === 1 ? '' : 's'} on campus · ${[...wkDaysOn(s)].sort((a, b) => WK_DAYS.indexOf(a) - WK_DAYS.indexOf(b)).map(wkDayName).join('/') || 'online only'}</span></button>`).join('')}</div>` : '';
  const online = sol ? sol.opts.filter(o => !o.skip && o.online) : [];
  const calCard = sol ? `<div class="card wkres" id="wkRes">${tabs}
     <div class="ohead"><div><h2 class="h2">${r.sols.length > 1 ? `Schedule ${r.sols.indexOf(sol) + 1}` : 'Your week'}</h2><div class="small">${asOf}. Seats change by the minute, so confirm in ${live} before you register.</div></div><div class="big"><b>${wkCredits(sol, r)}</b><span>credits · ${wkDaysOn(sol).size} day${wkDaysOn(sol).size === 1 ? '' : 's'} on campus</span></div></div>
     ${wkCalHTML(sol, r.courses)}
     ${online.length ? `<p class="small" style="margin:0"><b>No set meeting time:</b> ${online.map(o => esc(o.code)).join(', ')} (online)</p>` : ''}
     <div class="wklist">${wkRowsHTML(sol, r)}${wkHoldersHTML()}</div>
     <div class="acts"><button class="btn primary" id="wkCRN">Copy my CRNs</button><button class="btn soft" id="wkIcs">Download my class schedule</button><a class="btn soft" href="${C.scheduleUrl}" target="_blank" rel="noopener">Check seats in the Class Schedule ↗</a></div>
     ${wkIcsNote()}
     <p class="small" style="margin:0">CampusPath doesn’t show buildings or rooms: PSU’s public class search doesn’t list them. Full and waitlisted sections are only used when nothing open fits. <b>Download my class schedule</b> saves a calendar file (.ics) for Weekview, Google Calendar or Apple Calendar.</p></div>`
    : r.pick.length || r.left.length ? `<div class="card"><h2 class="h2">No schedule fits yet</h2><p class="small" style="margin:0">Every class with section times runs into your can’t-do times. See the decisions above.</p></div>` : '';
  return `<section class="wrap">${head}${wkSeatNote(r.term)}${tqTuneCard()}${gapNotes()}${staleNote()}${dataNote}${otherNote}${weekChangesNote()}${asks}
   ${calCard || ''}
   ${tqFootNote(r)}
   <p class="disclaim">A schedule draft from PSU’s public Class Schedule snapshot. CampusPath can’t register you; do that in myPSU. Your DARS and advisor have the final word.</p></section>`;
}
function bindWeek() {
  $('#wkBack').onclick = () => go(4);
  const jump = $('#wkJump'); if (jump) jump.onclick = () => { const res = $('#wkRes'); res.scrollIntoView({ behavior: 'smooth', block: 'start' }); res.setAttribute('tabindex', '-1'); res.focus({ preventScroll: true }); };
  bindTune();
  const ta = $('#tqSettings'); if (ta) ta.onclick = () => go(2);
  const redo = () => { W.memo = null; render(); };
  document.querySelectorAll('[data-wksel]').forEach(b => b.onclick = () => { W.sel = +b.dataset.wksel; render(); });
  document.querySelectorAll('[data-wkask]').forEach(b => b.onclick = () => wkDecide(b.dataset.wkask, +b.dataset.i));
  document.querySelectorAll('[data-wksec]').forEach(s => s.onchange = () => { W.lock[s.dataset.wksec] = s.value; redo(); toast(`${s.dataset.wksec} locked to that section; the rest rebuilt around it`); });
  document.querySelectorAll('[data-wklock]').forEach(b => b.onclick = () => { const c = b.dataset.wklock; if (W.lock[c] === b.dataset.key) delete W.lock[c]; else W.lock[c] = b.dataset.key; redo(); });
  document.querySelectorAll('#view [data-course]').forEach(b => b.onclick = () => courseModal(b.dataset.course));
  const sv = $('#wkSaveT'); if (sv) sv.onclick = wkSave;
  const crn = $('#wkCRN'); if (crn) crn.onclick = async () => { const r = W.memo, sol = r.sols[Math.min(W.sel, r.sols.length - 1)], txt = wkCRNs(sol).join(', ');
    try { await navigator.clipboard.writeText(txt); toast(`Copied: ${txt}`); } catch (e) { openModal(`<div class="mhead"><h2 style="margin:0;font:800 24px/30px 'Open Sans',sans-serif">My CRNs</h2><button class="x" data-close aria-label="Close">✕</button></div><p class="small" style="margin:0">Select and copy them into myPSU’s registration.</p><div class="form"><textarea readonly aria-label="CRNs">${esc(txt)}</textarea></div>`); } };
  const ics = $('#wkIcs'); if (ics) ics.onclick = saveWeekIcs;
}
// drag to paint: one stroke sets every cell it crosses to the chosen mark (or clears it when starting on that mark)
function wkBindGrid(after = () => { W.memo = null; render(); }) {
  const g = $('#wkGrid'); if (!g || !g.querySelectorAll) return;
  let stroke = null, anchor = null, before = null;
  // a box: drag from one cell to another and every cell in the rectangle between them takes the brush.
  // Cells that leave the box as it shrinks go back to what they were before the drag.
  const box = b => {
    const [d, k] = b.dataset.cell.split(':'), [d0, k0] = anchor, i0 = WK_DAYS.indexOf(d0), i1 = WK_DAYS.indexOf(d);
    const lo = Math.min(i0, i1), hi = Math.max(i0, i1), top = Math.min(+k0, +k), bot = Math.max(+k0, +k);
    g.querySelectorAll('[data-cell]').forEach(c => {
      const [cd, ck] = c.dataset.cell.split(':'), ci = WK_DAYS.indexOf(cd), inside = ci >= lo && ci <= hi && +ck >= top && +ck <= bot;
      const v = inside ? stroke : (before[c.dataset.cell] || '');
      if ((W.grid[c.dataset.cell] || '') !== v) set(c, v);
    });
  };
  const set = (btn, v) => { const k = btn.dataset.cell; if (v) W.grid[k] = v; else delete W.grid[k]; btn.className = 'wkc ' + (v || ''); btn.setAttribute('aria-pressed', String(!!v)); const [d, s] = k.split(':'); btn.setAttribute('aria-label', `${wkDayName(d)} ${wkClock(WK_START + s * WK_STEP)}: ${v === 'h' ? 'can’t' : v === 'p' ? 'prefer not' : 'free'}`); };
  g.querySelectorAll('[data-cell]').forEach(b => {
    b.onclick = e => { if (e.detail === 0) { set(b, (W.grid[b.dataset.cell] || '') === W.paint ? '' : W.paint); after(); } };   // keyboard: Enter / Space
    b.onpointerdown = e => { if (e.button) return; e.preventDefault(); stroke = (W.grid[b.dataset.cell] || '') === W.paint ? '' : W.paint; before = { ...W.grid }; anchor = b.dataset.cell.split(':'); box(b); };
  });
  g.onpointermove = e => { if (stroke == null) return; const el = document.elementFromPoint(e.clientX, e.clientY), b = el && el.closest && el.closest('[data-cell]'); if (b && g.contains(b)) box(b); };
  const end = () => { if (stroke == null) return; stroke = null; anchor = null; before = null; after(); };
  g.onpointerup = end; g.onpointerleave = end; g.onpointercancel = end;
}
// a section picked from any course's "every time" list (seats.js) goes straight into the schedule
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-usesec]'); if (!b) return;
  const [code, crn] = b.dataset.usesec.split('|'), { opts } = wkOptions(code), opt = opts && opts.find(o => o.secs.some(s => String(s.crn) === crn)); if (!opt) return;
  if (!wkCourses().some(c => c.code === code)) W.extra.push(code);
  delete W.out[code]; W.lock[code] = opt.key; W.memo = null; closeModal();
  if (S.step === 3 && S.week) render(); else openWeek();
  toast(`${code} CRN ${opt.key.replace(/\+/g, ', ')} is in your schedule`);
});
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-wkundo]'); if (b) wkUndo(b.dataset.wkundo); });
// does a section fit the student's times? (seats.js marks each row) → 'fit' | 'pref' | 'no' | '' (no times set, or no meeting time)
function wkSectionFit(code, s) {
  if (!wkHasTimes() || !s.days || wkMin(s.b) == null) return '';
  const ms = [...s.days].map(d => ({ d, b: wkMin(s.b), e: wkMin(s.e) }));
  return ms.some(m => wkHits(m, 'h')) ? 'no' : ms.some(m => wkHits(m, 'p')) ? 'pref' : 'fit';
}
// a term that isn't posted yet: the most recent posted term's sections, labeled as a past pattern
function wkPastPattern(code) {
  const O = campus().offerings && campus().offerings(); if (!O) return '';
  const past = Object.keys(O.schedule).sort().reverse().map(k => ({ sch: O.schedule[k], o: offering(code, { season: O.schedule[k].season, year: O.schedule[k].year }) })).find(x => x.o.st === 'sched' && x.o.x && x.o.x.length);
  if (!past) return '';
  return `<div class="blk"><div class="cap">Past pattern, not a schedule · ${esc(past.sch.label)}</div><ul class="seatlist">${past.o.x.map(s => `<li>${esc(s.type || 'Section')}: ${esc(meetText(s))} · ${esc(s.meth || MODES[s.m] || '')}</li>`).join('')}</ul><p class="small" style="margin:0">How ${esc(code)} ran in ${esc(past.sch.label)}. PSU posts each term’s times shortly before registration, and they can change.</p></div>`;
}

/* ---------- later terms: "Can I finish taking only evening/online classes?" (graduation map) ---------- */
// PSU's Course Projections Guide marks a projected term "e" (evenings) and "n" (online); posted terms' sections show real times.
// A pattern, never a promise: classes nobody has data for are listed as unknown, not as a yes or a no.
const WK_EVENING = 16 * 60;            // CampusPath's line for "evening": a section that starts at 4 pm or later
function wkEveningOf(code) {
  const O = campus().offerings && campus().offerings(); if (!O) return { st: 'unknown' };
  const seen = { eve: [], onl: [], day: [] };
  for (const sch of Object.values(O.schedule)) { const o = offering(code, { season: sch.season, year: sch.year }); if (o.st !== 'sched' || !o.x) continue;
    for (const s of o.x) (s.m === 'O' && !s.days ? seen.onl : s.days && wkMin(s.b) >= WK_EVENING ? seen.eve : seen.day).push(sch.label); }
  const toks = projTokens(code); if (toks) for (const tk of toks.split(',')) { const m = /^([A-Z]{2})(\d\d):([a-z]+)$/.exec(tk); if (!m || m[3][0] === 'x') continue; const lab = `${{ FA: 'Fall', WI: 'Winter', SP: 'Spring', SU: 'Summer' }[m[1]]} 20${m[2]}`;
    if (m[3].includes('e')) seen.eve.push(lab); if (m[3].includes('n')) seen.onl.push(lab); if (!m[3].includes('e') && !m[3].includes('n')) seen.day.push(lab); }
  const u = a => [...new Set(a)];
  if (seen.eve.length || seen.onl.length) return { st: 'yes', eve: u(seen.eve), onl: u(seen.onl) };
  if (seen.day.length) return { st: 'no', day: u(seen.day) };
  return { st: 'unknown' };
}
function eveningCheck() {
  const m = MAP, O = campus().offerings && campus().offerings();
  const items = m.items.filter(i => m.placed.has(i.id) && m.placed.get(i.id) > 0 && i.code && !i.holder && !i.reg && !i.minor);
  const rows = items.map(i => ({ i, r: wkEveningOf(i.code), t: tKey(m.terms[m.placed.get(i.id)]) }));
  const no = rows.filter(x => x.r.st === 'no'), yes = rows.filter(x => x.r.st === 'yes'), unk = rows.filter(x => x.r.st === 'unknown');
  const li = x => `<li><b>${esc(itemTitle(x.i))}</b> <span class="small">(planned ${esc(x.t)})</span>${x.r.st === 'yes' ? ` · ${[x.r.eve.length ? `evenings: ${x.r.eve.slice(0, 3).join(', ')}` : '', x.r.onl.length ? `online: ${x.r.onl.slice(0, 3).join(', ')}` : ''].filter(Boolean).map(esc).join('; ')}` : x.r.st === 'no' ? ` · only daytime, in person: ${esc(x.r.day.slice(0, 3).join(', '))}` : ''}</li>`;
  openModal(`<div class="mhead"><div>${chip('Pattern, not a promise', 'warn')}<h2>Can I finish taking only evening or online classes?</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   <p class="small" style="margin:0">Exact times exist only once PSU posts a term. This looks at the ${rows.length} required class${rows.length === 1 ? '' : 'es'} on your map after next term, using PSU’s Course Projections Guide (it marks terms with evening or online sections) and any posted schedules in CampusPath’s data. Here “evening” means a section starting at 4 pm or later.</p>
   ${no.length ? `<div class="pre bad"><b class="h3">Only seen in the daytime, in person (${no.length})</b><ul class="seatlist">${no.map(li).join('')}</ul><p class="small" style="margin:0">Ask your advisor or the department whether an evening or online option is planned.</p></div>` : ''}
   ${yes.length ? `<div class="pre ok"><b class="h3">Has had or is projected to have evening or online sections (${yes.length})</b><ul class="seatlist">${yes.map(li).join('')}</ul></div>` : ''}
   ${unk.length ? `<div class="blk"><div class="cap">No data (${unk.length})</div><p class="small" style="margin:0">${unk.map(x => esc(itemTitle(x.i))).join(', ')}: not in PSU’s projections or CampusPath’s schedule data, so CampusPath can’t say.</p></div>` : ''}
   <p class="small" style="margin:0">Source: PSU Course Projections Guide${O && O.generated ? `, retrieved ${esc(fmtDate(O.generated))}` : ''}. Projections can change. Confirm with the <a href="${campus().cpgUrl}" target="_blank" rel="noopener">Course Projections Guide ↗</a>.</p>`);
}

/* ---------- the advising printout (notes.js) ---------- */
function weekForAdvising() {
  if (!S.profile || !S.profile.nextTerm) return null;
  const r = W.memo && W.memo.key === wkKey() ? W.memo : null; if (!r || !r.sols.length) return null;
  const sol = r.sols[Math.min(W.sel, r.sols.length - 1)];
  const lines = sol.opts.filter(o => !o.skip).flatMap(o => o.secs.map(s => `${o.code} ${s.type || 'Section'} · CRN ${s.crn} · ${meetText(s)} · ${s.meth || MODES[s.m] || ''}${s.f && s.f.length ? ' · ' + s.f.join(', ') : ''}`));
  return { term: termName(r.term), lines, crns: wkCRNs(sol), asOf: r.asOf ? fmtAsOf(r.asOf) : null, left: (r.asks || []).map(a => `${a.c.code}: ${a.why}`) };
}

/* =====================================================================
   SEND MY SCHEDULE TO WEEKVIEW (and any calendar) · one .ics file (RFC 5545)
   Made in the browser and saved by the student; nothing is uploaded.
   · One VEVENT per meeting pattern (a section's days + times), repeating
     weekly: RRULE FREQ=WEEKLY;BYDAY=…;UNTIL=<the section's last meeting
     date>, starting on its first meeting date. Local PSU times with
     TZID=America/Los_Angeles and the VTIMEZONE block.
   · SUMMARY "CH 221Z Lecture [CH 221Z]": Weekview's calendar reader takes the
     bracketed text as the class name, so its class list matches CampusPath's codes.
   · TRANSP:OPAQUE (busy). UID from CRN + meeting pattern + term, so importing
     an updated schedule replaces events instead of duplicating them.
   · No LOCATION: PSU's public class search has no rooms (seats.js).
   · Classes with no set meeting time (online) aren't events; they're listed in
     the calendar's own description.
   · A section without its own start/end dates uses PSU's Academic Calendar
     dates for the term (app.js), and its description says so. With neither,
     it isn't exported (CampusPath doesn't guess dates).
   ===================================================================== */
const ICS_DAY = { M: 'MO', T: 'TU', W: 'WE', R: 'TH', F: 'FR', S: 'SA', U: 'SU' }, ICS_WD = { U: 0, M: 1, T: 2, W: 3, R: 4, F: 5, S: 6 };
const ICS_TZID = 'America/Los_Angeles';
const ICS_VTIMEZONE = ['BEGIN:VTIMEZONE', 'TZID:America/Los_Angeles', 'X-LIC-LOCATION:America/Los_Angeles',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0800', 'TZOFFSETTO:-0700', 'TZNAME:PDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0700', 'TZOFFSETTO:-0800', 'TZNAME:PST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
  'END:VTIMEZONE'];
const icsEsc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// lines longer than 75 octets are folded (CRLF + a space), never inside a character
function icsFold(line) {
  const out = []; let cur = '', n = 0;
  for (const ch of line) { const cp = ch.codePointAt(0), b = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4; if (n + b > 75) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n');
}
// dates as plain calendar days (no time-zone shifts): "2027-01-04" ⇄ UTC midnight
const icsDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const icsYMD = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const icsHMS = t => String(t).padStart(4, '0') + '00';
const icsFileName = term => `CampusPath ${termName(term)} classes.ics`;
function weekIcs(r, sol, now = new Date()) {
  const term = termName(r.term), cal = (campus().calendar || {})[term], tcode = `${r.term.year}${TERM_CODE[r.term.season]}`;
  const asOf = r.asOf ? fmtDate(r.asOf) : null, stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const events = [], noTime = [], noDates = [], seen = new Set();
  for (const o of sol.opts.filter(o => !o.skip)) {
    const title = (course(o.code) || {}).t || '';
    for (const s of o.secs) {
      const days = [...(s.days || '')].filter(d => ICS_DAY[d]);
      if (!days.length || wkMin(s.b) == null || wkMin(s.e) == null) { noTime.push({ code: o.code, title, s }); continue; }
      const sd = s.sd || (cal && cal[0]), ed = s.ed || (cal && cal[1]), termDates = !(s.sd && s.ed);
      if (!sd || !ed) { noDates.push({ code: o.code, title, s }); continue; }
      let first = icsDay(sd); for (let i = 0; i < 7 && !days.some(d => ICS_WD[d] === first.getUTCDay()); i++) first = new Date(first.getTime() + 864e5);
      if (icsYMD(first) > ed.replace(/-/g, '')) { noDates.push({ code: o.code, title, s }); continue; }
      const uid = `${s.crn}-${days.join('')}-${s.b}-${s.e}-${tcode}@campuspath.pdx`;
      if (seen.has(uid)) continue; seen.add(uid);
      // UNTIL is in UTC (required with a TZID start): 06:59:59Z the next day is 10:59:59 pm PST / 11:59:59 pm PDT on the last date
      const until = icsYMD(new Date(icsDay(ed).getTime() + 864e5)) + 'T065959Z', ymd = icsYMD(first);
      const desc = [`${o.code}${title ? ' — ' + title : ''}`, `CRN ${s.crn}`, `Format: ${s.meth || MODES[s.m] || 'not listed'}`, `Instructor: ${(s.f || []).join(', ') || 'TBA'}`,
        ...(termDates ? [`Dates: PSU’s ${term} class dates (this section’s own dates weren’t in CampusPath’s data)`] : partTerm(s, r.term) ? [`Part of term: ${partTerm(s, r.term)}`] : []),
        `From CampusPath, schedule data as of ${asOf || 'an unknown date'}. Confirm in PSU’s Class Schedule.`].join('\n');
      events.push(['BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp}`, `DTSTART;TZID=${ICS_TZID}:${ymd}T${icsHMS(s.b)}`, `DTEND;TZID=${ICS_TZID}:${ymd}T${icsHMS(s.e)}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${days.map(d => ICS_DAY[d]).join(',')};UNTIL=${until}`, `SUMMARY:${icsEsc(`${o.code} ${s.type || 'Class'} [${o.code}]`)}`, `DESCRIPTION:${icsEsc(desc)}`, 'TRANSP:OPAQUE', 'END:VEVENT']);
    }
  }
  const sec = x => `${x.code} ${x.s.type || 'Section'} (CRN ${x.s.crn}${x.title ? ', ' + x.title : ''})`;
  const calDesc = [`${term} classes from CampusPath. Schedule data as of ${asOf || 'an unknown date'}; confirm in PSU’s Class Schedule before you register. Holidays aren’t taken out.`,
    noTime.length ? `No set meeting time, so not on the calendar: ${noTime.map(x => sec(x) + (x.s.m === 'O' ? ', online' : ', time not posted')).join('; ')}.` : '',
    noDates.length ? `Not on the calendar because its dates aren’t posted: ${noDates.map(sec).join('; ')}.` : ''].filter(Boolean).join('\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CampusPath//Class schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc(`CampusPath ${term} classes`)}`, `NAME:${icsEsc(`CampusPath ${term} classes`)}`, `X-WR-TIMEZONE:${ICS_TZID}`,
    `X-WR-CALDESC:${icsEsc(calDesc)}`, `DESCRIPTION:${icsEsc(calDesc)}`, ...ICS_VTIMEZONE, ...events.flat(), 'END:VCALENDAR'];
  return { text: lines.map(icsFold).join('\r\n') + '\r\n', name: icsFileName(r.term), events: events.length, noTime, noDates };
}
// the schedule now on screen (or in the advising printout): same memo the screen uses
function wkCurrent() { const r = W.memo && W.memo.key === wkKey() ? W.memo : null; return r && r.sols.length ? { r, sol: r.sols[Math.min(W.sel, r.sols.length - 1)] } : null; }
async function saveWeekIcs() {
  const cur = wkCurrent(); if (!cur) { toast('Build a schedule first'); return; }
  let f; try { f = weekIcs(cur.r, cur.sol); } catch (e) { toast('Couldn’t make the calendar file. Use Copy my CRNs instead'); return; }
  if (!f.events) { toast('None of these classes has a set meeting time, so there’s nothing to put on a calendar'); return; }
  const ok = await saveFile(f.name, f.text, 'text/calendar', { what: 'the calendar file', saved: 'Calendar file saved', instead: 'Use Copy my CRNs instead' });
  if (ok) { W.icsNote = { key: wkKey(), name: f.name, noTime: f.noTime.map(x => x.code), noDates: f.noDates.map(x => x.code) }; render(); }
}
// shown after a download, on the schedule screen and the advising page
const WEEKVIEW_URL = '';               // Weekview's address, once there is one to link
function wkIcsNote() {
  const n = W.icsNote; if (!n || n.key !== wkKey()) return '';          // only for the schedule that was saved
  const wv = WEEKVIEW_URL ? `<a href="${esc(WEEKVIEW_URL)}" target="_blank" rel="noopener">Weekview ↗</a>` : 'Weekview';
  const nt = [...new Set(n.noTime)], nd = [...new Set(n.noDates)].filter(c => !nt.includes(c)), are = a => a.length > 1 ? 'they’re' : 'it’s';
  return `<div class="note wkics" role="status"><span>${ic('calendar')}</span><span><b>Saved “${esc(n.name)}”.</b> Open ${wv} and upload this file to block out your class times. It also works with Google and Apple Calendar.${nt.length ? ` ${esc(nt.join(', '))} ${nt.length > 1 ? 'have' : 'has'} no set meeting time, so ${are(nt)} listed in the file’s description instead of on the calendar.` : ''}${nd.length ? ` ${esc(nd.join(', '))}: dates aren’t posted, so ${are(nd)} left off the calendar.` : ''} PSU holidays aren’t taken out. The file was made on this device; nothing was uploaded.</span></div>`;
}
