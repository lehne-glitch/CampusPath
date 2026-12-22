/* =====================================================================
   EXPLORE MAJORS — for prospective students, no DARS needed
   Shows PSU's official four-year degree maps (data/psu-degree-maps.js) as
   published. Nothing is personalized here: it's PSU's suggested plan for a
   new student, and CampusPath doesn't add or change classes in it.
   ===================================================================== */
'use strict';
const X = { on: false, q: '', deg: 'all', field: 'all', title: null, quiz: false, picks: {} };   // picks: question id → answer index, in memory only
const DEG_SHORT = { 'Bachelor of Arts': 'B.A.', 'Bachelor of Science': 'B.S.', 'Bachelor of Fine Arts': 'B.F.A.', 'Bachelor of Music': 'B.M.' };
const exploreMaps = () => { const D = campus().degreeMaps && campus().degreeMaps(); return D ? D.maps : []; };
// open a major's plan (title) or go back to the list (null). Leaving the list remembers where you were; coming back returns
// there and focuses the plan you'd opened. "← All majors" and the browser's Back (hub.js) both come through here.
function exploreShow(title) {
  if (title && X.on && !X.title) X.from = { title, y: scrollY };
  const back = !title && X.from; X.on = true; X.title = title; render();
  if (!back) { scrollTo(0, 0); return; }
  scrollTo(0, back.y); X.from = null;
  const b = document.querySelector(`[data-xopen="${back.title.replace(/["\\]/g, '\\$&')}"]`); if (b && b.focus) b.focus({ preventScroll: true });
}
function openExplore() { X.on = true; X.title = null; render(); scrollTo(0, 0); }
function closeExplore() { X.on = false; X.title = null; render(); scrollTo(0, 0); }

