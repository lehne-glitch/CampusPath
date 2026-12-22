/* =====================================================================
   GPA CALCULATOR (#gpa)
   Works with a DARS (starts from PSU's own GPA totals and the graded
   classes in the report) or without one (the student types classes or
   their current GPA). Uses PSU's grading rules from the 2026–27 Bulletin,
   cited on the page; where the Bulletin is silent, the page says so and
   says what CampusPath does instead. Grades live only in this page's
   memory: nothing is saved or sent.
   ===================================================================== */
'use strict';
const GPA_RULES = {
  url: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/undergraduate-studies/grading-system-for-undergraduates',
  standingUrl: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/undergraduate-studies/academic-standing-policy',
  degreeUrl: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/undergraduate-studies/degree-requirements',
  retrieved: '2026-12-03',
};
// Bulletin: "A plus grade increases the points by 0.33, a minus decreases it by 0.33"
const GP = { A: 4, 'A-': 3.67, 'B+': 3.33, B: 3, 'B-': 2.67, 'C+': 2.33, C: 2, 'C-': 1.67, 'D+': 1.33, D: 1, 'D-': 0.67, F: 0 };
const LETTERS = Object.keys(GP);
// marks that carry no grade points, and why (Bulletin wording where it has some)
const NO_GPA = { P: 'Pass: not used in GPA', NP: 'No pass: not used in GPA', I: 'Incomplete: not in GPA until it’s finished (an unfinished I becomes F or NP after a year)', X: 'No basis for grade: no credit, not in GPA', M: 'Missing grade: no credit, not in GPA', W: 'Withdrawal: no grade points (the Bulletin doesn’t say so outright)', AU: 'Audit: no grade points (the Bulletin doesn’t say)', IP: 'In progress: not graded yet', RE: 'Registered: not graded yet' };
const LOW_FIRST = ['D+', 'D', 'D-', 'F'];                  // a first PSU attempt with one of these leaves the GPA when the class is repeated at PSU
// PSU truncates: "The GPA calculation is truncated at two decimal points (i.e. rounding up is not used)"
const trunc2 = x => Math.floor(x * 100 + 1e-7) / 100;
const gfmt = x => (x == null || isNaN(x) ? '—' : trunc2(x).toFixed(2));
const G = { on: false, mode: null, base: 'classes', gpaIn: '', hrsIn: '', past: [], plan: [], target: '3.00', tkind: 'cum', left: '', planFor: null };
const blankRow = () => ({ name: '', cr: '4', grade: '', rep: '' });

