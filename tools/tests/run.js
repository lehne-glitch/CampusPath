// CampusPath regression tests — fictional audits only (never a real student's DARS).
// Usage (from the project folder):  node tools/tests/run.js
// Loads the real app files in a sandbox and checks the reader, gap questions, next-term plans and graduation map.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');

function load() {
  const el = () => ({ innerHTML: '', textContent: '', classList: { toggle() {}, add() {}, remove() {} }, querySelectorAll: () => [], addEventListener() {}, style: {}, append() {} });
  const ctx = { console, setTimeout, clearTimeout, Date, addEventListener() {}, scrollTo() {}, innerWidth: 1400, localStorage: { getItem: () => null, setItem() {} } };
  ctx.document = { querySelector: () => el(), querySelectorAll: () => [], createElement: el, head: el(), body: el(), activeElement: null, addEventListener() {} };
  ctx.window = ctx; vm.createContext(ctx);
  // the same scripts, in the same order, as index.html (hub.js is left out: it draws the first screen when it loads)
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), files = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]).filter(f => f !== 'hub.js');
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const api = vm.runInContext('({S,SAMPLE,parseDars,findGaps,applyGapAnswers,requirements,buildPlans,buildMap,languagePlan,setDegree,tKey})', ctx);
  api.S.today = '2026-11-10';                                             // a fixed date, so term states don't change with the calendar
  vm.runInContext('toast = () => {}; render = () => {};', ctx);           // no screen here
  api.__ctx = ctx; return api;
}
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (detail ? '  — ' + detail : '')); } }
function analyze(t, text, answers) {
  const P = t.parseDars(text); P.answers = { groups: {}, areas: {}, unst: {} }; t.S.profile = P; t.S.target = 14;
  const gaps = t.findGaps(P);
  if (answers) t.applyGapAnswers(P, gaps, Object.fromEntries(gaps.map(g => [g.id, answers[g.id] !== undefined ? answers[g.id] : '__unsure'])));
  return { P, gaps, ids: gaps.map(g => g.id) };
}

const t = load();

console.log('Sample (fictional BA, Management & Leadership)');
{ const { P, ids } = analyze(t, t.SAMPLE);
  check('no gap questions for a complete report', ids.length === 0, ids.join(','));
  check('reads B.A. and the option', P.degree === 'B.A.' && /Management/.test(P.option), `${P.degree} ${P.option}`);
  check('earned credits from the report', P.earned === 44, P.earned);
  check('next term is the term after the latest class', t.tKey(P.nextTerm) === 'Winter 2027', t.tKey(P.nextTerm || { season: '?', year: 0 }));
  check('B.A. needs a second language', !!t.languagePlan());
  t.buildPlans(); check('builds next-term options', t.S.plans.length > 0);
  const m = t.buildMap(); check('builds a graduation map', m.gradIdx >= 0 && !m.unplaced.length, `unplaced ${m.unplaced.length}`); }

console.log('Header says B.S., audit checks B.A.');
{ const text = t.SAMPLE.replace('Bachelor of Arts - BA:', 'Bachelor of Science - BS:').replace('BA-MAL', 'BS-MAL');
  const { P, ids } = analyze(t, text);
  check('asks which degree (conflict)', ids.includes('conflict'), ids.join(','));
  analyze(t, text, { conflict: 'B.S.' });
  check('B.S. answer drops the language requirement', !t.languagePlan());
  check('B.S. requirements are estimated', t.S.profile.degreeEstimated); }

console.log('Report cut off (no end notice)');
{ const cut = t.SAMPLE.split('\n').slice(0, 60).join('\n');
  const { ids } = analyze(t, cut); check('asks about the cut-off report', ids.includes('end'), ids.join(',')); }

console.log('No term labels and no totals block');
{ const text = t.SAMPLE.replace(/^(Fa|Wi|Sp|Su)\d{2} /gm, 'XX ').replace(/^Earned: 44\.00 Credits.*$/m, '');
  const { P, ids } = analyze(t, text);
  check('earned credits stay unknown (not summed from rows)', P.earned == null, P.earned);
  check('asks for earned credits', ids.includes('earned'), ids.join(','));
  const r = analyze(t, t.SAMPLE.replace(/^Earned: 44\.00 Credits.*$/m, ''), { earned: 50 });
  check('an earned-credits answer sets class standing', r.P.year === 1, r.P.year); }

console.log('Unfinished requirement with no amount');
{ // the science area has nothing applied and its "Needs:" line is missing; the block still "Needs 3 Sub-groups"
  const text = t.SAMPLE.replace('Distribution area --\nNeeds: 3.00 Credits\n', 'Distribution area --\n');
  const { ids } = analyze(t, text);
  check('asks how many credits are left', ids.some(i => i.startsWith('area:')), ids.join(','));
  analyze(t, text, {});   // "I'm not sure" to everything
  const m = t.buildMap();
  check('“not sure” leaves it out of the map with a note', m.skipped.some(s => /Science/.test(s)), m.skipped.join('; '));
  analyze(t, text, { [ids.find(i => i.startsWith('area:'))]: 3 });
  const m2 = t.buildMap();   // with 3 credits answered, the planned STAT 243Z covers science, so it's no longer "not in this map"
  check('an answer removes the “not in this map” note', !m2.skipped.some(s => /Science/.test(s)), m2.skipped.join('; ')); }

console.log('Freshman (fictional, copy-paste layout)');
{ const { P, ids } = analyze(t, fixture('freshman.txt'));
  check('no gap questions', ids.length === 0, ids.join(','));
  check('freshman standing', P.year === 0, P.year);
  t.buildPlans(); const slot = t.S.slot;
  check('Freshman Inquiry 2 of 3 continues the same theme', slot && slot.options[0] === 'UNST 102', slot && slot.options.join(',')); }

console.log('Instructor links (no copied ratings)');
{ analyze(t, t.SAMPLE); const html = vm.runInContext('instructorsBlock("BA 302")', t.__ctx);
  check('lists who’s teaching with a PSU-scoped Rate My Professors search link', /ratemyprofessors\.com\/search\/professors\/775\?q=/.test(html) || /doesn’t list an instructor/.test(html), html.slice(0, 120));
  check('links the course on Coursicle', /coursicle\.com\/pdx\/courses\/BA\/302\//.test(html));
  check('shows no rating numbers', !/\b[0-5]\.\d\s*\/\s*5\b|quality/i.test(html)); }

// B.S. audit copied from the web page and pasted (e.g. via email): each "Requirement:" heading is split over three lines,
// the header's "- BA:" is the major's code (Business Administration), not the degree.
function checkBS(label, text) {
  const { P, ids } = analyze(t, text);
  check(`${label}: no gap questions`, ids.length === 0, ids.join(','));
  check(`${label}: reads B.S. (not the “BA” major code)`, P.degree === 'B.S.' && !P.degreeConflict, `${P.degree} conflict=${P.degreeConflict}`);
  check(`${label}: reads the major, option and catalog`, P.major === 'Business Administration' && P.option === 'Finance' && P.catalog === 'Fall 2026', `${P.major} / ${P.option} / ${P.catalog}`);
  check(`${label}: earned credits from the report`, P.earned === 12 && P.ip === 13, `${P.earned} / ${P.ip}`);
  const L = t.languagePlan();
  check(`${label}: language admission deficiency = 2 quarters, not through 203`, L && L.deficiency && L.limit === 2, JSON.stringify(L));
  t.buildPlans();
  check(`${label}: continues the Freshman Inquiry theme already started (UNST 131B → 132)`, t.S.slot && t.S.slot.options[0] === 'UNST 132', t.S.slot && t.S.slot.options.join(','));
  const m = t.buildMap(), at = it => t.tKey(m.terms[m.placed.get(it.id)]);
  const fyi = m.items.filter(i => i.fyi).map(i => `${i.code}@${at(i)}`);
  check(`${label}: map finishes Freshman Inquiry in year 1 (Winter, Spring)`, fyi.join(',') === 'UNST 132@Winter 2027,UNST 133@Spring 2027', fyi.join(','));
  const lang = m.items.filter(i => i.kind === 'lang');
  check(`${label}: map has exactly 2 language courses`, lang.length === 2, lang.map(i => i.label).join(','));
  check(`${label}: second writing course covered by FRINQ + SINQ (per the DARS text)`, m.covered.length === 1 && !m.items.some(i => /writing/i.test(i.label || '')), m.covered.join(';'));
  check(`${label}: everything placed`, !m.unplaced.length && !m.skipped.length, `${m.unplaced.length} unplaced; ${m.skipped.join(';')}`);
}
console.log('B.S. audit, pasted with split headings (fictional)');
const split = fixture('bs-split.txt');
checkBS('paste', split);
console.log('Same audit saved with the browser’s Print → PDF (labels in a left column)');
// rebuild the printed-page layout from the fixture: "RequirementX" / "Unfulfilled", "Sub- 1) title" / "Requirement" / "Unfulfilled"
const printed = split
  .replace(/^Program Code\nBS-FIN\nCatalog Year\nFall 2026\nStudent ID\n900000001$/m, 'Prepared 11/01/2026 10:00 Program BS-FIN Catalog Fall 2026 Student ID 900000001')
  .replace(/^Requirement: (.+)\nRequirement( (?:Unfulfilled|Complete))?\n\1$/gm, (all, n, st) => `Requirement${n}${st ? '\n' + st.trim() : ''}`)
  .replace(/^\s*Sub-Requirement (Unfulfilled|Complete|In Progress) (\d+\)) ?(.*)\n(.*)$/gm, (all, st, n, rest, next) => `Sub- ${n} ${rest || next}\nRequirement\n${st}${rest ? '\n' + next : ''}`);
check('printed layout built for the test', /^RequirementFinance Option$/m.test(printed) && /^Sub- 2\) Second Language/m.test(printed), printed.slice(0, 200));
checkBS('printed', printed);

console.log('Freshman Inquiry theme missing from the schedule (fictional)');
{ const text = split.replace(/UNST 131B/g, 'UNST 134B').replace(/THE WORK OF ART/g, 'LIFE UNLIMITED').replace('UNST 132(', 'UNST 135(').replace(', 133(', ', 136(');
  analyze(t, text); t.buildPlans(); const m = t.buildMap(), it = m.items.find(i => i.fyi);
  check('still placed in year 1, never pushed to the next year', it && t.tKey(m.terms[m.placed.get(it.id)]) === 'Winter 2027', it && t.tKey(m.terms[m.placed.get(it.id)]));
  check('flagged for an advisor instead', it && it.warn && /ask an advisor/.test(it.warn.join(' ')), it && JSON.stringify(it.warn)); }

console.log('New course in the Class Schedule but not in the Bulletin');
{ analyze(t, t.SAMPLE); t.buildPlans();
  const c = vm.runInContext('course("FIN 218")', t.__ctx);
  check('FIN 218 is found from the Class Schedule', c && c.newCourse && /personal finance/i.test(c.t) && c.cr === 4, JSON.stringify(c));
  const html = vm.runInContext('searchResultsHTML("FIN 218")', t.__ctx);
  check('search lists it, marked as not in the Bulletin', /FIN 218/.test(html) && /not in the Bulletin/.test(html) && !/isn’t supported/.test(html));
  const none = vm.runInContext('searchResultsHTML("FIN 219")', t.__ctx);
  check('a course in neither source says it isn’t supported', /FIN 219 isn’t supported yet/.test(none)); }

console.log('Class format preference');
{ const run = js => vm.runInContext(js, t.__ctx);
  analyze(t, t.SAMPLE);
  check('starts with every format (in person, hybrid, online)', t.S.modes === 'PHO');
  t.buildPlans(); check('with every format nothing is filtered', !t.S.wrongFormat.length, t.S.wrongFormat.map(i => i.code).join(','));
  t.S.modes = 'O'; t.buildPlans();
  const fits = t.S.plans.every(p => p.list.every(x => x.slot || run(`formatFit(${JSON.stringify(x.code)})`) !== 'no'));
  check('online only: every planned class has an online section (or format not posted)', fits);
  check('online only: left-out classes really have no online section', t.S.wrongFormat.every(i => !/O/.test(run(`offering(${JSON.stringify(i.code)}).m`))), t.S.wrongFormat.map(i => i.code).join(','));
  check('online only: the plan says which classes were left out', !t.S.wrongFormat.length || /No online section/.test(run('viewPlan()')));
  run(`window.__fake = { st: 'sched', m: 'A' }`);
  check('department-arranged sections are never filtered on a guess', run(`(() => { const o = offering; offering = () => __fake; const r = formatFit('BA 302'); offering = o; return r; })()`) === 'unknown');
  t.S.modes = 'PHO'; }

console.log('In progress vs. registered');
// Fall classes in progress plus a Winter registration for BA 211Z (the DARS has moved it from the course list to the taken rows)
const regText = split.replace('Fa26 BA 101Z 001 4.00 RE\nINTRODUCTION TO BUSINESS\nNeeds: 3 Courses\nCourse List:\nBA 211Z, 213Z, 301', 'Fa26 BA 101Z 001 4.00 RE\nINTRODUCTION TO BUSINESS\nWi27 BA 211Z 001 4.00 RE\nFINANCIAL ACCOUNTING\nNeeds: 2 Courses\nCourse List:\nBA 213Z, 301')
  .replace('In-Progress: 13.00 Credits', 'In-Progress: 17.00 Credits');
{ const run = js => vm.runInContext(js, t.__ctx), codes = () => t.S.plans.map(p => p.list.map(x => x.code));
  const { P, ids } = analyze(t, regText);
  check('test audit has a Winter registration', /Wi27 BA 211Z/.test(regText));
  check('Fall classes are in progress, Winter ones are registered', P.inProgress.every(r => r.term.season === 'Fall') && P.regNow.map(r => r.code).join() === 'BA 211Z', P.regNow.map(r => r.code).join());
  check('asks which term to plan, and nothing else', ids.join() === 'plan', ids.join());
  check('offers the registered term and the one after', P.planChoices.map(t.tKey).join() === 'Winter 2027,Spring 2027', P.planChoices.map(t.tKey).join());
  check('registered credits aren’t counted as in progress', P.ip === 13, P.ip);
  { // the second map stat is progress so far, not a credits-by-graduation total that always reads 180 / 180
    const html = run('viewMap()'), st = html.slice(html.indexOf('class="gstats"'), html.indexOf('class="nextsteps"'));
    check('the map shows credits done out of the total, with what’s in progress and the terms to go', new RegExp(run('S.profile.earned') + ' / 180 credits done</b><span>13 in progress · \\d+ terms? to go').test(st) && !/Credits by graduation/.test(html), st.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    const e = run('S.profile.earned'); run('S.profile.earned = null');
    const u = run('viewMap()');
    check('with no credits earned on the DARS, it never shows a guessed number', !/credits done/.test(u) && /doesn’t show your credits earned/.test(u));
    run('S.profile.earned = ' + e);
  }
  { // a registered class taken off the map comes back with one click, right on the map
    run('Object.assign(M, M_BLANK()); setPlanTerm(S.profile, S.profile.planChoices[0])');
    const before = run('viewMap()');
    check('with nothing taken off, the map shows no “Off your map” note', !/Off your map/.test(before));
    run('setOut("BA 211Z", true)');
    const off = run('viewMap()');
    check('a registered class taken off the map is listed above it with a Put it back button', /class="note offmap"[\s\S]*Off your map:<\/b> BA 211Z <button class="tlink" data-putback="BA 211Z"/.test(off) && off.indexOf('offmap') < off.indexOf('class="myear"'));
    run('setOut("BA 211Z", false)');
    check('putting it back restores the registration and the note goes away', !run('S.profile.out.has("BA 211Z")') && !/Off your map/.test(run('viewMap()')));
    run('Object.assign(M, M_BLANK())');
  }
  t.buildPlans();
  check('planning Winter keeps the registered class in every option', t.S.plans.length && codes().every(c => c.includes('BA 211Z')), JSON.stringify(codes()));
  check('a registered class doesn’t meet a prerequisite in its own term (no BA 213Z yet)', codes().every(c => !c.includes('BA 213Z')));
  check('total stays within the credit target', t.S.plans.every(p => p.cr <= 14), t.S.plans.map(p => p.cr).join());
  let m = t.buildMap(); const reg = m.items.find(i => i.reg);
  check('the map holds the registered class in its term', reg && t.tKey(m.terms[m.placed.get(reg.id)]) === 'Winter 2027');
  check('the map doesn’t plan the registered class twice', m.items.filter(i => i.code === 'BA 211Z').length === 1);
  run('setOut("BA 211Z", true)'); t.buildPlans();
  check('trying the plan without it reopens its requirement', run('requirements().groups.some(g => g.courses.includes("BA 211Z"))'));
  run('setOut("BA 211Z", false)'); t.buildPlans(); check('putting it back restores it', codes().every(c => c.includes('BA 211Z')));
  run('choosePlanTerm({ season: "Spring", year: 2027 })'); t.buildPlans();
  check('planning Spring treats the Winter registration as finished (BA 213Z opens)', run('have().all.has("BA 211Z")') && t.S.items.some(i => i.code === 'BA 213Z'));
  // once Winter has started, the same class is simply in progress
  t.S.today = '2027-01-15'; const later = analyze(t, regText); check('after Winter begins, it’s in progress and Spring is next', later.P.regNow.length === 0 && t.tKey(later.P.nextTerm) === 'Spring 2027', t.tKey(later.P.nextTerm));
  t.S.today = '2027-04-10'; const old = analyze(t, regText); check('after grades post, the report is flagged as out of date', old.P.stale.length > 0 && /out of date/.test(run('gapNotes()')));
  t.S.today = '2028-11-01'; const far = analyze(t, regText.replace(/Fa26/g, 'Fa28').replace(/Wi27/g, 'Wi29')); check('past PSU’s published calendar, it asks which classes have started', far.ids.includes('current'), far.ids.join());
  run('applyGapAnswers(S.profile, findGaps(S.profile), { current: "0" })'); check('the answer splits the terms', t.S.profile.regNow.map(r => r.code).join() === 'BA 211Z', t.S.profile.regNow.map(r => r.code).join());
  t.S.today = '2026-11-10'; }

console.log('Graduation map: PSU degree map, credits, 4 years, dragging');
{ const run = js => vm.runInContext(js, t.__ctx), at = (m, it) => t.tKey(m.terms[m.placed.get(it.id)]);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); let m = t.buildMap();
  check('matches PSU’s map for the exact program and degree', m.dm.map && m.dm.how === 'exact' && /Management & Leadership - Bachelor of Arts/.test(m.dm.map.title), m.dm.map && m.dm.map.title);
  check('most classes land in PSU’s suggested term', m.onMap / m.prefItems.length > 0.6, `${m.onMap}/${m.prefItems.length}`);
  check('every planned class keeps its prerequisites in order', m.items.every(i => i.deps.every(d => m.placed.get(d) < m.placed.get(i.id))));
  check('no term goes over its credits', m.used.every((u, k) => u <= m.cap[k]), m.used.join());
  run('S.profile.major = "Basket Weaving"; S.profile.option = null; S.profile.programTitle = null'); m = t.buildMap();
  check('no certain match → no PSU map, never a guess', !m.dm.map);
  analyze(t, t.SAMPLE); m = t.buildMap();
  run('M.termCr["Fall 2027"] = 8'); m = t.buildMap(); let k = m.terms.findIndex(x => t.tKey(x) === 'Fall 2027');
  check('an edited term follows its own credits; others keep the guideline', m.cap[k] === 8 && m.used[k] <= 8 && m.cap[k + 1] === m.perTerm, `${m.used[k]}/${m.cap[k]}, next ${m.cap[k + 1]}`);
  run('M.termCr["Fall 2027"] = 0'); m = t.buildMap(); check('a term set to 0 stays empty', m.used[k] === 0, m.used[k]); run('M.termCr = {}');
  // credits per term come from the chosen path (paths.js), not the next-term planner's target
  run('M.perTerm = 8'); m = t.buildMap(); check('too few credits → flagged as past 4 years', m.fourLate && t.tKey(m.four) === 'Spring 2030', `${m.fourLate} ${m.four && t.tKey(m.four)}`);
  const need = run('creditsForFour()'); run('M.perTerm = ' + need); m = t.buildMap(); check('the suggested credits really finish in 4 years', need > 8 && !m.fourLate, need);
  run('M.perTerm = null'); m = t.buildMap();
  run('campus().offerings().projections["ZZ 101"] = "FA27:on,WI28:on,SP28:on,SU28:on"');
  check('a Fall just past PSU’s last projected term follows the usual pattern, not “not offered”', run('offeredIn("ZZ 101", { season: "Fall", year: 2028 })') === true && run('offeredIn("ZZ 101", { season: "Spring", year: 2027 })') === false);
  const fx = (code, term) => { const it = m.items.find(i => i.code === code); return run(`dropEffect(${JSON.stringify(it.id)}, ${m.terms.findIndex(x => t.tKey(x) === term)}, true)`); };
  const ba301 = m.items.find(i => i.code === 'BA 301'), ba303 = m.items.find(i => i.code === 'BA 303');
  const early = fx('BA 303', t.tKey(m.terms[m.placed.get(ba301.id) - 1]));          // (BA 303 may share BA 301's term)
  check('dropping a class before its prerequisite is refused, with the reason', early.st === 'no' && early.why.length > 20, JSON.stringify(early));
  const last = t.tKey(m.terms[m.gradIdx]); const late = fx('BA 301', last);
  check('dropping a chain’s start in the last term warns about graduating later', late.st === 'later' || late.st === 'no', late.st);
  const okTerm = m.terms.map(t.tKey).find(x => x !== at(m, ba303) && fx('BA 303', x).st === 'ok'); check('some other term lights up for BA 303', !!okTerm, okTerm);
  run(`M.moves[${JSON.stringify(ba303.id)}] = ${JSON.stringify(okTerm)}`); m = t.buildMap();
  check('a move that lit up keeps everything valid', m.items.every(i => i.deps.every(d => m.placed.get(d) < m.placed.get(i.id))) && !m.unplaced.length && m.used.every((u, j) => u <= m.cap[j]));
  run('Object.assign(M, M_BLANK())'); }