// Fields of study, so students can browse by clicking as well as searching. PSU's degree map pages don't name a field,
// so these groups are CampusPath's own, by the program's name; a program not listed lands in "Other programs".
const EXPLORE_FIELDS = [
  ['arts', 'Arts, design and music', /^(Architecture|Art\b|Art &|Art:|Art History|Art Practice|Cultural History of the Arts|Film|Music|Sonic Arts|Theater Arts|Social Justice and the Arts)/],
  ['business', 'Business and economics', /^(Business|Economics|Quantitative Economics)/],
  ['tech', 'Computing, engineering and math', /^(Artificial Intelligence|Computer|Data Science|Linguistics & Computer Science|Mathematics|.*Engineering)/],
  ['science', 'Natural and environmental sciences', /^(Biology|Chemistry|Earth Science|Geology|Environmental S|Science$|Physics)/],
  ['health', 'Health and human services', /^(Public Health|Speech and Hearing|Human Services|Social Work|Child, Youth|Applied Health)/],
  ['education', 'Education', /^(Elementary Education|Special Education)/],
  ['social', 'Social sciences, policy and communication', /^(Anthropology|Psychology|Sociology|Geography|Criminology|Community, Urban|Urban and Public|Conflict Resolution|Social Science|Political Science|International & Global|Communication)/],
  ['humanities', 'Humanities, languages and culture', /^(Applied Linguistics|Arts and Letters|English|Creative Writing|History|Philosophy|Judaic|Liberal Studies|World Languages|Black Studies|Chicanx|Indigenous Nations|Sexuality, Gender|Women's Studies)/],
];
const exploreField = name => { const n = String(name).replace(/\s*\(.*\)$/, ''); const f = EXPLORE_FIELDS.find(([, , re]) => re.test(n)); return f ? f[0] : 'other'; };
const exploreFieldName = id => (EXPLORE_FIELDS.find(f => f[0] === id) || [0, 'Other programs'])[1];

// The interest quiz: each answer points to one or more EXPLORE_FIELDS groups. CampusPath's own suggestions, not PSU's.
// Picked answers act like choosing those fields in Browse by field (their union); nothing goes in the URL or storage.
const QUIZ = [
  { id: 'work', q: 'What kind of work sounds most like you?', answers: [
    { label: 'Making or performing things', fields: ['arts'] }, { label: 'Building, coding or solving puzzles', fields: ['tech'] },
    { label: 'Running or growing a business', fields: ['business'] }, { label: 'Helping people directly', fields: ['health', 'education'] }] },
  { id: 'classes', q: 'Which classes did you enjoy most?', answers: [
    { label: 'Math and computers', fields: ['tech'] }, { label: 'Science labs', fields: ['science'] }, { label: 'English, history or languages', fields: ['humanities'] },
    { label: 'Art, music or theater', fields: ['arts'] }, { label: 'Social studies or psychology', fields: ['social'] }] },
  { id: 'place', q: 'Where would you like to spend a workday?', answers: [
    { label: 'Studio or stage', fields: ['arts'] }, { label: 'Lab or outdoors', fields: ['science'] }, { label: 'Office or startup', fields: ['business', 'tech'] },
    { label: 'Classroom', fields: ['education'] }, { label: 'Community, clinic or agency', fields: ['health', 'social'] }] },
  { id: 'change', q: 'What do you want your work to change?', answers: [
    { label: 'How people understand ideas and culture', fields: ['humanities'] }, { label: 'Health and wellbeing', fields: ['health'] },
    { label: 'Fairness, policy and communities', fields: ['social'] }, { label: 'Kids’ and learners’ futures', fields: ['education'] },
    { label: 'The planet', fields: ['science'] }, { label: 'How things work', fields: ['tech'] }] },
];
const quizFields = () => new Set(QUIZ.flatMap(q => X.picks[q.id] == null ? [] : q.answers[X.picks[q.id]].fields));
// the fields the list shows: the quiz's picks, else the Browse by field choice; null means every field
function exploreFieldSet() { const quiz = quizFields(); return quiz.size ? quiz : X.field === 'all' ? null : new Set([X.field]); }

// PSU programs whose map page has several versions, which CampusPath can't show as one plan
const explorePages = () => campus().degreeMapPages || [];
function exploreResults(fields) {
  const words = dmNorm(X.q).split(' ').filter(Boolean), groups = new Map(), inFields = n => !fields || fields.has(exploreField(n));
  for (const m of exploreMaps()) {
    if (X.deg !== 'all' && (DEG_SHORT[m.degree] || 'other') !== X.deg && !(X.deg === 'other' && !['B.A.', 'B.S.'].includes(DEG_SHORT[m.degree]))) continue;
    if (!words.every(w => dmNorm(m.program).split(' ').some(x => x.startsWith(w)))) continue;
    if (!inFields(m.program)) continue;
    if (!groups.has(m.program)) groups.set(m.program, []); groups.get(m.program).push(m);
  }
  const links = explorePages().filter(([n]) => words.every(w => dmNorm(n).split(' ').some(x => x.startsWith(w))) && inFields(n));
  return { groups: [...groups].sort((a, b) => a[0].localeCompare(b[0])), links };
}
// what the list shows. When the quiz's fields match nothing (with the search and degree), it shows every field instead (missed)
function exploreShown() {
  const r = exploreResults(exploreFieldSet()), none = x => !x.groups.length && !x.links.length;
  if (!quizFields().size || !none(r)) return { ...r, missed: false };
  const all = exploreResults(null); return none(all) ? { ...r, missed: false } : { ...all, missed: true };
}
function exploreSummary() {
  const { groups, links, missed } = exploreShown(), names = [...groups.map(g => g[0]), ...links.map(l => l[0])];
  const n = new Set(names.map(x => x.replace(/\s*\(.*\)$/, ''))).size, m = new Set(names.map(exploreField)).size;
  return `${missed ? 'Nothing lined up with those answers. ' : ''}Showing ${n} major${n === 1 ? '' : 's'} in ${m} field${m === 1 ? '' : 's'}`;
}
function exploreList() {
  const { groups, links, missed } = exploreShown();
  if (!groups.length && !links.length) return `<p class="small">No PSU majors match “${esc(X.q)}”${X.field !== 'all' && !quizFields().size ? ` in ${esc(exploreFieldName(X.field))}` : ''}. Try a subject, like “business” or “biology,” or pick another field.</p>`;
  const cards = [...groups.map(([name, maps]) => ({ name, html: `<div class="card xcard"><b class="h3">${esc(name)}</b><div class="xbtns">${maps.map(m => `<button class="btn xplan" data-xopen="${esc(m.title)}" aria-label="Open the ${esc(name)} ${DEG_SHORT[m.degree] || esc(m.degree || '')} 4-year plan">${DEG_SHORT[m.degree] || esc(m.degree || 'Map')} 4-year plan <span aria-hidden="true">→</span></button>`).join('')}</div></div>` })),
    ...links.map(([n, u]) => ({ name: n, html: `<div class="card xcard"><b class="h3">${esc(n)}</b><div class="xbtns"><a class="btn xplan" href="${esc(u)}" target="_blank" rel="noopener">See PSU’s page <span aria-hidden="true">↗</span></a></div></div>` }))];
  const ids = [...EXPLORE_FIELDS.map(f => f[0]), 'other'];
  const secs = ids.map(id => { const list = cards.filter(c => exploreField(c.name) === id).sort((a, b) => a.name.localeCompare(b.name)); if (!list.length) return '';
    return `<section class="xsec" aria-labelledby="xf-${id}"><h2 class="h3 xfh" id="xf-${id}">${esc(exploreFieldName(id))} <span class="small">${new Set(list.map(c => c.name.replace(/\s*\(.*\)$/, ''))).size}</span></h2><div class="xgrid">${list.map(c => c.html).join('')}</div></section>`; }).join('');
  return (missed ? `<div class="note xmiss"><span>${ic('compass')}</span><span>Nothing lined up with those answers, which is common. Here are all PSU majors; try Browse by field or change an answer.</span></div>` : '') + secs;
}
function exploreFieldChips() {
  const all = [...exploreMaps().map(m => m.program), ...explorePages().map(([n]) => n)], count = id => new Set(all.filter(n => exploreField(n) === id).map(n => n.replace(/\s*\(.*\)$/, ''))).size;
  const ids = [...EXPLORE_FIELDS.map(f => f[0]), ...(count('other') ? ['other'] : [])], set = exploreFieldSet(), on = id => id === 'all' ? !set : !!set && set.has(id);
  return `<div class="chips xfields" role="group" aria-label="Browse by field"><button class="pill lg ${on('all') ? 'on' : ''}" data-xfield="all" aria-pressed="${on('all')}">All fields</button>${ids.map(id => `<button class="pill lg ${on(id) ? 'on' : ''}" data-xfield="${id}" aria-pressed="${on(id)}">${esc(exploreFieldName(id))} <span class="small">${count(id)}</span></button>`).join('')}</div>`;
}
function viewExplore() {
  const m = X.title && exploreMaps().find(x => x.title === X.title);
  if (m) return exploreMap(m);
  const n = exploreMaps().length;
  return `<section class="wrap"><div class="head"><div><h1>Explore majors</h1><p>PSU’s official four-year plans. No DARS needed.</p></div><button class="btn ghost" id="xClose">← I have a DARS</button></div>
   ${exploreQuiz()}
   <div class="card" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px">
    <div class="ctrls"><input id="xq" class="sinput" style="max-width:420px" type="search" autocomplete="off" placeholder="Search ${new Set(exploreMaps().map(x => x.program)).size} majors, like “psychology”" aria-label="Search majors" value="${esc(X.q)}">
     ${[['all', 'All degrees'], ['B.A.', 'B.A.'], ['B.S.', 'B.S.'], ['other', 'B.F.A. and B.M.']].map(([v, l]) => `<button class="pill lg ${X.deg === v ? 'on' : ''}" data-xdeg="${v}">${l}</button>`).join('')}</div>
    <div><span class="small"><b style="color:var(--ink)">Browse by field</b></span><div id="xfieldsbox">${exploreFieldChips()}</div></div>
    <p class="small" style="margin:0"><b style="color:var(--ink)">B.A. or B.S.?</b> At PSU a B.A. adds a second language through the 203 level and arts and letters. A B.S. adds math or statistics and lab science. Many majors offer both.</p></div>
   <p class="sr" id="xlive" aria-live="polite"></p>
   <div id="xres">${exploreList()}</div>
   <p class="disclaim">${n} plans copied from PSU’s public degree map pages on ${esc((campus().degreeMaps() || {}).generated || '').slice(0, 10)}. Programs change, so talk with a PSU admissions counselor or advisor before you decide.</p></section>`;
}
// closed: the "Not sure?" note opens it. Open: four questions, each a row of pills, one pick per question
function exploreQuiz() {
  if (!X.quiz) return `<div class="note xquiz"><span>${ic('compass')}</span><span><b>Not sure which major fits you?</b> Answer a few quick questions and the list below narrows to PSU majors worth a look. <button id="xquizOpen">Try the interest quiz</button></span></div>`;
  return `<section class="card xquizbox" aria-labelledby="xquizh" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px">
    <div><h2 class="h3" id="xquizh">Find majors by interest</h2><p class="small" style="margin:2px 0 0">Suggestions from CampusPath, not PSU</p></div>
    ${QUIZ.map(q => `<div role="group" aria-labelledby="xqq-${q.id}"><b id="xqq-${q.id}">${esc(q.q)}</b><div class="chips xfields">${q.answers.map((a, i) => { const on = X.picks[q.id] === i;
      return `<button class="pill lg ${on ? 'on' : ''}" data-xquiz="${q.id}:${i}" aria-pressed="${on}">${esc(a.label)}</button>`; }).join('')}</div></div>`).join('')}
    <div><button class="tlink" id="xquizClear">Clear answers</button></div></section>`;
}
// after a quiz answer: redraw the field pills and the list in place, so focus stays on the pill and the live line is read out
function exploreQuizChanged() {
  document.querySelectorAll('[data-xquiz]').forEach(b => { const [q, i] = b.dataset.xquiz.split(':'), on = X.picks[q] === +i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#xfieldsbox').innerHTML = exploreFieldChips(); $('#xres').innerHTML = exploreList(); bindExplore();
  $('#xlive').textContent = exploreSummary();
}
function exploreCell([text, cr]) {
  const codes = dmCodes(text), one = codes.length === 1 ? course(codes[0]) || course(codes[0] + 'Z') : null, kind = codes.length ? 'code' : dmKind(text);
  const color = { code: 'var(--primary)', fyi: 'var(--purple)', sinq: 'var(--purple)', cluster: 'var(--purple)', cap: 'var(--purple)', lang: 'var(--teal)', free: 'var(--border)', majorel: 'var(--warning)' }[kind] || 'var(--slate)';
  const inner = `<span class="mt"><b>${esc(text)}</b>${one ? `<small>${esc(one.t)}</small>` : ''}</span><span class="mcr">${esc(cr)}</span>`;
  return one ? `<button class="mitem xitem" data-xcourse="${esc(one.code)}" style="--k:${color}">${inner}</button>` : codes.length > 1 ? `<button class="mitem xitem" data-xcourses="${esc(codes.join(','))}" style="--k:${color}">${inner}</button>` : `<div class="mitem xitem" style="--k:${color};cursor:default">${inner}</div>`;
}
function exploreMap(m) {
  const years = [...new Set(m.terms.map(t => t.y))].sort(), other = exploreMaps().filter(x => x.program === m.program && x !== m), ord = ['Fall', 'Winter', 'Spring', 'Summer'];
  const full = new Set(m.terms.filter(t => t.s !== 'Summer').map(t => t.y + t.s)).size >= 12;
  return `<section class="wrap"><div class="head"><div><h1>${esc(m.program)}</h1><p>${esc(m.degree || '')} · PSU ${esc(m.catalog || '')} degree map</p></div><div class="acts"><button class="btn ghost" id="xBack">← All majors</button>${other.map(o => `<button class="btn soft" data-xopen="${esc(o.title)}">See the ${DEG_SHORT[o.degree] || esc(o.degree)}</button>`).join('')}<a class="btn ghost" href="${esc(m.url)}" target="_blank" rel="noopener">${m.notes ? 'PSU page and notes ↗' : 'PSU page ↗'}</a></div></div>
   <div class="advisor"><span>${ic('compass')}</span><div><b>One possible plan, not a requirement.</b> PSU says its degree maps show just one way to finish in four years. A bachelor’s degree takes 180 credits (about 15 a term), including 62 upper-division. Transfer, AP or IB credit changes the plan.${m.catalog && m.catalog !== '2026-27' ? ` This is PSU’s ${esc(m.catalog)} map; a newer one wasn’t posted when we checked.` : ''}${full ? '' : ' PSU’s page doesn’t list every term for this program.'}</div></div>
   <div class="mlegend"><span><i style="background:var(--primary)"></i>Classes for the major or degree</span><span><i style="background:var(--purple)"></i>University Studies or Honors</span><span><i style="background:var(--teal)"></i>Second language</span><span><i style="background:var(--warning)"></i>Electives you choose</span><span><i style="background:var(--slate)"></i>Other requirements</span><span>Select a class for its description</span></div>
   ${years.map(y => `<div class="myear"><div class="cap">Year ${y}</div><div class="mgridrow">${m.terms.filter(t => t.y === y).sort((a, b) => ord.indexOf(a.s) - ord.indexOf(b.s)).map(t => `<div class="mterm"><div class="mth"><b>${t.s}</b><span class="small">${t.total ? esc(t.total) + ' cr.' : ''}</span></div>${t.items.map(exploreCell).join('')}</div>`).join('')}</div></div>`).join('')}
   ${typeof mtmBlock === 'function' ? mtmBlock(m.program, m.degree) : ''}
   ${m.notes ? `<div class="card"><h2 class="h2">PSU’s notes</h2><p class="small" style="margin:8px 0 0">See the notes for this plan on <a href="${esc(m.url)}" target="_blank" rel="noopener">PSU’s page ↗</a>.</p></div>` : ''}
   <p class="disclaim">Shown as PSU publishes it. Once you’re a student, paste your DARS to get a plan built from your own classes.</p></section>`;
}
function exploreCourse(codes) {
  const list = codes.map(c => course(c) || course(c + 'Z')).filter(Boolean); if (!list.length) { toast('PSU’s Bulletin doesn’t list that class'); return; }
  openModal(`<div class="mhead"><h2 style="margin:0;font:800 24px/30px 'Open Sans',sans-serif">${list.length > 1 ? 'Classes' : esc(list[0].code)}</h2><button class="x" data-close aria-label="Close">✕</button></div>
   ${list.map(c => `<div class="blk"><div class="cap">${esc(c.code)} · ${c.min === c.max ? c.cr : c.min + '–' + c.max} credits</div><b class="h3">${esc(c.t)}</b><p>${esc(c.d || 'No description in the Bulletin.')}</p>${c.preText ? `<p class="small">Prerequisite: ${esc(c.preText)}</p>` : ''}${matesOf(c.code).length ? `<p class="small">Taken with: ${matesOf(c.code).slice(0, 3).map(esc).join(' or ')}</p>` : ''}${seasonsLabel(c.code) ? `<p class="small">Usually offered: ${seasonsLabel(c.code)}</p>` : ''}</div>${typeof ccnBlock === 'function' ? ccnBlock(c.code) : ''}`).join('')}
   <div class="src">From PSU’s 2026–27 Bulletin and Course Projections Guide.</div>`);
}
function bindExplore() {
  const c = $('#xClose'); if (c) c.onclick = closeExplore;
  const b = $('#xBack'); if (b) b.onclick = () => exploreShow(null);
  const open = () => document.querySelectorAll('[data-xopen]').forEach(e => e.onclick = () => exploreShow(e.dataset.xopen));
  open();
  document.querySelectorAll('[data-xdeg]').forEach(e => e.onclick = () => { X.deg = e.dataset.xdeg; render(); });
  document.querySelectorAll('[data-xfield]').forEach(e => e.onclick = () => { X.field = e.dataset.xfield; X.picks = {}; const y = scrollY; render(); scrollTo(0, y); const f = document.querySelector(`[data-xfield="${X.field}"]`); if (f) f.focus(); });
  document.querySelectorAll('[data-xcourse]').forEach(e => e.onclick = () => exploreCourse([e.dataset.xcourse]));
  document.querySelectorAll('[data-xcourses]').forEach(e => e.onclick = () => exploreCourse(e.dataset.xcourses.split(',')));
  const qo = $('#xquizOpen'); if (qo) qo.onclick = () => { X.quiz = true; const y = scrollY; render(); scrollTo(0, y); const p = document.querySelector('[data-xquiz]'); if (p) p.focus(); };
  document.querySelectorAll('[data-xquiz]').forEach(e => e.onclick = () => { const [q, i] = e.dataset.xquiz.split(':'); X.picks[q] = X.picks[q] === +i ? null : +i; X.field = 'all'; exploreQuizChanged(); });
  const qc = $('#xquizClear'); if (qc) qc.onclick = () => { X.picks = {}; exploreQuizChanged(); };
  const q = $('#xq'); if (q) q.oninput = () => { X.q = q.value; $('#xres').innerHTML = exploreList(); open(); };
}
