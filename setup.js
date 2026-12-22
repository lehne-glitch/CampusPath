/* =====================================================================
   GUIDED SETUP — every planning question, asked once, right after the
   DARS is read (and any gap questions are answered), before the map.
   · One screen: every answer pre-picked from the DARS, rarer questions behind
     an "Anything else?" tap, a live preview of the graduation term.
   · Ends on a summary where every answer can be edited, with conflict
     checks that show the math and ask which side to keep.
   · All answers live in one object (SETUP.a), in memory only: never
     saved (privacy rule). Settings edits it and the map rebuilds.
   · An "Other" answer CampusPath can't turn into a setting is kept as a
     note on the map, never guessed at.
   ===================================================================== */
'use strict';
const SETUP = { a: null, draft: null, step: 0, resolved: {}, force: false, added: { claims: [], zeros: [], abroad: [] }, mode: 'first' };

/* ---------- helpers ---------- */
const sKey = t => `${t.season} ${t.year}`;
function catalogStart() { const m = /^(Fall|Winter|Spring|Summer) (20\d\d)$/.exec((S.profile && S.profile.catalog) || ''); return m ? m[0] : null; }
function langNeeded() { try { return !!languagePlan(); } catch (e) { return false; } }
function creditsOf(a) {
  if (a.credits === 'part') return Math.max(1, Math.min(PSU_LIMITS.fullTime - 1, +a.partN || PSU_LIMITS.halfTimeMax));
  if (a.credits === 'heavy') return 18;
  if (a.credits === 'max') return PSU_LIMITS.maxNoApproval;                     // 19–21: the most PSU allows without overload approval
  if (a.credits === 'over') return Math.max(PSU_LIMITS.maxNoApproval + 1, Math.min(PSU_LIMITS.overloadAdviser, +a.overN || PSU_LIMITS.maxNoApproval + 1));
  if (a.credits === 'other') return Math.max(1, Math.min(PSU_LIMITS.overloadAdviser, +a.creditsN || 15));
  return 15;                                                                    // 12–15: PSU's usual four-year pace (paths.js Standard)
}
function summersAhead() { const P = S.profile, out = []; for (let y = P.nextTerm.season === 'Fall' ? P.nextTerm.year + 1 : P.nextTerm.year; out.length < 5; y++) out.push(`Summer ${y}`); return out; }
const fourKey = () => { const f = typeof fourYearTerm === 'function' ? fourYearTerm() : null; return f && tkey(f) >= tkey(S.profile.nextTerm) ? sKey(f) : null; };
const LANG_HOW = [
  ['c203', 'College classes elsewhere, 203 or higher', { ba: true }],
  ['seal', 'Oregon Seal of Biliteracy', { ba: true, noCredit: true }],
  ['exam', 'An official proficiency exam with a passing score (AP, IB, CLEP, ACTFL, STAMP…)', { ba: true, noCredit: true }],
  ['school', 'Schooling in another language through high school', { ba: true, noCredit: true }],
  ['low', 'College classes below 203, or high school classes', { adm: true }],
  ['placement', 'A placement test', { none: 'PSU says informal placement tests don’t fulfill the language requirement, so the classes stay in your plan.' }],
];

/* ---------- defaults, pre-filled from the DARS where it says ---------- */
function setupDefaults() {
  return { start: catalogStart() ? 'dars' : 'other', startS: 'Fall', startY: '', timing: 'standard', byTerm: '', credits: 'std', partN: PSU_LIMITS.halfTimeMax, overN: PSU_LIMITS.maxNoApproval + 1, creditsN: '',
    summer: 'none', summers: [], lang: 'std', langHow: '', plus: (S.profile.majors2 || []).length ? 'double' : (S.profile.minors || []).some(m => m.cert) ? 'cert' : (S.profile.minors || []).length ? 'minor' : 'none', plusText: '', plusMinor: '', plusMajor: '', plusCert: '',
    away: 'none', abroadTerm: '', abroadN: 1, spacing: 'any', pending: 'no', pendingText: '', other: {} };
}

/* ---------- the questions (at most 12; each one changes the plan or its checks) ---------- */
function setupQuestions() {
  const P = S.profile, cat = catalogStart(), four = fourKey();
  return [
    { id: 'start', q: 'When did you start college?', help: 'This sets your four-year finish line.', opts: [
      ...(cat ? [['dars', cat, 'From your DARS catalog year']] : []), ...(firstPsuTerm() ? [['psu', firstPsuTerm(), 'Your first PSU classes on your DARS']] : []), ['other', 'A different term']] },
    { id: 'timing', q: 'When do you want to graduate?', help: 'Pick the goal; CampusPath plans around it.', opts: [
      ['fast', 'As fast as possible', 'Heavier terms, prerequisite chains started early'],
      ['standard', 'On a standard 4-year pace', four ? `Finish by ${four}` : 'About 15 credits a term'],
      ['by', 'By a specific term'], ['norush', 'No rush', 'Lighter terms, harder classes spread out'], ['other', 'Other']] },
    { id: 'credits', q: 'How many credits a term?', help: 'Most students take 12–15.', opts: [
      ['part', 'Part-time (under 12)'], ['std', '12–15'], ['heavy', '16–18'], ['max', `19–${PSU_LIMITS.maxNoApproval}`], ['over', `Overload (more than ${PSU_LIMITS.maxNoApproval})`], ['other', 'Other']] },
    { id: 'summer', q: 'Include summer terms?', help: 'Summer can shorten your path.', opts: [['all', 'Yes, every summer'], ['some', 'Some summers'], ['none', 'No summers']] },
    { id: 'lang', q: 'Your second-language classes', help: 'PSU runs most language sequences 101 in Fall, 102 in Winter, 103 in Spring.', show: langNeeded, opts: [
      ['std', 'Stick to the standard sequence'], ['offpath', 'OK taking them outside the normal path', 'Other terms, online sections'], ['done', 'Already satisfied, but not on my DARS yet'], ['other', 'Other']] },
    { id: 'plus', q: 'A minor, certificate or double major?', help: 'Pick it from the list; CampusPath checks it against the DARS you already added.', opts: [['none', 'No'], ['minor', 'Adding a minor'], ['cert', 'Adding a certificate'], ['double', 'Double major'], ['undecided', 'Undecided']] },
    { id: 'away', q: 'Study abroad?', help: 'Terms abroad hold no PSU classes on your map. Class format, jobs and internships are asked when you plan a term’s schedule.', opts: [['none', 'No'], ['abroad', 'Yes, I plan to study abroad', 'No PSU classes those terms'], ['other', 'Other']] },
    { id: 'spacing', q: 'Hard classes?', help: 'Upper-division major classes.', opts: [['spread', 'Spread them out', 'At most two a term'], ['any', 'No preference']] },
    { id: 'pending', q: 'Credits not on your DARS yet?', help: 'AP/IB, transfer or in-progress credit PSU hasn’t posted.', opts: [['no', 'No'], ['yes', 'Yes']] },
  ].filter(q => !q.show || q.show());
}

