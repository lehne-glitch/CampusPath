/* =====================================================================
   CHOICES + PLACEHOLDERS
   Two kinds of flexible items on the graduation map (and choices on the
   next-term plan). They look different on purpose:
   · "Choose a class" slots (dashed): a requirement that lets the student
     pick: 1 of these courses, 8 credits of 300-level ECON, a Cluster
     course, MGMT 3**. The map holds the term and an estimated credit
     count; the student picks a course when ready, or leaves it open.
     When CampusPath picks one itself, it's labeled Suggested and can be
     changed.
   · Placeholders (dotted): an internship, study abroad, co-op, research,
     work, or something the student names. They hold a term and its
     credits, and can be marked as filling a requirement, which stays
     "Pending: confirm with your advisor" until a new DARS shows it.
   Kept in memory (M.picks, M.holders, S.profile.choice); saved only by the
   map's own "Save in this browser" button. Nothing is sent anywhere.
   ===================================================================== */
'use strict';
const HOLDER_TYPES = [
  { id: 'internship', label: 'Internship', icon: 'briefcase' },
  { id: 'abroad', label: 'Study abroad', icon: 'globe' },
  { id: 'coop', label: 'Co-op', icon: 'tool' },
  { id: 'research', label: 'Research', icon: 'flask' },
  { id: 'work', label: 'Work', icon: 'clock' },
  { id: 'custom', label: 'Custom', icon: 'pin' },
];
const holderType = t => HOLDER_TYPES.find(x => x.id === t) || HOLDER_TYPES[HOLDER_TYPES.length - 1];
const codeIn = (list, code) => (list || []).some(p => isWild(p) ? wildMatch(p, code) : p === code);

/* ---------- which map items are choices ---------- */
// 'open' = nothing picked yet · 'suggested' = CampusPath's pick · 'picked' = the student's pick · null = not a choice
function slotState(it) {
  if (!it || it.reg || it.holder || it.kind === 'added') return null;
  if (!it.code) return 'open';
  if (it.picked) return 'picked';
  if (it.suggested) return 'suggested';
  return null;
}
const slotName = it => it.choice ? it.choice.label : it.label || 'Requirement';
function slotNeed(it) {
  if (it.choice) return `${it.choice.need} of ${it.choice.pool.length} courses`;
  if (it.area) {
    const e = it.area, cr = electiveNeedCr(e);
    if (e.needsCourses != null && e.needsCr == null) return `${e.needsCourses} course${e.needsCourses > 1 ? 's' : ''} in all`;
    return cr != null ? `${cr} credits in all` : 'amount from your DARS';
  }
  return '1 course';
}
// open choices on the map: slots still undecided, plus CampusPath's suggestions the student hasn't confirmed or changed
function openChoices(m) {
  const placed = m.items.filter(i => m.placed.has(i.id) || !i.optional);
  return { open: placed.filter(i => slotState(i) === 'open').length, sugg: placed.filter(i => slotState(i) === 'suggested').length };
}