console.log('Helper (built-in, no AI)');
{ const run = js => vm.runInContext(js, t.__ctx);
  const fresh = text => { run('Object.assign(M, M_BLANK())'); analyze(t, text); t.S.step = 1; run('helperReset()'); };
  const ask = s => { run(`helperAnswer(${JSON.stringify(s)})`); return last(); }, last = () => run('H.log[H.log.length - 1]'), pick = re => { const o = last().opts.find(([l]) => re.test(l)); if (!o) throw new Error('no option ' + re + ' in ' + last().opts.map(x => x[0]).join(' | ')); o[1](); return last(); };
  fresh(t.SAMPLE); ask('hey, I’ve already completed my language requirement in coursework outside of college');
  check('recognizes the language requirement and asks how it was met', /How did you meet it/.test(last().html) && last().opts.length > 4, last().html);
  pick(/placement test/); check('a placement test doesn’t count (PSU’s rule), so nothing changes', /can’t be used/.test(last().html) && !!t.languagePlan());
  fresh(t.SAMPLE); ask('I already met my language requirement'); pick(/High school/); check('high school credit doesn’t meet the B.A. requirement', /can’t be used/.test(last().html) && !!t.languagePlan(), last().html);
  fresh(t.SAMPLE); ask('I already met my language requirement'); pick(/Seal/); check('the Seal of Biliteracy takes it out, marked pending', !t.languagePlan() && /pending/.test(last().html) && /Pending: not confirmed/.test(run('pendingNote()')));
  check('PSU’s 3 extra Arts & Letters credits are added', t.buildMap().items.some(i => /3 extra credits/.test(i.label || '')));
  pick(/Undo/); check('undo puts it back', !!t.languagePlan() && !t.S.profile.claims.length);
  fresh(split); ask('I took two years of Spanish in high school'); pick(/High school/); check('high school credit can meet the admission requirement', !t.languagePlan() && t.S.profile.claims.length === 1, last().html);
  fresh(t.SAMPLE); const before = t.buildMap().items.some(i => i.code === 'BA 211Z'); ask('I took BA 211 at PCC'); pick(/another college/);
  check('a class from another college leaves the map, pending', before && !t.buildMap().items.some(i => i.code === 'BA 211Z') && t.S.profile.claims[0].code === 'BA 211Z');
  fresh(t.SAMPLE); ask('I am taking Fall 2027 off'); pick(/Yes/); check('a term off becomes a 0-credit term', run('M.termCr["Fall 2027"]') === 0);
  fresh(t.SAMPLE); ask('I can only take 8 credits in Spring 2027'); check('credits for one term', run('M.termCr["Spring 2027"]') === 8, last().html);
  fresh(t.SAMPLE); ask('I am failing my class'); check('asks which in-progress class', /Which class/.test(last().html), last().html);
  const ip = t.S.profile.inProgress.find(r => r.code).code; pick(new RegExp('^' + ip)); check('a class not passed no longer counts as finished', !run(`have().all.has(${JSON.stringify(ip)})`));
  fresh(t.SAMPLE); ask('I want to add a psychology minor'); check('a minor → its own DARS first, or a labeled preview', /Run an audit for the minor/.test(last().html) && last().opts.some(([l]) => /Add my minor/.test(l)), last().html);
  fresh(t.SAMPLE); const n0 = JSON.stringify([t.S.profile.claims, run('M')]); ask('purple monkey dishwasher'); check('what it doesn’t understand, it says so and changes nothing', /didn’t understand/.test(last().html) && JSON.stringify([t.S.profile.claims, run('M')]) === n0);
  fresh(t.SAMPLE); ask('<img src=x onerror=alert(1)>'); check('typed text is never treated as HTML', !/<img/.test(last().html)); }

console.log('A class and its lab go in the same term');
{ const run = js => vm.runInContext(js, t.__ctx); run('Object.assign(M, M_BLANK())');
  const ee = split.replace('Bachelor of Science - BA: Finance', 'Bachelor of Science - EE: Electrical Engineering').replace('BS-FIN', 'BS-EE').replace('Business Administration Major Requirements', 'Electrical Engineering Major Requirements').replace(/Requirement: Business Administration Major Requirements|Requirement: Electrical Engineering Major Requirements/g, 'Requirement: Electrical Engineering Major Requirements').replace(/Business Administration Major Requirements/g, 'Electrical Engineering Major Requirements').replace('Needs: 3 Courses\nCourse List:\nBA 211Z, 213Z, 301', 'Needs: 15 Courses\nCourse List:\nMTH 251Z, 252Z, 261, 256 PH 211, 212, 213, 214, 215, 216 CH 221Z, 227Z ECE 221, 221L ECE 102').replace('MTH 111Z PA1 4.00 B\nPRECALCULUS I', 'MTH 112Z PA1 4.00 B\nPRECALCULUS II').replace(/Requirement: Finance Option[\s\S]*?(?=-{10,}\nRequirement: Elective)/, '');
  const { P } = analyze(t, ee); t.S.target = 16; const m = t.buildMap(), k = c => { const i = m.items.find(x => x.code === c); return i && m.placed.has(i.id) ? t.tKey(m.terms[m.placed.get(i.id)]) : 'none'; };
  for (const [a, b] of [['PH 211', 'PH 214'], ['PH 212', 'PH 215'], ['PH 213', 'PH 216'], ['CH 221Z', 'CH 227Z'], ['ECE 221', 'ECE 221L']]) check(`map: ${a} with ${b}`, k(a) === k(b) && k(a) !== 'none', `${k(a)} vs ${k(b)}`);
  check('a 0-credit lab adds no credits', run('course("ECE 221L").cr') === 0);
  t.buildPlans(); const pairs = [['PH 211', 'PH 214'], ['CH 221Z', 'CH 227Z']];
  check('next-term options have both or neither', t.S.plans.length > 0 && t.S.plans.every(p => pairs.every(([a, b]) => p.list.some(x => x.code === a) === p.list.some(x => x.code === b))), JSON.stringify(t.S.plans.map(p => p.list.map(x => x.code))));
  check('an option pairs a class with its lab', t.S.plans.some(p => pairs.some(([a]) => p.list.some(x => x.code === a))), JSON.stringify(t.S.plans.map(p => p.list.map(x => x.code))));
  const ph = m.items.find(i => i.code === 'PH 211'), to = m.terms.findIndex((x, j) => j !== m.placed.get(ph.id) && run(`dropEffect("PH 211", ${j})`).st === 'ok');
  if (to >= 0) { run(`applyMove("PH 211", tKey(MAP.terms[${to}]))`); const m2 = t.buildMap(), at = c => m2.placed.get(m2.items.find(i => i.code === c).id); check('dragging the class brings its lab', at('PH 211') === to && at('PH 214') === to); }
  check('“or” lists in prerequisites are read as alternatives (PH 214)', JSON.stringify(run('course("PH 214").rules.map(r => r.any)')) === '[["PH 201","PH 211","PH 221","PH 231"]]');
  run('Object.assign(M, M_BLANK())'); t.S.target = 14; }

console.log('Minors: a second DARS (fictional)');
{ const run = js => vm.runInContext(js, t.__ctx);
  const minorDars = fixture('minor-psych.txt');
  const start = () => { run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); t.S.step = 2; };
  start(); const before = t.buildMap(), g0 = before.gradIdx, req0 = before.items.length;
  const only = t.parseDars(minorDars); check('a minor’s report is recognized, and isn’t taken for a major’s', run('looksLikeMinor')(only) && !run('hasMajorBlock')(only), only.minorTitle);
  const r = run('readMinorDars')(minorDars); check('reads the minor’s name', r.minor && r.minor.name === 'Psychology', JSON.stringify(r.error || r.minor.name));
  check('University-wide blocks aren’t repeated as minor requirements', r.minor.sections.length === 1, r.minor.sections.map(s => s.name).join());
  check('flags reports that don’t match', r.minor.warn.some(w => /don’t match/.test(w)) === (t.S.profile.earned !== 30), r.minor.warn.join());
  run('finishMinor')(r); let m = t.buildMap();
  check('the minor’s classes join the map', m.items.filter(i => i.minor).length > 2, m.items.filter(i => i.minor).map(i => i.code || i.label).join());
  check('required classes stay where they were', m.items.filter(i => !i.minor).length === req0 && m.gradIdx === g0, `${m.items.filter(i => !i.minor).length}/${req0}`);
  check('no term goes over its credits', m.used.every((u, k) => u <= m.cap[k]));
  check('prerequisites stay in order', m.items.filter(i => m.placed.has(i.id)).every(i => i.deps.every(d => m.placed.has(d) && m.placed.get(d) < m.placed.get(i.id))));
  t.buildPlans(); check('the Plan page has a group for the minor', /Psychology minor/.test(run('minorPlanCards(4)')) && /From your minor’s DARS/.test(run('minorPlanCards(4)')));
  run('M.perTerm = 11'); m = t.buildMap(); const note = run('minorMapNote()');
  check('too few credits → says the minor doesn’t fit, and required classes aren’t delayed', m.minorLeft.length > 0 && /can’t fit all the classes/.test(note) && m.unplaced.length === 0, note.slice(0, 160));
  const n = (/data-mcr2="(\d+)"/.exec(note) || [])[1]; run('M.perTerm = ' + n); m = t.buildMap(); check('the suggested credits really fit the minor', n && !m.minorLeft.length, n);
  run('removeMinor("psychology")'); m = t.buildMap(); check('removing the minor takes its classes out', !m.items.some(i => i.minor));
  start(); check('a major’s report can’t be added as a minor', /major/.test(run('readMinorDars')(t.SAMPLE).error || ''));
  const noName = run('readMinorDars')(minorDars.replace(/Minor in Psychology/g, 'Psychology').replace(/Psychology Minor Requirements/g, 'Psychology').replace('MIN-PSY', 'UPSY')); check('asks for the name when the report doesn’t show it', noName.askName, JSON.stringify(noName.error));
  // Bulletin previews
  start(); run('addMinor({ id: "psychology", name: "Psychology", src: "bulletin", sections: [] })'); m = t.buildMap();
  const req = m.items.filter(i => i.minor).map(i => i.code || i.label); check('a Bulletin preview lists PSU’s requirements (and counts PSY 201Z, already taken)', !req.includes('PSY 201Z') && req.includes('PSY 202Z') && req.filter(x => /300- or 400-level/.test(x)).length === 5, req.join());
  check('it’s labeled as coming from the Bulletin, checked against the DARS', /From PSU’s Bulletin, checked against your DARS/.test(run('minorPlanCards(4)')));
  run('S.profile.claims.push({ type: "course",  code: "PSY 202Z", courseCr: 4, cr: 4, label: "x", steps: [] }); rebuildMinors(S.profile)'); check('a class already taken counts', !t.buildMap().items.some(i => i.code === 'PSY 202Z'));
  start(); const el = id => run('minorEligible')(run('minorById')(id)); check('business majors can’t add the business minor', !el('business administration').ok); check('limited minors are closed to other majors', !el('business administration advertising for communication majors').ok); check('other minors stay open', el('psychology').ok);
  run('addMinor({ id: "economics", name: "Economics", src: "bulletin", sections: [] })'); m = t.buildMap(); check('a class in both major and minor is planned once and flagged', m.items.filter(i => i.code === 'EC 201Z').length <= 1 && (m.overlap.includes('EC 201Z') || run('S.profile.minors[0].sections[0].overlap').length > 0), m.overlap.join());
  check('every Bulletin minor can be previewed without errors', run('minorList().filter(m => !m.rules.link).every(m => { S.profile.minors = [{ id: m.id, name: m.name, src: "bulletin", sections: [] }]; rebuildMinors(S.profile); const x = buildMap(); return x.unplaced.length === 0 && x.used.every((u, k) => u <= x.cap[k]); })'));
  start(); t.S.raw = ''; }

console.log('Updating the DARS');
{ const run = js => vm.runInContext(js, t.__ctx); run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); run('M.termCr["Fall 2027"] = 8; addMinor({ id: "psychology", name: "Psychology", src: "dars", sections: [] }); S.profile.claims.push({ type: "course", code: "BA 211Z", courseCr: 4, cr: 4, label: "x", steps: [] }, { type: "course", code: "WR 121Z", courseCr: 4, cr: 4, label: "y", steps: [] })');
  const P = t.parseDars(t.SAMPLE); run('carryOver')(P);
  check('map changes carry over for the same program', run('S.keepMap && S.keepMap.termCr["Fall 2027"]') === 8);
  check('the minor carries over, marked as from the earlier report', P.minors.length === 1 && P.minors[0].old);
  check('pending classes that now show on the DARS are dropped', P.claims.every(c => !P.completed.some(r => r.code === c.code)), P.claims.map(c => c.code).join());
  t.S.profile.sample = true; t.S.raw = 'x'; const R0 = t.parseDars(t.SAMPLE); run('carryOver')(R0); check('nothing from the sample carries into a real DARS', run('S.keepMap') === null && !R0.minors.length && !R0.claims.length); t.S.profile.sample = false;
  const Q = t.parseDars(split); run('carryOver')(Q); check('a different program starts with a clean map', run('S.keepMap') === null); run('S.keepMap = null; Object.assign(M, M_BLANK())'); }

console.log('Explore majors (no DARS)');
{ const run = js => vm.runInContext(js, t.__ctx), saved = t.S.profile; t.S.profile = null; t.S.step = 1;
  run('X.on = true; X.q = ""; X.deg = "all"; X.title = null'); check('lists PSU’s majors without a DARS', /Psychology/.test(run('viewUpload()')) && /Explore majors/.test(run('viewUpload()')));
  run('X.q = "mech"'); check('search narrows the list', /Mechanical Engineering/.test(run('exploreList()')) && !/Psychology/.test(run('exploreList()')));
  run('X.q = ""'); check('every plan opens', run('exploreMaps().every(m => { X.title = m.title; return viewExplore().includes("One possible plan"); })'));
  run('X.q = "physics"; X.title = null'); check('programs PSU splits into versions link to PSU’s page', /physics-bachelor-science-2026-27-degree-maps/.test(run('exploreList()')));
  run('X.on = false; X.q = ""'); check('the upload page offers it, and a sample DARS', /Explore majors without a DARS/.test(run('viewUpload()')) && /Try a sample DARS/.test(run('viewUpload()'))); check('the upload page says to start with the major’s DARS', /Start with the DARS for your major/.test(run('viewUpload()'))); t.S.profile = saved; }

