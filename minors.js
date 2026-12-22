/* =====================================================================
   MINORS
   A minor's DARS is run separately from the major's, so the student adds it
   as a second report after the first one is analyzed. Its requirements join
   the plan and the map as optional work: required classes always come first,
   and what doesn't fit is listed instead of delaying graduation.
   Before running that DARS, a minor can be previewed from PSU's Bulletin
   (data/psu-minors.js); a preview is replaced when its DARS is added.
   Nothing here is saved or sent anywhere.
   ===================================================================== */
'use strict';
const minorData = () => campus().minors && campus().minors();
const minorId = name => dmNorm(name).replace(/\bminor\b/g, '').trim();
function minorList() { const D = minorData(); return D ? D.list.map(([name, page, sha, total, groups, rules]) => ({ id: minorId(name), name, url: D.base + page, total, groups, rules: rules || {} })) : []; }
const minorById = id => minorList().find(m => m.id === id);
// majors and certificates written from the Bulletin (data/psu-programs.js): same row shape as a minor, plus a kind
const progData = () => campus().programs && campus().programs();
function progList(kind) {
  const D = progData(); if (!D) return [];
  return (kind === 'major' ? D.majors : D.certificates || []).map(([name, page, sha, total, groups, rules]) => ({ id: (kind === 'major' ? 'maj:' : 'cert:') + minorId(name), name, url: D.base + page, total, groups, rules: rules || {}, kind }));
}
const progById = id => [...progList('major'), ...progList('certificate')].find(m => m.id === id);
// add a Bulletin certificate (optional, like a minor) or second major (required) — checked against the DARS already loaded
function addProgram(id, viaSetup) {
  const P = S.profile, d = progById(id); if (!d || d.rules.link) return null;
  if (d.kind === 'major') {
    const warn = ['From PSU’s 2026–27 Bulletin, checked against the classes on your DARS. A What-If DARS applies exceptions, substitutions and PSU’s limits on sharing classes between majors.', ...(d.rules.grade ? [`Minimum grade: ${d.rules.grade}.`] : []), ...(d.rules.res ? [`At least ${d.rules.res} credits must be taken at PSU.`] : []), ...(d.rules.also || [])];
    P.majors2 = (P.majors2 || []).filter(x => x.id !== id); P.majors2.push({ id, name: d.name, src: 'bulletin', sections: [], warn, viaSetup: !!viaSetup });
  }
  else { P.minors = (P.minors || []).filter(x => x.id !== id); P.minors.push({ id, name: d.name, src: 'bulletin', cert: true, sections: [], viaSetup: !!viaSetup }); M.minorLate = false; }
  rebuildMinors(P); return d;
}

/* PSU: a minor is "distinct from and outside of the student's degree major"; some pages add their own limits */
function minorEligible(m) {
  const P = S.profile, major = dmNorm(P.major), all = [P.major, P.option, P.programTitle].filter(Boolean).join(' / ');
  if (m.rules.only && !new RegExp(m.rules.only, 'i').test(all)) return { ok: false, why: `PSU offers it to ${m.rules.only} majors.` };
  if (m.rules.noOption && new RegExp(m.rules.noOption, 'i').test(P.option || '') && /business/i.test(P.major || '')) return { ok: false, why: `PSU doesn’t offer it to ${m.rules.noOption.toLowerCase()} students.` };
  if (m.rules.no && m.rules.no.split('|').some(x => major && (dmNorm(x) === major || major.startsWith(dmNorm(x) + ' ') || major.startsWith(dmNorm(x))))) return { ok: false, why: 'PSU says a minor must be outside your major.' };
  if (major && dmNorm(m.name) === major) return { ok: false, why: 'PSU says a minor must be outside your major.' };
  return { ok: true, why: P.major ? '' : 'Your major isn’t known, so check that this minor is open to you.' };
}