/* ---------- the classes a slot can hold ---------- */
function slotCodes(it) {
  const cat = campus().catalog().courses, hv = have();
  let codes = [];
  if (it.choice) codes = it.choice.pool;
  else if (it.area) {
    const e = it.area, sp = campus().special.find(x => x.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')));
    if (e.codes.length) codes = [...e.codes.filter(c => !isWild(c) && cat[c]), ...(e.codes.some(isWild) ? Object.keys(cat).filter(c => e.codes.some(w => isWild(w) && wildMatch(w, c))) : [])];
    else if (sp && sp.match) codes = Object.keys(cat).filter(sp.match);
    codes = codes.filter(c => !codeIn(e.not, c));
    if (!codes.length) codes = electiveOptions(e, it.cr).map(c => c.code);            // e.g. "a 200-level course in a language you've started"
  } else if (it.stage && it.stage.match) codes = Object.keys(cat).filter(it.stage.match);
  else if (it.stage && it.stage.codes) codes = it.stage.codes;
  else if (it.kind === 'lang') { const m = /(\d)0(\d)$/.exec(it.label || ''); codes = campus().languages.map(s => langCode(s, m ? +m[1] : 1, m ? +m[2] : 1)).filter(Boolean); }
  return [...new Set(codes)].filter(c => !hv.cover.has(c) && course(c) && course(c).cr > 0).slice(0, 1500);
}
// other requirements a class would also count toward (the DARS decides where it really lands)
function alsoCounts(code, R, ownArea, ownGroup) {
  return [...R.groups.filter(g => g.label !== ownGroup && g.courses.includes(code)).map(g => g.label),
    ...R.electives.filter(e => e.codes.length && e !== ownArea && !(ownArea && e.id === ownArea.id) && codeIn(e.codes, code) && !codeIn(e.not, code)).map(e => e.name)];
}
function offerText(code, term) {
  const o = offering(code, term);
  return o.st === 'sched' ? `In the ${tKey(term)} schedule` : o.st === 'proj' ? `Projected ${tKey(term)}` : o.st === 'tent' ? `Tentative ${tKey(term)}`
    : `Usually runs ${term.season} (CampusPath’s estimate)`;
}
/* one option on the map, checked against the term the slot sits in.
   why = reasons it doesn't fit · ok = what was checked and fits · info = neutral facts · block = can't be chosen */
function mapFit(code, it, k, R) {
  const m = MAP, c = course(code), hv = have(), why = [], ok = [], info = [];
  const twin = m.items.find(o => o !== it && o.code === code); let twinBlock = !!twin;
  if (twin) why.push(`Already in your map${m.placed.has(twin.id) ? ` (${tKey(m.terms[m.placed.get(twin.id)])})` : ''}`);
  if (k != null) {
    const term = m.terms[k], o = offering(code, term);
    if (!offeredIn(code, term)) {
      // not this term: is it offered in any term on the map? If not, choosing it would leave it (and what needs it) unplaced
      const anyK = m.terms.findIndex(t => offeredIn(code, t));
      if (anyK < 0) { why.push('Not offered in any term on your map'); twinBlock = true; }
      else why.push(`Not offered ${tKey(term)}`);
    } else ok.push(offerText(code, term));
    const before = x => m.items.some(o2 => o2 !== it && o2.code === x && m.placed.has(o2.id) && m.placed.get(o2.id) < k);
    const same = x => m.items.some(o2 => o2 !== it && o2.code === x && m.placed.get(o2.id) === k);
    let soft = false, miss = false;
    for (const cl of c.rules) {
      if (cl.any.some(x => hv.all.has(x) || before(x) || (cl.conc && same(x)))) continue;
      if (cl.soft) { soft = true; continue; }
      miss = true; why.push(`Needs ${cl.any.slice(0, 3).join(' or ')} first`);
    }
    if (c.rules.length && !miss) ok.push(soft ? 'Prerequisites met by then (one needs a placement or approval)' : 'Prerequisites met by then');
    // the term must have room for the real class: a slot holds an estimate (≈2 credits) and the class may be bigger (4)
    const room = m.cap[k] - m.used[k] + (m.placed.get(it.id) === k ? it.cr : 0);
    if (c.cr > room) why.push(`${c.cr} credits: ${tKey(term)} has room for ${Math.max(0, room)}`);
    const need = minStanding(code);
    if (need > m.standAt(k)) why.push(`Needs ${LEVELS[need].toLowerCase()} standing (${LEVEL_CR[need]}+ credits) by then`);
    else if (need) ok.push(`${LEVELS[need]} standing by then`);
    info.push(k === 0 && o.st === 'sched' && o.m ? modeText(o.m) : 'Format not posted yet');
  }
  return { code, why, ok, info, also: alsoCounts(code, R, it.area, it.group || (it.choice && it.choice.label)), block: twinBlock };
}
/* one option on the next-term plan, checked against next term and the rest of the option */
function termFit(code, planCodes, R, ownGroup, ownArea) {
  const c = course(code), o = offering(code), why = [], ok = [], info = [];
  const inPlan = planCodes.includes(code);
  if (inPlan) why.push('Already in this option');
  if (o.st === 'not') why.push(`Not offered ${o.label}`); else if (o.st !== 'unknown') ok.push(o.st === 'sched' ? `In the ${o.label} schedule` : o.st === 'proj' ? `Projected ${o.label}` : `Tentative ${o.label}`); else info.push('Offering not known');
  const ps = preStatus(c, planCodes);
  if (!ps.ok) why.push(`Needs ${ps.missing.map(a => a.slice(0, 3).join(' or ')).join(', ')} first`); else if (c.rules.length) ok.push(ps.concurrent.length ? `Take with ${ps.concurrent.join(', ')}` : 'Prerequisites met');
  const st = standingStatus(code);
  if (st === 'no') why.push(`Needs ${LEVELS[minStanding(code)].toLowerCase()} standing`); else if (st === 'later') info.push('Register after grades post'); else if (minStanding(code)) ok.push(`${LEVELS[minStanding(code)]} standing`);
  if (formatFit(code) === 'no') why.push(`Not in your chosen format (${modeText(o.m)})`); else info.push(o.st === 'sched' && o.m ? modeText(o.m) : 'Format not posted yet');
  return { code, why, ok, info, also: alsoCounts(code, R, ownArea, ownGroup), block: inPlan };
}
const fitSort = (a, b) => b.also.length - a.also.length || (b.ok[0] || '').startsWith('In the') - (a.ok[0] || '').startsWith('In the') || num(a.code) - num(b.code) || a.code.localeCompare(b.code);

/* ---------- the grouped option list (map and plan share it) ---------- */
function optRow(r, current, allowAnyway) {
  const c = course(r.code), cr = c.min === c.max ? c.min : `${c.min}–${c.max}`;
  const act = r.code === current ? '<span class="chip ok">Current</span>' : r.block || (r.why.length && !allowAnyway) ? ''
    : `<button class="btn soft" data-pick="${esc(r.code)}" aria-label="Choose ${esc(r.code)}">${r.why.length ? 'Choose anyway' : 'Choose'}</button>`;
  return `<div class="sres${r.why.length ? ' nofit' : ''}"><div class="info"><span><button class="link" style="text-align:left" data-cinfo="${esc(r.code)}">${esc(r.code)} — ${esc(c.t)}</button></span><div class="chips">${chip(`${cr} cr.`, 'slate')}${r.why.map(w => chip(w, 'bad')).join('')}${r.ok.map(w => chip(w, 'ok')).join('')}${r.also.slice(0, 2).map(a => chip(`Also counts: ${a.length > 30 ? a.slice(0, 28) + '…' : a}`, 'violet')).join('')}${r.info.map(w => chip(w, 'slate')).join('')}</div></div>${act}</div>`;
}
function optionGroups(rows, q, current, where, allowAnyway) {
  const ql = (q || '').trim().toLowerCase();
  const shown = rows.filter(r => !ql || r.code.toLowerCase().includes(ql) || course(r.code).t.toLowerCase().includes(ql));
  const fit = shown.filter(r => !r.why.length).sort(fitSort), no = shown.filter(r => r.why.length).sort(fitSort), LIM = 30;
  if (!rows.length) return '<p class="small" style="margin:0">CampusPath has no list of classes for this requirement. Check your DARS or ask your advisor which classes count.</p>';
  const nofitNext = allowAnyway ? 'You can leave this open, choose a class anyway (CampusPath moves it to a term where it fits), or ask your advisor.'
    : current ? 'Keep the current class, or ask your advisor.' : 'Leave it open, or drag it to another term to see what fits there.';
  return `<h3 class="cap" style="margin:4px 0 0">Fits ${esc(where)} (${fit.length})</h3>
   ${fit.length ? `<div class="sresults">${fit.slice(0, LIM).map(r => optRow(r, current, allowAnyway)).join('')}</div>${fit.length > LIM ? `<p class="small" style="margin:0">Showing ${LIM} of ${fit.length}. Search to narrow the list.</p>` : ''}`
    : `<p class="small nofitmsg" style="margin:0"><b>${ql ? 'Nothing that matches your search fits' : 'Nothing on this list fits'} ${esc(where)}.</b> ${nofitNext}</p>`}
   ${no.length ? `<details class="nofitlist"${fit.length ? '' : ' open'}><summary class="cap">Not available in ${esc(where)}, and why (${no.length})</summary><div class="sresults">${no.slice(0, LIM).map(r => optRow(r, current, allowAnyway)).join('')}</div>${no.length > LIM ? `<p class="small" style="margin:0">Showing ${LIM} of ${no.length}.</p>` : ''}</details>` : ''}`;
}
function bindOptionList(root, rows, current, where, allowAnyway, onPick) {
  const draw = q => { const box = root.querySelector('.optres'); box.innerHTML = optionGroups(rows, q, current, where, allowAnyway);
    box.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => onPick(b.dataset.pick));
    box.querySelectorAll('[data-cinfo]').forEach(b => b.onclick = () => courseModal(b.dataset.cinfo)); };
  const q = root.querySelector('.optq'); let t; if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(() => draw(q.value), 120); };
  draw('');
}