/* ---------- the student's record ---------- */
// graded PSU classes in the DARS, each once (a DARS can list a class under more than one requirement)
function darsGraded() {
  const P = S.profile, seen = new Set(), out = [];
  (P && P.rows || []).forEach(r => {
    const k = [r.term && r.term.season, r.term && r.term.year, r.subj, r.num, r.grade, r.cr].join('|'); if (seen.has(k)) return; seen.add(k);
    out.push({ ...r, key: k, name: r.code || `${r.subj} ${r.num}`, course: `${r.subj} ${r.num}` });
  });
  return out.sort((a, b) => tkey(a.term) - tkey(b.term));
}
// PSU's repeat rule on a list of attempts ({course, grade, cr, psu}): which ones count
function applyRepeats(list) {
  const by = {}; list.forEach(r => { if (r.psu && GP[r.grade] != null) (by[r.course] = by[r.course] || []).push(r); });
  Object.values(by).forEach(at => { if (at.length > 1 && LOW_FIRST.includes(at[0].grade)) at[0].replaced = true; });
  return list;
}
function sumRows(list) { let h = 0, p = 0; list.forEach(r => { if (r.psu && GP[r.grade] != null && !r.replaced && +r.cr > 0) { h += +r.cr; p += +r.cr * GP[r.grade]; } }); return { h, p }; }
const whyOut = r => r.replaced ? 'Replaced by a later attempt (PSU repeat rule)' : !r.psu ? (r.src === 'AP' || r.src === 'IB' || r.src === 'CLEP' ? 'Exam credit: no PSU grade' : 'Transfer credit: not in your PSU GPA') : NO_GPA[r.grade] || (/^T/.test(r.grade) ? 'Transfer credit: not in your PSU GPA' : 'No grade points');
// the starting point: PSU's own totals from the DARS when it has them, otherwise the classes
function gpaBase() {
  if (G.mode === 'dars') {
    const P = S.profile, rows = applyRepeats(darsGraded().map(r => ({ ...r, psu: r.src === 'psu' && !/^T/.test(r.grade) }))), calc = sumRows(rows);
    if (P.gpaHours && P.gpaPoints != null) return { h: P.gpaHours, p: P.gpaPoints, src: 'dars', rows, calc };
    return { h: calc.h, p: calc.p, src: 'rows', rows, calc };
  }
  if (G.base === 'totals') { const g = parseFloat(G.gpaIn), h = parseFloat(G.hrsIn); return g >= 0 && g <= 4 && h > 0 ? { h, p: g * h, src: 'typed' } : { h: 0, p: 0, src: 'none' }; }
  const rows = applyRepeats(G.past.map(r => ({ course: r.name.trim().toUpperCase() || Math.random(), grade: r.grade, cr: r.cr, psu: true, name: r.name }))), s = sumRows(rows);
  return { h: s.h, p: s.p, src: s.h ? 'classes' : 'none', rows };
}
// this term's planned classes, with repeats taken out of the base where PSU's rule says so
function gpaTerm(base) {
  let bh = base.h, bp = base.p; const notes = [], graded = [], open = [];
  G.plan.forEach(r => {
    const cr = +r.cr || 0; if (cr <= 0) return;
    if (GP[r.grade] != null) graded.push({ cr, gp: GP[r.grade] }); else if (!r.grade) open.push(cr);
    if (!r.rep) return;
    let prev = null, first = false;
    if (G.mode === 'dars') { const all = (base.rows || []).filter(x => x.psu && x.course === r.rep && GP[x.grade] != null); prev = all[0]; first = all.length === 1; }
    else { prev = { grade: r.rep, cr }; first = true; }
    if (!prev) return;
    if (first && LOW_FIRST.includes(prev.grade) && (GP[r.grade] != null || !r.grade)) { bh -= +prev.cr; bp -= +prev.cr * GP[prev.grade]; notes.push(`${r.name || 'Your repeated class'}: the earlier ${prev.grade} leaves your GPA once the repeat is graded (it stays on your transcript).`); }
    else if (first) notes.push(`${r.name || 'Your repeated class'}: the earlier ${prev.grade} still counts, because it was C- or better. Both grades go into your GPA.`);
    else notes.push(`${r.name || 'Your repeated class'}: you’ve taken it more than once already, so this grade is added and every later grade counts.`);
  });
  const th = graded.reduce((s, x) => s + x.cr, 0), tp = graded.reduce((s, x) => s + x.cr * x.gp, 0);
  return { bh, bp, th, tp, open: open.reduce((s, x) => s + x, 0), notes, term: th ? tp / th : null, cum: bh + th ? (bp + tp) / (bh + th) : null };
}
const letterFor = need => LETTERS.slice().reverse().find(l => GP[l] >= need - 1e-9);
function gpaTarget(t) {
  const T = parseFloat(G.target), R = parseFloat(G.left) > 0 ? parseFloat(G.left) : t.open;
  if (!(T > 0 && T <= 4)) return '<p class="small" style="margin:0">Enter a GPA between 0 and 4.00.</p>';
  if (!(R > 0)) return '<p class="small" style="margin:0">Leave a grade blank for the classes you’re still working on, or type how many credits are left to grade, and CampusPath works out what you’d need.</p>';
  const H = G.tkind === 'cum' ? t.bh + t.th : t.th, Pt = G.tkind === 'cum' ? t.bp + t.tp : t.tp, need = (T * (H + R) - Pt) / R, what = G.tkind === 'cum' ? 'cumulative GPA' : 'term GPA';
  if (need <= 0) return `<p style="margin:0"><b>You’d reach a ${T.toFixed(2)} ${what} whatever grades you get in those ${R} credits.</b></p>`;
  if (need <= 4 + 1e-9) { const l = letterFor(need); return `<p style="margin:0"><b>You’d need about ${/^A/.test(l) ? 'an' : 'a'} ${l} average (${need.toFixed(2)}) in ${R} credits</b> to reach a ${T.toFixed(2)} ${what}.</p><p class="small" style="margin:4px 0 0">That’s the average across those credits: some grades can be lower if others are higher. A ${l} is ${GP[l].toFixed(2)} points on PSU’s scale.</p>`; }
  const best = (Pt + 4 * R) / (H + R);
  let more = ''; if (G.tkind === 'cum' && T < 4) { const n = Math.ceil((T * H - Pt) / (4 - T)); if (n > 0) more = ` At straight A’s, it would take about <b>${n} graded credits</b> in all to get there, so plan on more than one term.`; }
  return `<p style="margin:0"><b>A ${T.toFixed(2)} ${what} isn’t reachable this term.</b> Even straight A’s in ${R} credits would bring it to ${gfmt(best)}.${more}</p>`;
}