/* ---------- a Bulletin minor as a requirement block, with what the student has already taken ---------- */
const GRADES = ['F', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+'];
function minorRowOK(r, rules) {                                                              // true · false · 'ask' (pass/no pass, or a grade we can't compare)
  if (r.st === 'ip' || r.told) return true;
  const g = String(r.grade || '').replace(/^T(?=[A-FP])/, '');
  if (GRADES.includes(g)) return !rules.grade || GRADES.indexOf(g) >= GRADES.indexOf(rules.grade);
  return rules.pnp === 0 || rules.grade ? 'ask' : true;
}
function parseMinorSpec(spec) {
  const m = /^(all|pick|cr|adv)\s*(\d+)?:?\s*(.*)$/.exec(spec), [yes, no] = m[3].split(/\bnot\b/);
  return { type: m[1], n: +m[2] || 0, codes: parseList(yes || ''), not: parseList(no || '') };
}
const listHas = (codes, not, c) => codes.some(p => isWild(p) ? wildMatch(p, c) : p === c) && !not.some(p => isWild(p) ? wildMatch(p, c) : p === c);
// as: 'minor' (default), 'cert' (a certificate: optional work like a minor) or 'major2' (a second major: required work)
function bulletinSection(m, as = m.kind === 'certificate' ? 'cert' : m.kind === 'major' ? 'major2' : 'minor') {
  const P = S.profile, H = have(), out = P.out || new Set();
  const majorSecs = (P.baseSections || P.rawSections).filter(s => s.kind === 'major' || s.kind === 'option');
  const inMajor = new Set(majorSecs.flatMap(s => s.subs.flatMap(b => [...b.codes.filter(c => !isWild(c)), ...(b.taken || []).map(r => r.code).filter(Boolean)])));
  const rows = [...P.completed, ...P.inProgress, ...regKept(P)].filter(r => r.code && !out.has(r.code)).map(r => ({ ...r, code: course(r.code) ? r.code : r.code.replace(/[A-Y]$/, '') }));
  for (const c of P.claims || []) if (c.type === 'course') rows.push({ code: c.code, cr: c.courseCr, st: 'done', told: true });
  const left = [...new Map(rows.map(r => [r.code, r])).values()], used = new Set(), ask = [], overlap = [];
  const rank = { all: 0, pick: 1, cr: 2, adv: 3 };
  const G = m.groups.map(([label, spec], i) => ({ label, i, ...parseMinorSpec(spec) }));
  const subs = [];
  for (const g of [...G].sort((a, b) => rank[a.type] - rank[b.type] || a.codes.some(isWild) - b.codes.some(isWild) || a.i - b.i)) {
    const cand = left.filter(r => !used.has(r.code) && listHas(g.codes, g.not, r.code)), takes = []; let cr = 0;
    for (const r of cand) {
      if (g.type === 'pick' && takes.length >= g.n || g.type === 'cr' && cr >= g.n) break;
      const ok = minorRowOK(r, m.rules); if (ok !== true) { if (ok === 'ask') ask.push(r.code); continue; }
      if (inMajor.has(r.code)) { overlap.push(r.code); if (g.type !== 'all') continue; }         // a required class isn't taken twice; electives in both aren't counted without PSU saying so
      used.add(r.code); takes.push(r); cr += r.cr;
    }
    const got = new Set(takes.map(r => r.code));
    const needC = g.type === 'all' ? g.codes.filter(c => !got.has(c)).length : g.type === 'pick' ? Math.max(0, g.n - takes.length) : null, needCr = g.type === 'cr' ? Math.max(0, g.n - cr) : g.type === 'adv' ? g.n : null;
    const done = !(needC || needCr), codes = g.codes.filter(c => !got.has(c)); codes.alts = [];
    subs[g.i] = { n: String(g.i + 1), title: g.label, status: done ? 'Complete' : 'Unfulfilled', info: false, list: '', notFrom: '', needsCr: done ? null : needCr, needsCourses: done ? null : needC, needsSG: null, ip: false, taken: takes, codes, alts: [], not: [...g.not, ...used], done, saysCompleted: done, advisor: g.type === 'adv', synthetic: true };
  }
  const who = as === 'major2' ? { sid: 'x:b:' + m.id, name: `${m.name} Major`, kind: 'major', major2: m.name } : { sid: 'b:' + m.id, name: `${m.name} ${as === 'cert' ? 'Certificate' : 'Minor'}`, kind: 'minor', minorName: m.name };
  return { ...who, synthetic: true, status: subs.every(b => b.done) ? 'Complete' : 'Unfulfilled', desc: [], subs, ask: [...new Set(ask)], overlap: [...new Set(overlap)],
    earnedSG: subs.filter(b => b.done).length, needsSG: subs.filter(b => !b.done).length || null, earnedCr: null, ipCr: null, needsCr: null, needsCourses: null, taken: [] };
}
// minors' blocks sit after the major's, so required work always comes first
function rebuildMinors(P) {
  if (!P.baseSections) P.baseSections = P.rawSections;
  for (const m of P.minors || []) if (m.src === 'bulletin') m.sections = [bulletinSection(m.cert ? progById(m.id) : minorById(m.id))];
  for (const m of P.majors2 || []) if (m.src === 'bulletin') m.sections = [bulletinSection(progById(m.id))];   // a second major picked from the Bulletin, checked against this DARS
  P.rawSections = [...P.baseSections, ...(P.majors2 || []).flatMap(m => m.sections), ...(P.minors || []).flatMap(m => m.sections)];   // a second major is required work, so it comes before any minor
  applyDegree(P); S.plans = [];
}
function addMinor(m) { const P = S.profile; P.minors = (P.minors || []).filter(x => x.id !== m.id); P.minors.push(m); M.minorLate = false; rebuildMinors(P); }
// removing the program the setup answer added also clears that answer, so a later rebuild doesn't bring it back
function clearPlusIf(m) { if (m && (m.fromSetup || m.viaSetup) && typeof SETUP === 'object' && SETUP.a) SETUP.a.plus = 'none'; }
// every way to add a second program opens the setup answer “A minor, certificate or double major?”
const plusEditBtn = (label = 'Edit', cls = 'tlink') => `<button class="${cls}" data-plusedit aria-label="${label === 'Edit' ? 'Edit: A minor, certificate or double major?' : esc(label)}">${esc(label)}</button>`;
function openPlusAnswer() { const i = setupQuestions().findIndex(q => q.id === 'plus'); openSetup(SETUP.a ? 'edit' : 'first', i); }
function removeMinor(id) { const P = S.profile; clearPlusIf((P.minors || []).find(x => x.id === id)); P.minors = (P.minors || []).filter(x => x.id !== id); rebuildMinors(P); S.sel = 0; if (S.step === 3) buildPlans(); render(); }

/* ---------- is this report a minor's? ---------- */
const hasMajorBlock = P => P.sections.some(s => s.kind === 'major' || s.kind === 'option') || !!P.degreeBlock;
const looksLikeMinor = P => !!P.minorTitle || /^MIN/i.test(P.programCode || '') || P.sections.some(s => s.kind === 'minor');
const minorNameFrom = P => {
  const t = P.minorTitle || (P.sections.find(s => s.kind === 'minor') || {}).name || ''; if (!t) return '';
  return titleCase(t.replace(/^.*?:\s*(?=\S)/, m => /minor/i.test(m) ? '' : m).replace(/\b(undergraduate|minor|requirements?|program)\b/ig, ' ').replace(/\s+-\s+[A-Z]{2,5}:?\s*/g, ' ').replace(/^[\s:–-]*(in\b)?[\s:–-]*|[\s:–-]+$/ig, '').replace(/\s+/g, ' ').trim());
};
// the parts of a minor's report that belong to the minor (not PSU-wide blocks repeated on every audit)
function minorSections(P2, key, name) {
  const skip = new Set(['total', 'residence', 'gpa', 'leftover', 'degree', 'unst', 'writing', 'resr']);
  return P2.sections.filter(s => !skip.has(s.kind) && (s.subs.some(b => !b.info) || s.needsCr != null || s.needsCourses != null))
    .map((s, j) => ({ ...s, sid: `m:${key}.${j}`, kind: 'minor', minorName: name }));
}

/* ---------- second report: paste or upload the minor's DARS ---------- */
function minorDarsModal(text) {
  openModal(`<div class="mhead"><div>${chip('Second DARS', 'violet')}<h2>Add your minor’s DARS</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
    <p class="small" style="margin:0">PSU runs a minor’s audit separately from your major’s. In DARS, request a new audit for your <b>minor</b>, then paste it here or upload it. Your major’s results stay as they are.</p>
    <textarea id="mdText" spellcheck="false" aria-label="Minor DARS text" placeholder="Open the minor’s Audit Results, press Ctrl+A, Ctrl+C, and paste here." style="min-height:150px;width:100%;background:var(--surface-page);border:1px dashed var(--purple);border-radius:12px;padding:12px;color:var(--ink);font:12px/18px ui-monospace,Consolas,monospace">${esc(text || '')}</textarea>
    <label class="target"><span class="small">or upload it</span><input type="file" id="mdFile" accept=".pdf,.txt,.htm,.html" class="small"></label>
    <div id="mdName" class="hidden"><label class="small">Which minor is this? <input class="sinput" id="mdNameIn" maxlength="60" placeholder="For example, Psychology"></label></div>
    <div id="mdMsg" class="small" role="status" style="color:var(--warning)"></div>
    <p class="small" style="margin:0">Name, student ID and email lines are skipped. Nothing is uploaded or saved.</p>
    <div class="acts"><button class="btn primary" id="mdGo">Analyze my minor</button><button class="btn ghost" data-close>Cancel</button></div>`);
  const msg = t => { $('#mdMsg').innerHTML = t; };
  $('#mdFile').onclick = e => { e.target.value = ''; };
  $('#mdFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; msg(`Reading ${esc(f.name)}…`); try { $('#mdText').value = await readFile(f); msg(''); $('#mdGo').click(); } catch (x) { msg('That file couldn’t be read. Copy the report text and paste it instead.'); } };
  $('#mdGo').onclick = () => { const r = readMinorDars($('#mdText').value, ($('#mdNameIn') || {}).value); if (r.askName) $('#mdName').classList.remove('hidden'); if (r.error) { msg(r.error); return; } closeModal(); finishMinor(r); };
}
function readMinorDars(raw, typedName) {
  const P = S.profile; if (!String(raw || '').trim()) return { error: 'Paste your minor’s DARS, or choose a file.' };
  const P2 = parseDars(raw);
  if (!P2.rows.length && !P2.sections.length) return { error: 'That doesn’t look like a DARS report. Copy the whole Audit Results page for your minor.' };
  if (hasMajorBlock(P2) && !looksLikeMinor(P2)) return { error: 'This looks like a <b>major’s</b> DARS, not a minor’s. Run an audit for the minor and paste that one. To replace your major’s DARS, choose the CampusPath logo at the top.' };
  const name = minorNameFrom(P2) || titleCase(String(typedName || '').replace(/\bminor\b/i, '').trim());
  if (!name) return { askName: true, error: 'CampusPath couldn’t tell which minor this is, because the report doesn’t name one in a place it recognizes. Type the minor’s name, then analyze again.' };
  const key = minorId(name) || 'minor', sections = minorSections(P2, key, name);
  if (!sections.length) return { error: `CampusPath found the report but no requirements for a minor in it. The part that lists them may not have copied, or it’s in a layout we don’t know yet. Your advisor can go over it with you.` };
  const warn = [];
  if (!P2.reachedEnd) warn.push('The end of your minor’s report wasn’t found, so some of its requirements may be missing.');
  if (P.earned != null && P2.earned != null && P.earned !== P2.earned) warn.push(`Your two reports don’t match: your major’s shows ${P.earned} earned credits and your minor’s shows ${P2.earned}. Run both on the same day so the plan uses the same classes.`);
  const known = new Set([...P.completed, ...P.allIp].map(r => r.code)), extra = [...new Set([...P2.completed, ...P2.allIp].map(r => r.code).filter(c => c && !known.has(c)))];
  if (extra.length) warn.push(`Your minor’s report lists ${extra.slice(0, 4).join(', ')}${extra.length > 4 ? '…' : ''}, which your major’s doesn’t. One of them may be out of date.`);
  return { minor: { id: key, name, src: 'dars', sections, warn, catalog: P2.catalog, done: sections.every(s => s.status ? /^complete/i.test(s.status) : s.subs.every(b => b.done || b.info)) } };
}
function finishMinor({ minor }) {
  const P = S.profile, done = () => { S.sel = 0; if (S.step === 3) buildPlans(); render(); toast(minor.done ? `${minor.name} minor added. Your report shows it complete` : `${minor.name} minor added to your plan`); };
  addMinor(minor);
  const R = requirements(), gaps = [];
  for (const g of R.unknownGroups) if (g.sec.minorName === minor.name) gaps.push({ id: 'group:' + g.id, need: 'both', title: `How many “${g.label}” courses do you still need for your minor?`, why: `Your minor’s report lists this as unfinished and names ${g.courses.slice(0, 6).join(', ')}${g.courses.length > 6 ? '…' : ''}, but it doesn’t say how many you still need. We’re not sure why the count is missing.`, input: { type: 'number', min: 1, max: g.courses.length, placeholder: `1–${g.courses.length}` }, unsure: 'I’m not sure', unsureEffect: `“${g.label}” (minor) is left out of your plans.` });
  for (const e of R.allElectives) if (e.sec.minorName === minor.name && e.unknownAmt) gaps.push({ id: 'area:' + e.id, need: 'map', title: `How many credits do you still need for “${e.name}” in your minor?`, why: `Your minor’s report lists this as unfinished but doesn’t say how much is left. We’re not sure why.`, input: { type: 'number', min: 1, max: 60, placeholder: 'credits' }, unsure: 'I’m not sure', unsureEffect: `“${e.name}” (minor) isn’t placed in your map.` });
  if (gaps.length) openGaps(gaps, { done, back: () => { removeMinor(minor.id); minorDarsModal(); } }); else done();
}

/* ---------- what's left in a minor (or a second major) ---------- */
function minorLeft(minor, mine = x => x.sec.minorName === minor.name) {
  const R = requirements(), rows = [];
  for (const g of R.groups.filter(mine)) { const cr = g.courses.map(c => (course(c) || { cr: 4 }).cr).sort((a, b) => a - b); rows.push({ label: g.label, need: `${g.need} of ${g.courses.length} class${g.courses.length > 1 ? 'es' : ''}`, cr: g.need >= g.courses.length ? cr.reduce((a, b) => a + b, 0) : g.need * cr[Math.floor(cr.length / 2)], courses: g.courses }); }
  for (const e of R.allElectives.filter(mine)) { const n = electiveNeedCr(e); rows.push({ label: e.name, need: e.needsCr == null && e.needsCourses ? `${e.needsCourses} class${e.needsCourses > 1 ? 'es' : ''}` : n != null ? `${n} credits` : 'amount not listed', cr: n, elective: e }); }
  return { rows, cr: rows.reduce((s, r) => s + (r.cr || 0), 0), unknown: R.unknownGroups.filter(mine).length };
}
const minorTag = m => m.src === 'dars' ? (m.old ? chip('From your earlier DARS', 'warn') : chip('From your minor’s DARS', 'ok')) : chip('From PSU’s Bulletin, checked against your DARS', 'teal');
function minorNotes(m) {
  const def = m.src === 'bulletin' && (m.cert ? progById(m.id) : minorById(m.id)), sec = m.sections[0] || {}, out = [...(m.warn || [])];
  if (m.old) out.push('You’ve updated your major’s DARS since adding this. Add your minor’s new DARS too.');
  if (def) {
    const el = minorEligible(def); if (!el.ok || el.why) out.push(el.why);
    if ((sec.overlap || []).length) out.push(`${sec.overlap.slice(0, 5).join(', ')} also count${sec.overlap.length > 1 ? '' : 's'} in your major. PSU’s rules on counting a class twice vary, so ask an advisor. CampusPath doesn’t schedule ${sec.overlap.length > 1 ? 'them' : 'it'} again.`);
    if ((sec.ask || []).length) out.push(`${sec.ask.slice(0, 5).join(', ')} may not count because of how ${sec.ask.length > 1 ? 'they were' : 'it was'} graded (PSU asks for ${def.rules.grade ? def.rules.grade + ' or better' : 'letter grades'}${def.rules.pnp === 0 ? ', not pass/no pass' : ''}).`);
    if (def.rules.grade) out.push(`Minimum grade: ${def.rules.grade}.`);
    if (def.rules.res) out.push(`At least ${def.rules.res} credits must be taken at PSU.`);
    out.push(...(def.rules.also || []));
    if (S.profile.catalog && !/2026/.test(S.profile.catalog)) out.push(`Your catalog year is ${S.profile.catalog}; this is from the 2026–27 Bulletin.`);
  }
  return out;
}

/* ---------- Review screen card ---------- */
function minorReviewCard() {
  const P = S.profile, list = P.minors || [];
  const inDars = P.baseSections ? P.baseSections.some(s => s.kind === 'minor') : P.rawSections.some(s => s.kind === 'minor');
  return `<div class="card" style="display:flex;flex-direction:column;gap:12px"><div class="ohead"><div><h2 class="h2">Minor</h2>${inDars ? '<div class="small">Your DARS already includes a minor, so its classes are in your plan.</div>' : list.length ? '' : '<div class="small">None added.</div>'}</div>${plusEditBtn()}</div>
   ${list.map(m => { const L = minorLeft(m); return `<div class="srow" style="flex-wrap:wrap"><span><b>${esc(m.name)}</b><br><span class="small">${m.done || !L.rows.length ? 'Nothing left to take' : `About ${L.cr} credits left`}</span></span><span class="chips">${minorTag(m)}${m.src === 'bulletin' || m.old ? plusEditBtn('Add its DARS', 'chip violet') : ''}<button class="chip slate" data-mrm="${esc(m.id)}">✕ Remove</button></span></div>${minorNotes(m).length ? `<ul class="gnotes small">${minorNotes(m).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`; }).join('')}
   <div class="acts"><button class="tlink" data-mcompare>Explore PSU minors</button></div></div>`;
}
function bindMinors() {
  document.querySelectorAll('[data-plusedit]').forEach(b => b.onclick = openPlusAnswer);
  document.querySelectorAll('[data-mcompare]').forEach(b => b.onclick = () => compareMinors());
  document.querySelectorAll('[data-mrm]').forEach(b => b.onclick = () => removeMinor(b.dataset.mrm));
  document.querySelectorAll('[data-mcr2]').forEach(b => b.onclick = () => { M.perTerm = +b.dataset.mcr2; S.fourOk = false; if (S.step === 3) buildPlans(); render(); toast(`Planning ${b.dataset.mcr2} credits a term on your map`); });
  document.querySelectorAll('[data-mlate]').forEach(b => b.onclick = () => { M.minorLate = !M.minorLate; render(); });
  document.querySelectorAll('[data-msum]').forEach(b => b.onclick = () => { M.summer = true; render(); });
}

/* ---------- Plan screen: an elective group per minor ---------- */
function minorPlanCards(left) {
  const P = S.profile, H = have(), plan = S.plans[S.sel] ? S.plans[S.sel].list.map(x => x.code) : [];
  return (P.minors || []).map(m => {
    const L = minorLeft(m);
    const row = r => {
      const opts = (r.courses ? r.courses.map(course).filter(c => c && !H.cover.has(c.code) && offering(c.code).st !== 'not' && formatFit(c.code) !== 'no' && preStatus(c, plan).ok && standingOK(c.code)) : electiveOptions(r.elective, left > 0 ? left : 4)).filter(c => !plan.includes(c.code)).slice(0, 5);
      const inPlan = plan.filter(c => r.courses ? r.courses.includes(c) : listHas(r.elective.codes, r.elective.not || [], c));
      return `<div class="elec"><div class="top2"><span class="nm">${esc(r.label)}</span>${chip(r.need, 'slate')}</div>
        ${inPlan.length ? `<div class="chips">${inPlan.map(c => chip(`${c} in this option`, 'ok')).join('')}</div>` : ''}
        ${opts.length ? `<ul>${opts.map(c => `<li><button class="link" style="font-size:12px;text-align:left" data-course="${c.code}">${esc(c.code)} — ${esc(c.t)}</button><span style="white-space:nowrap"><b>${c.cr} cr.</b> <button class="link" style="font-size:12px" data-pin="${c.code}">Add</button></span></li>`).join('')}</ul>` : `<div class="small">${r.elective && !r.elective.codes.length ? 'Choose these with the minor’s advisor.' : `Nothing left here can be taken in ${termName(P.nextTerm)}${S.modes.length < 3 ? ' in your chosen formats' : ''}.`}</div>`}</div>`;
    };
    return `<div class="card electives" style="display:flex;flex-direction:column;gap:12px"><div><h2 class="h2">${esc(m.name)} minor</h2><div class="chips" style="margin-top:6px">${minorTag(m)}${L.cr ? chip(`about ${L.cr} credits left`, 'violet') : chip('Nothing left to take', 'ok')}</div></div>
      ${L.rows.map(row).join('')}${minorNotes(m).length ? `<ul class="gnotes small">${minorNotes(m).slice(0, 6).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <p class="small" style="margin:0">Required classes come first. A class you add here goes into every option.${m.src === 'bulletin' ? ' Add your minor’s DARS to replace this preview with your own requirements.' : ''}</p></div>`;
  }).join('');
}