console.log('Choosing class times (fictional sections)');
{ const run = js => vm.runInContext(js, t.__ctx);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); t.buildPlans(); t.S.sel = 0;
  // the screen schedules what’s in the map’s next-term box: move the sample’s next-term classes there, as a student would
  const boxIn = () => t.S.plans[0].list.filter(x => x.code && !x.slot).forEach(x => run(`(() => { const m = buildMap(), it = m.items.find(i => i.code === ${JSON.stringify(x.code)}); if (it && m.placed.get(it.id) !== 0) applyMove(it.id, tKey(m.terms[0])); })()`));
  boxIn();
  const sch = run('campus().offerings().schedule["202701"]'), saved = JSON.stringify(sch.courses);
  const wReset = () => run('Object.assign(W, { grid: {}, lock: {}, relax: {}, swap: {}, out: {}, extra: [], noAuto: {}, changes: [], sel: 0, memo: null, fmt: "any", minBreak: 0, maxDays: 0, fewDays: false })');
  // made-up sections: every class in the plan gets two daytime lecture sections at different times
  const sec = (crn, type, days, b, e, link, m = 'P', open = 10) => ({ crn, type, meth: m === 'O' ? 'Online' : 'In-Person Meeting', m, days, b, e, sd: '2027-01-04', ed: '2027-03-14', cap: 30, enr: 30 - open, open, wl: 0, wcap: 10, f: ['Test Instructor'], link, cr: 4 });
  const give = (code, x) => { const k = Object.keys(sch.courses).find(c => c === code || c === code.replace(/Z$/, '')) || code; sch.courses[k] = { ...(sch.courses[k] || { s: x.length, o: 10, m: 'P' }), x }; };
  const codes = run("wkBox().filter(i => i.code && !i.reg).map(i => i.code)");   // the classes in the map’s next-term box
  codes.forEach((c, i) => give(c, [sec(10000 + i * 10, 'Lecture', 'MW', `${8 + i}00`, `${8 + i}50`, null), sec(10001 + i * 10, 'Lecture', 'TR', `${8 + i}00`, `${9 + i}15`.replace(/^(\d)(\d\d)$/, '$1$2'), null)]));
    // a lecture with linked labs (link letters), and a lab that's its own course
  give('CH 221Z', [sec(20001, 'Lecture', 'MWF', '1700', '1750', 'A'), sec(20002, 'Recitation', 'F', '1500', '1550', 'A'), sec(20003, 'Lecture', 'MWF', '0700', '0750', 'B'), sec(20004, 'Recitation', 'R', '0700', '0750', 'B')]);
  give('CH 227Z', [sec(21001, 'Lab', 'T', '1400', '1650', null), sec(21002, 'Lab', 'R', '1400', '1650', null)]);
  wReset(); run('W.extra.push("CH 221Z")');
  run('for (let k = 0; k < 6; k++) W.grid["T:" + (14 + k)] = "h"');   // can't do Tuesday 2–5 pm
  let r = run('wkBuild()'), sol = r.sols[0], keys = sol ? sol.opts.filter(o => !o.skip).map(o => o.code + ':' + o.key) : [];
  check('builds up to three different weekly schedules', r.sols.length >= 1 && r.sols.length <= 3, r.sols.length);
  check('the lab that’s its own course comes with its lecture (CH 221Z → CH 227Z)', r.courses.some(c => c.code === 'CH 227Z'), r.courses.map(c => c.code).join());
  check('lecture plus lab: the lab avoids the blocked Tuesday', keys.includes('CH 227Z:21002'), keys.join(' '));
  const ch = sol.opts.find(o => o.code === 'CH 221Z');
  check('linked sections are taken together (same link letters)', ch && new Set(ch.secs.map(s => s.link)).size === 1 && ch.secs.length === 2, ch && ch.key);
  check('no two classes overlap, and none sit in a can’t-do time', run('(() => { const s = W.memo.sols[0].opts.filter(o => !o.skip); return s.every((a, i) => s.every((b, j) => i === j || !wkOptsClash(a, b))) && s.every(o => !wkHard(o)); })()'));
  check('Copy my CRNs lists every section', run('wkCRNs(W.memo.sols[0]).length') === sol.opts.filter(o => !o.skip).reduce((n, o) => n + o.secs.length, 0));
  check('schedule screen renders, with an “updated” time and the PSU Class Schedule link', /Sections updated/.test(run('viewWeek()')) && /StudentRegistrationSsb/.test(run('viewWeek()')));
  check('the screen shows no buildings or rooms', !/\b(Room|Bldg|Building)\b|\bNA\b/.test(run('viewWeek()')));
  run('W.lock["CH 227Z"] = "21001"; W.memo = null'); r = run('wkBuild()');
  check('a locked section stays, and the rest rebuilds around it (it’s labeled as in a can’t-do time)', r.sols[0].opts.some(o => o.code === 'CH 227Z' && o.key === '21001') && /you picked it/.test(run('viewWeek()')));
  // seat status on Next term: made-up statuses on the made-up sections, which also carry raw counts that must never show
  {
    const all = () => Object.values(sch.courses).flatMap(c => c.x || []);
    all().forEach(x => { x.ss = String(x.crn).startsWith('21') ? 'full' : String(x.crn).startsWith('20') ? 'wait' : 'filling'; });
    const week = at => { if (at === null) delete sch.seatsAt; else sch.seatsAt = new Date(Date.now() - at * 36e5).toISOString(); run('W.memo = null'); return run('viewWeek()'); };
    const rows = h => h.split('<div class="wkrow"').slice(1), seen = h => h.replace(/<[^>]+>/g, ' ');
    const noNumbers = h => !/\b(seats?|open|waitlist(ed)?|full|filling up)\W{0,3}\d/i.test(seen(h)) && !/\d\W{0,3}(seats?|open|left|waiting|enrolled|on the waitlist)\b/i.test(seen(h));
    const fresh = week(3), asOf = run(`fmtAsOf(${JSON.stringify(sch.seatsAt)})`), noteAt = fresh.indexOf('This isn’t live.');
    check('fresh seat data: one yellow note under the heading, “This isn’t live. Seats as of <date, time>; check PSU’s Class Schedule before you register.”',
      fresh.split('This isn’t live.').length === 2 && noteAt > fresh.indexOf('<h1>Next term · Winter 2027') && noteAt < fresh.indexOf('class="card') &&
      new RegExp(`<div class="note" style="background:var\\(--warning-bg\\)"><span><svg class="ic"[^]*?</span><span><b>This isn’t live\\.</b> Seats as of ${asOf}; check <a class="seatlive" href="[^"]*StudentRegistrationSsb[^"]*" target="_blank" rel="noopener">PSU’s Class Schedule ↗</a> before you register\\.</span></div>`).test(fresh),
      (fresh.match(/<div class="note"[^]{0,600}This isn’t live[^]{0,300}/) || [''])[0]);
    check('the seat warning is said once: no second “seats change” line, no snapshot disclaimer, and PSU’s site is always “PSU’s Class Schedule”',
      !/Seats change by the minute|schedule draft from|class search|live Class Schedule|final word/.test(fresh.replace(/<[^>]+>/g, ' ')) && /Check seats in PSU’s Class Schedule ↗/.test(fresh), fresh.replace(/<[^>]+>/g, ' ').match(/.{0,60}(Seats change by the minute|schedule draft from|class search|live Class Schedule).{0,40}/));
    check('fresh seat data: every class has one status chip, in words and color (Full, Waitlist, Filling up)',
      rows(fresh).length > 0 && rows(fresh).every(h => (h.split('<div class="wkctl"')[0].match(/seatchip/g) || []).length === 1) &&
      /class="chip bad seatchip">Full</.test(fresh) && /class="chip warn seatchip">Waitlist</.test(fresh) && /class="chip warn seatchip">Filling up</.test(fresh) && !/Check live seats/.test(fresh));
    check('fresh seat data: no seat or waitlist numbers anywhere on the page', noNumbers(fresh) && !/"(cap|enr|wl|wcap)"/.test(fresh), seen(fresh).match(/.{0,40}\b(seats?|open|waitlist|full)\W{0,3}\d.{0,20}/i));
    for (const [label, at] of [['older than 36 hours', 40], ['missing', null]]) {
      const h = week(at);
      check(`seat data ${label}: the note becomes “No recent seat data for Winter 2027. Check PSU’s Class Schedule for seats.”`,
        !/This isn’t live/.test(h) && /<div class="note" style="background:var\(--warning-bg\)"><span><svg class="ic"[^]*?<\/span><span>No recent seat data for Winter 2027\. Check <a class="seatlive" href="[^"]*StudentRegistrationSsb[^"]*" target="_blank" rel="noopener">PSU’s Class Schedule ↗<\/a> for seats\.<\/span><\/div>/.test(h));
      check(`seat data ${label}: no chips; each class has a “Check live seats” link instead`, !/seatchip/.test(h) && rows(h).length > 0 && rows(h).every(r => /Check live seats →/.test(r.split('<div class="wkctl"')[0])) && noNumbers(h));
    }
    all().forEach(x => { delete x.ss; }); delete sch.seatsAt; run('W.memo = null');
  }
  { const css = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('the PSU Class Schedule link in the seat note is a 44 px target on phones', /@media \(max-width:600px\)\{[^@]*?[,\s{]\.seatlive[,{][^}]*min-height:44px/.test(css) && /@media \(max-width:600px\)\{[^@]*?[,\s{]\.seatlive[,{][^}]*display:inline-flex/.test(css)); }
  check('the next-term plan no longer says CampusPath doesn’t show seats, and keeps where offerings come from and when',
    (() => { const h = run('viewPlan()'); return !/doesn’t show seat/.test(h) && /Offerings from PSU’s Class Schedule and Course Projections Guide, updated /.test(h) && /from last night’s copy, not live: check seats in the <a href="[^"]*StudentRegistrationSsb/.test(h); })());
  // a course whose only section is in a can't-do time
  const blockOnly = code => { give(code, [sec(30000, 'Lecture', 'F', '0900', '1050', null)]); run('for (let k = 4; k < 8; k++) W.grid["F:" + k] = "h"'); };
  const loose = codes.map(c => ({ c, s: run(`wkSlack(${JSON.stringify(c)})`) })).find(x => x.s.slack && !x.s.already);
  check('the sample (a first-year student) has a class with slack', !!loose);
  if (loose) {
    wReset(); run('Object.assign(M, M_BLANK())'); boxIn(); const boxMoves = JSON.stringify(run('M.moves')); blockOnly(loose.c); r = run('wkBuild()');
    check('with slack: it moves the class quietly and lists it under “What changed”', run(`!!W.out[${JSON.stringify(loose.c)}]`) && run('W.changes.length') === 1 && !r.asks.some(a => a.c.code === loose.c), run('W.changes.map(c => c.text).join(" | ")'));
    check('the move is on the graduation map', JSON.stringify(run('M.moves')) !== boxMoves);
    run('wkUndo(W.changes[0].id)'); r = run('wkBuild()');
    check('Undo puts it back, and from then on CampusPath asks', !run(`W.out[${JSON.stringify(loose.c)}]`) && r.asks.some(a => a.c.code === loose.c) && JSON.stringify(run('M.moves')) === boxMoves);
    check('after Undo, moving it is still offered as a choice', r.asks.find(a => a.c.code === loose.c).choices.some(c => c.id === 'move'));
    give(loose.c, [sec(31000, 'Lecture', 'MW', '1500', '1550', null)]);
  }
  check('the Advisor page has next term’s registration: CRNs, a week calendar and a sections table', (() => { wReset(); run('Object.assign(M, M_BLANK())'); boxIn(); run('wkBuild()'); run('buildMap()'); const h = run('viewAdvising()'); return /Next term: Winter 2027 registration/.test(h) && /class="pcrn"><span>CRNs to register/.test(h) && /aria-label="Weekly calendar/.test(h) && /<table class="psec">/.test(h); })());
  check('the Advisor page reads in order: at a glance, next term, graduation map, to discuss, sources (the advisor’s notes moved to the print worksheet)', (() => { const h = run('viewAdvising()'), paper = (h.match(/<article class="paper"[\s\S]*?<\/article>/) || [''])[0], at = ['At a glance', 'Next term:', 'Graduation map, term by term', 'To discuss', 'Where the data comes from'].map(x => paper.indexOf(x)); return at.every((v, i) => v > 0 && (i === 0 || v > at[i - 1])) && !/Advisor’s notes/.test(paper); })());
  check('its graphics use only black, gray and white (they print in black-and-white ink)', (() => { const h = run('viewAdvising()'), svg = (h.match(/<svg[\s\S]*?<\/svg>/g) || []).join(''), cols = [...new Set((svg.match(/(?:fill|stroke)="#[0-9a-f]{3,6}"/gi) || []).map(x => x.split('"')[1].toLowerCase()))]; return svg.length > 0 && cols.every(c => { const x = c.length === 4 ? c.slice(1).split('').map(d => d + d).join('') : c.slice(1); return x.slice(0, 2) === x.slice(2, 4) && x.slice(2, 4) === x.slice(4, 6); }); })());
  check('the advising PDF builds with the new layout', (() => { const b = run('advPdf()'); return b && b.length > 2000; })());
  const advMail = to => { const href = run(`advMailHref(${JSON.stringify(to)})`), [, q] = href.split('?'), p = Object.fromEntries(q.split('&').map(kv => kv.split('=')).map(([k, v]) => [k, decodeURIComponent(v)])); return { href, ...p }; };
  check('“Open an email” makes a pre-meeting brief for the student’s own email app, with no DARS in it', (() => { const e = advMail('advisor@example.edu'); return /^mailto:advisor@example\.edu\?subject=/.test(e.href) && e.subject === 'Advising: my graduation plan (Winter 2027 registration)' && /attached as a PDF/.test(e.body) && /^Program: /m.test(e.body) && /^Projected graduation: Spring \d{4} \(\d+ terms? left\)$/m.test(e.body) && /^Credits: 44 earned \+ 12 in progress of 180 needed \(124 to go\)$/m.test(e.body) && !/Prepared On|Student ID/.test(e.body); })(), advMail('').body);
  check('the brief lists next term’s CRNs with their class codes', (() => { const b = advMail('').body, crns = run('advWeek().crns'); return /^Winter 2027 classes I plan to register for \(\d+ credits\):$/m.test(b) && crns.length > 0 && crns.every(c => new RegExp(`^- [A-Z]+ \\d+\\w* \\w+: CRN ${c}$`, 'm').test(b)); })(), advMail('').body);
  { run('for (let i = 1; i <= 14; i++) NOTES["item:gone" + i] = { about: "Old class " + i, text: "Can I take old class number " + i + " in a later term instead, and would it still count toward my major requirements if I do? ".repeat(3).trim() }');
    const b = advMail('').body, qs = run('noteQuestions(allNotes(MAP)).length');
    check('with many notes the brief lists the first questions, says how many more are in the PDF, and stays under 1900 characters', qs >= 14 && /^Questions I’d like to cover:$/m.test(b) && /^1\. Can I take/m.test(b) && /^…and \d+ more in the attached PDF\.$/m.test(b) && /: CRN \d+$/m.test(b) && b.length < 1900, `${b.length} chars, ${qs} questions`);
    check('a long question is clipped in the brief, never mid-way through the next line', b.split('\n').every(l => l.length <= 210), b.split('\n').map(l => l.length).sort((x, y) => y - x)[0]);
    run('for (const k of Object.keys(NOTES)) delete NOTES[k]'); }
  check('the Advisor steps: 1 Email it, 2 Download it (with the .ics), 3 Print it; no Copy as text', (() => { const h = run('viewAdvising()'), rows = (h.match(/<ol class="advsteps">([\s\S]*?)<\/ol>/) || [, ''])[1].split('<li').slice(1); return rows.map(r => (r.match(/<b>([^<]+)<\/b>/) || [])[1]).join('|') === 'Email it.|Download it.|Print it.' && /id="advMail"/.test(rows[0]) && /id="advPdf"/.test(rows[1]) && /id="advIcs">Download calendar \(\.ics\)</.test(rows[1]) && /Attach the PDF from step 2/.test(rows[0]) && /complete copy of your plan to keep and share/.test(rows[1]) && /print/i.test(rows[2]) && !/Copy as text|advCopy/.test(h); })());
  check('the print worksheet has next term’s CRNs, each with a Registered box', (() => { const w = (run('viewAdvising()').match(/<article class="worksheet printonly"[\s\S]*?<\/article>/) || [''])[0], crns = run('advWeek().crns'); return /<th class="wsck">Registered<\/th>/.test(w) && crns.every(c => new RegExp(`<td class="wsck"><i class="wsbox"></i></td><td><b>[^<]+</b>[^<]*</td><td>${c}</td>`).test(w)); })());
  // Part 9: the schedule as a calendar file (.ics) for Weekview, Google and Apple Calendar
  {
    const keep = JSON.stringify(sch.courses);
    give(codes[1], [sec(10011, 'Lecture', '', '', '', null, 'O')]);                                     // online, no meeting time
    const noDates = sec(10021, 'Lecture', 'MW', '1300', '1350', null); delete noDates.sd; delete noDates.ed; give(codes[2], [noDates]);
    wReset(); run('W.extra.push("CH 221Z"); for (let k = 0; k < 6; k++) W.grid["T:" + (14 + k)] = "h"'); r = run('wkBuild()');
    const f = run('weekIcs(W.memo, W.memo.sols[0], new Date("2026-12-07T20:00:00Z"))'), f2 = run('weekIcs(W.memo, W.memo.sols[0], new Date("2027-01-02T08:00:00Z"))');
    const txt = f.text, lines = txt.split('\r\n'), unfold = txt.replace(/\r\n /g, ''), evs = unfold.split('BEGIN:VEVENT').slice(1);
    const ev = s => evs.find(e => e.includes(`SUMMARY:${s}`)) || '';
    check('calendar file: named for the term', f.name === 'CampusPath Winter 2027 classes.ics', f.name);
    check('calendar file: a valid VCALENDAR with CRLF line ends and the Los Angeles VTIMEZONE', txt.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && txt.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(txt) && /BEGIN:VTIMEZONE\r\nTZID:America\/Los_Angeles/.test(txt) && /TZOFFSETTO:-0700/.test(txt) && /TZOFFSETTO:-0800/.test(txt));
    check('calendar file: no line is longer than 75 octets', lines.every(l => Buffer.byteLength(l, 'utf8') <= 75), lines.find(l => Buffer.byteLength(l, 'utf8') > 75));
    check('calendar file: SUMMARY puts the course code in brackets (CH 221Z Lecture [CH 221Z])', !!ev('CH 221Z Lecture [CH 221Z]') && !!ev('CH 221Z Recitation [CH 221Z]') && !!ev('CH 227Z Lab [CH 227Z]'));
    const lab = ev('CH 227Z Lab [CH 227Z]');
    check('calendar file: the lab repeats weekly from its first meeting to its last date, in PSU time', /DTSTART;TZID=America\/Los_Angeles:20270107T140000/.test(lab) && /DTEND;TZID=America\/Los_Angeles:20270107T165000/.test(lab) && /RRULE:FREQ=WEEKLY;BYDAY=TH;UNTIL=20270315T065959Z/.test(lab), lab);
    check('calendar file: a MWF lecture lists every day in BYDAY', /BYDAY=MO,WE,FR;/.test(ev('CH 221Z Lecture [CH 221Z]')));
    check('calendar file: every event is busy (TRANSP:OPAQUE) and has no LOCATION', evs.length === f.events && evs.every(e => /\r\nTRANSP:OPAQUE\r\n/.test(e)) && !/^LOCATION/m.test(unfold));
    const uids = t2 => t2.match(/^UID:.*$/gm);
    check('calendar file: UIDs are unique and stable (built from CRN, meeting pattern and term)', new Set(uids(unfold)).size === evs.length && JSON.stringify(uids(unfold)) === JSON.stringify(uids(f2.text.replace(/\r\n /g, ''))) && /UID:21002-R-1400-1650-202701@/.test(unfold));
    check('calendar file: DESCRIPTION has title, CRN, format, instructor and the data date', /DESCRIPTION:CH 227Z — .*\\nCRN 21002\\nFormat: In-Person Meeting\\nInstructor: Test Instructor\\n.*From CampusPath\\, schedule data as of /.test(lab), lab.match(/DESCRIPTION:.*/));
    check('calendar file: an online class with no meeting time isn’t an event; it’s listed in the calendar description', !evs.some(e => e.includes(`[${codes[1]}]`)) && new RegExp(`X-WR-CALDESC:.*No set meeting time\\\\, so not on the calendar: ${codes[1].replace(/ /g, ' ')} Lecture \\(CRN 10011`).test(unfold));
    const nd = ev(`${codes[2]} Lecture [${codes[2]}]`);
    check('calendar file: a section without its own dates uses PSU’s term dates and says so', /DTSTART;TZID=America\/Los_Angeles:20270104T130000/.test(nd) && /UNTIL=20270315T065959Z/.test(nd) && /PSU’s Winter 2027 class dates/.test(nd));
    check('calendar file: special characters are escaped', !/[^\\][,;]/.test((unfold.match(/^SUMMARY:.*$/gm) || []).join('')) && !/^DESCRIPTION:.*[^\\],/m.test(unfold));
    check('“Download calendar (.ics)” is on the schedule screen and the advising printout, with no caption explaining it', /id="wkIcs">Download calendar \(\.ics\)</.test(run('viewWeek()')) && !/Download my class schedule|saves a calendar file/.test(run('viewWeek()')) && (run('buildMap()'), /id="advIcs">Download calendar \(\.ics\)</.test(run('viewAdvising()'))));
    check('after a download, the note points to Weekview, Google and Apple Calendar', (() => { run(`W.icsNote = { key: wkKey(), name: ${JSON.stringify(f.name)}, noTime: [${JSON.stringify(codes[1])}], noDates: [] }`); const h = run('viewWeek()'); return /Open Weekview and upload this file to block out your class times\. It also works with Google and Apple Calendar\./.test(h) && /nothing was uploaded/.test(h); })());
    check('the note goes away once the schedule changes', (() => { run('W.grid["F:20"] = "p"; W.memo = null'); return !/Open Weekview/.test(run('viewWeek()')); })());
    Object.keys(sch.courses).forEach(k => delete sch.courses[k]); Object.assign(sch.courses, JSON.parse(keep));
  }
  // the same fictional student near graduation (160 credits): BA 300 now gates the last required classes, so it has no slack
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE.replace(/^Earned: 44\.00 Credits/m, 'Earned: 160.00 Credits')); t.buildPlans(); t.S.sel = 0;
  const tight = codes.map(c => ({ code: c })).map(x => ({ c: x.code, s: run(`wkSlack(${JSON.stringify(x.code)})`) })).find(x => !x.s.slack);
  check('near graduation, a class that gates later required classes has no slack', !!tight && /gates|pushes graduation/.test(tight.s.why), tight && tight.s.why);
  if (tight) {
    wReset(); blockOnly(tight.c); const moves0 = JSON.stringify(run('M.moves')); r = run('wkBuild()');
    const ask = r.asks.find(a => a.c.code === tight.c);
    check('no slack: it stops and asks instead of moving the class', ask && !run(`W.out[${JSON.stringify(tight.c)}]`) && JSON.stringify(run('M.moves')) === moves0, JSON.stringify(ask && ask.why));
    check('the question explains the conflict in plain words', ask && /only section is Fri 9 am–10:50 am, during times you marked as can’t-do/.test(ask.why), ask && ask.why);
    check('it offers relaxing the time block for that class', ask && ask.choices.some(c => c.id === 'relax'));
    run(`wkDecide(${JSON.stringify(tight.c)}, W.memo.asks.find(a => a.c.code === ${JSON.stringify(tight.c)}).choices.findIndex(c => c.id === 'relax'))`); r = run('wkBuild()');
    check('relaxing it puts the class back in the schedule', r.sols[0].opts.some(o => o.code === tight.c && !o.skip));
    wReset(); blockOnly(tight.c); r = run('wkBuild()'); const mv = r.asks.find(a => a.c.code === tight.c).choices.findIndex(c => c.id === 'move');
    check('it offers moving it to another term, with what that costs', mv >= 0 && /Graduation (would move|stays)/.test(r.asks.find(a => a.c.code === tight.c).choices[mv].sub));
  }
  // a term whose data has no section times yet: say so, never invent a week
  Object.keys(sch.courses).forEach(k => delete sch.courses[k]); Object.assign(sch.courses, JSON.parse(saved)); Object.values(sch.courses).forEach(c => { delete c.x; }); wReset(); r = run('wkBuild()');
  check('without section times in the data, no schedule is made up', !r.sols.length && /doesn’t have section times/.test(run('viewWeek()')));
  // a class from a next-term option that isn’t in the map’s next-term box is never scheduled (artifact comment, Dec 13)
  Object.assign(sch.courses, JSON.parse(saved)); run('Object.assign(M, M_BLANK())'); wReset();
  { const box = run('wkBox().map(i => i.code).filter(Boolean)'), plan = t.S.plans[0].list.map(x => x.code).filter(Boolean), r2 = run('wkBuild()'), used = r2.courses.map(c => c.code).filter(Boolean), placed = r2.sols.flatMap(s => s.opts.map(o => o.code));
    check('the schedule uses only the classes in the map’s next-term box', plan.some(c => !box.includes(c)) && used.every(c => box.includes(c)) && placed.every(c => box.includes(c)), JSON.stringify({ box, plan, used })); }
  check('the evening/online check labels a pattern, not a promise', (() => { run('buildMap(); openModal = h => { window.__m = h; }'); run('eveningCheck()'); return /Pattern, not a promise/.test(run('__m')) && /Course Projections Guide/.test(run('__m')); })());
  wReset(); run('Object.assign(M, M_BLANK())'); }

console.log('Guided setup (setup.js)');
{ const run = js => vm.runInContext(js, t.__ctx); run('Object.assign(M, M_BLANK()); S.nowOnly = false; S.modes = "PHO"; S.langAnyPath = false'); analyze(t, t.SAMPLE); run('S.profile.claims = []; S.mapFor = S.profile');
  const qs = run('setupQuestions().map(q => q.id)');
  check('asks at most 12 questions, each with options', qs.length <= 12 && run('setupQuestions().every(q => q.opts.length >= 2)'), qs.join(','));
  check('every multiple-choice question that needs it has an “Other”', run('setupQuestions().filter(q => !["start","summer","plus","reg","spacing","pending"].includes(q.id)).every(q => q.opts.some(o => o[0] === "other"))'));
  check('pre-fills the start term from the DARS catalog year', run('setupDefaults().start') === 'dars' && run('setupQuestions()[0].opts[0][1]') === 'Fall 2026');
  // an impossible deadline: the math is shown, and both ways out are offered
  const c = run('JSON.stringify(findConflicts({ ...setupDefaults(), timing: "by", byTerm: "Spring 2028" }))'), conf = JSON.parse(c);
  check('a timeline the credits can’t meet is a conflict, with the math', conf.some(x => x.id === 'timeline' && /You need \d+ more credits\. At 15\/term with no summer, that’s \d+ terms, which ends \w+ \d{4}, not Spring 2028\./.test(x.msg)), c.slice(0, 200));
  check('it asks which to keep: timeline or credit load', conf.some(x => x.id === 'timeline' && x.opts.length === 2 && /^Keep my timeline/.test(x.opts[0].label) && /^Keep my credit load/.test(x.opts[1].label)));
  check('“as fast as possible” + part-time is a conflict', JSON.parse(run('JSON.stringify(findConflicts({ ...setupDefaults(), timing: "fast", credits: "part", partN: 8 }))')).some(x => x.id === 'fastpart'));
  check('a reachable plan has no blocking conflict', !JSON.parse(run('JSON.stringify(findConflicts(setupDefaults()))')).some(x => !x.soft));
  // answers become settings
  run('applySetup({ ...setupDefaults(), credits: "over", overN: 24, summer: "all", lang: "offpath", spacing: "spread" })');
  run('tqApply({ format: "other", fmt: ["O"], reg: "now", work: ["none"] })');   // format and register-now are term questions now (schedule.js)
  check('overload answer: plans that load and turns on the overload switch', run('M.perTerm') === 24 && run('M.overload') === true);
  check('summer, language and spacing (setup) and format and register-now (term questions) reach the planner', run('M.summer && S.langAnyPath && S.modes === "O" && S.nowOnly && M.spreadHard') === true);
  check('register-now only keeps unposted classes out of next term', (() => { run('buildMap()'); return run('MAP.items.filter(i => MAP.placed.get(i.id) === 0 && i.code && !i.reg && !i.fyi).every(i => offering(i.code).st === "sched")'); })());
  run('applySetup({ ...setupDefaults(), summer: "some", summers: ["Summer 2028"] })');
  check('“some summers” opens only the summers picked', run('M.summer && M.termCr["Summer 2027"] === 0 && M.termCr["Summer 2028"] == null') === true);
  run('applySetup({ ...setupDefaults(), summer: "none" })');
  check('changing the summer answer undoes the old picks', run('M.termCr["Summer 2027"] == null && !M.summer') === true);
  // pending credits: named courses and amounts become Pending claims; anything else is said, not guessed
  run('applyClaims({ ...setupDefaults(), pending: "yes", pendingText: "I took MTH 251 at PCC" })');
  check('a named course not on the DARS becomes a pending claim', run('S.profile.claims.some(c => c.fromSetup && c.type === "course" && c.code === "MTH 251Z")') === true);   // PSU's catalog lists the common-course version, MTH 251Z
  run('applyClaims({ ...setupDefaults(), pending: "yes", pendingText: "12 transfer credits" })');
  check('an amount becomes pending credits', run('S.profile.claims.some(c => c.fromSetup && c.type === "credits" && c.cr === 12)') === true);
  run('applyClaims({ ...setupDefaults(), pending: "yes", pendingText: "some stuff from high school" })');
  check('text it can’t match is reported, not counted', run('!S.profile.claims.some(c => c.fromSetup) && SETUP.unmatched.length === 1') === true);
  run('applyClaims({ ...setupDefaults(), lang: "done", langHow: "placement" })');
  check('a placement test doesn’t satisfy the language requirement (PSU rule)', run('!S.profile.claims.some(c => c.type === "lang") && /placement/.test(SETUP.unmatched[0])') === true);
  run('applyClaims({ ...setupDefaults(), lang: "done", langHow: "seal" })');
  check('the Seal of Biliteracy marks it pending and adds the B.A. Arts & Letters credits', run('S.profile.claims.some(c => c.type === "lang" && c.extraAL)') === true);
  run('applyClaims(setupDefaults()); applySetup(setupDefaults()); Object.assign(M, M_BLANK()); S.nowOnly = false; S.modes = "PHO"; S.langAnyPath = false');
  // the map: summary cards only, one primary button, every term opens a drawer
  const html = run('viewMap()');
  check('every term shows its classes right on the map, with no drawer', (html.match(/class="mterm/g) || []).length === run('MAP.endIdx + 1') && /class="mitem/.test(html) && !/tcard|data-tdrawer/.test(html) && run('typeof termDrawerHTML') === 'undefined');
  check('each term’s credits can be edited on the map, and open space offers “add a class”', (html.match(/data-termcr=/g) || []).length === run('MAP.endIdx + 1') && /data-addterm=/.test(html));
  check('the map has no “Adjust my plan” or “Notes” fold; a path bar sits right above the terms', !/gadjust|Adjust my plan|<summary>Notes/.test(html) && /class="mtools"[\s\S]*data-path="faster"[\s\S]*data-path="standard"[\s\S]*data-path="relaxed"/.test(html) && html.indexOf('class="mtools"') < html.indexOf('class="myear"'));
  check('the map reads top to bottom: heading, two stats, next steps, path bar, warnings, terms; the key and background notes come after', (i => i('<h1>') < i('class="gstats"') && i('class="gstats"') < i('class="nextsteps"') && i('class="nextsteps"') < i('class="mtools"') && i('class="mtools"') < i('class="myear"') && (html.slice(i('class="gstats"'), i('class="nextsteps"')).match(/class="stat"/g) || []).length === 2)(s => html.indexOf(s)) && html.indexOf('class="minfo"') > html.lastIndexOf('class="myear"') && !/class="nplan"/.test(html) && !/Class choices still open/.test(html));
  { const st = run('viewReview()');
    check('Settings has no second path picker: “Your plan settings” holds timing, deadline and credits; the evening check lives only on the map’s path bar', !/id="sPaths"|data-path=|id="mTarget"|id="mOverload"|id="mPartTime"|id="mEvening"/.test(st) && /Your plan settings/.test(st) && /class="mtools"[^]*id="mEvening">Only evening or online classes\?</.test(html)); }
  { const keep = run('JSON.stringify({ M: { overload: M.overload, partTime: M.partTime, target: M.target, path: M.path, pathState: M.pathState, perTerm: M.perTerm } })');
    const after = a => run(`(() => { applySetup({ ...setupDefaults(), ...${JSON.stringify(a)} }); return [M.overload, M.partTime, M.target]; })()`);
    const fk = run('fourKey()'), ov = after({ credits: 'over', overN: 22 }), pt = after({ credits: 'part', partN: 8 }), by = after({ timing: 'by', byTerm: 'Spring 2029' }), std = after({ timing: 'standard' });
    vm.runInContext('Object.assign(M, ' + keep + '.M)', t.__ctx);
    check('the setup answers set what the old checkboxes did: Overload, Part-time and a graduate-by term', ov[0] === true && ov[1] === false && pt[0] === false && pt[1] === true && by[2] === 'Spring 2029' && std[2] === fk, JSON.stringify({ ov, pt, by, std })); }
  check('each path pill on the map shows its graduation term, Undo sits on the path bar, and the Compare paths link is gone', (() => { run('buildMap()'); const h = run('viewMap()'), g = id => run(`(s => s.short ? 'later' : tKey(s.grad))(pathStats('${id}'))`);
    return ['faster', 'standard', 'relaxed'].every(id => new RegExp('data-path="' + id + '">' + run(`PATHS.find(x => x.id === '${id}').name`) + ' · ' + g(id) + '<').test(h)) && !/Compare paths/.test(h) && !/id="mResetPath"/.test(h)
      && (run('M.termCr["' + run('tKey(MAP.terms[0])') + '"] = 9'), /class="mtools"[^]*id="mResetPath">Undo my map changes</.test(run('viewMap()'))) && (run('M.termCr = {}'), true); })());
  check('no screen points to a place that no longer exists (Plan screen, Adjust my plan, Analyze, “Started college”, Copy for my advisor)', !/Plan screen|Adjust my plan|Pick a path|Compare paths|Choose Analyze|“Started college”|Copy for my advisor|under the paths on your map|on the Graduation map first|upload it here|import it here/.test(['app.js', 'map.js', 'gaps.js', 'helper.js', 'setup.js', 'paths.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*\/\/.*$|\/\*[^]*?\*\//gm, '')).join('\n')));
  check('the Advisor page has the whole-plan note box, right under the send box', (a => /id="planNote"/.test(a) && a.indexOf('id="planNote"') < a.indexOf('<article class="paper"') )(run('viewAdvising()')) );
  check('the map screen has one primary button, the next-term schedule; sending to an advisor moved to its own tab', (html.match(/btn primary/g) || []).length === 1 && /id="mWeek">Plan my Winter 2027 schedule/.test(html) && !/mAdvise|mCopy|Bring to advising/.test(html));
  check('next term links to choosing class times', /id="mWeek"/.test(html));
  // a change made on the map flows back into the setup answers
  run('SETUP.a = setupDefaults(); M.perTerm = 18; M.summer = true; syncSetupFromMap()');
  check('changing credits or summers on the map updates Settings', run('SETUP.a.credits === "heavy" && SETUP.a.summer === "all"') === true);
  run('M.perTerm = null; M.summer = false; SETUP.a = null');
  // study abroad holds its terms on the map; jobs and internships are term questions now
  run('applySetup({ ...setupDefaults(), away: "abroad", abroadTerm: "Fall 2028", abroadN: 2 })');
  check('setup no longer asks about format, register-now, jobs or internships; the term questions do', (() => { const ids = run('setupQuestions().map(q => q.id)'), tq = run('tqQuestions().map(q => q.id)'), work = run('tqQuestions().find(q => q.id === "work").opts.map(o => o[0])'); return !["format", "reg", "work"].some(x => ids.includes(x)) && ids.includes("away") && ["format", "reg", "work", "times", "week"].every(x => tq.includes(x)) && work.includes("intern") && work.includes("part"); })());
  check('study abroad can cover several terms, each with no PSU classes and no guessed credits', JSON.stringify(run('M.holders.filter(h => h.type === "abroad").map(h => h.term + ":" + h.cr)')) === '["Fall 2028:0","Winter 2029:0"]' && run('M.termCr["Fall 2028"] === 0 && M.termCr["Winter 2029"] === 0') === true);
  check('the map notes say CampusPath can’t tell which study-abroad classes map over yet', (() => { run('SETUP.a = { ...setupDefaults(), away: "abroad", abroadTerm: "Fall 2028", abroadN: 2 }'); const n = run('setupNotes()'); run('SETUP.a = null'); return /can’t tell you yet which study-abroad classes map over/.test(n) && /Fall 2028, Winter 2029/.test(n); })());
  run('SETUP.a = { ...setupDefaults(), away: "abroad", abroadTerm: "Fall 2028", abroadN: 2 }; M.holders.find(h => h.id === "ph:setup-abroad-1").term = "Spring 2029"; syncSetupFromMap()');
  check('dragging a term abroad moves its “no PSU classes” with it', run('M.termCr["Spring 2029"] === 0 && M.termCr["Winter 2029"] == null && M.termCr["Fall 2028"] === 0') === true);
  run('SETUP.a = null; applySetup(setupDefaults())');
  check('taking study abroad out frees those terms again', run('M.termCr["Fall 2028"] == null && M.termCr["Spring 2029"] == null') === true);
  check('the term questions: “what else takes your time” takes more than one answer, and an internship says how to count its credits', run('tqQuestions().find(q => q.id === "work").multi') === true && /placeholder/.test(run('tqExtra(tqQuestions().find(q => q.id === "work"), { work: ["intern"] }, "intern")')));
  run('SETUP.a = null; applySetup(setupDefaults())');
  check('a re-run with no internship removes the placeholder it made', run('!M.holders.some(h => h.fromSetup)') === true);
  check('the standalone term planner is gone from the routes', run('(() => { let n = null; const g = go; go = (x, a, w) => { n = (x === 3 && !w) ? 4 : x; }; go(3); go = g; return n; })()') === 4 || /next-term': 4/.test(fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8')));
  // double major: a second (fictional) DARS, compared side by side in the setup popup
  const econ = `Sample, Student, A
Bachelor of Arts - BA: Economics
Prepared On 11/10/2026 03:53 PM Program BA-EC Catalog Year Fall 2026
Total Credit Hour/GPA Requirement
Student must complete a minimum of 180 credits, 62 Upper
Division credits, and a cumulative GPA of 2.0.
Earned: 44.00 Credits 1 Sub-group
In-Progress: 12.00 Credits
Needs: 124.00 Credits 1 Sub-group
Economics Major Requirements
Complete all sub-groups listed below.
Needs: 3 Sub-groups
1) Required Economics Core --
Needs: 3 Courses
Course List:
EC 201Z , 311 , 312
2) Complete STAT 241 or STAT 243Z --
Needs: 1 Course
Course List: STAT 241 , 243Z
3) Upper Division Economics Electives --
Needs: 8.00 Credits
Course List:
EC 3** , 4**
Elective Credits
Courses not specifically applied to the requirements above.
This report is intended as an advising tool to assist students
in evaluating progress toward a PSU baccalaureate degree.`;
  run(`var ECON = ${JSON.stringify(econ)}`);
  check('reads the second major’s DARS', run('readMajor2Dars(ECON).major && readMajor2Dars(ECON).major.name') === 'Economics', JSON.stringify(run('readMajor2Dars(ECON).error || ""')));
  check('the same major pasted twice is refused', /same major/.test(run('readMajor2Dars(SAMPLE).error || ""')));
  const before2 = run('(S.profile.majors2 || []).length');
  const cmp = JSON.parse(run('JSON.stringify((c => ({ shared: c.shared, l1: c.left1.cr, l2: c.left2.cr, extra: c.extra, b: tkey(c.before.grad), a: tkey(c.after.grad) }))(compareMajor2({ ...setupDefaults(), plus: "double", plusText: ECON })))'));
  check('the comparison lists classes both majors require', cmp.shared.includes('EC 201Z') && cmp.shared.some(c => /^STAT/.test(c)), JSON.stringify(cmp.shared));
  check('it gives credits left in each major', cmp.l1 > 0 && cmp.l2 > 0, `${cmp.l1} / ${cmp.l2}`);
  check('graduation with both majors is never earlier than with one', cmp.a >= cmp.b && (cmp.extra == null || cmp.extra >= 0), JSON.stringify(cmp));
  check('comparing leaves the student’s programs as they were', run('(S.profile.majors2 || []).length') === before2 && !run('(S.profile.majors2 || []).some(m => m.fromSetup)'));
  const step = run('extraHTML(setupQuestions().find(q => q.id === "plus"), { ...setupDefaults(), plus: "double", plusText: ECON })');
  check('the double-major step offers an upload and shows both majors side by side', /data-plusfile/.test(step) && /class="mcomp"/.test(step) && step.includes(run('S.profile.major')) && /Economics/.test(step) && /Shared classes/.test(step) && /Graduation (stays|moves)/.test(step));
  const dc = JSON.parse(run('JSON.stringify(findConflicts({ ...setupDefaults(), plus: "double", plusText: ECON }))'));
  check('a double major that moves graduation is a soft note, not a block', dc.filter(x => x.id === 'double').every(x => x.soft) && (cmp.extra ? dc.some(x => x.id === 'double' || x.id === 'timeline') : true), JSON.stringify(dc.map(x => x.id)));
  run('S.profile.majors2 = (S.profile.majors2 || []).filter(m => !m.fromSetup); rebuildMinors(S.profile); applyClaims(setupDefaults()); applySetup(setupDefaults()); Object.assign(M, M_BLANK())');
  // one DARS: a second major or certificate picked from the Bulletin is checked against the classes already on it
  check('Bulletin majors and certificates load, and the student’s own major isn’t offered as a second one', run('progList("major").length') >= 8 && run('progList("certificate").length') >= 5 && !/value="maj:business/.test(run('extraHTML(setupQuestions().find(q => q.id === "plus"), { ...setupDefaults(), plus: "double" })')));
  const hst = JSON.parse(run('JSON.stringify((() => { const s = bulletinSection(progById("maj:history")); return { kind: s.kind, major2: s.major2, taken: s.subs.flatMap(b => b.taken.map(r => r.code)) }; })())'));
  check('a picked second major counts classes already on the DARS (HST 101, A-) and is required work', hst.kind === 'major' && hst.major2 === 'History' && hst.taken.includes('HST 101'), JSON.stringify(hst));
  const eco = JSON.parse(run('JSON.stringify((() => { const s = bulletinSection(progById("maj:economics")); return { ask: s.ask, taken: s.subs.flatMap(b => b.taken.map(r => r.code)) }; })())'));
  check('a pass-graded class (AP EC 202Z) is asked about, not counted, when the major needs letter grades', eco.ask.includes('EC 202Z') && !eco.taken.includes('EC 202Z'), JSON.stringify(eco));
  const pick = run('extraHTML(setupQuestions().find(q => q.id === "plus"), { ...setupDefaults(), plus: "double", plusMajor: "maj:economics" })');
  check('picking a major shows the side-by-side comparison, no second DARS needed', /class="mcomp"/.test(pick) && /Economics/.test(pick) && /Shared classes/.test(pick));
  run('applySetup(setupDefaults()); addProgram("maj:economics"); addProgram(progList("certificate").find(c => /Entrepreneurship/.test(c.name)).id)');
  check('they join the plan: the major as required work, the certificate like a minor', run('S.profile.majors2.some(m => m.src === "bulletin" && m.name === "Economics") && S.profile.minors.some(m => m.cert) && S.profile.rawSections.some(s => s.major2 === "Economics") && S.profile.rawSections.some(s => /Entrepreneurship Certificate/.test(s.name))') === true);
  check('the map places the second major’s classes', run('buildMap().items.some(i => i.code === "EC 312")') === true);
  run('S.profile.majors2 = []; S.profile.minors = []; rebuildMinors(S.profile); applySetup(setupDefaults()); Object.assign(M, M_BLANK())');
  // the class popup on the map shows the course details in place, with the advising note last
  const pop = run('(() => { buildMap(); openModal = h => { window.__m = h; }; const it = MAP.items.find(i => i.code && course(i.code) && !i.holder && !slotState(i)); mapItemModal(it.id); return __m; })()');
  check('a class on the map opens with its details right there, no "Move to" list', !/Move to/.test(pop) && /class="cdetails"/.test(pop) && /From the catalog|New course/.test(pop) && !/>Course details</.test(pop) && !pop.includes('${'));
  check('the course popup still shows one set of details, filled in', (() => { run('courseModal("WR 121Z")'); const h = run('__m'); return !h.includes('${') && (h.match(/From the catalog|New course/g) || []).length === 1; })());
  check('the advising note comes after the details', pop.indexOf('cdetails') < pop.lastIndexOf('data-note'), String(pop.indexOf('data-note')));
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'index.html'), 'utf8');
  check('the round help-icon style no longer lands on class-list rows (it has its own class)', !/(^|[^\w.-])\.info\{display:inline-grid/m.test(css) && /\.infoi\{display:inline-grid/.test(css) && /class="infoi"/.test(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'app.js'), 'utf8')));

// ---------- seat status and fill-speed hints (pipeline's SEAT_DATA_ENABLED); the app never shows raw numbers ----------
{
  run(`window.__O0 = JSON.stringify(campus().offerings()); (() => { const O = campus().offerings(), tc = nextTermCode();
    O.schedule[tc] = { label: 'Test', season: S.profile.nextTerm.season, year: S.profile.nextTerm.year, updated: new Date().toISOString(), seatsAt: new Date(Date.now() - 3 * 36e5).toISOString(), courses: {
      'WR 121Z': { s: 2, m: 'P', x: [ { crn: '50001', type: 'Lecture', m: 'P', days: 'MW', b: '1000', e: '1150', f: ['Sam Rivera'], ss: 'filling' }, { crn: '50002', type: 'Lecture', m: 'P', days: 'TR', b: '1400', e: '1550', f: ['Ana Chen'], ss: 'wait' } ] } } };
    O.seatStaleHours = 36; O.fill = { 'WR 121Z': { c: 'twoWeeks', n: 3, p: { 'Sam Rivera|MW|1000': 'fast' } } }; })()`);
  const blk = run('sectionsBlock("WR 121Z")');
  check('a fresh status shows as a small chip with "as of … today" and a live-seats link', /class="chip warn seatchip">Filling up</.test(blk) && />Waitlist</.test(blk) && /seats as of .* today/.test(blk) && /Check live seats →/.test(blk));
  check('no seat or waitlist numbers in what the student sees', !/\d+ (open|seats?|waiting)\b/.test(blk.replace(/<[^>]+>/g, ' ')));
  check('fill-speed hints: the course pattern, and the section pattern when it differs', /Usually fills within 2 weeks of registration opening/.test(blk) && /Usually fills within 3 days of registration opening — register early/.test(blk));
  run(`campus().offerings().schedule[nextTermCode()].seatsAt = new Date(Date.now() - 40 * 36e5).toISOString()`);
  const stale = run('sectionsBlock("WR 121Z")');
  check('older than 36 hours: no status, only the live-seats link', !/seatchip/.test(stale) && /Check live seats →/.test(stale) && !/seats as of/.test(stale));
  run(`delete campus().offerings().schedule[nextTermCode()].seatsAt; campus().offerings().fill = {}`);
  const off = run('sectionsBlock("WR 121Z")');
  check('seat data off: no chip, no hint, still the live-seats link', !/seatchip|fillhint/.test(off) && /Check live seats →/.test(off));
  check('with fewer than 2 terms of history there is no hint at all (the pipeline sends none)', run('fillHint("MTH 251")') === '');
  run(`(() => { const o = JSON.parse(__O0), O = campus().offerings(); for (const k of Object.keys(O)) delete O[k]; Object.assign(O, o); })()`);
}
}

console.log('Next term questions, Settings without a DARS, saving and loading a plan');
{ const run = js => vm.runInContext(js, t.__ctx);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); run('S.raw = SAMPLE; S.gapLog = {}; SETUP.a = null; SETUP.mode = "first"; initMapFor(); SETUP.draft = { ...setupDefaults(), credits: "heavy" }; drawSummary()');   // after the last answer: no review screen
  check('with no conflicts, setup builds the map right away (no review screen)', run('S.step') === 4 && run('M.perTerm') === 18);
  // the term questions come before the Next term page
  run('TQ.done = false; TQ.a = null; TQ.draft = null; go(3, false, true)');
  check('“Plan my schedule” opens Next term right away on default schedules, and the questions wait to open as a pop-up', run('S.step === 3 && S.week && TQ.done && TQ.sheetPending') === true && !/id="tqTune"/.test(run('viewWeek()')));
  check('the pop-up asks everything on one sheet and ends with Show my schedules; no “Looks good”', (() => { const h = run('(() => { const o = openModal; openModal = x => { window.__m = x; }; tqSheetHTML && (window.__m = tqSheetHTML()); openModal = o; return window.__m; })()'); return /Fit Winter 2027 to your life[^]*name="tune-format"[^]*name="tune-reg"[^]*name="tune-work"[^]*Times you can’t take classes[^]*Breaks and days on campus[^]*id="tqGo"[^>]*>Show my schedules/.test(h) && !/Looks good|tqDone/.test(h) && !/Looks good|tqDone/.test(fs.readFileSync(path.join(ROOT, 'schedule.js'), 'utf8')); })());
  run('TQ.sheetPending = false');
  run('TQ.draft = { ...tqDefaults(), format: "O" }; W.grid = { "M:2": "h" }; tqFinish()');
  check('after the questions: the Next term page, with the answers applied', run('S.step === 3 && S.week && TQ.done && W.fmt === "online" && S.modes === "PHO"') === true && /<h1>Next term · Winter 2027/.test(run('viewWeek()')));
  check('the page has no answers box, only a note that reopens the questions and names Settings; Settings has the answers, each editable', !/data-tqedit|Your answers/.test(run('viewWeek()')) && /class="note wkfoot"[^]*change them in <b>Settings/.test(run('viewWeek()')) && /id="tqChange"/.test(run('viewWeek()')) && (run('tqSettingsCard()').match(/data-tqedit=/g) || []).length === 5);
  check('the tabs: Explore majors, Graduation Map, Next term, Advisor (Import DARS is the homepage, Settings sits in the top-right corner); Next term marked while open', (() => { const h = run('(() => { let h = ""; const nav = { set innerHTML(v) { h = v; } }; const q = document.querySelector; document.querySelector = s => s === "#nav" ? nav : q(s); paintHeader(); document.querySelector = q; return h; })()'); const labels = (h.match(/>[^<]+<\/a>/g) || []).map(x => x.slice(1, -4)); return JSON.stringify(labels) === JSON.stringify(['Explore majors', 'Graduation Map', 'Next term', 'Advisor']) && /href="#plan\/current-term" aria-current="page"/.test(h) && !/href="#plan\/map" aria-current/.test(h); })());
  check('Settings is its own link in the top-right corner, after the tabs, and tab labels never wrap', (() => { const h = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'); return /<nav class="nav" id="nav"[^>]*><\/nav>\s*<a class="navset" id="navSet" href="#plan\/settings">/.test(h) && /\.nav a\{white-space:nowrap/.test(h) && /\.navset\{[^}]*white-space:nowrap/.test(h); })());
  check('Import DARS is the homepage: the logo and #home open it, and it keeps the sample DARS and Explore majors links', /class="logo" href="#plan"/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')) && /X.on = false; go\(1\);/.test(fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8')) && /Try a sample DARS[^]*Explore majors without a DARS/.test(run('viewUpload()')));
  check('the homepage shows on first load at #plan too (it used to come up blank), with Try a sample DARS and Explore majors both on it', fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8').includes("if (h === routeOf() && $('#view') && $('#view').innerHTML) return;") && /id="sample">Try a sample DARS<\/button>[\s\S]*id="explore">Explore majors without a DARS/.test(run('viewUpload()')));
  // the interest quiz, driven through its buttons: a small fake page holds the buttons the student clicks, the list and the live line
  { run(`var QT = (() => {
      const U = { ids: {}, cache: {}, focused: null, hashWrites: 0, stored: 0, saved: { render, document, location: typeof location === 'object' ? location : undefined } };
      const node = data => { const n = { dataset: data, attrs: {}, cls: {}, innerHTML: '', textContent: '', focus() { U.focused = n; } };
        n.classList = { toggle: (c, v) => { n.cls[c] = !!v; }, add: c => { n.cls[c] = true; }, remove: c => { n.cls[c] = false; } };
        n.setAttribute = (k, v) => { n.attrs[k] = String(v); }; return n; };
      const camel = s => s.replace(/-(\\w)/g, (_, c) => c.toUpperCase());
      // the buttons with a data-NAME attribute, read from the part of the page that holds them (kept until that part is redrawn)
      const buttons = name => { const src = name === 'xfield' ? U.ids.xfieldsbox.innerHTML : name === 'xopen' ? U.ids.xres.innerHTML : U.page, key = name + '\\u0000' + src;
        if (!U.cache[key]) U.cache[key] = [...src.matchAll(new RegExp('<button([^>]*) data-' + name + '="([^"]*)"([^>]*)>', 'g'))].map(m => { const n = node({ [camel(name)]: m[2] }), a = m[1] + m[3];
          n.attrs['aria-pressed'] = (a.match(/aria-pressed="(\\w+)"/) || [])[1]; n.cls.on = /class="[^"]*\\bon\\b/.test(a); return n; });
        return U.cache[key]; };
      U.render = () => { U.page = viewExplore(); U.cache = {}; U.ids = {}; for (const m of U.page.matchAll(/id="([\\w-]+)"/g)) U.ids[m[1]] = node({});
        U.ids.xres.innerHTML = exploreList(); U.ids.xfieldsbox.innerHTML = exploreFieldChips(); bindExplore(); };
      U.doc = { ...document, querySelectorAll: s => { const m = s.match(/^\\[data-([\\w-]+)\\]$/); return m ? buttons(m[1]) : []; },
        querySelector: s => { let m = s.match(/^#([\\w-]+)$/); if (m) return U.ids[m[1]] || null; m = s.match(/^\\[data-([\\w-]+)(?:="(.*)")?\\]$/); if (!m) return null;
          return buttons(m[1]).find(b => m[2] == null || b.dataset[camel(m[1])] === m[2]) || null; } };
      U.pill = v => buttons('xquiz').find(b => b.dataset.xquiz === v);
      U.click = (name, v) => buttons(name).find(b => b.dataset[camel(name)] === v).onclick();
      U.fields = () => [...U.ids.xres.innerHTML.matchAll(/id="xf-(\\w+)"/g)].map(m => m[1]).join(',');
      U.majors = () => [...U.ids.xres.innerHTML.matchAll(/<h2 class="h3 xfh"[^>]*>[^<]*<span class="small">(\\d+)<\\/span>/g)].reduce((s, m) => s + +m[1], 0);
      U.start = () => { document = U.doc; render = U.render; scrollY = 0;
        location = { get hash() { return '#explore-majors'; }, set hash(v) { U.hashWrites++; } };
        const ls = localStorage.setItem; localStorage.setItem = (...a) => { U.stored++; return ls.apply(localStorage, a); };
        sessionStorage = { getItem: () => null, setItem() { U.stored++; }, removeItem() { U.stored++; } }; U.ls = ls;
        X.on = true; X.title = null; X.q = ''; X.deg = 'all'; X.field = 'all'; X.quiz = false; X.picks = {}; U.render(); };
      U.stop = () => { document = U.saved.document; render = U.saved.render; localStorage.setItem = U.ls; X.on = false; X.quiz = false; X.picks = {}; X.q = ''; X.deg = 'all'; X.field = 'all'; };
      return U; })(); var scrollY = 0, sessionStorage; QT.start()`);
    const qt = js => run(`(() => { const U = QT; return ${js}; })()`);
    const closed = qt('U.page');
    check('quiz: Explore majors opens with the “Not sure?” note as the way in, the questions closed and no “coming soon”', /class="note xquiz"[^]*Not sure which major fits you\?[^]*<button id="xquizOpen">Try the interest quiz<\/button>/.test(closed) && !/data-xquiz=|coming soon/.test(closed));
    qt('U.ids.xquizOpen.onclick()');
    const open = qt('U.page'), box = (open.match(/<section class="card xquizbox"[^]*?<\/section>/) || [''])[0];
    check('quiz: it opens inline above the list, with the heading, “Suggestions from CampusPath, not PSU” and focus on the first answer', !!box && open.indexOf('xquizbox') < open.indexOf('id="xres"') && /<h2 class="h3" id="xquizh">[^<]+<\/h2><p class="small"[^>]*>Suggestions from CampusPath, not PSU<\/p>/.test(box) && qt('U.focused && U.focused.dataset.xquiz') === 'work:0');
    const groups = [...box.matchAll(/<div role="group" aria-labelledby="([\w-]+)"><b id="([\w-]+)">([^<]+)<\/b>/g)];
    check('quiz: four questions, each a group named by its bold question line, in the approved wording', groups.length === 4 && groups.every(g => g[1] === g[2]) && JSON.stringify(groups.map(g => g[3])) === JSON.stringify(['What kind of work sounds most like you?', 'Which classes did you enjoy most?', 'Where would you like to spend a workday?', 'What do you want your work to change?']), groups.map(g => g[3]).join(' | '));
    check('quiz: answers are the plain pill buttons (pill lg, aria-pressed), no icons; every answer points to real fields', (box.match(/<button class="pill lg " data-xquiz="[\w:]+" aria-pressed="false">/g) || []).length === 20 && !/class="ic"|<svg/.test(box) && run('QUIZ.every(q => q.answers.every(a => a.fields.length && a.fields.every(f => EXPLORE_FIELDS.some(x => x[0] === f))))') === true);
    const allFields = qt('U.fields()'), allMajors = qt('U.majors()');
    qt('U.click("xquiz", "work:0")');   // Making or performing things → arts
    check('quiz: picking “Making or performing things” narrows the list to arts, presses that pill and the matching field pill', qt('U.fields()') === 'arts' && qt('U.pill("work:0").attrs["aria-pressed"]') === 'true' && qt('U.pill("work:0").cls.on') === true && /data-xfield="arts" aria-pressed="true"/.test(qt('U.ids.xfieldsbox.innerHTML')) && /data-xfield="all" aria-pressed="false"/.test(qt('U.ids.xfieldsbox.innerHTML')), qt('U.fields()'));
    check('quiz: the polite live line reads “Showing N majors in 1 field”', qt('U.ids.xlive.textContent') === `Showing ${qt('U.majors()')} majors in 1 field` && /<p class="sr" id="xlive" aria-live="polite"><\/p>/.test(open), qt('U.ids.xlive.textContent'));
    qt('U.click("xquiz", "classes:4")');   // Social studies or psychology → social
    check('quiz: answers add up (arts and social sciences)', qt('U.fields()') === 'arts,social' && qt('U.ids.xlive.textContent') === `Showing ${qt('U.majors()')} majors in 2 fields`, qt('U.fields()'));
    qt('U.click("xquiz", "work:1")');   // another answer to the same question replaces the first
    check('quiz: one pick per question: a second answer replaces the first', qt('U.pill("work:0").attrs["aria-pressed"]') === 'false' && qt('U.pill("work:1").attrs["aria-pressed"]') === 'true' && qt('U.fields()') === 'tech,social', qt('U.fields()'));
    qt('U.click("xquiz", "work:1")');
    check('quiz: clicking the picked answer again unpicks it', qt('U.pill("work:1").attrs["aria-pressed"]') === 'false' && qt('U.fields()') === 'social', qt('U.fields()'));
    run('X.q = "music"'); qt('U.click("xquiz", "place:0")'); qt('U.click("xquiz", "place:0")');   // a search for music while the answers point to social sciences
    const miss = qt('U.ids.xres.innerHTML');
    check('quiz: when nothing lines up, the plain note says so and the list still shows the majors (here, music)', /class="note xmiss"[^]*Nothing lined up with those answers, which is common\. Here are all PSU majors; try Browse by field or change an answer\./.test(miss) && /id="xf-arts"/.test(miss) && /Music/.test(miss) && /^Nothing lined up with those answers\. Showing \d+ majors? in \d+ fields?$/.test(qt('U.ids.xlive.textContent')), qt('U.ids.xlive.textContent'));
    run('X.q = ""'); qt('U.ids.xquizClear.onclick()');
    check('quiz: “Clear answers” unpicks every answer and brings back every field', qt('U.fields()') === allFields && qt('U.majors()') === allMajors && qt('Object.values(U.cache).flat().filter(b => b.dataset.xquiz).every(b => b.attrs["aria-pressed"] !== "true")') && !/Nothing lined up/.test(qt('U.ids.xres.innerHTML')) && qt('U.ids.xlive.textContent') === `Showing ${allMajors} majors in ${allFields.split(',').length} fields`, qt('U.fields()'));
    qt('U.click("xquiz", "change:4")'); run('X.deg = "B.S."'); qt('U.click("xquiz", "change:4")'); qt('U.click("xquiz", "change:4")');   // The planet → science, B.S. only
    check('quiz: answers work with the degree filter (science, B.S. plans only)', qt('U.fields()') === 'science' && !/B\.A\. 4-year plan/.test(qt('U.ids.xres.innerHTML')) && /B\.S\. 4-year plan/.test(qt('U.ids.xres.innerHTML')));
    run('X.deg = "all"'); qt('U.click("xfield", "business")');
    check('quiz: choosing a field in Browse by field takes over from the answers (they unpress)', qt('U.fields()') === 'business' && !/aria-pressed="true"[^>]*>/.test((qt('U.page').match(/<section class="card xquizbox"[^]*?<\/section>/) || [''])[0]) && !/data-xquiz="[\w:]+" aria-pressed="true"/.test(qt('U.page')));
    check('quiz: nothing goes in the URL or browser storage, and the address stays #explore-majors', qt('U.hashWrites') === 0 && qt('U.stored') === 0 && (() => { vm.runInContext(fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8').match(/function routeOf\(\) \{[^]*?\n\}/)[0], t.__ctx); return run('X.picks = { work: 0 }, routeOf()') === '#explore-majors'; })());
    check('quiz: on phones (600 px or narrower) the pills wrap and are at least 44 px tall', /\.chips\{display:flex;flex-wrap:wrap/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')) && /@media \(max-width:600px\)\{\s*[^}]*\.pill,[^{}]*\{min-height:44px\}/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
    run('QT.stop()'); }
  check('Explore majors is organized by field: clickable field buttons, the list grouped under field headings, search still works inside a field', (() => { run('X.title = null; X.q = ""; X.field = "all"'); const h = run('viewExplore()'); run('X.field = "business"'); const b = run('exploreList()'); run('X.q = "fin"'); const s = run('exploreList()'); run('X.q = ""; X.field = "all"'); return /data-xfield="business"/.test(h) && /id="xf-arts"[^]*id="xf-business"/.test(h) && /Business Administration: Accounting/.test(b) && !/Anthropology/.test(b) && /Business Administration: Finance/.test(s) && !/Accounting/.test(s) && run('exploreMaps().every(m => exploreField(m.program) !== "other")'); })());
  check('the route is #plan/current-term', /current-term/.test(fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8')));
  check('#plan/next-term and #plan/current-term both open the Next term page', (() => {
    const hub = fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8');
    vm.runInContext(hub.match(/function showRoute\(h, replace\) \{[^]*?\n\}/)[0], t.__ctx);
    return run('(() => { const g = go, r = globalThis.routeOf, seen = []; go = (n, a, w) => seen.push(n + ":" + !!w); globalThis.routeOf = () => "#home"; const st = S.step; S.step = 1; showRoute("#plan/next-term", false); showRoute("#plan/current-term", false); go = g; globalThis.routeOf = r; S.step = st; return seen.join(","); })()') === '3:true,3:true';
  })());
  check('the GPA calculator is set aside: no link to it, and #gpa opens the homepage', !/href="#gpa"/.test(run('viewReview()')) && /base === '#gpa' && GPA_ON/.test(fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8')) && /const GPA_ON = false;/.test(fs.readFileSync(path.join(ROOT, 'hub.js'), 'utf8')));
  // a change on the map, then export → wipe → import
  run('(() => { const m = buildMap(), it = m.items.find(i => i.code && !i.reg && m.placed.get(i.id) > 1); applyMove(it.id, tKey(m.terms[m.placed.get(it.id) - 1])); })()');
  const moves = run('JSON.stringify(M.moves)'), snap = run('JSON.stringify(planSnapshot())');
  { const keepA = run('JSON.stringify(SETUP.a)'), keepM = run('JSON.stringify(M)');
  check('setup is one screen: the four main questions shown with answers pre-picked, the rest behind “Anything else?”, and a live preview', (() => { run('SETUP.a = null; openSetup("first")'); const h = run('document.querySelector("#modalRoot") ? document.querySelector("#modalRoot").innerHTML : ""') || run('(() => { let h = ""; const o = openModal; openModal = x => { h = x; }; drawSetup(); openModal = o; return h; })()');
    return ['qr-start', 'qr-timing', 'qr-credits', 'qr-summer'].every(id => h.includes(id)) && !/qr-away|qr-pending/.test(h) && /data-qshow="away"/.test(h) && /Your map: graduate <b>/.test(h) && /Build my map/.test(h) && !/1 of \d/.test(h); })());
    run(`SETUP.a = ${keepA}; SETUP.draft = JSON.parse(JSON.stringify(SETUP.a)); closeModal(); Object.assign(M, ${keepM}); S.plans = []`); }
  check('the export has the DARS, the answers and the map changes', (() => { const d = JSON.parse(snap); return d.app === 'CampusPath' && d.kind === 'plan' && d.dars.length > 100 && d.setup.credits === 'heavy' && d.term.format === 'O' && JSON.stringify(d.map.moves) === moves && d.times.grid['M:2'] === 'h'; })());
  check('the export file name has the program and the date', /^CampusPath plan - .+ - \d{4}-\d\d-\d\d\.json$/.test(run('planFileName(S.profile)')), run('planFileName(S.profile)'));
  run('S.profile = null; S.step = 2; Object.assign(M, M_BLANK()); SETUP.a = null; TQ.a = null; TQ.done = false; W.grid = {}; W.fmt = "any"');
  const empty = run('viewReview()');
  check('Settings opens without a DARS, offering to import a saved plan (and no export)', /Import a saved plan/.test(empty) && !/planExport/.test(empty) && /Settings<\/a>/.test(run('(paintHeader(), "")') + 'Settings</a>') && !/aria-disabled="true"[^>]*>Settings/.test(run('(() => { let h = ""; const nav = { set innerHTML(v) { h = v; } }; const q = document.querySelector; document.querySelector = s => s === "#nav" ? nav : q(s); paintHeader(); document.querySelector = q; return h; })()')));
  const r = run(`importPlan(${JSON.stringify(snap)})`);
  check('importing rebuilds the same plan: DARS, setup answers, map changes, term answers and times', r && r.ok && run('!!S.profile && S.step === 4 && M.perTerm === 18 && SETUP.a.credits === "heavy" && TQ.done && W.fmt === "online" && W.grid["M:2"] === "h"') === true && run('JSON.stringify(M.moves)') === moves, run('JSON.stringify(M.moves)'));
  check('a file that isn’t a CampusPath plan is refused with a plain reason', /isn’t a CampusPath plan/.test(run('importPlan("{\\"hello\\": 1}").error')) && /isn’t a CampusPath plan/.test(run('importPlan("not json").error')));
}

console.log('A registered class PSU processed as another course (fictional audit)');
{ const run = js => vm.runInContext(js, t.__ctx);
  const text = run('SAMPLE').replace('Fa26 PHL 201 001 4.00 RE INTRO TO PHILOSOPHY', 'Fa26 PHL 201 001 4.00 RE INTRO TO PHILOSOPHY\nWi27 FIN 218 001 4.00 RE PERSONAL FINANCE\nPROCESSED AS: FIN 318 001');
  run('Object.assign(M, M_BLANK()); W.extra = []; W.out = {}; W.swap = {}'); analyze(t, text);
  const row = run('(() => { const r = S.profile.rows.find(r => r.asCode === "FIN 218"); return r && { code: r.code, asCode: r.asCode }; })()');
  check('the row keeps both: FIN 218 (registered) and FIN 318 (what it counts as)', row && row.code === 'FIN 318' && row.asCode === 'FIN 218', JSON.stringify(row));
  check('the map shows FIN 218 and says PSU counts it as FIN 318', run('buildMap().items.some(i => i.reg && /^FIN 218 — /.test(i.label) && /counts it as FIN 318/.test(i.sub))') === true && /<b>FIN 218<\/b><small>[^<]*counts as FIN 318/.test(run('viewMap()')));
  check('the Next term page looks up FIN 218’s sections, not FIN 318’s', (() => { const cs = run('wkCourses().map(c => c.code)'); return cs.includes('FIN 218') && !cs.includes('FIN 318'); })());
  check('a class PSU processed under its new number keeps working (EC 202 → EC 202Z counts as EC 202Z)', run('S.profile.rows.some(r => r.code === "EC 202Z")') === true);
  analyze(t, t.SAMPLE);
}

console.log('The advisor-agreement ask');
{ const run = js => vm.runInContext(js, t.__ctx);
  const mail = href => { const [to, q] = href.replace(/^mailto:/, '').split('?'), p = Object.fromEntries(q.split('&').map(kv => kv.split('=')).map(([k, v]) => [k, decodeURIComponent(v)])); return { to, ...p }; };
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); run('buildMap()');
  const adv = run('viewAdvising()'), card = (adv.match(/<div class="card[^"]*noprint" id="advAgree">([\s\S]*?)<\/div>/) || [, ''])[1];
  const links = [...card.matchAll(/<a class="tlink" href="([^"]+)">([^<]+)<\/a>/g)].map(m => ({ label: m[2], ...mail(m[1].replace(/&amp;/g, '&')) }));
  check('the Advisor page asks “Did your advisor agree?” with Yes / Mostly / No email links and the address as plain text (screen only)', /Did your advisor agree\?/.test(card) && links.map(l => l.label).join('/') === 'Yes/Mostly/No' && links.every(l => l.to === 'campuspath@gmail.com') && card.replace(/<[^>]*>/g, '').includes('campuspath@gmail.com'), card);
  check('each answer email holds only the answer and an empty comment line (no DARS, no plan)', links.length === 3 && links.every(l => l.body === `Answer: ${l.label}\nComment: `), JSON.stringify(links.map(l => l.body)));
  const FINAL = 'Made with CampusPath, a student-built planner. Your DARS and your advisor have the final word.', ASK = 'After your meeting, tell us if your advisor agreed: campuspath@gmail.com';
  const foot = (adv.match(/<footer class="pfoot">([\s\S]*?)<\/footer>/) || [, ''])[1], lastSrc = foot.lastIndexOf('</li>');
  check('the page ends with the sources, then the bold final sentence (the “Did your advisor agree?” card follows it)', lastSrc > 0 && foot.endsWith(`</ul><p><b>${FINAL}</b></p>`) && !foot.includes(ASK), foot.slice(lastSrc));
  const ws = (adv.match(/<article class="worksheet printonly" aria-label="Advising worksheet">[\s\S]*?<\/article>/) || [''])[0], wsText = ws.replace(/<[^>]+>/g, ' ');
  check('the print worksheet is its own print-only article after the page', ws.length > 0 && adv.indexOf(ws) > adv.indexOf('</article>') && /<h2>Advising worksheet<\/h2>/.test(ws) && /Advisor:<i><\/i>/.test(ws) && /Meeting date:<i><\/i>/.test(ws));
  check('the worksheet reads: at a glance, questions, next term, decisions, graduation map, next steps, advisor’s notes', (() => { const at = ['class="wsglance"', '>Questions to cover<', '>Next term: Winter 2027 registration<', '>Decisions to make<', '>Graduation map at a glance<', '>Next steps / to do<', '>Advisor’s notes<'].map(x => ws.indexOf(x)); return at.every((v, i) => v > 0 && (i === 0 || v > at[i - 1])); })());
  check('its at-a-glance strip has projected graduation, credits done / needed, terms left and path', /<dt>Projected graduation<\/dt><dd>Spring \d{4}<\/dd>/.test(ws) && /<dt>Credits done \/ needed<\/dt><dd>44 \/ 180<span class="wssub">\+ 12 in progress<\/span><\/dd>/.test(ws) && /<dt>Terms left<\/dt><dd>\d+<\/dd>/.test(ws) && /<dt>Path<\/dt><dd>(Faster|Standard|Relaxed)<span class="wssub">about \d+ credits a term, [^<]+<\/span><\/dd>/.test(ws), (ws.match(/<dl class="wsglance">[\s\S]*?<\/dl>/) || [''])[0]);
  check('with no questions in the notes, the worksheet has 3 blank numbered question slots, each with 2 answer lines', (ws.match(/<div class="wsq"><p class="wsline"><i class="wsbox"><\/i><b>\d\.<\/b><i><\/i><\/p><div class="wslines"><i><\/i><i><\/i><\/div><\/div>/g) || []).length === 3);
  check('each worksheet decision has a box and a “Decision:” line; next steps has 5 box lines; the advisor’s notes are ruled lines', (ws.match(/<div class="wsdec"><p><i class="wsbox"><\/i><b>(Choose a class|Confirm):<\/b>/g) || []).length === run('advModel().choices.length + advModel().confirm.length') && (ws.match(/<div class="wsdec">[\s\S]*?<p class="wsline">Decision:<i><\/i><\/p><\/div>/g) || []).length === (ws.match(/class="wsdec"/g) || []).length && (ws.match(/<p class="wsline"><i class="wsbox"><\/i><i><\/i><\/p>/g) || []).length === 5 && /Advisor’s notes<\/h3><div class="wslines">(<i><\/i>){8}<\/div>/.test(ws));
  check('the worksheet’s graduation map is one row per term: the term, its classes as codes, its credits', (() => { const rows = (ws.match(/Graduation map at a glance[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/) || [, ''])[1].match(/<tr>[\s\S]*?<\/tr>/g) || []; return rows.length === run('advModel().terms.length') && rows.every(r => /^<tr><td><b>(Fall|Winter|Spring|Summer) \d{4}<\/b>/.test(r) && /<td class="wscr">\d+<\/td><\/tr>$/.test(r)) && /<td>BA 211Z, Choose: Sophomore Inquiry, SPAN 202, 3 open credits<\/td>/.test(rows.join('')) && /SPAN 203, 1 open credit<\/td>/.test(rows.join('')); })());
  check('the worksheet ends with the ask line, then the bold final sentence, once each', ws.includes(`<footer class="wsfoot"><p>${ASK}</p><p><b>${FINAL}</b></p></footer>`) && wsText.split(ASK).length === 2 && wsText.split(FINAL).length === 2);
  { const css = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), pr = (css.match(/@media print\{[^]*?\n\}/) || [''])[0];
    check('print-only parts are hidden on screen and shown in print', /\n\.printonly\{display:none\}\n/.test(css) && /\.printonly\{display:block\}/.test(pr));
    check('printing the Advisor tab hides the screen page (.paper, the notes box) and shows only the worksheet', /\.advwrap>:not\(\.worksheet\)\{display:none !important\}/.test(pr) && /\.worksheet\{display:block\}/.test(pr) && /@page\{size:letter portrait;margin:0\.6in\}/.test(pr));
    const avoid = (css.match(/\n([^\n{]*)\{break-inside:avoid;page-break-inside:avoid\}/g) || []).join(',');
    check('no cutoffs: every worksheet question, decision, table row, next-step line and the glance strip stay whole; headings stay with their first item; tables repeat their headings', ['.wskeep', '.wsq', '.wsdec', '.worksheet tr', '.wsglance', '.wsfoot', '.wschecks .wsline', '.wswhole'].every(s => avoid.includes(s)) && /\.worksheet h3\{[^}]*break-after:avoid/.test(css) && /\.worksheet thead\{display:table-header-group\}/.test(css), avoid);
    check('the site footer is hidden in print: the printout has its own closing line', /[,\s]\.sitefoot\{display:none !important\}/.test(pr));
    const rm = (css.match(/@media \(prefers-reduced-motion:reduce\)\{\n[^]*?\n\}/) || [''])[0];
    check('motion: a new screen fades in, modals scale from .98, buttons squeeze to .97 when pressed, folds turn their chevron', /#view\.cp-enter\{animation:cpEnter \.18s ease-out\}/.test(css) && /@keyframes cpPop\{from\{opacity:0;transform:scale\(\.98\)\}/.test(css) && /:active\{transform:scale\(\.97\)\}/.test(css) && /details\[open\]>summary::before\{transform:rotate\(45deg\)\}/.test(css) && !/\.mitem[^{,]*:active/.test(css));
    check('motion: the reduced-motion block turns off every new animation, the press squeeze and the chevron turn', ['#view.cp-enter', '.scrim .modal', '.toast', '.mitem.settle'].every(s => rm.includes(s)) && /\{animation:none\}/.test(rm) && /details>summary::before\{transition:none\}/.test(rm) && /\.nav a:active[^{]*\{transform:none\}/.test(rm) && /\*,\*::before,\*::after\{animation-duration:\.01ms!important/.test(rm), rm);
    check('motion: render() marks only a change of screen, so typing and dragging never replay it', /if \(screen !== shownScreen[^\n]*classList\.add\('cp-enter'\)/.test(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'))); }
  // the PDF as a reader shows it: each page's text runs, in drawing order
  const pdf = run('(() => { let s = ""; for (const c of advPdf()) s += String.fromCharCode(c); return s; })()');
  const pages = [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(m => [...m[1].matchAll(/BT \/(F\d) ([\d.]+) Tf [\d. ]+ rg ([\d.]+) ([\d.]+) Td \(((?:\\.|[^\\)])*)\) Tj ET/g)]
    .map(r => ({ font: r[1], size: +r[2], x: +r[3], y: +r[4], text: r[5].replace(/\\([0-7]{3}|.)/g, (_, e) => e.length === 3 ? String.fromCharCode(parseInt(e, 8)) : e) })));
  const enc = s => run(`pdfEnc(${JSON.stringify(s)})`), last = pages[pages.length - 1] || [], body = last.filter(r => r.y > 44), bodyText = body.map(r => r.text).join(' ');
  const finalRuns = body.slice(-2).filter(r => enc(FINAL).includes(r.text));
  check('the PDF ends with the sources, the small ask line and the bold final sentence', bodyText.endsWith(enc(ASK) + ' ' + enc(FINAL)) && bodyText.lastIndexOf('retrieved') < bodyText.lastIndexOf(enc(ASK)) && finalRuns.length && finalRuns.every(r => r.font === 'F2'), bodyText.slice(-260));
  const FOOT = 'CampusPath · draft for advising, not an official plan · Your DARS and your advisor have the final word';
  const footOk = pages.length > 0 && pages.every((pg, i) => { const f = pg.find(r => r.y === 32 && r.text === enc(FOOT)), n = pg.find(r => r.y === 32 && r.text === `Page ${i + 1} of ${pages.length}`); return f && n; });
  check('every PDF page’s footer reads the short line plus “Page n of N”', footOk, JSON.stringify(pages.map(pg => pg.filter(r => r.y === 32).map(r => r.text))));
  const pdfText = pages.flat().map(r => r.text).join(' ');
  check('the PDF is the complete record: “Graduation plan”, prepared <date>, still a draft, every section, and no advisor’s-notes section (that’s on the worksheet)', (pages[0] || [{}])[0].text === 'Graduation plan' && /^Prepared [A-Z][a-z]{2} \d{1,2}, \d{4} by the student with CampusPath\. A draft/.test(((pages[0] || [])[1] || {}).text) && ['At a glance', 'Next term: Winter 2027 registration', 'Graduation map, term by term', 'To discuss', 'Questions for my advisor', 'Where the data comes from'].every(x => pdfText.includes(enc(x))) && !pdfText.includes(enc('Advisor’s notes')), pdfText.slice(0, 200));
  { // many notes push "To discuss" across pages: no page may end on a heading whose items start on the next page
    run('for (let i = 1; i <= 40; i++) NOTES["item:gone" + i] = { about: "Old class " + i, text: "Can I take old class number " + i + " later and still count it toward my major requirements?" }');
    const pg = [...run('(() => { let s = ""; for (const c of advPdf()) s += String.fromCharCode(c); return s; })()').matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(m => [...m[1].matchAll(/BT \/(F\d) ([\d.]+) Tf [\d. ]+ rg ([\d.]+) ([\d.]+) Td/g)].map(r => ({ font: r[1], size: +r[2], y: +r[4] })).filter(r => r.y > 44));
    run('for (const k of Object.keys(NOTES)) delete NOTES[k]');
    const ends = pg.map(p => p[p.length - 1]).slice(0, -1);
    check('no PDF page ends on a heading (each heading moves with its first item), and nothing is drawn below the footer line', pg.length > pages.length && ends.every(r => !(r.font === 'F2' && r.size >= 10.5)) && pg.every(p => p.every(r => r.y >= 60 - 12)), JSON.stringify(ends)); }
  check('“Copy as text” is gone from the Advisor page and everything that pointed to it', ['notes.js', 'map.js', 'helper.js', 'index.html'].every(f => !/Copy as text|copyAdvising|advisingText|advCopy/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))) && fs.readdirSync(ROOT).filter(n => n.endsWith('.js')).every(n => !/copyAdvising|advisingText|advCopy/.test(fs.readFileSync(path.join(ROOT, n), 'utf8'))));
  const L = 54, W = run('PDF_LETTER.w') - 2 * L, f = (pages[0] || []).find(r => r.y === 32 && r.text === enc(FOOT)) || { x: 0, size: 0, font: 'F1', text: '' };
  const fw = run(`pdfWidth(${JSON.stringify(f.text)}, ${JSON.stringify(f.font)}, ${f.size})`), pw = run(`pdfWidth("Page 99 of 99", ${JSON.stringify(f.font)}, ${f.size})`);
  check('the PDF footer fits the 504 pt line at its font size, with room for “Page 99 of 99”', W === 504 && f.x === L && fw > 0 && L + fw + 12 + pw <= L + W, `footer ${fw.toFixed(1)} pt + page ${pw.toFixed(1)} pt of ${W}`);
}

console.log('Next term: map colors and placeholders');
{ const run = js => vm.runInContext(js, t.__ctx);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE);
  run('M.holders.push({ id: "ph:t1", type: "internship", name: "Test internship", term: tKey(buildMap().terms[0]), cr: 4 })');
  check('each class keeps its Graduation Map color', run('wkCourses().filter(c => c.code && c.it).every(c => wkColor(c) === KIND[c.it.kind][1])') === true);
  check('a placeholder in the next-term box shows on the Next term page, dotted, with no class times', /class="wkrow wkhold"[^>]*>.*Test internship/.test(run('wkHoldersHTML()')) && !run('wkCourses().some(c => c.label === "Test internship")'));
  run('Object.assign(M, M_BLANK())');
}

console.log('Start term and the “Choose a class” picker (sample DARS)');
{ const run = js => vm.runInContext(js, t.__ctx);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE);
  // the sample's first PSU classes are Fall 2025; its catalog year is Fall 2026. The DARS doesn't say which is the start
  // (PSU classes can be dual credit in high school), so the catalog year stays pre-picked and Fall 2025 is offered.
  check('the catalog year stays the pre-picked start term', run('tKey(startTerm())') === 'Fall 2026' && run('setupDefaults().start') === 'dars', run('tKey(startTerm())'));
  check('setup also offers the term of the first PSU classes, labeled', run('setupQuestions().find(q => q.id === "start").opts.map(o => o[1] + ":" + (o[2] || "")).join("|")') === 'Fall 2026:From your DARS catalog year|Fall 2025:Your first PSU classes on your DARS|A different term:', run('setupQuestions().find(q => q.id === "start").opts.map(o => o[1] + ":" + (o[2] || "")).join("|")'));
  check('choosing it moves the 4-year finish to Spring 2029', (() => { run('M.start = startKey({ start: "psu" })'); const f = run('tKey(fourYearTerm())'); run('M.start = null'); return f === 'Spring 2029'; })());
  // every class the picker lists as fitting a slot's term stays in that term when chosen
  const moved = JSON.parse(run(`(() => { const m0 = buildMap(), out = [];
    for (const it of m0.items.filter(i => m0.placed.has(i.id) && slotState(i) === 'open')) { const k = m0.placed.get(it.id);
      for (const r of slotBlock(it, k).rows.filter(r => !r.why.length).slice(0, 8)) { M.picks[it.id] = r.code; const m = buildMap(), p = m.items.find(i => i.code === r.code);
        if (!p || m.placed.get(p.id) !== k) out.push(r.code + ' (' + tKey(m0.terms[k]) + ' → ' + (p && m.placed.has(p.id) ? tKey(m.terms[m.placed.get(p.id)]) : 'unplaced') + ')'); delete M.picks[it.id]; } }
    return JSON.stringify(out); })()`));
  check('a class listed as fitting a term stays in that term when chosen', moved.length === 0, moved.join(', '));
  const html = run(`(() => { const m = buildMap(), it = m.items.find(i => m.placed.has(i.id) && slotState(i) === 'open' && slotBlock(i, m.placed.get(i.id)).rows.some(r => r.why.length && !r.block)), k = m.placed.get(it.id), sb = slotBlock(it, k);
    return optionGroups(sb.rows, '', it.code, sb.where, sb.allowAnyway !== false); })()`);
  check('setup’s credit choices have no gap: 19–21 (no approval needed at PSU) is its own choice, planning 21', run('setupQuestions().find(q => q.id === "credits").opts.map(o => o[1]).join("|")') === 'Part-time (under 12)|12–15|16–18|19–21|Overload (more than 21)|Other' && run('creditsOf({ credits: "max" })') === 21, run('setupQuestions().find(q => q.id === "credits").opts.map(o => o[1]).join("|")'));
  check('21 credits set on the map shows as 19–21 in setup', run('(() => { const a = { ...setupDefaults() }; SETUP.a = a; M.perTerm = 21; syncSetupFromMap(); const v = SETUP.a.credits; M.perTerm = null; return v; })()') === 'max', run('(() => { SETUP.a = { ...setupDefaults() }; M.perTerm = 21; syncSetupFromMap(); const v = SETUP.a.credits; M.perTerm = null; return v; })()'));
  check('the map’s picker offers no “Choose anyway” for classes that don’t fit the term', !/Choose anyway/.test(html) && /data-pick/.test(html), html.slice(0, 200));
  run('Object.assign(M, M_BLANK())');
}

console.log('Finding your way: map next steps, legend, badges, Settings (sample DARS)');
{ const run = js => vm.runInContext(js, t.__ctx);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE);
  const html = run('viewMap()'), notes = (html.match(/<details class="gnote"[\s\S]*?<\/details>/) || [''])[0];
  const open = run('(() => { const o = openChoices(buildMap()); return o.open + o.sugg; })()');
  check('the map starts with numbered next steps: choose classes, plan next term, send to your advisor', /class="nextsteps"/.test(html) && /Choose your open classes/.test(html) && /href="#plan\/current-term"/.test(html) && /href="#plan\/advising"/.test(html), (html.match(/class="nextsteps"[\s\S]{0,300}/) || [''])[0]);
  check('“About this map” says draft and “one possible plan” in one sentence', (html.match(/one possible plan/g) || []).length <= 1 && /(Like PSU’s degree map, which PSU calls one possible plan, this|This) is a draft to discuss with your advisor, not an official plan\./.test(html) && !/plan\.<\/span>[^]*?PSU calls it one possible plan/.test(html));
  check('step 1, “Choose your open classes”, is the button that jumps to the next class to choose, and shows how many are left', new RegExp('<li[^>]*><button class="tlink" id="mNextOpen" data-jumpopen[^>]*>Choose your open classes</button><span class="small">' + (open ? open + ' left' : 'Done')).test(html), (html.match(/id="mNextOpen"[\s\S]{0,200}/) || ['no button'])[0]);
  check('the color key sits below the terms, out of the way, not hidden in the closed Notes', /class="mlegend"/.test(html) && !/class="mlegend"/.test(notes) && html.indexOf('class="mlegend"') > html.lastIndexOf('class="myear"'));
  check('the legend says what “can slip” means', /can slip N[^<]*terms later/.test(html));
  check('each chain badge explains itself on hover', /<span class="mb"[^>]*title="[^"]*terms later without delaying graduation"[^>]*><svg class="ic"[\s\S]*?<\/svg> can slip \d+/.test(html), (html.match(/<span class="mb"[^>]*title[\s\S]{0,300}/) || [''])[0]);
  check('the save card says plainly what each save keeps: nothing unless saved, Export leaves notes out, two in-browser saves', (s => /CampusPath keeps nothing unless you save it\./.test(s) && /notes for your advisor aren’t in it/.test(s) && /“Save in this browser” on the map and “Save my times in this browser” on Next term/.test(s) && !/after you close this page/.test(s))(run('saveCardHTML()')));
  check('names match what the screen says: notes for your advisor, the helper is “Something to add?”, setup builds “my map”', /Notes for your advisor/.test(fs.readFileSync(path.join(ROOT, 'notes.js'), 'utf8')) && /My note for your advisor/.test(fs.readFileSync(path.join(ROOT, 'notes.js'), 'utf8')) && !/>Notes for advising<|note for advising/.test(fs.readFileSync(path.join(ROOT, 'notes.js'), 'utf8')) && /<b class="h3">Something to add\?<\/b>/.test(fs.readFileSync(path.join(ROOT, 'helper.js'), 'utf8')) && !/>Build my plan</.test(fs.readFileSync(path.join(ROOT, 'setup.js'), 'utf8')));
  check('Settings’ pathway card shows the map’s projected graduation, not a terms-at-N-credits guess', (st => { const g = /Later than shown/.test(html) ? 'Later than shown' : run('tKey(MAP.terms[Math.max(0, MAP.gradIdx)])'); return new RegExp('<b[^>]*>' + g + '</b><span>Projected graduation</span>').test(st) && !/Terms at \d+ cr\. \/ term/.test(st); })(run('viewReview()')));
  check('Settings has a button to replace your DARS (the logo isn’t the only way back)', /id="setReplace"[^>]*>Replace your DARS/.test(run('viewReview()')));
  run('Object.assign(M, M_BLANK())');
}

console.log('Finding your way: Next term and Explore majors (sample DARS)');
{ const run = js => vm.runInContext(js, t.__ctx);
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); run('buildMap(); W.sel = 0; W.memo = null');
  const n = run('wkBuild().sols.length');
  const open = run('viewWeek()');
  check('the schedules come first, right under the heading and the seat note, and no questions card on the page; no jump button', n > 0 && !/id="wkJump"/.test(open) && !/id="tqTune"/.test(open) && !/<div class="card/.test(open.slice(open.indexOf('</h1>'), open.indexOf('class="card wkres"'))) && /class="card wkres" id="wkRes"/.test(open), (open.match(/id="wkJump"[^<]*/) || ['no button, ' + n + ' schedules'])[0]);
  check('the foot note reopens the questions with “Change my answers”', /class="note wkfoot"[^]*id="tqChange"[^>]*>Change my answers</.test(open));
  check('Next term says “change it in Settings” once, in the foot note, even with the questions open', /class="note wkfoot"[^]*Settings/.test(open) && !/Settings/.test(open.replace(/<div class="note wkfoot">[^]*?Save my times in this browser<\/button><\/span><\/div>/, '').replace(/<[^>]+>/g, ' ')) && !/stays? in Settings|any time in Settings/.test(fs.readFileSync(path.join(ROOT, 'schedule.js'), 'utf8')));
  // Explore majors: going back from a major's plan (← All majors or the browser's Back, both through exploreShow) returns to where you were
  run('var __st = []; scrollTo = (x, y) => __st.push(y); scrollY = 0; X.on = true; exploreShow(null)');
  const T = run('exploreMaps().find(m => /^Psychology/.test(m.title)).title');
  run('scrollY = 4532; exploreShow(' + JSON.stringify(T) + '); scrollY = 0');
  check('opening a major’s plan starts at its top', run('X.title') === T && run('__st[__st.length - 1]') === 0);
  run('exploreShow(null)');
  check('going back to all majors returns to where you were in the list', run('X.title') === null && run('__st[__st.length - 1]') === 4532, run('JSON.stringify(__st)'));
  run('scrollTo = () => {}; X.on = false; Object.assign(M, M_BLANK())');
}

console.log('Settings and Advisor: design review fixes');
{ const run = js => vm.runInContext(js, t.__ctx); run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); run('buildMap()');
  const rv = run('viewReview()');
  const bar = ((rv.match(/<div class="cbar">([\s\S]*?)<\/div>/) || [])[1] || '').match(/background:var\(--[\w-]+\)/g) || [];
  const dots = ((rv.match(/<div class="legend">([\s\S]*?)<\/div>/) || [])[1] || '').match(/background:var\(--[\w-]+\)/g) || [];
  check('the credit legend’s dots are the same colors as the bar', bar.length === 3 && JSON.stringify(bar) === JSON.stringify(dots), JSON.stringify({ bar, dots }));
  const cards = rv.match(/<div class="card pcard">[\s\S]*?<\/div><\/div>/g) || [];
  check('a red stripe marks only a card whose value wasn’t found', cards.length >= 5 && cards.every(c => /var\(--red\)/.test(c) === /Not found/.test(c)), cards.filter(c => /var\(--red\)/.test(c) !== /Not found/.test(c)).map(c => c.match(/class="cap">([^<]*)/)[1]).join(', '));
  check('unmet requirements say “Still needed”, not a red “Unfulfilled”', !/Unfulfilled/.test(rv) && /Still needed/.test(rv));
  check('upper-division credits and credits to go aren’t shown as errors just for being unmet', !/<b style="color:var\(--danger\)">\d+ \/ \d+<\/b><span>Upper-division/.test(rv) && !/class="chip bad"[^>]*>\d+ credits to go/.test(rv));
  check('Settings has one way to replace your DARS', (rv.match(/Replace your DARS|Import a new DARS/g) || []).length === 1);
  check('optional second major and minor use soft buttons, not the primary style', !/btn primary/.test(run('major2ReviewCard()') + run('minorReviewCard()')));
  check('the minor and second-major cards only list and remove; adding goes through the setup answer “A minor, certificate or double major?”', (() => {
    const cards = run('minorReviewCard() + major2ReviewCard()'), seen = [];
    const ok = !/data-mdars|data-m2dars|Add my minor’s DARS|Add another minor’s DARS|Add my second major’s DARS|Add it here/.test(cards) && (cards.match(/data-plusedit/g) || []).length >= 2 && /data-mcompare/.test(cards);
    run('globalThis.__os = openSetup; openSetup = (mode, at) => { globalThis.__seen = [mode, setupQuestions()[at] && setupQuestions()[at].id]; }; openPlusAnswer(); openSetup = globalThis.__os');
    return ok && run('__seen[1]') === 'plus';
  })());
  check('removing a minor that came from the setup answer clears that answer, so a rebuild doesn’t add it back', (() => {
    const had = run('JSON.stringify({ a: SETUP.a, minors: S.profile.minors || [] })');
    run('SETUP.a = { ...(SETUP.a || setupDefaults()), plus: "minor" }; S.profile.minors = [...(S.profile.minors || []), { id: "zz-test", name: "Test minor", src: "bulletin", sections: [], fromSetup: true }]; removeMinor("zz-test")');
    const ok = run('SETUP.a.plus') === 'none' && !run('S.profile.minors.some(m => m.id === "zz-test")');
    vm.runInContext('(h => { SETUP.a = h.a; S.profile.minors = h.minors; rebuildMinors(S.profile); })(' + had + ')', t.__ctx); return ok;
  })());
  const edits = rv.match(/<button[^>]*data-edit="[^"]*"[^>]*>/g) || [];
  check('every card Edit is a link styled like the settings table’s Edit, and says what it edits', edits.length >= 4 && edits.every(b => /class="tlink"/.test(b) && /aria-label="Edit: [^"]+"/.test(b)), edits.join(' '));
  check('the DARS cards sit in one grid, so no card is left alone in a row', (rv.match(/class="prow"/g) || []).length === 1);
  check('degree and standing toggles tell a screen reader which one is on', /role="radio" aria-checked="true"[^>]*data-deg/.test(rv) && /role="radio" aria-checked="true"[^>]*data-year/.test(rv));
  check('Settings shows class-time preferences only once there are some to change', (() => { const a = run('TQ.a'); run('TQ.a = null'); const h = run('tqSettingsCard()'); vm.runInContext('TQ.a = ' + JSON.stringify(a), t.__ctx); return !/<button/.test(h) && /href="#plan\/current-term"/.test(h); })());
  const adv = run('viewAdvising()');
  check('Advisor mentions the class schedule file only when its button is there', (() => { const noWk = (run('const __w = advWeek; advWeek = () => null; const __h = viewAdvising(); advWeek = __w; __h')); return /class schedule file/.test(adv) === /id="advIcs"/.test(adv) && !/id="advIcs"/.test(noWk) && !/class schedule file/.test(noWk); })());
  const tags = (adv.match(/<span class="ptag">([^<]*)<\/span>/g) || []).map(x => x.replace(/<[^>]+>/g, ''));
  check('status labels in the term tables are short enough for one line', tags.length > 0 && tags.every(x => x.length <= 16), [...new Set(tags)].join(' | '));
  check('the Advisor page has one main heading', (adv.match(/<h1[\s>]/g) || []).length === 1);
  check('the send buttons are at the end of the page too', adv.lastIndexOf('Download PDF') > adv.indexOf('Where the data comes from'));
  check('the reload warning is a warning note above the send steps', (() => { const i = adv.indexOf(run('NOTE_HINT')); return i > -1 && i < adv.indexOf('class="advsteps"') && /<div class="note[^"]*" style="background:var\(--warning-bg\)"><span><svg[\s\S]{0,700}$/.test(adv.slice(0, i)); })());
  const terms = adv.match(/<section class="pterm">[\s\S]*?<\/section>/g) || [];
  check('a term table has a Status column only when a class in it has a status', terms.length > 3 && terms.every(x => /<th>Status<\/th>/.test(x) === /class="ptag"/.test(x)));
  check('pop-up headings have valid style attributes (no double quotes inside style="…")', fs.readdirSync(ROOT).filter(n => n.endsWith('.js')).every(n => !/style="[^"]*"Open Sans/.test(fs.readFileSync(path.join(ROOT, n), 'utf8'))));
}
console.log('Design rules: one typeface, a type scale, three corner sizes, five breakpoints, line icons');
{ const run = js => vm.runInContext(js, t.__ctx);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const code = fs.readdirSync(ROOT).filter(n => n.endsWith('.js')).map(n => [n, fs.readFileSync(path.join(ROOT, n), 'utf8')]);
  const all = [['index.html', html], ...code];
  const where = (re, keep = () => true) => all.flatMap(([n, src]) => [...src.matchAll(re)].filter(keep).map(m => n + ': ' + m[0])).slice(0, 6).join(' | ');
  check('one typeface: no Inter anywhere, and only Open Sans is loaded', !where(/\bInter\b(?=[,"'; ])/g) && /family=Open\+Sans/.test(html) && !/family=Inter/.test(html), where(/\bInter\b(?=[,"'; ])/g));
  const SIZES = [11, 12, 14, 16, 18, 20, 24, 30, 36, 48];
  check('every font size is on the type scale (11 12 14 16 18 20 24 30 36 48)', !where(/font(?:-size)?:(?:\d{3} )?([\d.]+)px/g, m => !SIZES.includes(+m[1])), where(/font(?:-size)?:(?:\d{3} )?([\d.]+)px/g, m => !SIZES.includes(+m[1])));
  const radOff = m => m[1].split(/\s+/).some(v => !/^(0|3px|6px|12px|999px|50%)$/.test(v));
  check('corners use 3 px (tiny marks), 6 px, 12 px or a pill', !where(/border-radius:([^;}"]+)/g, radOff), where(/border-radius:([^;}"]+)/g, radOff));
  const bpOff = m => ![420, 600, 860, 1100, 1300].includes(+m[1]);
  check('layouts change at five widths: 420, 600, 860, 1100, 1300', !where(/@media \((?:max|min)-width:(\d+)px\)/g, bpOff), where(/@media \((?:max|min)-width:(\d+)px\)/g, bpOff));
  const emoji = /(?![↗↔©])\p{Extended_Pictographic}/gu;
  check('no emoji as icons: notes, badges and buttons use the line icons', !where(emoji), where(emoji));
  check('line icons are drawn in the current text color, hidden from screen readers', /class="ic"[^>]*aria-hidden="true"/.test(run('typeof ic === "function" ? ic("clock") : ""')));
  // the first screen: trying the sample is a real button beside Continue, and its message shows above Continue
  run('Object.assign(M, M_BLANK()); S.profile = null; S.raw = ""; S.step = 1; S.pasteTab = "paste"; X.on = false');
  const up = run('viewUpload()');
  check('“Try a sample DARS” is a button next to Continue', /<div class="row[^"]*"[^>]*><button class="btn soft" id="sample">Try a sample DARS<\/button>[\s\S]{0,80}id="analyze"/.test(up), (up.match(/[\s\S]{0,80}id="analyze"[\s\S]{0,40}/) || [''])[0]);
  check('the sample message appears above Continue, not below it', up.indexOf('id="msg"') > -1 && up.indexOf('id="msg"') < up.indexOf('id="analyze"'));
  const ph = (up.match(/placeholder="([^"]*)"/) || [, ''])[1];
  check('the paste box placeholder is one short instruction, so the box reads as empty', ph.length > 0 && ph.length <= 100 && !/\n/.test(ph), JSON.stringify(ph));
  // Advisor: three numbered rows, each a label, its buttons and one line of help
  analyze(t, t.SAMPLE); run('buildMap()');
  const adv = run('viewAdvising()'), rows = (adv.match(/<ol class="advsteps">([\s\S]*?)<\/ol>/) || [, ''])[1].split('<li').slice(1);
  check('Advisor’s send box: three rows, each with a label, actions and one line of help', rows.length === 3 && rows.every(r => /<b>[^<]+<\/b>/.test(r) && /class="acts"/.test(r) && (r.match(/class="small"/g) || []).length === 1), rows.map(r => (r.match(/class="small"/g) || []).length).join());
  run('Object.assign(M, M_BLANK())');
}

// "Request a feature" in the helper: drawn, opened and sent through a small fake page, with a fake network
async function featureRequestTests() {
  console.log('Request a feature (helper box)');
  const t = load(), ctx = t.__ctx, run = js => vm.runInContext(js, ctx), URL_SET = 'https://script.example/exec';
  let els = {}, posts = [], toasts = [], stored = 0, respond = null, timers = [];
  const root = id => { let html = ''; const own = {};
    return { get innerHTML() { return html; }, set innerHTML(v) { html = v; for (const k in own) { own[k].isConnected = false; delete els['#' + k]; delete own[k]; }
      for (const m of v.matchAll(/<\w+[^>]*? id="([^"]+)"[^>]*>/g)) els['#' + m[1]] = own[m[1]] = { isConnected: true, value: '', disabled: false, readOnly: false, textContent: '', className: '', focus() {} }; } }; };
  const helper = root(), modal = root();
  ctx.document.querySelector = s => s === '#helperRoot' ? helper : s === '#modalRoot' ? modal : els[s] || null;
  ctx.localStorage = ctx.sessionStorage = { getItem: () => null, setItem() { stored++; } };
  ctx.AbortController = AbortController;
  ctx.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; }; ctx.clearTimeout = () => {};
  ctx.fetch = (url, opt) => { posts.push({ url, opt, body: JSON.parse(opt.body) }); return respond(opt); };
  ctx.__toast = m => toasts.push(m); run('toast = __toast');
  const reply = body => async () => ({ json: async () => JSON.parse(body) });
  const open = (step, advising) => { run(`S.step = ${step}; S.advising = ${advising}; S.week = false; S.hub = false; X.on = false; H.open = true; drawHelper()`); els['#hRequest'].onclick(); };
  const send = text => { els['#rqText'].value = text; return els['#rqForm'].onsubmit({ preventDefault() {} }); };
  const msg = () => els['#rqMsg'].textContent, said = /not sent.*try again/i;
  run('Object.assign(M, M_BLANK())'); analyze(t, t.SAMPLE); run('buildMap()');

  run(`REQUESTS.url = ''; S.step = 4; S.hub = false; H.open = true; drawHelper()`);
  check('with no address set, the helper has no “Request a feature” button', /id="hClose"/.test(helper.innerHTML) && !/Request a feature/.test(helper.innerHTML));
  run(`REQUESTS.url = '${URL_SET}'; drawHelper()`);
  check('with an address set, the helper has the button', /<button[^>]*id="hRequest"[^>]*>Request a feature<\/button>/.test(helper.innerHTML));
  const ui = ['index.html', ...fs.readdirSync(ROOT).filter(f => f.endsWith('.js'))].filter(f => /email feedback/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  check('“Email feedback” is gone from the whole app', !/email feedback|mailto:/i.test(helper.innerHTML) && !ui.length, ui.join());

  open(4, false);
  const box = modal.innerHTML, visible = [...box.matchAll(/<(?:input|textarea|select)[^>]*>/g)].map(m => m[0]).filter(x => !/tabindex="-1"/.test(x));
  check('the box has a heading, one labelled field (1000 characters), the privacy line and Send', /<h2>Request a feature<\/h2>/.test(box) && visible.length === 1 && /maxlength="1000"/.test(visible[0]) && /<label for="rqText">/.test(box) && box.includes('Sent to the CampusPath team with the name of the page you’re on. Please leave out your name, student ID and DARS.') && /type="submit"[^>]*>Send</.test(box), visible.join());
  check('the bot trap is hidden from screen readers and the Tab key', /<div class="sr" aria-hidden="true"><input[^>]*name="website"[^>]*tabindex="-1"/.test(box));

  respond = reply('{"ok":true}');
  await send('   \n ');
  check('an empty request isn’t sent, and says so', posts.length === 0 && msg().length > 0);
  let going = send('  Dark mode, please  ');
  check('Send is off while a request is on its way', els['#rqSend'].disabled === true);
  await send('Dark mode, please'); await going;
  check('a second click while sending doesn’t send twice', posts.length === 1, posts.length);
  check('{ ok: true } shows it was sent, clears the box and turns Send back on', /^Sent/.test(msg()) && els['#rqText'].value === '' && els['#rqSend'].disabled === false, msg());
  const { url, opt, body } = posts[0], type = Object.entries(opt.headers).map(([k, v]) => k.toLowerCase() + ': ' + v).join();
  check('the post holds only the text, the page name and the empty bot trap', JSON.stringify(body) === JSON.stringify({ text: 'Dark mode, please', page: 'Graduation Map', website: '' }), opt.body);
  check('it goes to the set address as plain text (no preflight), without cookies', url === URL_SET && opt.method === 'POST' && type === 'content-type: text/plain;charset=utf-8' && opt.credentials === 'omit', type);
  open(4, true); await send('A checklist');
  check('from the Advisor page, the page name is “Advisor”', posts[1].body.page === 'Advisor', posts[1].body.page);

  const failures = { 'a network error': async () => { throw new TypeError('Failed to fetch'); }, 'a reply that isn’t JSON': reply('<html>Sign in</html>'), '{ ok: false }': reply('{"ok":false,"error":"empty"}'), 'JSON without ok': reply('{"status":"running"}'), 'a null reply': reply('null'), '{ ok: "true" } (not a real true)': reply('{"ok":"true"}') };
  for (const [name, r] of Object.entries(failures)) {
    open(4, false); respond = r; await send('Keep my words');
    check(`${name}: says it was not sent and keeps the text`, said.test(msg()) && els['#rqText'].value === 'Keep my words' && els['#rqSend'].disabled === false, msg());
  }
  open(4, false); timers = []; respond = o => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('aborted'))));
  going = send('Slow one'); const limit = timers.find(x => x.ms === 15000); if (limit) { limit.fn(); await going; }
  check('no reply in 15 seconds counts as not sent', !!limit && said.test(msg()) && els['#rqText'].value === 'Slow one');

  for (const [ok, want] of [[true, /^Sent/], [false, said]]) {
    open(4, false); toasts = []; let answer; respond = () => new Promise(done => { answer = done; });
    going = send('Closed early'); run('closeModal()'); answer({ json: async () => ({ ok }) });
    const threw = await going.then(() => '', e => String(e));
    check(`closing the box before a ${ok ? 'good' : 'bad'} reply is safe, and a short message says how it went`, !threw && toasts.length === 1 && want.test(toasts[0]), threw || toasts.join());
  }
  check('nothing about requests is saved in the browser', stored === 0);
}

// The Apps Script the owner pastes into the sheet, run against a fake Google Sheet
function appsScriptTests() {
  console.log('Request a feature (Apps Script: tools/feature-requests/Code.gs)');
  const sheetApp = (rows, maxRows = 1000) => {                               // rows: null = the tab doesn't exist yet
    const make = (cells, max) => ({ cells, fmt: {}, getLastRow: () => cells.length, getMaxRows: () => max, insertRowAfter() { max++; }, appendRow(r) { cells.push([...r]); },
      getRange(r, c, n, w) { if (r + n - 1 > max) throw new Error('The coordinates of the range are outside the dimensions of the sheet.'); const at = this;
        return { getValues: () => cells.slice(r - 1, r - 1 + n).map(x => x.slice(c - 1, c - 1 + w)), setNumberFormats(f) { f.forEach((x, i) => { at.fmt[r + i] = x; }); },
          setValues(v) { v.forEach((x, i) => { cells[r - 1 + i] = [...x]; (at.fmtAtWrite = at.fmtAtWrite || {})[r + i] = at.fmt[r + i]; }); } }; } });
    const tabs = rows ? { Requests: make(rows, maxRows) } : {}, log = { locked: 0, freed: 0 };
    const ctx = { console: { error() {} }, Date, SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: n => tabs[n] || null, insertSheet: n => (tabs[n] = make([], 1000)) }) },
      LockService: { getScriptLock: () => ({ tryLock: () => { log.locked++; return !log.busy; }, releaseLock: () => { log.freed++; } }) },
      ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType(m) { this.m = m; return this; } }) } };
    vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'tools', 'feature-requests', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
    const raw = e => { const o = ctx.doPost(e); return o.m === 'json' ? JSON.parse(o.s) : null; };
    return { tabs, log, raw, post: b => raw({ postData: { contents: JSON.stringify(b) } }), get: () => ctx.doGet({ parameter: {} }).s, rows: () => (tabs.Requests ? tabs.Requests.cells.slice(1) : []) };
  };
  const HEAD = ['Received', 'Page', 'Request', 'Status'], good = { text: '  Dark mode  ', page: 'Advisor', website: '' };
  { const a = sheetApp(null), r = a.post(good), row = a.rows()[0] || [];
    check('the first request makes the Requests tab with its header, then the row', r.ok === true && a.tabs.Requests.cells[0].join() === HEAD.join() && a.rows().length === 1 && Object.prototype.toString.call(row[0]) === '[object Date]' && row.slice(1).join('|') === 'Advisor|Dark mode|new', JSON.stringify(a.rows()));
    a.post({ ...good, text: 'Another', page: 'P'.repeat(60) });
    check('the next one is added below, with the page name cut to 40 characters', a.rows().length === 2 && a.rows()[1][1] === 'P'.repeat(40) && a.rows()[0][2] === 'Dark mode');
    check('every write is locked, and the lock is always released', a.log.locked === 2 && a.log.freed === 2); }
  { const a = sheetApp(null), bad = ['=IMPORTXML("http://x.example","//a")', '+1+1', '-1+1', '@SUM(A1)', '\t=1+1', '\r=1+1'];
    bad.forEach(x => a.post({ text: x, page: x, website: '' }));
    check('text or a page name that looks like a formula is stored as plain text', a.rows().length === bad.length && a.rows().every((r, i) => [r[1], r[2]].every(v => v[0] === "'" && v.includes(bad[i].trim()))) && a.rows().every((_, i) => a.tabs.Requests.fmtAtWrite[i + 2].slice(1).join() === '@,@,@'), JSON.stringify(a.rows().map(r => r[2]))); }
  { const a = sheetApp([HEAD]), r = a.post({ ...good, website: 'http://spam.example' });
    check('a filled bot trap gets { ok: true } but stores nothing', r.ok === true && a.rows().length === 0); }
  { const a = sheetApp([HEAD]);
    check('empty, missing and non-text requests are turned down', [{ ...good, text: ' \n ' }, { page: 'Advisor' }, { ...good, text: { a: 1 } }].every(b => a.post(b).ok === false) && a.rows().length === 0);
    check('1001 characters is too long; 1000 is stored', a.post({ ...good, text: 'x'.repeat(1001) }).ok === false && a.rows().length === 0 && a.post({ ...good, text: 'x'.repeat(1000) }).ok === true && a.rows().length === 1);
    check('a broken post (no body, not JSON, null) gets { ok: false }, not a crash', [undefined, {}, { postData: { contents: '{nope' } }, { postData: { contents: 'null' } }].every(e => a.raw(e).ok === false) && a.rows().length === 1); }
  { const day = (n, d) => Array.from({ length: n }, () => [d, 'Advisor', 'x', 'new']), old = new Date(Date.now() - 3 * 864e5);
    const a = sheetApp([HEAD, ...day(300, old), ...day(199, new Date())]);
    check('200 a day: the 200th of today is stored, the 201st is turned down, older days don’t count', a.post(good).ok === true && a.post(good).ok === false && a.rows().length === 500, a.rows().length); }
  { const a = sheetApp([HEAD, [new Date(), 'Advisor', 'x', 'new']], 2);
    check('a full tab grows instead of failing', a.post(good).ok === true && a.rows().length === 2); }
  { const a = sheetApp([HEAD]); a.log.busy = true;
    check('when the sheet is busy, nothing is stored and the site is told', a.post(good).ok === false && a.rows().length === 0); }
  { const a = sheetApp([HEAD, [new Date(), 'Advisor', 'SECRET IDEA', 'new']]), s = a.get();
    check('opening the address only says it’s running: no stored text, and never { ok: true }', JSON.stringify(JSON.parse(s)) === '{"status":"running"}', s); }
}

appsScriptTests();
featureRequestTests().then(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