/* ---------- the page ---------- */
const gradeSel = (v, i, list, label) => `<select class="ctl gsel" data-${list}grade="${i}" aria-label="${label}"><option value="">${list === 'plan' ? 'Not graded yet' : 'Grade'}</option>${[...LETTERS, 'P', 'NP', 'W', 'I', 'X'].map(g => `<option ${v === g ? 'selected' : ''}>${g}</option>`).join('')}</select>`;
function planRows(base) {
  const prior = G.mode === 'dars' ? [...new Set((base.rows || []).filter(r => r.psu && GP[r.grade] != null).map(r => r.course))] : [];
  return G.plan.map((r, i) => `<div class="grow"><input class="ctl gname" data-planname="${i}" value="${esc(r.name)}" placeholder="Class (optional)" aria-label="Class ${i + 1} name">
    <input class="ctl gcr" type="number" min="0" max="12" step="1" data-plancr="${i}" value="${esc(r.cr)}" aria-label="Class ${i + 1} credits"><span class="small">cr.</span>${gradeSel(r.grade, i, 'plan', `Class ${i + 1} expected grade`)}
    <select class="ctl grep" data-planrep="${i}" aria-label="Class ${i + 1}: repeating a PSU class?"><option value="">Not a repeat</option>${G.mode === 'dars' ? prior.map(c => `<option value="${esc(c)}" ${r.rep === c ? 'selected' : ''}>Repeat of ${esc(c)}</option>`).join('') : LETTERS.map(g => `<option value="${g}" ${r.rep === g ? 'selected' : ''}>Repeat: earlier ${g}</option>`).join('')}</select>
    <button class="gx" data-plandel="${i}" aria-label="Remove class ${i + 1}">✕</button></div>`).join('');
}
function viewGpa() {
  const P = S.profile, hasDars = !!(P && (P.rows || []).length);
  if (!G.mode) G.mode = hasDars ? 'dars' : 'manual';
  if (hasDars && G.seen !== P) { G.seen = P; G.mode = 'dars'; }       // a newly loaded DARS becomes the starting point
  if (G.mode === 'dars' && !hasDars) G.mode = 'manual';
  if (G.mode === 'dars' && G.planFor !== P) {                   // this term: start from the classes in progress on the DARS
    G.planFor = P; const ip = darsGraded().filter(r => r.st === 'ip' && r.src === 'psu');
    G.plan = ip.length ? ip.map(r => ({ name: r.name, cr: String(r.cr), grade: '', rep: '' })) : [blankRow(), blankRow(), blankRow()];
  }
  if (!G.plan.length) G.plan = [blankRow(), blankRow(), blankRow()];
  if (G.mode === 'manual' && !G.past.length) G.past = [blankRow(), blankRow()];
  const base = gpaBase(), back = P ? FLOW_HASH[S.step - 1] : '#home';
  return `<section class="wrap gpa">
   <div class="head"><div><h1>GPA calculator</h1><p>Your PSU GPA and “what if” grades for this term, using PSU’s grading rules. Nothing you type is saved or sent.</p></div>
    <div class="ctrls"><a class="btn ghost" href="${back}">← ${P ? 'Back to my plan' : 'Home'}</a></div></div>
   ${hasDars ? `<div class="seg gseg" role="group" aria-label="Start from"><button class="${G.mode === 'dars' ? 'on' : ''}" data-gmode="dars" aria-pressed="${G.mode === 'dars'}">From my DARS</button><button class="${G.mode === 'manual' ? 'on' : ''}" data-gmode="manual" aria-pressed="${G.mode === 'manual'}">Type my own</button></div>` : `<div class="note"><span>${ic('file')}</span><span>No DARS loaded, so type your classes or your current GPA below. <a href="#plan">Paste your DARS</a> to start from your record instead.</span></div>`}
   <div class="ggrid">
    <div class="card gcard2"><h2 class="h2">Where you are now</h2>${G.mode === 'dars' ? recordDars(base) : recordManual()}</div>
    <div class="card gcard2"><h2 class="h2">This term: what if?</h2>
     <p class="small" style="margin:4px 0 10px">Pick the grade you expect for each class. Leave “Not graded yet” for classes you want CampusPath to solve for below.</p>
     <div class="grows">${planRows(base)}</div><button class="btn ghost gadd" id="gAddPlan">+ Add a class</button>
     <div id="gOut" aria-live="polite">${gpaOut(base)}</div>
     <div class="gtarget"><h3 class="h3">What do I need?</h3>
      <div class="gtrow"><label>Reach a <select class="ctl" id="gTkind" aria-label="Which GPA"><option value="cum" ${G.tkind === 'cum' ? 'selected' : ''}>cumulative</option><option value="term" ${G.tkind === 'term' ? 'selected' : ''}>term</option></select> GPA of</label>
       <input class="ctl gcr" id="gTarget" type="number" min="0" max="4" step="0.01" value="${esc(G.target)}" aria-label="Target GPA">
       <label>in <input class="ctl gcr" id="gLeft" type="number" min="0" max="30" step="1" value="${esc(G.left)}" placeholder="${gpaTerm(base).open || ''}" aria-label="Credits still to be graded"> credits still to grade</label></div>
      <div id="gNeed" aria-live="polite">${gpaTarget(gpaTerm(base))}</div></div>
    </div>
   </div>
   ${gpaRulesCard()}
  </section>`;
}
function recordDars(base) {
  const P = S.profile, rows = base.rows, counted = rows.filter(r => r.psu && GP[r.grade] != null && !r.replaced), other = rows.filter(r => !(r.psu && GP[r.grade] != null && !r.replaced) && r.st !== 'ip');
  const terms = []; counted.forEach(r => { const k = tKey(r.term); let t = terms.find(x => x.k === k); if (!t) terms.push(t = { k, h: 0, p: 0 }); t.h += +r.cr; t.p += +r.cr * GP[r.grade]; });
  const cum = base.h ? base.p / base.h : null, diff = base.src === 'dars' && base.calc && Math.abs(base.calc.h - base.h) > 0.01;
  return `<div class="gbig"><b>${gfmt(cum)}</b><span>Cumulative PSU GPA${base.src === 'dars' ? ` · ${base.h.toFixed(2)} GPA credits, ${base.p.toFixed(2)} points` : ''}</span></div>
   <p class="small" style="margin:0 0 10px">${base.src === 'dars' ? `From your DARS${P.prepared ? `, run ${fmtDate(P.prepared)}` : ''}. That’s PSU’s own number, so CampusPath starts from it.` : 'Your DARS didn’t show PSU’s GPA totals, so this is CampusPath’s count of the graded PSU classes it lists. Check it against your transcript.'}${diff ? ` The graded PSU classes your DARS lists add up to ${base.calc.h} credits (GPA ${gfmt(base.calc.p / base.calc.h)}), not PSU’s ${base.h}. A DARS can leave a class out or list one that PSU counts differently, so the term GPAs below may not match PSU’s.` : ''}</p>
   ${terms.length ? `<table class="gtab"><caption class="sr">Term GPAs</caption><thead><tr><th>Term</th><th>GPA credits</th><th>Term GPA</th></tr></thead><tbody>${terms.map(t => `<tr><td>${t.k}</td><td>${t.h}</td><td><b>${gfmt(t.p / t.h)}</b></td></tr>`).join('')}</tbody></table><p class="small" style="margin:4px 0 0">Term GPAs are CampusPath’s count from the classes in your DARS.</p>` : ''}
   <details class="gdet"><summary>Classes counted (${counted.length}) and not counted (${other.length})</summary>
    <ul class="glist">${counted.map(r => `<li><b>${esc(r.name)}</b> ${tKey(r.term)} · ${r.cr} cr. · ${esc(r.grade)} (${GP[r.grade].toFixed(2)})</li>`).join('')}${other.map(r => `<li class="gout"><b>${esc(r.name)}</b> ${r.term ? tKey(r.term) : ''} · ${r.cr} cr. · ${esc(r.grade)} · ${esc(whyOut(r))}</li>`).join('')}</ul></details>`;
}
function recordManual() {
  return `<div class="seg gseg" role="group" aria-label="How to start"><button class="${G.base === 'classes' ? 'on' : ''}" data-gbase="classes" aria-pressed="${G.base === 'classes'}">My past classes</button><button class="${G.base === 'totals' ? 'on' : ''}" data-gbase="totals" aria-pressed="${G.base === 'totals'}">My GPA and credits</button></div>
   ${G.base === 'totals' ? `<div class="gtrow"><label>Current PSU GPA <input class="ctl gcr" id="gGpaIn" type="number" min="0" max="4" step="0.01" value="${esc(G.gpaIn)}"></label><label>GPA credits <input class="ctl gcr" id="gHrsIn" type="number" min="0" step="1" value="${esc(G.hrsIn)}"></label></div><p class="small">Both are on your PSU transcript (GPA credits are the credits with letter grades). Leave them blank if this is your first term.</p>`
    : `<div class="grows">${G.past.map((r, i) => `<div class="grow"><input class="ctl gname" data-pastname="${i}" value="${esc(r.name)}" placeholder="Class (optional)" aria-label="Past class ${i + 1} name"><input class="ctl gcr" type="number" min="0" max="12" data-pastcr="${i}" value="${esc(r.cr)}" aria-label="Past class ${i + 1} credits"><span class="small">cr.</span>${gradeSel(r.grade, i, 'past', `Past class ${i + 1} grade`)}<button class="gx" data-pastdel="${i}" aria-label="Remove past class ${i + 1}">✕</button></div>`).join('')}</div>
       <button class="btn ghost gadd" id="gAddPast">+ Add a class</button><p class="small">PSU classes only: transfer grades aren’t part of your PSU GPA. If you took a class twice, enter both; CampusPath applies PSU’s repeat rule when the names match.</p>`}
   <div id="gNow" aria-live="polite">${gpaNow()}</div>`;
}
function gpaNow() { const b = gpaBase(); return b.h ? `<div class="gbig"><b>${gfmt(b.p / b.h)}</b><span>Current GPA · ${b.h} GPA credits</span></div>` : '<p class="small" style="margin:0">No graded credits yet: your GPA starts with this term.</p>'; }
function gpaOut(base) {
  const t = gpaTerm(base), P = S.profile, minG = P && P.minGpa, now = base.h ? base.p / base.h : null, warn = [];
  if (t.cum != null && t.cum < 2) warn.push(`Below a 2.00 cumulative PSU GPA, PSU places students with 12 or more attempted credits on <a href="${GPA_RULES.standingUrl}" target="_blank" rel="noopener">academic warning ↗</a>, which limits registration to 13 credits a term.`);
  if (t.cum != null && minG && minG > 2 && t.cum < minG) warn.push(`Your degree needs a ${minG.toFixed(2)} cumulative GPA (from your DARS), and this would be below it.`);
  return `<div class="gres"><div class="stat"><b>${gfmt(t.term)}</b><span>Term GPA${t.th ? ` · ${t.th} graded credits` : ' · pick some grades'}</span></div>
    <div class="stat"><b>${gfmt(t.cum)}</b><span>Cumulative after this term${now != null && t.cum != null ? ` · ${t.cum >= now ? 'up' : 'down'} from ${gfmt(now)}` : ''}</span></div></div>
   ${t.notes.length ? `<ul class="small gnotes">${t.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
   ${G.plan.some(r => ['P', 'NP', 'W', 'I', 'X'].includes(r.grade)) ? '<p class="small" style="margin:6px 0 0">P, NP, W, I and X carry no grade points, so those classes don’t change your GPA.</p>' : ''}
   ${warn.map(w => `<div class="note" style="background:var(--warning-bg);margin-top:8px"><span>${ic('alert')}</span><span>${w}</span></div>`).join('')}`;
}
function gpaRulesCard() {
  return `<div class="card grules"><h2 class="h2">PSU’s grading rules</h2>
   <p class="small" style="margin:4px 0 10px">From the <a href="${GPA_RULES.url}" target="_blank" rel="noopener">2026–27 PSU Bulletin, Grading System for Undergraduates ↗</a>, retrieved ${fmtDate(GPA_RULES.retrieved)}.</p>
   <div class="gscale">${LETTERS.map(l => `<span><b>${l}</b> ${GP[l].toFixed(2)}</span>`).join('')}</div>
   <ul class="small glist">
    <li><b>GPA</b> = grade points ÷ credits with letter grades. PSU truncates it at two decimals (3.338 shows as 3.33), and CampusPath does too.</li>
    <li><b>Not in your GPA:</b> P and NP (“not used in computing a student’s GPA”), I (until finished; an unfinished I becomes F or NP after one year), X and M.</li>
    <li><b>W</b> is a withdrawal in weeks 3 to 7. The Bulletin doesn’t say outright that W is left out of GPA; it carries no grade points, so CampusPath leaves it out. <b>AU</b> (audit) isn’t covered either; CampusPath leaves it out.</li>
    <li><b>Repeats:</b> if your first PSU attempt was D+, D, D- or F and you repeat the class at PSU for a letter grade, the first grade leaves your GPA (it stays on your transcript). If the first attempt was C- or better, every attempt counts. After a second attempt, every later grade counts.</li>
    <li><b>Transfer grades:</b> the Bulletin says cumulative GPAs “include all credits and points earned at PSU” but doesn’t say outright that transfer grades are left out. CampusPath counts PSU grades only; confirm with your advisor if it matters.</li>
    <li><b>Standing and graduation:</b> below a 2.00 cumulative PSU GPA means <a href="${GPA_RULES.standingUrl}" target="_blank" rel="noopener">academic warning ↗</a>; graduating needs a 2.00 on all PSU work and 2.00 in your major, and some majors ask for more (<a href="${GPA_RULES.degreeUrl}" target="_blank" rel="noopener">degree requirements ↗</a>).</li>
   </ul>
   <p class="small" style="margin:8px 0 0">This is an estimate. PSU’s Office of the Registrar computes your official GPA; your DARS and advisor have the final word.</p></div>`;
}
// typing updates the results without redrawing the inputs; adding, removing or switching redraws the page
function gpaRefresh() { const b = gpaBase(), o = $('#gOut'), n = $('#gNeed'), w = $('#gNow'), l = $('#gLeft'); if (o) o.innerHTML = gpaOut(b); if (n) n.innerHTML = gpaTarget(gpaTerm(b)); if (w) w.innerHTML = gpaNow(); if (l) l.placeholder = gpaTerm(b).open || ''; }
function bindGpa() {
  const on = (sel, ev, fn) => document.querySelectorAll(sel).forEach(e => e[ev] = () => fn(e));
  on('[data-gmode]', 'onclick', b => { G.mode = b.dataset.gmode; render(); });
  on('[data-gbase]', 'onclick', b => { G.base = b.dataset.gbase; render(); });
  ['plan', 'past'].forEach(L => {
    const list = () => G[L];
    on(`[data-${L}name]`, 'oninput', e => { list()[+e.dataset[L + 'name']].name = e.value; gpaRefresh(); });
    on(`[data-${L}cr]`, 'oninput', e => { list()[+e.dataset[L + 'cr']].cr = e.value; gpaRefresh(); });
    on(`[data-${L}grade]`, 'onchange', e => { list()[+e.dataset[L + 'grade']].grade = e.value; gpaRefresh(); });
    on(`[data-${L}del]`, 'onclick', b => { list().splice(+b.dataset[L + 'del'], 1); render(); });
  });
  on('[data-planrep]', 'onchange', e => { G.plan[+e.dataset.planrep].rep = e.value; gpaRefresh(); });
  const add = (id, L) => { const b = $(id); if (b) b.onclick = () => { G[L].push(blankRow()); render(); const ins = document.querySelectorAll(`[data-${L}name]`); if (ins.length) ins[ins.length - 1].focus(); }; };
  add('#gAddPlan', 'plan'); add('#gAddPast', 'past');
  const val = (id, k) => { const e = $(id); if (e) e.oninput = () => { G[k] = e.value; gpaRefresh(); }; };
  val('#gTarget', 'target'); val('#gLeft', 'left'); val('#gGpaIn', 'gpaIn'); val('#gHrsIn', 'hrsIn');
  const tk = $('#gTkind'); if (tk) tk.onchange = () => { G.tkind = tk.value; gpaRefresh(); };
}