/* ---------- does it fit? ---------- */
function minorFit() {
  const m = MAP, left = m.minorLeft || []; if (!left.length) return null;
  let n = null; for (let x = m.perTerm + 1; x <= 21 && n == null; x++) { const r = pickMap(m.ctx, { perTerm: x }); if (!r.minorLeft.length && !r.unplaced.length) n = x; }
  const was = M.minorLate; M.minorLate = true; const r = pickMap(m.ctx); M.minorLate = was;
  let summer = false; if (!M.summer) { M.summer = true; const c = mapCtx(), q = pickMap(c); M.summer = false; summer = !q.minorLeft.length && !q.unplaced.length; }
  return { left, cr: left.reduce((s, i) => s + i.cr, 0), n, summer, later: r.minorLeft.length ? null : m.terms[r.gradIdx] };
}
function minorMapNote() {
  const P = S.profile, m = MAP; if (!(P.minors || []).length) return '';
  const names = P.minors.map(x => x.name).join(' and '), f = minorFit(), end = tKey(m.terms[Math.min(m.terms.length - 1, Math.max(m.targetIdx, m.baseGrad))]);
  const all = m.items.filter(i => i.minor), over = m.overlap.length ? ` ${m.overlap.slice(0, 4).join(', ')} ${m.overlap.length > 1 ? 'are' : 'is'} in both your major and minor, so ${m.overlap.length > 1 ? 'they’re' : 'it’s'} planned once; ask an advisor whether ${m.overlap.length > 1 ? 'they count' : 'it counts'} for both.` : '';
  if (!all.length && !f) return `<div class="note"><span>${ic('bookmark')}</span><span><b>${esc(names)} minor:</b> nothing left to place in your map.${over}</span></div>`;
  if (!f) return `<div class="note" style="flex-wrap:wrap"><span>${ic('bookmark')}</span><span style="flex:1;min-width:220px"><b>Your ${esc(names)} minor fits</b> in this map (${all.reduce((s, i) => s + i.cr, 0)} credits).${M.minorLate ? ' It’s allowed to extend your graduation.' : ''}${over}</span>${M.minorLate ? '<button class="btn soft" data-mlate>Don’t delay graduation for it</button>' : ''}</div>`;
  return `<div class="note" style="background:var(--warning-bg);flex-wrap:wrap"><span>${ic('bookmark')}</span><span style="flex:1;min-width:220px"><b>With the credits you’re taking, you can’t fit all the classes for your ${esc(names)} minor by ${end}.</b> ${f.left.length} class${f.left.length > 1 ? 'es' : ''} (${f.cr} credits) ${f.left.length > 1 ? 'are' : 'is'} left over: ${f.left.slice(0, 5).map(i => esc(itemTitle(i))).join(', ')}${f.left.length > 5 ? '…' : ''}. Your required classes aren’t affected.${f.n ? ` About ${f.n} credits a term would fit them all.` : ''}${over}</span>
    <span class="chips">${f.n ? `<button class="btn soft" data-mcr2="${f.n}">Take ${f.n} credits a term</button>` : ''}${f.summer ? '<button class="btn soft" data-msum>Include summers</button>' : ''}${f.later && tkey(f.later) > tkey(m.terms[m.gradIdx]) ? `<button class="btn ghost" data-mlate>Graduate ${tKey(f.later)} instead</button>` : ''}</span></div>`;
}