/* ---------- map: the "Choose a class" card, and its part of the class popup ---------- */
function slotCard(it) {
  return `<button class="mitem slot" data-mid="${esc(it.id)}" style="--k:${KIND[it.kind][1]}" aria-label="Choose a class for ${esc(slotName(it))}, about ${it.cr} credits"><span class="mt"><span class="slotk">◌ Choose a class</span><b>${esc(slotName(it))}</b><small>${esc(slotNeed(it))}</small>${it.warn && it.warn.length ? `<span class="mb warn">${ic('alert')} ${esc(it.warn[0])}</span>` : ''}${noteMark('item:' + it.id)}</span><span class="mcr" title="Estimated credits">≈${it.cr}<small class="est">est.</small></span></button>`;
}
function slotBlock(it, k) {
  const st = slotState(it), R = requirements(), rows = slotCodes(it).map(c => mapFit(c, it, k, R)), where = k != null ? tKey(MAP.terms[k]) : 'any term yet';
  const lead = st === 'open' ? `Pick a class for this requirement now, or leave it open. The map holds about <b>${it.cr} credits</b> for it${k != null ? ` in ${where}` : ''}, and your graduation date already counts it, so leaving it undecided is fine.`
    : st === 'suggested' ? `CampusPath suggested <b>${esc(it.code)}</b> for <b>${esc(slotName(it))}</b> (${esc(slotNeed(it))}). It’s a suggestion, not a decision: keep it or choose another class from the list.`
    : it.suggestedCode ? `You chose <b>${esc(it.code)}</b> instead of CampusPath’s suggestion, ${esc(it.suggestedCode)}. Classes that need it as a prerequisite are planned after it.`
    : `You chose <b>${esc(it.code)}</b> for this requirement. Classes that need it as a prerequisite are planned after it.`;
  const undo = st === 'suggested' ? `<button class="btn ghost" id="slotKeep">Keep ${esc(it.code)}</button>`
    : st === 'picked' ? `<button class="btn ghost" id="slotUndo">${it.suggestedCode ? `Back to the suggestion (${esc(it.suggestedCode)})` : M.picks[it.id] === it.code && it.choice && !it.suggestedCode ? 'Undo: make it a suggestion again' : 'Clear my choice (leave it open)'}</button>` : '';
  // the map lists only classes that fit this term: choosing one never moves it (to use another term, drag the slot there first)
  return { rows, where, allowAnyway: false, html: `<section class="blk slotblk" aria-label="Choose a class"><div class="cap">${st === 'open' ? 'Choose a class' : st === 'suggested' ? 'Suggested by CampusPath' : 'Your choice'} · ${esc(slotNeed(it))}</div>
   <p class="small" style="margin:0">${lead}</p>${undo ? `<div class="acts" style="margin:0">${undo}</div>` : ''}
   ${rows.length > 12 ? `<input class="sinput optq" type="search" autocomplete="off" placeholder="Search these ${rows.length} classes" aria-label="Search the classes for ${esc(slotName(it))}">` : ''}
   <div class="optres" aria-live="polite"></div>
   <p class="small" style="margin:0">Checked for ${esc(where)}: when it’s offered, prerequisites you’ll have by then, class standing, room in that term’s credits, and format (PSU posts formats only for next term). “Also counts” means the class is on another requirement’s list too; your DARS decides where it really counts.</p></section>` };
}
function bindSlotBlock(it, sb) {
  const root = $('#modalRoot .slotblk'); if (!root) return;
  const done = msg => { closeModal(); render(); toast(msg); };
  bindOptionList(root, sb.rows, it.code, sb.where, sb.allowAnyway, code => {
    const g0 = MAP.gradIdx, u0 = MAP.unplaced.length, old = M.picks[it.id], at0 = new Map(MAP.placed);
    M.picks[it.id] = code; closeModal(); render();
    // a choice that pushes graduation back or leaves classes unplaced: say so, with Undo
    if (MAP.unplaced.length > u0 || MAP.gradIdx > g0) {
      openModal(`<div class="mhead"><div>${chip('Later graduation', 'bad')}<h2>Choosing ${esc(code)} ${MAP.unplaced.length > u0 ? 'leaves classes that don’t fit' : `moves your graduation to ${tKey(MAP.terms[MAP.gradIdx])}`}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
       <p class="small" style="margin:0">${MAP.unplaced.length > u0 ? `${MAP.unplaced.length - u0} more required class${MAP.unplaced.length - u0 > 1 ? 'es' : ''} no longer fit in this map.` : `Your projected graduation moves from <b>${tKey(MAP.terms[g0])}</b> to <b>${tKey(MAP.terms[MAP.gradIdx])}</b>.`} That can happen when ${esc(code)} runs in fewer terms or other classes need it first.</p>
       <div class="acts"><button class="btn primary" id="slotBack">Undo</button><button class="btn ghost" data-close>Keep ${esc(code)}</button></div>`);
      $('#slotBack').onclick = () => { if (old) M.picks[it.id] = old; else delete M.picks[it.id]; closeModal(); render(); toast('Undone'); };
    } else {                                                                      // say classes moved only when some did
      const moved = MAP.items.filter(x => x.id !== it.id && at0.has(x.id) && MAP.placed.has(x.id) && at0.get(x.id) !== MAP.placed.get(x.id)).length;
      toast(`${code} chosen for ${slotName(it)}${moved ? `. ${moved} other class${moved > 1 ? 'es' : ''} moved to fit` : ''}`);
    }
  });
  const kp = $('#slotKeep'); if (kp) kp.onclick = () => { M.picks[it.id] = it.code; done(`Keeping ${it.code}`); };
  const un = $('#slotUndo'); if (un) un.onclick = () => { delete M.picks[it.id]; done(it.suggestedCode ? `Back to ${it.suggestedCode}` : it.choice ? 'Back to a suggestion' : 'Choice cleared. The slot is open again'); };
}