/* ---------- the extra inputs an answer opens ---------- */
const workList = a => Array.isArray(a.work) ? a.work : [a.work || 'none'];
const picked = (q, a, v) => a[q.id] === v;
// the terms a study-abroad program covers: the first term, then the next fall/winter/spring terms (summer only when it's the first)
function abroadTerms(a) {
  const m = /^(Fall|Winter|Spring|Summer) (20\d\d)$/.exec(a.abroadTerm || ''); if (!m) return [];
  let t = { season: m[1], year: +m[2] }; const out = [sKey(t)];
  while (out.length < Math.max(1, Math.min(4, +a.abroadN || 1))) { t = nextAny(t); if (t.season !== 'Summer') out.push(sKey(t)); }
  return out;
}
function holdTermOpts(sel) { return `<option value="">Which term?</option>${deadlineOpts().slice(0, 16).map(t => `<option ${sel === sKey(t) ? 'selected' : ''}>${sKey(t)}</option>`).join('')}`; }
function extraHTML(q, a, pick) {
  const v = pick || a[q.id], other = `<input type="text" data-k="other.${q.id}" maxlength="200" placeholder="Tell us more" value="${esc((a.other || {})[q.id] || '')}" aria-label="Other: tell us more">`;
  const num = (k, min, max, label) => `<label class="small">${label} <input type="number" data-k="${k}" min="${min}" max="${max}" value="${esc(a[k])}" style="max-width:120px"></label>`;
  if (q.id === 'start' && v === 'other') { const ys = []; for (let y = S.profile.nextTerm.year; y >= S.profile.nextTerm.year - 10; y--) ys.push(y);
    return `<div class="sextra"><div style="display:flex;gap:8px"><select data-k="startS" aria-label="Season">${['Fall', 'Winter', 'Spring', 'Summer'].map(s => `<option ${a.startS === s ? 'selected' : ''}>${s}</option>`).join('')}</select><select data-k="startY" aria-label="Year"><option value="">Year</option>${ys.map(y => `<option ${+a.startY === y ? 'selected' : ''}>${y}</option>`).join('')}</select></div><small class="small">Not sure? Leave the year blank and the four-year check is skipped.</small></div>`; }
  if (q.id === 'timing' && v === 'by') return `<div class="sextra"><select data-k="byTerm" aria-label="Graduate by"><option value="">Choose a term</option>${deadlineOpts().slice(1).map(t => `<option ${a.byTerm === sKey(t) ? 'selected' : ''}>${sKey(t)}</option>`).join('')}</select></div>`;
  if (q.id === 'credits' && v === 'part') return `<div class="sextra">${num('partN', 1, PSU_LIMITS.fullTime - 1, 'Credits a term')}<small class="small">Under ${PSU_LIMITS.fullTime} credits is part-time at PSU. It can affect financial aid, scholarships and full-time status, so check with Financial Aid first (<a href="${PSU_LIMITS.statusUrl}" target="_blank" rel="noopener">PSU Enrollment ↗</a>).</small></div>`;
  if (q.id === 'credits' && v === 'over') return `<div class="sextra">${num('overN', PSU_LIMITS.maxNoApproval + 1, PSU_LIMITS.overloadAdviser, 'Credits a term')}<small class="small">More than ${PSU_LIMITS.maxNoApproval} credits is an academic overload. 22–25 need your academic program adviser’s approval on PSU’s Overload Approval Form before the term; 26 or more need an Academic Requirements Committee petition, so CampusPath plans at most ${PSU_LIMITS.overloadAdviser}. Source: <a href="${PSU_LIMITS.overloadUrl}" target="_blank" rel="noopener">PSU 2026–27 Bulletin ↗</a>, retrieved ${PSU_LIMITS.retrieved}.</small></div>`;
  if (q.id === 'credits' && v === 'other') return `<div class="sextra">${num('creditsN', 1, PSU_LIMITS.overloadAdviser, 'Credits a term')}</div>`;
  if (q.id === 'summer' && v === 'some') return `<div class="sextra">${summersAhead().map(k => `<label class="check"><input type="checkbox" data-sum="${k}" ${a.summers.includes(k) ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div>`;
  if (q.id === 'lang' && v === 'done') return `<div class="sextra"><select data-k="langHow" aria-label="How did you meet it?"><option value="">How did you meet it?</option>${LANG_HOW.map(([k, l]) => `<option value="${k}" ${a.langHow === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><small class="small">Marked “Pending” until your DARS shows it.</small></div>`;
  if (q.id === 'plus' && (v === 'minor' || v === 'double')) {
    const list = v === 'minor' && typeof minorList === 'function' ? minorList().filter(m => !m.rules.link) : [];
    const paste = `<textarea data-k="plusText" spellcheck="false" aria-label="Second DARS" placeholder="Paste the ${v === 'minor' ? 'minor' : 'second major'}’s DARS here">${esc(a.plusText)}</textarea>
      <label class="small">or upload it <input type="file" data-plusfile accept=".pdf,.txt,.htm,.html" aria-label="Upload the second DARS"></label><span class="small" id="sFileMsg" role="status"></span>`;
    // a minor needs no second DARS: its Bulletin requirements are checked against the classes on the DARS already added
    if (v === 'minor') return `<div class="sextra"><select data-k="plusMinor" aria-label="Which minor?"><option value="">Choose a minor</option>${list.map(m => `<option value="${esc(m.id)}" ${a.plusMinor === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <small class="small">CampusPath checks it against the classes on your DARS, using PSU’s Bulletin. Only a DARS can apply exceptions and substitutions, so confirm with your advisor.</small>
      <details${a.plusText.trim() ? ' open' : ''}><summary class="small">Have the minor’s own DARS? Add it for exact results</summary>${paste}</details></div>`;
    // a second major: pick it from the Bulletin majors CampusPath has (checked against this DARS), or add its own What-If DARS
    const majors = typeof progList === 'function' ? progList('major').filter(m => !m.rules.link && !sameProgram(m.name, S.profile.major)) : [];
    const cmp = a.plusText.trim() || a.plusMajor ? major2CompareHTML(a) : '';
    if (!majors.length) return `<div class="sextra">${paste}${cmp || '<small class="small">Run a What-If audit for it in DARS and add it here. CampusPath doesn’t have that major’s requirements yet.</small>'}</div>`;
    return `<div class="sextra"><select data-k="plusMajor" aria-label="Which major?"><option value="">Choose a major</option>${majors.map(m => `<option value="${esc(m.id)}" ${a.plusMajor === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <small class="small">Checked against the classes on your DARS, using PSU’s Bulletin. ${majors.length} majors so far; more are being added. Not listed? Add its What-If DARS below.</small>
      <details${a.plusText.trim() ? ' open' : ''}><summary class="small">Have a What-If DARS for it? Add it for exact results</summary>${paste}</details>${cmp}</div>`;
  }
  if (q.id === 'plus' && v === 'cert') {
    const certs = typeof progList === 'function' ? progList('certificate').filter(m => !m.rules.link) : [];
    if (!certs.length) return '<div class="sextra"><small class="small">CampusPath doesn’t have PSU’s certificate requirements yet. Add the certificate any time from Settings once it does.</small></div>';
    return `<div class="sextra"><select data-k="plusCert" aria-label="Which certificate?"><option value="">Choose a certificate</option>${certs.map(m => `<option value="${esc(m.id)}" ${a.plusCert === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <small class="small">Checked against the classes on your DARS, using PSU’s Bulletin. Only a DARS can apply exceptions and substitutions, so confirm with your advisor.</small></div>`;
  }
  if (q.id === 'away' && v === 'abroad') return `<div class="sextra"><div style="display:flex;gap:8px;flex-wrap:wrap"><select data-k="abroadTerm" aria-label="First term abroad">${holdTermOpts(a.abroadTerm).replace('Which term?', 'First term abroad')}</select><select data-k="abroadN" aria-label="How many terms abroad">${[1, 2, 3, 4].map(n => `<option value="${n}" ${+a.abroadN === n ? 'selected' : ''}>${n} term${n > 1 ? 's' : ''}</option>`).join('')}</select></div><small class="small">Your map plans no PSU classes in those terms. CampusPath can’t tell you yet which study-abroad classes map over to PSU classes, so it counts none of them until they show on your DARS. Ask PSU’s Education Abroad office which ones will transfer.</small></div>`;
  if (q.id === 'pending' && v === 'yes') return `<div class="sextra"><textarea data-k="pendingText" aria-label="Credits not on your DARS" placeholder="Name the classes, like “BA 211 at PCC”, or an amount, like “12 transfer credits”">${esc(a.pendingText)}</textarea><small class="small">These count as “Pending” until your DARS shows them.</small></div>`;
  if (v === 'other') return `<div class="sextra">${other}</div>`;
  return '';
}

/* ---------- double major: both DARS side by side ---------- */
const isFirstMajor = x => (x.sec.kind === 'major' || x.sec.kind === 'option') && !x.sec.major2;
function setupTermsBetween(from, to, a) { return termsUntil(to, a.summer, a.summers).length - termsUntil(from, a.summer, a.summers).length; }
// builds the map with and without the second major, using the answers so far; leaves the profile as it found it
function compareMajor2(a) {
  const P = S.profile, r = a.plusText.trim() ? readMajor2Dars(a.plusText) : bulletinMajor2(a.plusMajor); if (r.error) return { error: r.error };
  const keepMin = P.minors, keepM2 = P.majors2;
  try {
    applySetup(a);
    P.minors = (keepMin || []).filter(m => !m.fromSetup); P.majors2 = (keepM2 || []).filter(m => !m.fromSetup && m.id !== r.major.id); rebuildMinors(P);
    const left1 = minorLeft(null, isFirstMajor), before = mapNow();
    P.majors2 = [...P.majors2, { ...r.major, fromSetup: true }]; rebuildMinors(P);
    const left2 = minorLeft(r.major, x => x.sec.major2 === r.major.name), after = mapNow();
    return { major: r.major, left1, left2, shared: major2Overlap(r.major), before, after, extra: before.short || after.short ? null : setupTermsBetween(before.grad, after.grad, a) };
  } finally { P.minors = keepMin; P.majors2 = keepM2; rebuildMinors(P); if (SETUP.a) applySetup(SETUP.a); }
}
// a second major picked from the Bulletin, shaped like one read from a DARS
function bulletinMajor2(id) {
  const d = typeof progById === 'function' && progById(id); if (!d) return { error: 'Choose a major, or add its What-If DARS.' };
  const sec = bulletinSection(d), w = [...(d.rules.also || [])]; if (d.rules.grade) w.unshift(`Minimum grade: ${d.rules.grade}.`);
  return { major: { id, name: d.name, src: 'bulletin', sections: [sec], warn: w, done: sec.subs.every(b => b.done) } };
}
function major2CompareHTML(a) {
  let c; try { c = compareMajor2(a); } catch (e) { return ''; }
  if (c.error) return `<p class="serr" role="alert">${c.error}</p>`;
  const P = S.profile, mj = c.major, crTxt = L => L.rows.length ? `About ${L.cr} credits left${L.unknown ? ' (plus amounts the DARS doesn’t list)' : ''}` : 'Nothing left to take';
  const grad = r => r.short ? 'later than CampusPath can show' : sKey(r.grad);
  const gradTxt = c.extra === 0 ? `Graduation stays ${grad(c.before)}.` : c.extra != null ? `Graduation moves from ${grad(c.before)} to ${grad(c.after)}: ${c.extra} more term${c.extra > 1 ? 's' : ''}.` : `Graduation moves from ${grad(c.before)} to ${grad(c.after)}.`;
  return `<div class="mcomp" aria-label="Your two majors compared">
     <div class="mcol"><span class="small">First major</span><b>${esc(P.major || 'Your major')}</b><span class="small">${crTxt(c.left1)}</span></div>
     <div class="mcol"><span class="small">Second major</span><b>${esc(mj.name)}${mj.option ? ` → ${esc(mj.option)}` : ''}</b><span class="small">${mj.done ? 'Your report shows it complete' : crTxt(c.left2)}</span></div>
     <p class="small"><b>Shared classes:</b> ${c.shared.length ? `${esc(c.shared.slice(0, 6).join(', '))}${c.shared.length > 6 ? '…' : ''}. Planned once; ask an advisor how many PSU lets you share.` : 'none listed in both reports.'}</p>
     <p class="small"><b>${esc(gradTxt)}</b></p>
     ${(mj.warn || []).length ? `<ul class="gnotes small">${mj.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>`;
}

/* ---------- the stepper ---------- */
function afterGaps() { openSetup('first'); }
function openSetup(mode, at) {
  if (!S.profile) return;
  initMapFor();
  SETUP.mode = mode || 'first';
  if (!SETUP.a) SETUP.a = setupDefaults();                                     // a re-imported DARS starts from the last answers
  SETUP.draft = JSON.parse(JSON.stringify({ ...setupDefaults(), ...SETUP.a }));
  if (Array.isArray(SETUP.draft.work) && SETUP.draft.work.includes('abroad') && SETUP.draft.away === 'none') SETUP.draft.away = 'abroad';   // answers from before the split
  SETUP.resolved = {}; SETUP.force = false;
  const qs = setupQuestions();
  SETUP.step = at === 'summary' ? qs.length : 0; SETUP.show = new Set(); SETUP.focus = typeof at === 'number' && qs[at] ? qs[at].id : null;
  if (SETUP.focus && !SETUP_CORE.includes(SETUP.focus)) SETUP.show.add(SETUP.focus);
  drawSetup();
}
// One screen, not a survey: every answer is already picked from the DARS and PSU's usual pace, so most students
// just press "Build my map". The four that shape every plan are shown; the rest open only when the student taps them.
const SETUP_CORE = ['start', 'timing', 'credits', 'summer'];
const SETUP_MORE = { lang: 'Second language', plus: 'A minor, certificate or double major', away: 'Study abroad', spacing: 'Spread out hard classes', pending: 'Credits not on my DARS yet' };
const setupIsDefault = (id, a) => ({ lang: a.lang === 'std', plus: a.plus === 'none', away: a.away === 'none', spacing: a.spacing === 'any', pending: a.pending === 'no' })[id];
function setupPreview(a) {
  try { applySetup(a); const r = mapNow(); const n = creditsOf(a);
    return r.short ? `At ${n} credits a term, some classes don’t fit yet. Build it to see where.` : `Your map: graduate <b>${sKey(r.grad)}</b> · ${n} credits a term · ${a.summer === 'none' ? 'no summers' : a.summer === 'all' ? 'summers included' : 'some summers'}`;
  } catch (e) { return ''; }
}
function setupRow(q, a) {
  const more = !SETUP_CORE.includes(q.id);
  return `<fieldset class="qrow" id="qr-${q.id}"><legend>${esc(q.q)}${more ? ` <button type="button" class="tlink qhide" data-qhide="${q.id}">Remove</button>` : ''}</legend>
    <div class="qpills" role="radiogroup">${q.opts.map(([v, l, sub]) => `<label class="qpill"${sub ? ` title="${esc(sub)}"` : ''}><input type="radio" name="q-${q.id}" value="${v}" ${picked(q, a, v) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
    ${extraHTML(q, a)}<p class="serr hidden" role="alert"></p></fieldset>`;
}
function drawSetup() {
  const qs = setupQuestions(), a = SETUP.draft;
  if (SETUP.step >= qs.length) return drawSummary();
  SETUP.show = SETUP.show || new Set();
  M.start = startKey(a);                                                        // so the 4-year label follows the start term just picked
  const shown = q => SETUP_CORE.includes(q.id) || SETUP.show.has(q.id) || !setupIsDefault(q.id, a);
  const rows = qs.filter(shown), extra = qs.filter(q => !shown(q));
  const edit = SETUP.mode === 'edit', scroll = (document.querySelector('#modalRoot .modal') || {}).scrollTop || 0;
  openModal(`<div class="mhead"><div><h2 style="margin:0">${edit ? 'Your plan settings' : 'Set up your map'}</h2><p class="small" style="margin:4px 0 0">${edit ? 'Change anything; your map updates when you save.' : 'Already filled in from your DARS. Change anything that’s off, or just build it.'}</p></div>${edit ? '<button class="x" data-close aria-label="Close">✕</button>' : ''}</div>
   <p class="qprev" id="sPrev" role="status">${setupPreview(a)}</p>
   ${rows.map(q => setupRow(q, a)).join('')}
   ${extra.length ? `<div class="qmore"><span class="small">Anything else? Tap what applies:</span><div class="chips">${extra.map(q => `<button type="button" class="pill" data-qshow="${q.id}">+ ${esc(SETUP_MORE[q.id] || q.q)}</button>`).join('')}</div></div>` : ''}
   <div class="snav"><span class="small">You can change all of this later in Settings.</span><button class="btn primary" id="sNext">${edit ? 'Save' : 'Build my map'}</button></div>`);
  const md = document.querySelector('#modalRoot .modal'); if (md && md.classList) { md.classList.add('setup', 'qsheet'); md.scrollTop = scroll; }
  const sc = $('#scrim'); if (sc && SETUP.mode === 'first') sc.onclick = null;             // answered, not dismissed by a stray click
  const root = $('#modalRoot'), redraw = () => { setupRead(); drawSetup(); };
  qs.forEach(q => root.querySelectorAll(`input[name="q-${q.id}"]`).forEach(r => r.onchange = () => { setupRead(); a[q.id] = r.value; drawSetup(); const f = document.querySelector(`#modalRoot input[name="q-${q.id}"][value="${r.value}"]`); if (f) f.focus(); }));
  root.querySelectorAll('[data-qshow]').forEach(b => b.onclick = () => { SETUP.show.add(b.dataset.qshow); redraw(); const f = document.querySelector(`#qr-${b.dataset.qshow} input`); if (f) { f.focus(); f.closest('fieldset').scrollIntoView({ block: 'nearest' }); } });
  root.querySelectorAll('[data-qhide]').forEach(b => b.onclick = () => { const id = b.dataset.qhide; setupRead(); SETUP.show.delete(id); Object.assign(a, { lang: { lang: 'std' }, plus: { plus: 'none' }, away: { away: 'none' }, spacing: { spacing: 'any' }, pending: { pending: 'no' } }[id]); drawSetup(); });
  root.querySelectorAll('[data-k="startS"],[data-k="startY"],[data-k="byTerm"],[data-k="abroadTerm"],[data-k="abroadN"],[data-sum],[data-k="partN"],[data-k="overN"],[data-k="creditsN"]').forEach(el => el.onchange = () => { setupRead(); const p = $('#sPrev'); if (p) p.innerHTML = setupPreview(a); });
  const pf = document.querySelector('#modalRoot [data-plusfile]');
  if (pf) pf.onchange = async e => { const f = e.target.files[0]; if (!f) return; $('#sFileMsg').textContent = `Reading ${f.name}…`; try { setupRead(); a.plusText = await readFile(f); drawSetup(); } catch (x) { $('#sFileMsg').textContent = 'That file couldn’t be read. Copy the report text and paste it instead.'; } };
  const pt = document.querySelector('#modalRoot [data-k="plusText"]');
  if (pt && a.plus === 'double') pt.addEventListener('paste', () => setTimeout(redraw, 0));   // show the comparison as soon as the report is in
  const pm = document.querySelector('#modalRoot [data-k="plusMajor"]'); if (pm) pm.onchange = redraw;
  if (typeof SETUP.focus === 'string') { const r = $(`#qr-${SETUP.focus}`); if (r) { r.scrollIntoView({ block: 'center' }); const f = r.querySelector('input:checked') || r.querySelector('input'); if (f) f.focus(); } SETUP.focus = null; }
  $('#sNext').onclick = () => {
    setupRead();
    for (const q of rows) { const err = stepError(q, a), box = $(`#qr-${q.id}`), e = box && box.querySelector('.serr'); if (e) { e.textContent = err; e.classList.toggle('hidden', !err); } if (err) { box.scrollIntoView({ block: 'center' }); return; } }
    SETUP.step = qs.length; drawSetup();
  };
  bindCancel();
}
function setupRead() {
  const a = SETUP.draft, root = $('#modalRoot'); if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('[data-k]').forEach(el => { const k = el.dataset.k; if (k.startsWith('other.')) { a.other = a.other || {}; a.other[k.slice(6)] = el.value.trim(); } else a[k] = el.value; });
  if (a.summer === 'some' && document.querySelector('#modalRoot [data-sum]')) a.summers = [...root.querySelectorAll('[data-sum]')].filter(x => x.checked).map(x => x.dataset.sum);
}
function readStep() { setupRead(); }
function stepError(q, a) {
  if (!a[q.id]) return 'Choose an answer to continue.';
  if (q.id === 'away' && a.away === 'abroad' && !a.abroadTerm) return 'Choose the term you’ll study abroad.';
  if (q.id === 'timing' && a.timing === 'by' && !a.byTerm) return 'Choose the term you want to graduate by.';
  if (q.id === 'credits' && a.credits === 'other' && !(+a.creditsN >= 1 && +a.creditsN <= PSU_LIMITS.overloadAdviser)) return `Enter 1–${PSU_LIMITS.overloadAdviser} credits.`;
  if (q.id === 'summer' && a.summer === 'some' && !a.summers.length) return 'Pick at least one summer, or choose “No summers.”';
  if (q.id === 'lang' && a.lang === 'done' && !a.langHow) return 'Choose how you met it.';
  if (q.id === 'plus' && (a.plus === 'minor' || a.plus === 'double') && a.plusText.trim()) { const r = a.plus === 'minor' ? readMinorDars(a.plusText, '') : readMajor2Dars(a.plusText); if (r.error) return r.error.replace(/<[^>]+>/g, ''); }
  return '';
}

/* ---------- answers → planning settings ---------- */
function startKey(a) { return a.start === 'dars' ? null : a.start === 'psu' ? firstPsuTerm() : a.startY ? `${a.startS} ${a.startY}` : null; }
function applySetup(a) {
  const P = S.profile, n = creditsOf(a);
  M.start = startKey(a);
  M.overload = a.credits === 'over'; M.partTime = a.credits === 'part';
  M.path = a.timing === 'fast' ? 'faster' : a.timing === 'norush' ? 'relaxed' : 'standard'; M.pathState = {};
  M.perTerm = n; S.target = Math.min(n, PSU_LIMITS.overloadAdviser);
  for (const k of SETUP.added.zeros) if (M.termCr[k] === 0) delete M.termCr[k];         // undo the last "some summers" answer first
  SETUP.added.zeros = [];
  M.summer = a.summer !== 'none';
  if (a.summer === 'some') for (const k of summersAhead()) if (!a.summers.includes(k) && M.termCr[k] == null) { M.termCr[k] = 0; SETUP.added.zeros.push(k); }
  M.target = a.timing === 'by' && a.byTerm ? a.byTerm : a.timing === 'standard' ? fourKey() : null;
  S.langAnyPath = a.lang === 'offpath';
  M.spreadHard = a.spacing === 'spread';
  // a term abroad holds its terms on the map as placeholders (choices.js), which the student can move or edit there.
  // (Internships are asked in the term planner; a for-credit one can be added on the map as a placeholder.)
  M.holders = (M.holders || []).filter(h => !h.fromSetup);
  // study abroad: no PSU classes in those terms (credits 0), and no guessed credits from abroad
  for (const k of SETUP.added.abroad) if (M.termCr[k] === 0) delete M.termCr[k];
  SETUP.added.abroad = [];
  if (a.away === 'abroad' && a.abroadTerm) abroadTerms(a).forEach((k, i) => {
    if (M.termCr[k] !== 0) { M.termCr[k] = 0; SETUP.added.abroad.push(k); }
    M.holders.push({ id: `ph:setup-abroad-${i}`, type: 'abroad', name: 'Study abroad', cr: 0, term: k, note: 'No PSU classes this term', req: '', fromSetup: true });
  });
  S.fourOk = false; S.plans = []; S.sel = 0; offMemo.clear();
}
// the second program, used while checking conflicts (the real import, with its own gap questions, runs on "Build my map")
function applyPlusPreview(a) {
  const P = S.profile; P.minors = (P.minors || []).filter(m => !m.fromSetup); P.majors2 = (P.majors2 || []).filter(m => !m.fromSetup);
  if (a.plus === 'minor' && a.plusText.trim()) { const r = readMinorDars(a.plusText, ''); if (r.minor) P.minors.push({ ...r.minor, fromSetup: true }); }
  else if (a.plus === 'minor' && a.plusMinor && typeof minorById === 'function' && minorById(a.plusMinor)) P.minors.push({ id: a.plusMinor, name: minorById(a.plusMinor).name, src: 'bulletin', sections: [], fromSetup: true });
  if (a.plus === 'double' && a.plusText.trim()) { const r = readMajor2Dars(a.plusText); if (r.major) P.majors2.push({ ...r.major, fromSetup: true }); }
  else if (a.plus === 'double' && a.plusMajor && progById(a.plusMajor)) P.majors2.push({ id: a.plusMajor, name: progById(a.plusMajor).name, src: 'bulletin', sections: [], fromSetup: true });
  if (a.plus === 'cert' && a.plusCert && progById(a.plusCert)) P.minors.push({ id: a.plusCert, name: progById(a.plusCert).name, src: 'bulletin', cert: true, sections: [], fromSetup: true });
  rebuildMinors(P);
}
// claims the student made in setup (language met, credits not on the DARS): out of the plan, shown as Pending
function setupClaims(a) {
  const P = S.profile, out = [], unmatched = [];
  if (a.lang === 'done' && langNeeded()) {
    const how = LANG_HOW.find(x => x[0] === a.langHow);
    if (how && !how[2].none) {
      const re = /SECOND LANGUAGE|LANGUAGE COMPETENCY|FOREIGN LANGUAGE/, open = P.sections.flatMap(s => s.subs.filter(b => !b.done && re.test(b.title.toUpperCase())));
      const ba = open.some(b => !b.langDeficiency) || P.degree === 'B.A.';
      if (!ba || how[2].ba) out.push({ type: 'lang', scope: ba ? 'ba' : 'admission', extraAL: ba && P.degree === 'B.A.' && !!how[2].noCredit, label: `Second language requirement (${how[1]})`, steps: ['Submit your documents to PSU’s World Languages department for review.', 'After PSU confirms it, run a new DARS and import it.'], fromSetup: true });
      else unmatched.push(`PSU doesn’t accept “${how[1]}” for the B.A. language requirement, so those classes stay in your plan.`);
    } else if (how) unmatched.push(how[2].none);
  }
  if (a.pending === 'yes' && a.pendingText.trim()) {
    const txt = a.pendingText.toUpperCase(), hv = have(), seen = new Set();
    for (const mt of txt.matchAll(/\b([A-Z]{2,5})\s?(\d{3}[A-Z]?)\b/g)) {
      const code = [`${mt[1]} ${mt[2]}`, `${mt[1]} ${mt[2]}Z`].find(c => course(c)); if (!code || seen.has(code)) continue; seen.add(code);
      if (hv.cover.has(code)) { unmatched.push(`${code} is already on your DARS.`); continue; }
      out.push({ type: 'course', code, courseCr: course(code).cr, cr: course(code).cr, label: `${code} (not on your DARS yet)`, steps: ['Send official transcripts or score reports to PSU Admissions.', 'After PSU posts it, run a new DARS.'], fromSetup: true });
    }
    const amt = /(\d{1,3})\s*(?:transfer\s+|test\s+|ap\s+|ib\s+)?credits?/i.exec(a.pendingText);
    if (amt && !seen.size) out.push({ type: 'credits', cr: +amt[1], label: `${amt[1]} transfer or test credits`, steps: ['Send official transcripts or score reports to PSU Admissions.', 'After PSU posts them, run a new DARS.'], fromSetup: true });
    if (!seen.size && !amt) unmatched.push(`“${a.pendingText.trim().slice(0, 80)}” couldn’t be matched to a PSU course or a credit amount, so it isn’t counted. “Something to add?” (bottom right) can walk you through it.`);
  }
  return { out, unmatched };
}
function applyClaims(a) {
  const P = S.profile; P.claims = (P.claims || []).filter(c => !c.fromSetup);
  const { out, unmatched } = setupClaims(a); P.claims.push(...out); SETUP.unmatched = unmatched;
  if ((P.minors || []).length || (P.majors2 || []).length) rebuildMinors(P);
}

/* ---------- conflict checks ---------- */
function mapNow() { const m = buildMap(); return { m, grad: m.terms[Math.max(0, m.gradIdx)], short: m.unplaced.length > 0 || m.creditShort }; }
function termsUntil(target, summer, picks) { const out = []; let t = { ...S.profile.nextTerm }; while (tkey(t) <= tkey(target) && out.length < 60) { if (t.season !== 'Summer' || summer === 'all' || (summer === 'some' && picks.includes(sKey(t)))) out.push(t); t = nextAny(t); } return out; }
function termAfterN(n, summer, picks) { let t = { ...S.profile.nextTerm }, c = 0, last = t; for (let g = 0; c < n && g < 80; g++) { if (t.season !== 'Summer' || summer === 'all' || (summer === 'some' && picks.includes(sKey(t)))) { c++; last = t; } t = nextAny(t); } return last; }
function findConflicts(a) {
  const P = S.profile, out = [], n = creditsOf(a), sumTxt = a.summer === 'all' ? 'with summers' : a.summer === 'some' ? 'with some summers' : 'with no summer';
  applySetup(a); applyPlusPreview(a); applyClaims(a);
  const base = mapNow();
  const total = P.total || campus().defaults.total, need = Math.max(0, (P.needs != null ? P.needs : total - (P.earned || 0) - (P.ip || 0)) - pendingCr());
  const tgtKey = M.target, tgt = tgtKey ? fromKey(tgtKey) : null, dbl = a.plus === 'double' && (P.majors2 || []).length;
  // 1) the credit math, then the full map, against the student's timeline
  if (tgt) {
    const avail = termsUntil(tgt, a.summer, a.summers).length, needTerms = Math.ceil(need / n);
    const lateMap = base.short || tkey(base.grad) > tkey(tgt);
    if (need && n * avail < need || lateMap) {
      const msg = n * avail < need
        ? `You need ${need} more credits. At ${n}/term ${sumTxt}, that’s ${needTerms} terms, which ends ${sKey(termAfterN(needTerms, a.summer, a.summers))}, not ${tgtKey}.`
        : `${dbl ? 'With your second major, ' : ''}your map finishes ${base.short ? 'later than CampusPath can show' : sKey(base.grad)}, not ${tgtKey}${dbl && a.summer === 'none' ? ', with no summers' : ''}. ${whyLate(base.m)}`;
      const fix = fixTimeline(a, tgt);
      out.push({ id: 'timeline', msg, opts: [
        fix ? { label: `Keep my timeline → ${fix.label}`, apply: d => Object.assign(d, fix.set) } : { label: 'Keep my timeline (not possible even at 21 credits with summers)', disabled: true },
        { label: `Keep my credit load → graduate ${base.short ? 'when it fits' : sKey(base.grad)}`, apply: d => { if (base.short) d.timing = 'norush'; else { d.timing = 'by'; d.byTerm = sKey(base.grad); } } }] });
    }
  }
  // 1b) a double major that moves graduation, when the timeline check above didn't already say so
  if (dbl && !out.some(c => c.id === 'timeline')) {
    const keep = P.majors2; P.majors2 = keep.filter(m => !m.fromSetup); rebuildMinors(P); const r = mapNow(); P.majors2 = keep; rebuildMinors(P);
    const extra = base.short || r.short ? null : setupTermsBetween(r.grad, base.grad, a);
    if (extra > 0 || (base.short && !r.short)) out.push({ id: 'double', soft: true, msg: `Your second major moves graduation from ${sKey(r.grad)} to ${base.short ? 'later than CampusPath can show' : sKey(base.grad)}${extra ? ` (${extra} more term${extra > 1 ? 's' : ''})` : ''}.`, opts: [
      { label: 'Keep the double major', keep: true }, { label: 'Leave it out for now', apply: d => { d.plus = 'undecided'; d.plusText = ''; } }] });
  }
  // 2) "as fast as possible" with a part-time load
  if (a.timing === 'fast' && a.credits === 'part') out.push({ id: 'fastpart', msg: `“As fast as possible” and part-time pull against each other: at ${n} credits a term your map finishes ${base.short ? 'later than CampusPath can show' : sKey(base.grad)}.`, opts: [
    { label: 'Go as fast as possible → 15 credits a term', apply: d => { d.credits = 'std'; } }, { label: 'Stay part-time → no rush', apply: d => { d.timing = 'norush'; } }] });
  // (register-now only, class format and work hours are term questions now: schedule.js)
  return out;
}
function whyLate(m) { try { if (m.unplaced.length) return `${m.unplaced.length} required class${m.unplaced.length > 1 ? 'es don’t' : ' doesn’t'} fit in time.`; const s = pathStats(M.path); return `What sets the date: ${whyEarliest(s)}.`; } catch (e) { return ''; } }
// the fewest credits a term (with the student's summers, then with every summer) that meet the target
function fixTimeline(a, tgt) {
  const max = a.credits === 'over' ? PSU_LIMITS.overloadAdviser : PSU_LIMITS.maxNoApproval, saved = JSON.parse(JSON.stringify(a));
  const ok = d => { applySetup(d); const r = mapNow(); return !r.short && tkey(r.grad) <= tkey(tgt); };
  try {
    for (const summer of [a.summer, 'all']) for (let n = creditsOf(a); n <= max; n++) {
      const d = { ...saved, credits: 'other', creditsN: n, summer, summers: saved.summers };
      if (ok(d)) return { label: `${n} credits a term${summer !== a.summer ? ' and summers' : ''}`, set: { credits: n === 15 ? 'std' : n === 18 ? 'heavy' : n === PSU_LIMITS.maxNoApproval ? 'max' : n > PSU_LIMITS.maxNoApproval ? 'over' : 'other', creditsN: n, overN: n, summer } };
    }
    return null;
  } finally { applySetup(saved); }
}

/* ---------- summary: every answer, editable, plus conflicts ---------- */
function answerText(q, a) {
  const o = q.opts.find(x => x[0] === a[q.id]); let t = o ? o[1] : '—';
  if (q.id === 'start' && a.start === 'other') t = a.startY ? `${a.startS} ${a.startY}` : 'Not sure';
  if (q.id === 'timing' && a.timing === 'by') t = `By ${a.byTerm}`;
  if (q.id === 'credits') t = a.credits === 'std' ? '12–15 (plans 15)' : a.credits === 'heavy' ? '16–18 (plans 18)' : a.credits === 'max' ? `19–${PSU_LIMITS.maxNoApproval} (plans ${PSU_LIMITS.maxNoApproval})` : `${creditsOf(a)} a term${a.credits === 'over' ? ' (overload)' : a.credits === 'part' ? ' (part-time)' : ''}`;
  if (q.id === 'summer' && a.summer === 'some') t = a.summers.join(', ');
  if (q.id === 'lang' && a.lang === 'done') t = `Already satisfied: ${(LANG_HOW.find(x => x[0] === a.langHow) || ['', ''])[1]}`;
  if (q.id === 'plus' && (a.plus === 'minor' || a.plus === 'double')) t += a.plusText.trim() ? (a.plus === 'double' && (readMajor2Dars(a.plusText).major || {}).name ? ` · ${readMajor2Dars(a.plusText).major.name} DARS added` : ' · DARS added') : a.plus === 'minor' && a.plusMinor ? ` · ${(minorById(a.plusMinor) || {}).name}` : a.plus === 'double' && a.plusMajor && progById(a.plusMajor) ? ` · ${progById(a.plusMajor).name}` : ' · none picked yet';
  if (q.id === 'plus' && a.plus === 'cert') t += a.plusCert && progById(a.plusCert) ? ` · ${progById(a.plusCert).name}` : ' · none picked yet';
  if (q.id === 'away' && a.away === 'abroad') t = `Yes (${a.abroadTerm ? `${a.abroadTerm}${+a.abroadN > 1 ? `, ${a.abroadN} terms` : ''}` : 'term not set'})`;
  if (q.id === 'pending' && a.pending === 'yes') t = a.pendingText.trim() ? `Yes: ${a.pendingText.trim().slice(0, 60)}` : 'Yes';
  const note = (a.other || {})[q.id]; if (a[q.id] === 'other' && note) t = `${t}: “${note.slice(0, 60)}”`;
  return t;
}
function drawSummary() {
  const a = SETUP.draft, conf = findConflicts(a);
  SETUP.conf = conf;
  const open = conf.filter(c => !c.soft && SETUP.resolved[c.id] == null), blocked = open.length && !SETUP.force;
  // no review screen: with nothing to settle, build right away; a short note says where to change answers later
  if (!conf.length) { const first = SETUP.mode === 'first'; buildFromSetup(); toast(first ? 'Your map is ready. Change any answer in Settings.' : 'Plan updated'); return; }
  openModal(`<div class="mhead"><div><h2 style="margin:0">One more thing</h2><p class="small" style="margin:4px 0 0">Some answers pull against each other. Pick what to keep, then build your map. You can change any answer later in Settings.</p></div>${SETUP.mode === 'first' ? '' : '<button class="x" data-close aria-label="Close">✕</button>'}</div>
   ${conf.map(c => `<div class="conf${SETUP.resolved[c.id] != null ? ' done' : ''}" role="${SETUP.resolved[c.id] != null ? 'status' : 'alert'}"><span>${ic('alert')} ${esc(c.msg)}</span>${SETUP.resolved[c.id] != null ? `<span class="small">You chose: ${esc(c.opts[SETUP.resolved[c.id]].label)}</span>` : `<div class="acts">${c.opts.map((o, j) => `<button class="btn ghost" data-fix="${c.id}:${j}" ${o.disabled ? 'disabled' : ''}>${esc(o.label)}</button>`).join('')}</div>`}</div>`).join('')}
   <div class="snav">${blocked ? '<button class="tlink" id="sForce">Build anyway</button>' : '<span></span>'}<button class="btn primary" id="sBuild" ${blocked ? 'disabled' : ''}>Build my map</button></div>`);
  const md = document.querySelector('#modalRoot .modal'); if (md && md.classList) md.classList.add('setup');
  const sc = $('#scrim'); if (sc && SETUP.mode === 'first') sc.onclick = null;
  const root = $('#modalRoot');
  root.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => {
    const [id, j] = b.dataset.fix.split(':'), c = conf.find(x => x.id === id), o = c.opts[+j];
    if (o.apply) { o.apply(a); delete SETUP.resolved[id]; } else SETUP.resolved[id] = +j;     // a fix changes the answers and the checks run again
    drawSummary();
  });
  const f = $('#sForce'); if (f) f.onclick = () => { SETUP.force = true; drawSummary(); };
  $('#sBuild').onclick = buildFromSetup;
  bindCancel();
}
// closing from Settings without building: back to the saved answers (the checks above tried the draft)
function bindCancel() { if (SETUP.mode === 'first') return; document.querySelectorAll('#modalRoot [data-close]').forEach(b => b.onclick = cancelSetup); const sc = $('#scrim'); if (sc) sc.onclick = e => { if (e.target.id === 'scrim') cancelSetup(); }; }
function cancelSetup() { const P = S.profile; closeModal(); if (!SETUP.a || !P) return; applySetup(SETUP.a); P.minors = (P.minors || []).filter(m => !m.fromSetup); P.majors2 = (P.majors2 || []).filter(m => !m.fromSetup); rebuildMinors(P); applyClaims(SETUP.a); render(); }
function buildFromSetup() {
  const P = S.profile, a = SETUP.draft;
  SETUP.a = JSON.parse(JSON.stringify(a)); SETUP.forProfile = P;
  applySetup(a);
  P.minors = (P.minors || []).filter(m => !m.fromSetup && !m.viaSetup); P.majors2 = (P.majors2 || []).filter(m => !m.fromSetup && !m.viaSetup); rebuildMinors(P);
  applyClaims(a);
  S.drawer = null; closeModal(); go(4);
  // the second program: the real import, which asks its own gap questions if its DARS leaves something out
  if (a.plus === 'minor' && a.plusText.trim()) { const r = readMinorDars(a.plusText, ''); if (r.minor) { r.minor.viaSetup = true; finishMinor(r); } }
  else if (a.plus === 'minor' && a.plusMinor && minorById(a.plusMinor) && !(P.minors || []).some(m => m.id === a.plusMinor)) previewMinor(a.plusMinor);
  if (a.plus === 'double' && a.plusText.trim()) { const r = readMajor2Dars(a.plusText); if (r.major) { r.major.viaSetup = true; finishMajor2(r.major); } }
  else if (a.plus === 'double' && a.plusMajor) { const d = addProgram(a.plusMajor, true); if (d) { render(); toast(`${d.name} added as your second major`); } }
  if (a.plus === 'cert' && a.plusCert) { const d = addProgram(a.plusCert, true); if (d) { render(); toast(`${d.name} certificate added to your plan`); } }
}

// the map's own controls changed something: carry it back into the answers, so Settings and a later rebuild agree with the map
function syncSetupFromMap() {
  const a = SETUP.a; if (!a || !S.profile) return;
  const n = M.perTerm || 15;
  if (creditsOf(a) !== n) Object.assign(a, n === 15 ? { credits: 'std' } : n === 18 ? { credits: 'heavy' } : n === PSU_LIMITS.maxNoApproval ? { credits: 'max' } : n < PSU_LIMITS.fullTime ? { credits: 'part', partN: n } : n > PSU_LIMITS.maxNoApproval ? { credits: 'over', overN: n } : { credits: 'other', creditsN: n });
  if (!M.summer) a.summer = 'none'; else if (a.summer === 'none') a.summer = 'all';
  const want = M.path === 'faster' ? 'fast' : M.path === 'relaxed' ? 'norush' : null;
  if (want) a.timing = want; else if (a.timing === 'fast' || a.timing === 'norush') a.timing = 'standard';
  if (!want && M.target && M.target !== (a.timing === 'standard' ? fourKey() : null) && (a.timing !== 'by' || a.byTerm !== M.target)) { a.timing = 'by'; a.byTerm = M.target; }
  else if (!M.target && a.timing === 'by') a.timing = want || 'standard';
  a.lang = S.langAnyPath ? 'offpath' : a.lang === 'offpath' ? 'std' : a.lang;
  // a term-abroad placeholder moved, edited or removed on the map
  // study abroad: its terms stay free of PSU classes wherever the student drags them; removing them all takes it out of the answers
  let changed = false;
  const ab = (M.holders || []).filter(x => String(x.id).startsWith('ph:setup-abroad')), keys = ab.map(h => h.term);
  for (const k of SETUP.added.abroad.slice()) if (!keys.includes(k)) { if (M.termCr[k] === 0) delete M.termCr[k]; SETUP.added.abroad = SETUP.added.abroad.filter(x => x !== k); changed = true; }
  for (const k of keys) if (M.termCr[k] !== 0) { M.termCr[k] = 0; SETUP.added.abroad.push(k); changed = true; }
  if (a.away === 'abroad') { if (ab.length) { a.abroadTerm = keys.slice().sort((x, y) => tkey(fromKey(x)) - tkey(fromKey(y)))[0]; a.abroadN = ab.length; } else a.away = 'none'; }
  const sm = /^(Fall|Winter|Spring|Summer) (20\d\d)$/.exec(M.start || '');
  if (sm && M.start === firstPsuTerm()) a.start = 'psu'; else if (sm) Object.assign(a, { start: 'other', startS: sm[1], startY: sm[2] }); else if (catalogStart()) a.start = 'dars';
  return changed;
}

/* ---------- Settings screen and map notes ---------- */
function setupSettingsCard() {
  if (!S.profile) return '';
  const a = SETUP.a; if (!a) return `<div class="card"><h2 class="h2">Your plan settings</h2><p class="small" style="margin:0">You haven’t answered the setup questions yet.</p><div><button class="btn primary" id="sOpen">Answer setup questions</button></div></div>`;
  const qs = setupQuestions();
  return `<div class="card"><h2 class="h2">Your plan settings</h2><dl class="ssum">${qs.map((q, i) => `<div><dt>${esc(q.q)}</dt><dd>${esc(answerText(q, a))}</dd><button class="tlink" data-sedit2="${i}" aria-label="Edit: ${esc(q.q)}">Edit</button></div>`).join('')}</dl></div>`;
}
function bindSetupSettings() {
  const o = $('#sOpen'); if (o) o.onclick = () => openSetup('first');
  document.querySelectorAll('[data-sedit2]').forEach(b => b.onclick = () => openSetup('edit', +b.dataset.sedit2));
}
// "Other" answers CampusPath noted but can't turn into a setting, and setup answers it couldn't use
function setupNotes() {
  const a = SETUP.a; if (!a || !S.profile) return '';
  const qs = setupQuestions(), items = [];
  for (const q of qs) { const t = (a.other || {})[q.id]; if (picked(q, a, 'other') && t) items.push(`${q.q} You said: “${t.slice(0, 120)}”. CampusPath noted it but didn’t change your plan for it; bring it to your advisor.`); }
  if (a.away === 'abroad' && a.abroadTerm) items.push(`Study abroad (${abroadTerms(a).join(', ')}): no PSU classes are planned in those terms. CampusPath can’t tell you yet which study-abroad classes map over to PSU classes, so it counts none of them until they show on your DARS; your graduation date may be earlier once they do. Ask PSU’s Education Abroad office which classes will transfer.`);
  if (a.plus === 'undecided') items.push('You’re undecided about a minor or second major. Add one any time from Settings.');
  if (a.plus === 'double' && !a.plusText.trim() && !a.plusMajor) items.push('Double major: pick your second major in Settings, or add its What-If DARS, to plan its classes.');
  if ((a.plus === 'double' && a.plusMajor && !a.plusText.trim()) || (a.plus === 'cert' && a.plusCert) || (a.plus === 'minor' && a.plusMinor && !a.plusText.trim())) items.push('Your second program comes from PSU’s 2026–27 Bulletin, checked against the classes on your DARS. Only a DARS can apply exceptions, substitutions and PSU’s limits on sharing classes, so confirm it with your advisor.');
  (SETUP.unmatched || []).forEach(u => items.push(u));
  return items.length ? `<div class="note"><span>${ic('note')}</span><span><b>From your setup answers</b><ul class="gnotes">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></span></div>` : '';
}

/* =====================================================================
   SAVE / LOAD A PLAN (Settings) — the student's own file, on their device
   · Export writes one .json file: the DARS text, the answers to the gap,
     setup and term questions, and every change made on the map. Nothing
     is uploaded, and nothing is saved unless the student clicks Export.
   · Import reads that file back: the DARS is read again exactly like a
     paste, the saved answers are replayed (any question the saved file
     can't answer is asked again), then the map changes are put back.
   · Settings opens without a DARS, so a saved plan can be imported first.
   ===================================================================== */
const PLAN_FILE = { app: 'CampusPath', kind: 'plan', version: 1 };
const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
function planFileName(P) {
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const prog = String(P.major || P.programTitle || 'plan').replace(/[^\w &.-]+/g, '').trim().slice(0, 40) || 'plan';
  return `CampusPath plan - ${prog} - ${day}.json`;
}
function planSnapshot() {
  const P = S.profile;
  return { ...PLAN_FILE, saved: new Date().toISOString(), program: P.major || P.programTitle || '', dars: S.raw, gaps: clone(S.gapLog || {}),
    setup: clone(SETUP.a), map: clone(M), term: clone(TQ.a), termDone: !!TQ.done,
    times: { grid: clone(W.grid), fmt: W.fmt, minBreak: W.minBreak, maxDays: W.maxDays, fewDays: W.fewDays },
    week: { lock: clone(W.lock), out: clone(W.out), extra: clone(W.extra), swap: clone(W.swap), relax: clone(W.relax), noAuto: clone(W.noAuto) },
    minors: clone(P.minors || []), majors2: clone(P.majors2 || []), claims: clone(P.claims || []), out: [...(P.out || [])],
    langAnyPath: !!S.langAnyPath, modes: S.modes || 'PHO', nowOnly: !!S.nowOnly, pinned: clone(S.pinned || []) };
}
async function exportPlan() {
  if (!S.profile) return;
  const json = JSON.stringify(planSnapshot());
  await saveFile(planFileName(S.profile), json, 'application/json', { what: 'your plan', saved: 'Plan exported. Import it in Settings to pick up where you left off', instead: 'Open CampusPath in a browser on a computer to export your plan.' });
}
// checks the file before anything changes; → { d } or { error }
function readPlanFile(text) {
  let d; try { d = JSON.parse(text); } catch (e) { return { error: 'That file isn’t a CampusPath plan. Choose the .json file you exported from Settings.' }; }
  if (!d || d.app !== PLAN_FILE.app || d.kind !== PLAN_FILE.kind) return { error: 'That file isn’t a CampusPath plan. Choose the .json file you exported from Settings.' };
  if (!(d.version <= PLAN_FILE.version)) return { error: 'That plan was saved by a newer version of CampusPath. Reload this page and try again.' };
  if (typeof d.dars !== 'string' || !d.dars.trim()) return { error: 'That plan file has no DARS in it, so CampusPath can’t rebuild it. Import your DARS instead.' };
  return { d };
}
function importPlan(text) {
  const { d, error } = readPlanFile(text); if (error) return { error };
  const P = parseDars(d.dars);
  if (!P.rows.length && !P.sections.length) return { error: 'The DARS in that file couldn’t be read. Import your DARS instead.' };
  // a new plan, exactly as analyze() starts one, but with the saved second programs, claims and classes left out
  S.raw = d.dars; S.keepMap = null; P.sample = S.raw === SAMPLE;
  P.answers = { groups: {}, areas: {}, unst: {} };
  P.minors = clone(d.minors || []); P.majors2 = clone(d.majors2 || []); P.claims = clone(d.claims || []); P.out = new Set(d.out || []);
  S.profile = P; S.sel = 0; S.plans = []; S.pinned = clone(d.pinned || []); S.q = ''; S.langAnyPath = false; S.nowOnly = false; S.mapFor = null; S.fourOk = false; S.gapLog = {}; helperReset();
  SETUP.a = null; TQ.a = null; TQ.done = false;
  if (P.minors.length || P.majors2.length) rebuildMinors(P);
  // replay the saved gap answers round by round; a question the file can't answer is asked again
  const saved = d.gaps || {}, has = g => Object.prototype.hasOwnProperty.call(saved, g.id), seen = new Set();
  const finish = () => restorePlan(d);
  const step = gs => {
    gs.forEach(g => seen.add(g.id));
    const known = gs.filter(has), missing = gs.filter(g => !has(g));
    if (known.length) applyGapAnswers(P, known, Object.fromEntries(known.map(g => [g.id, saved[g.id]])));
    const next = () => { const nx = planGap(P); if (nx && !seen.has(nx.id)) step([nx]); else finish(); };   // which term to plan can depend on the answers above
    if (missing.length) openGaps(missing, { done: next }); else next();
  };
  step(findGaps(P));
  return { ok: true };
}
function restorePlan(d) {
  initMapFor();
  if (!d.setup) { afterGaps(); return; }                             // saved before the setup questions: ask them now
  SETUP.draft = clone(d.setup); buildFromSetup();                    // the setup answers, second programs and claims, then the map
  Object.assign(M, M_BLANK(), clone(d.map || {}));                   // every change made on the map
  S.langAnyPath = !!d.langAnyPath;
  if (d.term) { TQ.a = clone(d.term); TQ.done = !!d.termDone; tqApply(TQ.a); }
  else { S.modes = d.modes || 'PHO'; S.nowOnly = !!d.nowOnly; }
  const t = d.times || {}; Object.assign(W, { grid: t.grid || {}, fmt: t.fmt || 'any', minBreak: +t.minBreak || 0, maxDays: +t.maxDays || 0, fewDays: !!t.fewDays });
  const w = d.week || {}; Object.assign(W, { lock: w.lock || {}, out: w.out || {}, extra: w.extra || [], swap: w.swap || {}, relax: w.relax || {}, noAuto: w.noAuto || {}, changes: [], sel: 0, memo: null });
  syncSetupFromMap(); if (typeof offMemo === 'object') offMemo.clear(); S.plans = [];
  go(4); closeModal();
  toast(`Loaded your plan${d.saved ? ` from ${fmtDate(d.saved)}` : ''}`);
}
function saveCardHTML() {
  const P = S.profile;
  return `<div class="card" id="saveCard"><h2 class="h2">Save or load your plan</h2>
   <p class="small" style="margin:0">CampusPath keeps nothing unless you save it. <b>Export</b> saves your plan as a file on your device (your notes for your advisor aren’t in it); <b>Import</b> that file later to pick up where you left off. The file includes your DARS, so keep it private. “Save in this browser” on the map and “Save my times in this browser” on Next term keep those in this browser only. Nothing is uploaded.</p>
   <div class="acts">${P ? '<button class="btn primary" id="planExport">Export my plan</button>' : ''}<label class="btn ${P ? 'soft' : 'primary'}" tabindex="0">Import a saved plan<input type="file" id="planImport" accept=".json,application/json" hidden></label></div>
   <p class="small" id="planMsg" role="status" style="margin:0"></p></div>`;
}
function bindSaveCard() {
  const ex = $('#planExport'); if (ex) ex.onclick = exportPlan;
  const im = $('#planImport'); if (!im) return;
  const lab = im.closest && im.closest('label'); if (lab) lab.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); im.click(); } };
  im.onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const msg = $('#planMsg');
    if (S.profile && !confirm('Importing replaces the plan open now. Export it first if you want to keep it. Import anyway?')) { im.value = ''; return; }
    msg.textContent = `Reading ${f.name}…`;
    let text; try { text = await readTextFile(f); } catch (x) { msg.textContent = 'That file couldn’t be read.'; return; }
    const r = importPlan(text); if (r.error) msg.textContent = r.error;
  };
}
const readTextFile = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsText(f); });
// Settings before any DARS: load a saved plan, or start one
function viewSettingsEmpty() {
  return `<section class="wrap settings"><div class="head"><div><h1>Settings</h1><p>Load a plan you saved, or import your DARS to start one.</p></div></div>
   ${saveCardHTML()}
   <div class="card"><h2 class="h2">Start a new plan</h2><p class="small" style="margin:0">Your plan settings show here once CampusPath has read your DARS.</p><div><button class="btn soft" id="again">Import my DARS</button></div></div></section>`;
}