/* ---------- explore PSU minors ---------- */
function compareMinors(q) {
  const D = minorData(); if (!D) return;
  const P = S.profile, taken = new Set((P.minors || []).map(m => m.id));
  const rows = minorList().map(m => {
    const el = minorEligible(m); if (m.rules.link) return { m, el, link: true };
    const sec = bulletinSection(m); let left = 0, got = 0;
    sec.subs.forEach(b => { got += b.taken.reduce((s, r) => s + r.cr, 0); const med = medianCr(b.codes.filter(c => !isWild(c))); left += b.needsCr || (b.needsCourses ? (b.codes.filter(c => !isWild(c)).length === b.needsCourses ? b.codes.reduce((s, c) => s + ((course(c) || { cr: 4 }).cr), 0) : b.needsCourses * med) : 0); });
    return { m, el, left, got };
  });
  const open = P.nextTerm && (P.earned != null || P.year != null) ? (() => { const mm = P.minors; P.minors = []; rebuildMinors(P); const o = buildMap().openCr; P.minors = mm; rebuildMinors(P); return o; })() : null;
  const draw = text => {
    const words = (text || '').toLowerCase().split(/\s+/).filter(Boolean);
    const list = rows.filter(r => words.every(w => r.m.name.toLowerCase().includes(w))).filter(r => words.length || (r.el.ok && !r.link)).sort((a, b) => (b.el.ok - a.el.ok) || (!!a.link - !!b.link) || (a.left - b.left) || ((b.got || 0) - (a.got || 0))).slice(0, words.length ? 12 : 8);
    return list.map(r => `<div class="sres"><div class="info"><b>${esc(r.m.name)}</b><div class="chips">${chip(`${r.m.total} credits`, 'slate')}${!r.el.ok ? chip(r.el.why, 'bad') : r.link ? chip('See PSU’s page', 'warn') : chip(`about ${r.left} left`, r.got ? 'ok' : 'teal') + (r.got ? chip(`${r.got} already taken`, 'ok') : '') + (open != null ? chip(r.left <= open ? 'Fits your open credits' : 'More than your open credits', r.left <= open ? 'ok' : 'warn') : '')}</div>${r.link ? `<span class="small">${esc(r.m.rules.link)} Add its DARS to plan it.</span>` : ''}</div>
      <span class="chips"><a class="btn ghost" href="${esc(r.m.url)}" target="_blank" rel="noopener">PSU page ↗</a>${r.el.ok && !r.link ? (taken.has(r.m.id) ? chip('In your plan', 'ok') : `<button class="btn soft" data-mprev="${esc(r.m.id)}">Preview</button>`) : ''}</span></div>`).join('') || '<p class="small">No minors match.</p>';
  };
  openModal(`<div class="mhead"><div>${chip('PSU minors', 'violet')}<h2>Explore minors</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   <p class="small" style="margin:0">Closest first, from classes you’ve taken, are in, or are registered for. These come from PSU’s 2026–27 Bulletin (read ${D.checked}), not your DARS, so treat them as a preview.${open != null ? ` Your map has about ${open} open credits.` : ''} Run the minor’s DARS to see what PSU counts.</p>
   <input id="mmq" class="sinput" type="search" placeholder="Search all ${rows.length} minors" aria-label="Search minors" value="${esc(q || '')}"><div id="mmres" class="sresults">${draw(q)}</div>`);
  const bindRes = () => document.querySelectorAll('[data-mprev]').forEach(b => b.onclick = () => { previewMinor(b.dataset.mprev); });
  bindRes(); $('#mmq').oninput = e => { $('#mmres').innerHTML = draw(e.target.value); bindRes(); };
}
function previewMinor(id) { const d = minorById(id); addMinor({ id, name: d.name, src: 'bulletin', sections: [] }); closeModal(); S.sel = 0; if (S.step === 3) buildPlans(); render(); toast(`Previewing the ${d.name} minor`); }


