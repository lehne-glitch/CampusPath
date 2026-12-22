/* =====================================================================
   GAP QUESTIONS — when the DARS doesn't say something CampusPath needs
   Rule: never guess. If the report doesn't state it, ask the student.
   Every question says why it's being asked (or says we don't know why) and
   which feature needs it. "I'm not sure" leaves that piece out, with a note.
   Answers live only in memory for this page; nothing is saved.
   ===================================================================== */
'use strict';
const UNSURE = '__unsure';
const NEED_LABEL = { next: 'Needed for your next-term plan', map: 'Needed for your graduation map', both: 'Needed for your next-term plan and graduation map' };

function findGaps(P) {
  const gaps = [], C = campus();
  const back = [['back', 'Go back and upload the full report'], ['continue', 'Continue with what was read']];

  // 1. Is the report complete? (a partial copy is the most common student-side problem)
  if (P.pageTotal && P.pagesSeen) {
    const missing = Array.from({ length: P.pageTotal }, (_, i) => i + 1).filter(n => !P.pagesSeen.includes(n));
    if (missing.length) gaps.push({ id: 'pages', need: 'both', title: 'Part of your report seems to be missing',
      why: `Your PDF numbers its pages out of ${P.pageTotal}, but CampusPath only found page${P.pagesSeen.length > 1 ? 's' : ''} ${P.pagesSeen.sort((a, b) => a - b).join(', ')}. Page${missing.length > 1 ? 's' : ''} ${missing.join(', ')} may hold requirements we'd otherwise miss.`,
      input: { type: 'choice', options: back }, unsure: false, warn: `Pages ${missing.join(', ')} of your report were missing.` });
  } else if (!P.reachedEnd) {
    gaps.push({ id: 'end', need: 'both', title: 'Your report may be cut off',
      why: 'Every DARS report ends with a notice that begins “This report is intended as an advising tool…”. CampusPath didn’t find it, so the copy may have stopped early. We can’t tell which requirements, if any, are missing.',
      input: { type: 'choice', options: back }, unsure: false, warn: 'The end of your report wasn’t found, so some requirements may be missing.' });
  }
  if (P.earned != null && P.rowCredits < P.earned - 4) gaps.push({ id: 'credits', need: 'both', title: 'Some of your classes may not have been read',
    why: `Your report says you’ve earned ${P.earned} credits, but the classes CampusPath found add up to ${P.rowCredits}. Classes in a section that didn’t copy, or in a layout we don’t recognize, could be missing. We don’t know which ones.`,
    input: { type: 'choice', options: back }, unsure: false, warn: `Classes adding up to ${P.earned - P.rowCredits} credits weren’t found in your report.` });
  if (!P.sections.some(s => ['major', 'option'].includes(s.kind))) gaps.push({ id: 'major', need: 'both', title: 'No major requirements were found',
    why: 'CampusPath looks for a block such as “Business Administration Major Requirements” to know which classes your major still needs. It wasn’t in what was read, either because you haven’t declared a major or because that part of the report didn’t copy.',
    input: { type: 'choice', options: [['back', 'Go back and upload the full report'], ['undeclared', 'I haven’t declared a major yet']] }, unsure: 'I’m not sure', warn: 'No major requirements were found, so plans include only general requirements.' });

  // 2. Facts the report should state
  if (!P.campus) gaps.push({ id: 'school', need: 'both', title: 'Which school is this audit from?',
    why: 'Your report doesn’t mention Portland State or another school CampusPath supports, so we can’t tell which course catalog to use.',
    input: { type: 'choice', options: [['psu', 'Portland State University'], ['other', 'Another school']] }, unsure: false });
  if (!P.nextTerm) gaps.push({ id: 'term', need: 'both', title: 'Which term are you planning for?',
    why: 'None of the classes in your report have a term label (like “Fa26”), so CampusPath can’t tell which term comes next.',
    input: { type: 'term' }, unsure: 'I’m not sure', unsureEffect: 'Next-term planning and the graduation map are unavailable until you set your next term.' });
  // classes marked "RE" in a term that PSU's published calendar doesn't cover: in progress, or only registered for?
  if (P.stateUnknown && !P.stateAnswered) gaps.push({ id: 'current', need: 'both', title: 'Which term are you taking classes in right now?',
    why: `Your report marks classes in ${P.ipTerms.map(termName).join(' and ')} as current registration (“RE”). DARS uses the same mark for classes in progress and classes you’ve only registered for, and CampusPath’s copy of PSU’s calendar doesn’t cover ${P.ipTerms.length > 1 ? 'one of those terms' : 'that term'}, so we can’t tell which have started.`,
    input: { type: 'choice', options: [...P.ipTerms.map((t, i) => [String(i), `${termName(t)} classes have started${i < P.ipTerms.length - 1 ? '; later ones haven’t' : ''}`]), ['none', 'None of them have started yet']] }, unsure: 'I’m not sure', unsureEffect: 'All current-registration classes are treated as in progress.' });
  const plan = planGap(P); if (plan) gaps.push(plan);
  if (P.earned == null) gaps.push({ id: 'earned', need: 'both', title: 'How many credits have you earned?',
    why: `Your report didn’t include the “Total Credit Hour/GPA Requirement” block that lists earned credits. The classes CampusPath found add up to ${P.rowCredits} credits, but that total can leave out transfer, test or vocational credit, so we won’t use it. Earned credits set your class standing, which some courses require.`,
    input: { type: 'number', min: 0, max: 400, placeholder: 'e.g. 52' }, unsure: 'I’m not sure', unsureEffect: 'Class standing is unknown: courses with standing rules are flagged “check yours,” and the graduation map is unavailable.' });
  if (!P.catalog) gaps.push({ id: 'catalog', need: 'both', title: 'What is your catalog year?',
    why: 'Your report didn’t show a “Catalog Year,” which sets which version of the requirements applies to you. CampusPath’s course data is from the 2026–27 Bulletin.',
    input: { type: 'choice', options: ['Fall 2026', 'Fall 2025', 'Fall 2024', 'Fall 2023', 'Fall 2022'].map(y => [y, y]) }, unsure: 'I’m not sure', unsureEffect: 'Catalog year is shown as unknown. Plans use the 2026–27 Bulletin.' });

  // 3. Degree type (B.A. requires a second language; B.S. doesn't)
  if (!P.degree) gaps.push({ id: 'degree', need: 'both', title: 'Are you working toward a B.A. or a B.S.?',
    why: 'Your report doesn’t name a degree type: there’s no “Bachelor of Arts/Science” line, no program code like “BS-…”, and no degree requirements block. A B.A. requires a second language; a B.S. doesn’t.',
    input: { type: 'choice', options: [['B.A.', 'Bachelor of Arts (B.A.)'], ['B.S.', 'Bachelor of Science (B.S.)']] }, unsure: 'I’m not sure', unsureEffect: 'Degree requirements (including any second language) are left out of your plans.' });
  else if (P.degreeConflict && !P.degreeChoice) {
    const src = P.degreeHeader ? `the top of your report says ${P.degreeHeader}` : `your program code (${P.programCode}) says ${P.degree}`;
    gaps.push({ id: 'conflict', need: 'both', title: 'Which degree are you working toward?',
      why: `${src[0].toUpperCase() + src.slice(1)}, but the degree requirements your report checks are for a ${P.degreeBlock}. These two don’t match, so we don’t know which is right. Your advisor or the Office of Degree Requirements can confirm which degree you’re declared for.`,
      input: { type: 'choice', options: [[P.degree, `${P.degree} — CampusPath estimates its requirements from PSU’s rules`], [P.degreeBlock, `${P.degreeBlock} — use the requirements in my report`]] },
      unsure: 'I’m not sure', unsureEffect: `Plans use the ${P.degreeBlock} requirements your report actually checks. Ask your advisor which degree you’re declared for.` });
  }

  // 4. Requirements the report lists as unfinished without saying how much is left
  S.profile = P;
  const R = requirements();
  for (const g of R.unknownGroups) if (!g.sec.minorName) gaps.push({ id: 'group:' + g.id, need: 'both', title: `How many “${g.label}” courses do you still need?`,
    why: `Your report lists this requirement as unfinished and names ${g.courses.length} course${g.courses.length > 1 ? 's' : ''} (${g.courses.slice(0, 6).join(', ')}${g.courses.length > 6 ? '…' : ''}), but it doesn’t say how many you still need. We’re not sure why the count is missing; it may be in a part of the report that didn’t copy.`,
    input: { type: 'number', min: 1, max: g.courses.length, placeholder: `1–${g.courses.length}` }, unsure: 'I’m not sure', unsureEffect: `“${g.label}” is left out of your plans.` });
  for (const e of R.electives) {
    if (!e.unknownAmt || e.sec.minorName || e.name === 'Second language' || (C.unst || []).some(st => st.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')))) continue;
    gaps.push({ id: 'area:' + e.id, need: 'map', title: `How many credits do you still need for “${e.name}”?`,
      why: e.sub.inferred ? `Your report says this block needs more parts finished, and this is the part with nothing applied to it yet, but the report doesn’t list how many credits it needs.` : `Your report lists “${e.name}” as unfinished but doesn’t say how many credits or courses are left. We’re not sure why.`,
      input: { type: 'number', min: 1, max: 60, placeholder: 'credits' }, unsure: 'I’m not sure', unsureEffect: `“${e.name}” isn’t placed in your graduation map; next-term suggestions still list matching courses.` });
  }
  // University Studies / Honors stages that are unfinished but don't say how many courses are left
  const honors = P.sections.some(s => /UNIVERSITY HONORS/i.test(s.name));
  const unmet = s => s.status ? !/complete/i.test(s.status) : !!(s.needsSG || s.needsCr || s.needsCourses || s.subs.some(b => !b.done && !b.ip));
  const askCount = (key, title, why, max) => gaps.push({ id: 'unst:' + key, need: 'map', title, why, input: { type: 'number', min: 1, max, placeholder: `1–${max}` }, unsure: 'I’m not sure', unsureEffect: 'That sequence isn’t placed past next term in your graduation map.' });
  if (!honors) {
    const sinq = P.sections.find(s => /SOPHOMORE INQUIRY/i.test(s.name));
    if (sinq && unmet(sinq) && sinq.needsSG == null && !sinq.subs.some(b => b.needsCourses != null)) askCount('sinq', 'How many Sophomore Inquiry courses do you still need?', 'Your report lists Sophomore Inquiry as unfinished but doesn’t say how many courses are left. Transfer placement can change the number (most students take 3).', 3);
    const clu = P.sections.find(s => /UPPER[ -]DIVISION CLUSTER/i.test(s.name));
    if (clu && unmet(clu) && clu.needsCr == null && clu.needsSG == null) askCount('cluster', 'How many Upper-Division Cluster courses do you still need?', 'Your report lists the cluster as unfinished but doesn’t say how many credits are left (a full cluster is 12 credits).', 3);
  } else {
    const meth = P.sections.find(s => /HONORS.*METHODS/i.test(s.name));
    if (meth && unmet(meth) && !meth.subs.some(b => b.needsCourses != null) && meth.needsSG == null) askCount('methods', 'How many Honors methods courses do you still need?', 'Your Honors report lists Methods as unfinished but doesn’t say how many courses are left.', 3);
    const jr = P.sections.find(s => /HONORS JUNIOR/i.test(s.name));
    if (jr && unmet(jr) && !jr.subs.some(b => b.needsCr != null)) askCount('junior', 'How many Honors junior courses do you still need?', 'Your Honors report lists the junior requirement as unfinished but doesn’t say how many credits are left.', 3);
  }
  return gaps;
}

// registered for a term that hasn't started: plan that term, or the one after it? (asked each time)
function planGap(P) {
  if ((P.planChoices || []).length < 2 || P.planAnswered) return null;
  const reg = P.regTerms.map(termName), ip = P.ipTerms.filter(t => !reg.includes(termName(t))).map(termName);
  return { id: 'plan', need: 'both', title: 'Which term do you want to plan?', quick: true,
    why: `You’re ${ip.length ? `taking classes in ${ip.join(' and ')} and ` : ''}already registered for ${reg.join(' and ')}, which ${reg.length > 1 ? 'haven’t' : 'hasn’t'} started yet. Both are useful to plan, and only you know which one you came for. You can switch later on the Plan screen.`,
    input: { type: 'choice', options: P.planChoices.flatMap(t => { const list = P.allIp.filter(r => termName(r.term) === termName(t)), n = termName(t);
      if (!list.length) return [[n, `${n} — the term after`]];
      return [[n, `${n} — keep my ${list.length} registered class${list.length > 1 ? 'es' : ''} (${list.map(r => r.code || r.subj).slice(0, 5).join(', ')}) and fill the rest`],
        [FRESH + n, `${n} — start fresh: leave out my registered classes and build a new schedule (you’d drop any you change in myPSU)`]]; }) }, unsure: false };
}
function openGaps(gaps, opts = {}) {
  const P = S.profile, ans = {};
  const card = (g, i) => {
    let input = '';
    if (g.input.type === 'choice') input = g.input.options.map(([v, l]) => `<label class="check"><input type="radio" name="g${i}" value="${esc(v)}"><span>${esc(l)}</span></label>`).join('');
    if (g.input.type === 'number') input = `<label class="check"><input type="radio" name="g${i}" value="__num"><span><input class="sinput gnum" data-for="${i}" type="number" min="${g.input.min}" max="${g.input.max}" placeholder="${esc(g.input.placeholder || '')}" aria-label="${esc(g.title)}"></span></label>`;
    if (g.input.type === 'term') input = `<label class="check"><input type="radio" name="g${i}" value="__term"><span class="gterm"><select class="ctl" data-season="${i}" aria-label="Term">${['Fall', 'Winter', 'Spring', 'Summer'].map(s => `<option>${s}</option>`).join('')}</select><input class="sinput gnum" data-year="${i}" type="number" min="2020" max="2040" placeholder="Year" aria-label="Year"></span></label>`;
    if (g.unsure) input += `<label class="check"><input type="radio" name="g${i}" value="${UNSURE}"><span>${esc(g.unsure)}</span></label>`;
    return `<fieldset class="gcard" id="gc${i}"><legend class="h3">${esc(g.title)}</legend>${chip(NEED_LABEL[g.need], 'violet')}
      <p class="small" style="margin:0"><b style="color:var(--ink)">Why we’re asking:</b> ${esc(g.why)}</p><div class="gopts">${input}</div><p class="small gerr hidden" style="color:var(--danger);margin:0">Choose an answer to continue.</p></fieldset>`;
  };
  const quick = gaps.every(g => g.quick);
  openModal(quick ? `<div class="mhead"><div>${chip('Quick question', 'violet')}<h2>One thing before we plan</h2></div></div><div class="gaps">${gaps.map(card).join('')}</div>
    <div class="acts"><button class="btn primary" id="gDone">Continue</button><button class="btn ghost" id="gBack">Upload a different report</button></div>`
  : `<div class="mhead"><div>${chip('Analysis issue', 'warn')}<h2>We couldn’t read everything from your audit</h2></div></div>
    <p class="small" style="margin:0">Answer ${gaps.length > 1 ? `these ${gaps.length} questions` : 'this question'} so CampusPath doesn’t guess. A mistake in a graduation plan can cause problems later, so if you’re not sure, say so and CampusPath will leave that part out. Your answers are used only on this page and aren’t saved.</p>
    <div class="gaps">${gaps.map(card).join('')}</div>
    <div class="acts"><button class="btn primary" id="gDone">Continue</button><button class="btn ghost" id="gBack">Upload a different report</button></div>`);
  // this pop-up must be answered: no closing by clicking outside
  $('#scrim').onclick = null;
  document.querySelectorAll('#modalRoot .gnum, #modalRoot [data-season]').forEach(inp => inp.addEventListener('focus', () => { const r = inp.closest('label').querySelector('input[type=radio]'); if (r) r.checked = true; }));
  $('#gBack').onclick = opts.back ? () => { closeModal(); opts.back(); } : () => { closeModal(); S.profile = null; S.step = 1; render(); };
  $('#gDone').onclick = () => {
    let ok = true;
    gaps.forEach((g, i) => {
      const sel = document.querySelector(`#modalRoot input[name="g${i}"]:checked`), err = document.querySelector(`#gc${i} .gerr`);
      let v = sel ? sel.value : null;
      if (v === '__num') { const n = +document.querySelector(`[data-for="${i}"]`).value; v = n >= g.input.min && n <= g.input.max ? n : null; }
      if (v === '__term') { const y = +document.querySelector(`[data-year="${i}"]`).value; v = y >= 2020 && y <= 2040 ? { season: document.querySelector(`[data-season="${i}"]`).value, year: y } : null; }
      ans[g.id] = v; err.classList.toggle('hidden', v != null); if (v == null) ok = false;
    });
    if (!ok) { toast('Answer each question, or choose “I’m not sure”'); return; }
    if (Object.values(ans).includes('back')) { closeModal(); S.step = 1; render(); $('#msg').innerHTML = `<div class="card small">${chip('Upload the full report', 'warn')} In DARS, open Audit Results, choose Print/Download and save every page as a PDF, or press Ctrl+A on the page to copy all of it.</div>`; return; }
    if (ans.school === 'other') { closeModal(); S.step = 1; render(); $('#msg').innerHTML = `<div class="card small">${chip('Not supported yet', 'bad')} CampusPath only has Portland State’s catalog so far, so it can’t plan for another school without guessing.</div>`; return; }
    applyGapAnswers(P, gaps, ans); closeModal();
    if (opts.done) { opts.done(); return; }
    const next = planGap(P); if (next) openGaps([next]); else afterGaps();   // which term to plan may depend on the answer above; then setup.js
  };
}

function applyGapAnswers(P, gaps, ans) {
  if (P === S.profile) S.gapLog = { ...(S.gapLog || {}), ...ans };     // kept only for “Export my plan” (setup.js); never saved by itself
  P.unknowns = P.unknowns || []; P.warnings = P.warnings || [];
  for (const g of gaps) {
    const v = ans[g.id], unsure = v === UNSURE;
    if (unsure && g.unsureEffect) P.unknowns.push({ title: g.title, effect: g.unsureEffect });
    if (v === 'continue' || (unsure && g.warn)) { if (g.warn) P.warnings.push(g.warn); continue; }
    if (g.id === 'major' && v === 'undeclared') { P.warnings.push('You haven’t declared a major, so plans include only general requirements.'); continue; }
    if (g.id === 'school') { P.campus = v; P.found.campusAnswered = true; }
    if (g.id === 'term' && !unsure) { setPlanTerm(P, v); P.found.termEdited = true; }
    if (g.id === 'current') { P.stateAnswered = true; const n = unsure ? 99 : v === 'none' ? -1 : +v; P.ipTerms.forEach((t, i) => { P.termState[termName(t)] = i <= n ? 'now' : 'future'; }); settleTerms(P); }
    if (g.id === 'plan') { P.planAnswered = true; const fresh = String(v).startsWith(FRESH), t = P.planChoices.find(x => termName(x) === String(v).replace(FRESH, '')); if (t) choosePlanTerm(t, fresh); }
    if (g.id === 'earned' && !unsure) { P.earned = v; P.earnedAnswered = true; P.year = P.yearAuto = levelOf(v); }
    if (g.id === 'catalog' && !unsure) { P.catalog = v; P.found.catalogAnswered = true; }
    if (g.id === 'degree' && !unsure) setDegree(v);
    if (g.id === 'conflict') setDegree(unsure ? P.degreeBlock : v);
    if (g.id.startsWith('group:')) P.answers.groups[g.id.slice(6)] = unsure ? UNSURE : v;
    if (g.id.startsWith('area:')) P.answers.areas[g.id.slice(5)] = unsure ? UNSURE : v;
    if (g.id.startsWith('unst:')) P.answers.unst[g.id.slice(5)] = unsure ? UNSURE : v;
  }
}

/* what CampusPath left out or wasn't sure about — shown on the Review, Plan and Map screens */
function gapNotes() {
  const P = S.profile; if (!P) return '';
  const old = (P.sample ? `<div class="note" style="margin-bottom:16px"><span>${ic('eye')}</span><span><b>You’re looking at a sample.</b> This is a made-up student, as of November 2026. When you’re ready, choose the CampusPath logo at the top and paste your own.</span></div>` : '') + ((P.stale || []).length ? `<div class="note" style="background:var(--warning-bg);margin-bottom:16px"><span>${ic('calendar')}</span><span><b>This DARS looks out of date.</b> It lists ${P.stale.map(termName).join(' and ')} classes as in progress, but PSU has posted those grades. CampusPath treats them as passed. Run a new DARS so your plan uses your real results.</span></div>` : '');
  const pend = typeof pendingNote === 'function' ? pendingNote() : '';
  if (!(P.unknowns || []).length && !(P.warnings || []).length) return old + pend;
  return old + pend + `<div class="advisor" style="background:var(--surface-card);border-color:var(--border)"><span>${ic('help')}</span><div><b style="color:var(--ink)">What CampusPath couldn’t confirm from your report</b>
    <ul class="gnotes">${(P.warnings || []).map(w => `<li>${esc(w)}</li>`).join('')}${(P.unknowns || []).map(u => `<li>${esc(u.effect)}</li>`).join('')}</ul>
    <span class="small">Check these with your advisor, or upload a complete, current DARS.</span></div></div>`;
}