/* ---------- map: placeholders ---------- */
function holderReqOptions() {
  const C = campus();
  return requirements().electives.filter(e => e.name !== 'Second language' && !/SGRN/.test(e.name) && !/UNIVERSITY HONORS/i.test(e.sec.name)
    && !(C.unst && C.unst.some(st => st.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')))));
}
function holderCard(it) {
  const h = it.holder, T = holderType(h.type);
  return `<button class="mitem holder" data-mid="${esc(it.id)}" style="--k:${KIND.holder[1]}" aria-label="${esc(T.label)} placeholder: ${esc(h.name)}, ${it.cr} credits"><span class="mt"><span class="slotk"><span aria-hidden="true">${ic(T.icon)}</span> ${esc(T.label)} · placeholder</span><b>${esc(h.name)}</b>${h.note ? `<small>${esc(h.note)}</small>` : ''}${it.reqName ? `<span class="mb warn">Pending: confirm with your advisor</span>` : ''}</span><span class="mcr">${it.cr}</span></button>`;
}
// placeholders marked as filling a requirement that's still open on the DARS
function holderPending() {
  if (!S.profile) return [];
  const reqs = holderReqOptions();
  return (M.holders || []).filter(h => h.req).map(h => ({ h, e: reqs.find(e => e.id === h.req) })).filter(x => x.e);
}
function holderUnlink(id) { const h = (M.holders || []).find(x => x.id === id); if (!h) return; const old = h.req; h.req = ''; render(); toast(`${h.name} no longer marked as filling a requirement`); return () => { h.req = old; }; }
function holderModal(termKey, id) {
  const m = MAP, h = id ? M.holders.find(x => x.id === id) : null, lastK = Math.max(0, m.gradIdx);
  const terms = m.terms.slice(0, lastK + 1).map(tKey); if (h && !terms.includes(h.term)) terms.push(h.term);
  const reqs = holderReqOptions(), type0 = h ? h.type : 'internship';
  openModal(`<div class="mhead"><div>${chip('Placeholder', 'teal')}<h2>${h ? `Edit ${esc(h.name)}` : `Add a placeholder to ${esc(termKey)}`}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   <p class="small" style="margin:0">Hold a term for something that isn’t a PSU class on your plan: an internship, a term abroad, a job. It counts toward that term’s credits. What you type stays on this page.</p>
   <form class="phform" id="phForm">
    <fieldset class="phtypes"><legend class="small">Type</legend>${HOLDER_TYPES.map(t => `<label class="check"><input type="radio" name="phType" value="${t.id}" ${type0 === t.id ? 'checked' : ''}><span><b><span aria-hidden="true">${ic(t.icon)}</span> ${t.label}</b></span></label>`).join('')}</fieldset>
    <label><span class="small">Name</span><input class="sinput" id="phName" maxlength="60" autocomplete="off" value="${esc(h ? h.name : holderType(type0).label)}"></label>
    <div class="phrow"><label><span class="small">Credits (0 is fine)</span><input class="sinput" id="phCr" type="number" min="0" max="24" step="1" value="${h ? h.cr : 0}"></label>
     <label><span class="small">Term</span><select class="ctl" id="phTerm">${terms.map(t => `<option ${t === (h ? h.term : termKey) ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <label><span class="small">Note (optional)</span><input class="sinput" id="phNote" maxlength="140" autocomplete="off" value="${esc(h && h.note || '')}"></label>
    <label><span class="small">Does it fill a requirement? (optional)</span><select class="ctl" id="phReq"><option value="">No, it just holds the time</option>${reqs.map(e => `<option value="${esc(e.id)}" ${h && h.req === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
    <p class="small" style="margin:0">If you pick a requirement, it’s labeled <b>Pending: confirm with your advisor</b>. Its credits come off what the map plans for that requirement, but the requirement stays in your audit until a new DARS shows it’s met. Only terms up to your projected graduation are listed.</p>
    <div class="acts"><button class="btn primary" type="submit">${h ? 'Save' : 'Add placeholder'}</button>${h ? '<button class="btn ghost" type="button" id="phDel">Remove placeholder</button>' : ''}<button class="btn ghost" type="button" data-close>Cancel</button></div>
   </form>`);
  const name = $('#phName'); let typed = !!h && h.name !== holderType(h.type).label;
  name.oninput = () => { typed = true; };
  document.querySelectorAll('#phForm [name=phType]').forEach(r => r.onchange = () => { if (!typed) name.value = r.value === 'custom' ? '' : holderType(r.value).label; if (r.value === 'custom') name.focus(); });
  const before = MAP.gradIdx >= 0 ? MAP.terms[MAP.gradIdx] : null, snap = JSON.stringify(M.holders);
  const after = (label) => {
    closeModal(); render();
    const now = MAP.gradIdx >= 0 ? MAP.terms[MAP.gradIdx] : null;
    if (before && now && tkey(now) > tkey(before)) {
      openModal(`<div class="mhead"><div>${chip('Later graduation', 'bad')}<h2>${esc(label)} moves your graduation to ${tKey(now)}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
       <p class="small" style="margin:0">The classes that were planned in that term don’t all fit elsewhere, so your projected graduation moves from <b>${tKey(before)}</b> to <b>${tKey(now)}</b>. Try fewer credits for the placeholder, more credits in other terms, or summer terms.</p>
       <div class="acts"><button class="btn ghost" id="phUndo">Undo</button><button class="btn primary" data-close>Keep it</button></div>`);
      $('#phUndo').onclick = () => { M.holders = JSON.parse(snap); closeModal(); render(); toast('Undone'); };
    } else toast(label);
  };
  $('#phForm').onsubmit = e => {
    e.preventDefault();
    const type = (document.querySelector('#phForm [name=phType]:checked') || {}).value || 'custom';
    const nm = name.value.trim(); if (!nm) { name.focus(); toast('Give it a name'); return; }
    const cr = Math.max(0, Math.min(24, Math.round(+$('#phCr').value || 0))), term = $('#phTerm').value, note = $('#phNote').value.trim(), req = $('#phReq').value;
    if (h) Object.assign(h, { type, name: nm, cr, term, note, req }); else M.holders.push({ id: 'ph:' + Date.now().toString(36), type, name: nm, cr, term, note, req });
    after(h ? `${nm} saved` : `${nm} added to ${term}`);
  };
  const del = $('#phDel'); if (del) del.onclick = () => { M.holders = M.holders.filter(x => x !== h); closeModal(); render(); toast(`${h.name} removed`); };
}

/* ---------- next-term plan: change a Suggested class ---------- */
function planChoiceChips(it) {
  const n = it.slot ? Math.max(0, it.slot.options.length - 1) : it.g.courses.length - 1, what = it.slot ? it.slot.label : it.g.label;
  return `${chip(it.chosen ? 'Your choice' : 'Suggested', it.chosen ? 'ok' : 'violet')}<button class="chip slate chgbtn" data-choose="${esc(it.slot ? 'unst' : it.g.id)}" aria-label="Change the class for ${esc(what)}">Change${n ? ` · ${n} other option${n > 1 ? 's' : ''}` : ''}</button>`;
}
const isPlanChoice = it => !it.reg && !it.pinned && (it.slot ? it.slot.options.length > 1 : it.g && it.g.id !== 'lang' && it.g.need < it.g.courses.length);
function planChoiceModal(gid) {
  const P = S.profile, pl = S.plans[S.sel]; if (!pl) return;
  const it = pl.list.find(x => gid === 'unst' ? x.slot : x.g && x.g.id === gid); if (!it) return;
  const cat = campus().catalog().courses, hv = have(), R = requirements();
  let codes, label, need;
  if (it.slot) { const s = it.slot; codes = s.match && s.key !== 'fyi' ? Object.keys(cat).filter(s.match).filter(c => !hv.cover.has(c) && course(c)) : s.options; label = s.label; need = '1 course'; }
  else { codes = it.g.courses; label = it.g.label; need = `${it.g.need} of ${it.g.courses.length} courses`; }
  const others = pl.list.filter(x => x !== it).map(x => x.code), where = termName(P.nextTerm);
  const rows = codes.filter(c => course(c)).slice(0, 400).map(c => termFit(c, others, R, it.slot ? null : it.g.label));
  const mine = (P.choice || {})[gid];
  openModal(`<div class="mhead"><div>${chip(it.chosen ? 'Your choice' : 'Suggested', it.chosen ? 'ok' : 'violet')}<h2>${esc(label)}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   <section class="slotblk" style="display:flex;flex-direction:column;gap:10px">
   <p class="small" style="margin:0">${it.chosen ? `You chose <b>${esc(it.code)}</b>.` : `CampusPath suggested <b>${esc(it.code)}</b>. It’s a suggestion, not a decision.`} This requirement needs ${esc(need)}. Choose the class you want for ${esc(where)}; every option that has this requirement uses it.</p>
   ${mine ? `<div class="acts" style="margin:0"><button class="btn ghost" id="pcUndo">Back to CampusPath’s suggestion</button></div>` : ''}
   ${rows.length > 12 ? `<input class="sinput optq" type="search" autocomplete="off" placeholder="Search these ${rows.length} classes" aria-label="Search the classes for ${esc(label)}">` : ''}
   <div class="optres" aria-live="polite"></div>
   <p class="small" style="margin:0">Checked for ${esc(where)}: PSU’s Class Schedule or projections, prerequisites with the rest of this option, class standing, and the formats you picked. “Also counts” means it’s on another requirement’s list too; your DARS decides.</p></section>`);
  const done = msg => { P.choice = P.choice || {}; closeModal(); buildPlans(); render(); toast(msg); };
  bindOptionList($('#modalRoot .slotblk'), rows, it.code, where, false, code => { P.choice = P.choice || {}; P.choice[gid] = code; done(`${code} chosen for ${label}`); });
  const u = $('#pcUndo'); if (u) u.onclick = () => { delete P.choice[gid]; done('Back to CampusPath’s suggestion'); };
}