/* =====================================================================
   SECOND MAJOR (double major)
   PSU runs each major's DARS on its own, so a second major is added the
   same way as a minor: as a second report. Unlike a minor, its classes are
   required work, so they're planned before any minor and can move graduation.
   ===================================================================== */
const sameProgram = (a, b) => !!a && !!b && dmNorm(a) === dmNorm(b);
function major2DarsModal(text) {
  openModal(`<div class="mhead"><div>${chip('Second DARS', 'violet')}<h2>Add your second major’s DARS</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
    <p class="small" style="margin:0">In DARS, request an audit for your <b>second major</b> (use “What-If” if you haven’t declared it yet), then paste it here or upload it. Your first major’s results stay as they are.</p>
    <textarea id="m2Text" spellcheck="false" aria-label="Second major DARS text" placeholder="Open the second major’s Audit Results, press Ctrl+A, Ctrl+C, and paste here." style="min-height:150px;width:100%;background:var(--surface-page);border:1px dashed var(--primary);border-radius:12px;padding:12px;color:var(--ink);font:12px/18px ui-monospace,Consolas,monospace">${esc(text || '')}</textarea>
    <label class="target"><span class="small">or upload it</span><input type="file" id="m2File" accept=".pdf,.txt,.htm,.html" class="small"></label>
    <div id="m2Msg" class="small" role="status" style="color:var(--warning)"></div>
    <p class="small" style="margin:0">Name, student ID and email lines are skipped. Nothing is uploaded or saved.</p>
    <div class="acts"><button class="btn primary" id="m2Go">Analyze my second major</button><button class="btn ghost" data-close>Cancel</button></div>`);
  const msg = t => { $('#m2Msg').innerHTML = t; };
  $('#m2File').onclick = e => { e.target.value = ''; };
  $('#m2File').onchange = async e => { const f = e.target.files[0]; if (!f) return; msg(`Reading ${esc(f.name)}…`); try { $('#m2Text').value = await readFile(f); msg(''); $('#m2Go').click(); } catch (x) { msg('That file couldn’t be read. Copy the report text and paste it instead.'); } };
  $('#m2Go').onclick = () => { const r = readMajor2Dars($('#m2Text').value); if (r.error) { msg(r.error); return; } closeModal(); finishMajor2(r.major); };
}
function readMajor2Dars(raw) {
  const P = S.profile; if (!String(raw || '').trim()) return { error: 'Paste your second major’s DARS, or choose a file.' };
  const P2 = parseDars(raw);
  if (!P2.rows.length && !P2.sections.length) return { error: 'That doesn’t look like a DARS report. Copy the whole Audit Results page for your second major.' };
  const secs = P2.sections.filter(s => s.kind === 'major' || s.kind === 'option');
  if (!secs.length) return { error: looksLikeMinor(P2) ? 'This looks like a <b>minor’s</b> DARS. Choose “Adding a minor” instead.' : 'CampusPath found the report but no major requirements in it. The part that lists them may not have copied.' };
  const name = P2.major || P2.programTitle;
  if (!name) return { error: 'CampusPath couldn’t tell which major this is.' };
  if (sameProgram(name, P.major) && (P2.option || '') === (P.option || '')) return { error: `This is the same major you already loaded (${esc(P.major)}). Run an audit for your <b>second</b> major and paste that one.` };
  const key = dmNorm(name).replace(/\s+/g, '-') || 'major2';
  const warn = [];
  if (!P2.reachedEnd) warn.push('The end of your second major’s report wasn’t found, so some of its requirements may be missing.');
  if (P.earned != null && P2.earned != null && P.earned !== P2.earned) warn.push(`Your two reports don’t match: one shows ${P.earned} earned credits and the other ${P2.earned}. Run both on the same day so the plan uses the same classes.`);
  if (P2.degree && P.degree && P2.degree !== P.degree) warn.push(`This major leads to a ${P2.degree} and your first leads to a ${P.degree}. PSU awards one bachelor’s degree, so ask an advisor which degree requirements apply.`);
  const sections = secs.map((s, j) => ({ ...s, sid: `x:${key}.${j}`, major2: name, option2: s.kind === 'option' ? (P2.option || null) : null }));
  return { major: { id: key, name, option: P2.option || null, degree: P2.degree || null, src: 'dars', sections, warn, done: sections.every(s => s.status ? /^complete/i.test(s.status) : s.subs.every(b => b.done || b.info)) } };
}
function finishMajor2(mj) {
  const P = S.profile; P.majors2 = (P.majors2 || []).filter(x => x.id !== mj.id); P.majors2.push(mj); rebuildMinors(P);
  const done = () => { S.sel = 0; if (S.step === 3) buildPlans(); render(); toast(mj.done ? `${mj.name} added. Your report shows it complete` : `${mj.name} added as your second major`); };
  const R = requirements(), gaps = [];
  for (const g of R.unknownGroups) if (g.sec.major2 === mj.name) gaps.push({ id: 'group:' + g.id, need: 'both', title: `How many “${g.label}” courses do you still need for ${mj.name}?`, why: `Your second major’s report lists this as unfinished and names ${g.courses.slice(0, 6).join(', ')}${g.courses.length > 6 ? '…' : ''}, but it doesn’t say how many you still need.`, input: { type: 'number', min: 1, max: g.courses.length, placeholder: `1–${g.courses.length}` }, unsure: 'I’m not sure', unsureEffect: `“${g.label}” (${mj.name}) is left out of your plans.` });
  for (const e of R.allElectives) if (e.sec.major2 === mj.name && e.unknownAmt) gaps.push({ id: 'area:' + e.id, need: 'map', title: `How many credits do you still need for “${e.name}” in ${mj.name}?`, why: 'Your second major’s report lists this as unfinished but doesn’t say how much is left.', input: { type: 'number', min: 1, max: 60, placeholder: 'credits' }, unsure: 'I’m not sure', unsureEffect: `“${e.name}” (${mj.name}) isn’t placed in your map.` });
  if (gaps.length) openGaps(gaps, { done, back: () => { removeMajor2(mj.id); major2DarsModal(); } }); else done();
}
function removeMajor2(id) { const P = S.profile; clearPlusIf((P.majors2 || []).find(x => x.id === id)); P.majors2 = (P.majors2 || []).filter(x => x.id !== id); rebuildMinors(P); S.sel = 0; if (S.step === 3) buildPlans(); render(); }
function major2Overlap(mj) {
  const first = new Set((S.profile.baseSections || []).filter(s => s.kind === 'major' || s.kind === 'option').flatMap(s => s.subs.flatMap(b => b.codes.filter(c => !isWild(c)))));
  return [...new Set(mj.sections.flatMap(s => s.subs.flatMap(b => b.codes.filter(c => !isWild(c) && first.has(c)))))];
}
function major2ReviewCard() {
  const P = S.profile, list = P.majors2 || [];
  const both = (P.baseSections || P.rawSections).filter(s => s.kind === 'major').length > 1;
  return `<div class="card" style="display:flex;flex-direction:column;gap:12px"><div class="ohead"><div><h2 class="h2">Second major</h2>${both ? '<div class="small">Your DARS already lists more than one major, so both are in your plan.</div>' : list.length ? '' : '<div class="small">None added.</div>'}</div>${plusEditBtn()}</div>
   ${list.map(m => { const L = minorLeft(m, x => x.sec.major2 === m.name), ov = major2Overlap(m), notes = [...(m.warn || [])];
      if (m.old) notes.push('You’ve updated your first major’s DARS since adding this. Add your second major’s new DARS too.');
      if (ov.length) notes.push(`${ov.slice(0, 5).join(', ')}${ov.length > 5 ? '…' : ''} ${ov.length > 1 ? 'count' : 'counts'} in both majors, so ${ov.length > 1 ? 'they’re' : 'it’s'} planned once. Ask an advisor how many classes PSU lets you share between the two.`);
      notes.push('A double major often means more than 180 credits or extra terms. Check the map to see when you’d graduate.');
      return `<div class="srow" style="flex-wrap:wrap"><span><b>${esc(m.name)}</b>${m.option ? `<span class="small"> → ${esc(m.option)} option</span>` : ''}<br><span class="small">${m.done || !L.rows.length ? 'Nothing left to take' : `About ${L.cr} credits left${ov.length ? ', counting classes shared with your first major' : ''}`}</span></span><span class="chips">${m.old ? chip('From your earlier DARS', 'warn') : m.src === 'bulletin' ? chip('From PSU’s Bulletin, checked against your DARS', 'teal') : chip('From its DARS', 'ok')}${m.old ? plusEditBtn('Add its new DARS', 'chip violet') : ''}<button class="chip slate" data-m2rm="${esc(m.id)}">✕ Remove</button></span></div><ul class="gnotes small">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`; }).join('')}
</div>`;
}
function bindMajors2() {
  document.querySelectorAll('[data-plusedit]').forEach(b => b.onclick = openPlusAnswer);
  document.querySelectorAll('[data-m2rm]').forEach(b => b.onclick = () => removeMajor2(b.dataset.m2rm));
}
