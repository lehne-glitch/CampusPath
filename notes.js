/* =====================================================================
   NOTES + "BRING TO ADVISING"
   A student can write a note on the whole plan, any term, any class or
   choice slot (placeholders keep the note field they already have).
   Notes live only in this page's memory: never in browser storage, never
   sent anywhere. They go when the page is closed or reloaded, and the
   page says so. The advising view (#plan/advising) is a light, printable
   page with no glows or buttons in print; it never shows the student's
   name, ID or email (the DARS parser doesn't keep them).
   ===================================================================== */
'use strict';
const NOTES = {};                                     // key ('plan', 'term:Winter 2027', 'item:<map id>') → { text, about }
const NOTE_MAX = 1000;
const NOTE_HINT = 'Notes stay in this page only. They’re gone when you close or reload it, so download or print them before you go.';
const NOTE_EXAMPLE = 'e.g. Ask whether HST 399 counts for the cluster.';
const noteOf = k => (NOTES[k] ? NOTES[k].text : '');
function noteSave(k, about, text) {
  text = String(text || '').trim().slice(0, NOTE_MAX);
  if (text) NOTES[k] = { text, about }; else delete NOTES[k];
  document.querySelectorAll('[data-nmark]').forEach(e => { if (e.dataset.nmark === k) e.hidden = !NOTES[k]; });
}
// a small note icon on a class card that has a note (kept in the card so it can show and hide without a redraw)
const noteMark = k => `<span class="nmark" data-nmark="${esc(k)}"${NOTES[k] ? '' : ' hidden'} title="Has a note"><span aria-hidden="true">${ic('note')}</span><span class="sr">Has a note</span></span>`;
// the note box inside a class or slot window
function noteField(k, about, label) {
  return `<div class="blk nblk"><label class="cap" for="noteBox">${esc(label || 'My note for your advisor')}</label><textarea id="noteBox" class="ntext" data-note="${esc(k)}" data-about="${esc(about)}" maxlength="${NOTE_MAX}" rows="3" placeholder="${NOTE_EXAMPLE}">${esc(noteOf(k))}</textarea><p class="small nhint">${NOTE_HINT}</p></div>`;
}
function bindNoteFields(root) { (root || document).querySelectorAll('textarea[data-note]').forEach(t => { t.oninput = () => noteSave(t.dataset.note, t.dataset.about, t.value); }); }
// a term's note opens in its own small window; the map redraws on close so the note shows under the term
function termNoteModal(key) {
  openModal(`<div class="mhead"><div>${chip('Note', 'violet')}<h2>Note for ${esc(key)}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
   ${noteField('term:' + key, key, `My note about ${key}`)}
   <div class="acts"><button class="btn primary" id="noteDone">Done</button>${noteOf('term:' + key) ? '<button class="btn ghost" id="noteDel">Delete note</button>' : ''}</div>`);
  bindNoteFields($('#modalRoot')); const box = $('#noteBox'); if (box) box.focus();
  const done = () => { closeModal(); render(); };
  $('#noteDone').onclick = done; $('#scrim').onclick = e => { if (e.target.id === 'scrim') done(); };
  document.querySelectorAll('#modalRoot [data-close]').forEach(b => b.onclick = done);
  const d = $('#noteDel'); if (d) d.onclick = () => { noteSave('term:' + key, key, ''); done(); };
}
// the term card's note button and, under the header, the note itself
const termNoteBtn = key => `<button class="mnbtn" data-noteterm="${esc(key)}" title="${noteOf('term:' + key) ? 'Edit' : 'Add a'} note for ${esc(key)}" aria-label="${noteOf('term:' + key) ? 'Edit the' : 'Add a'} note for ${esc(key)}">${ic('note')}</button>`;
const termNoteText = key => noteOf('term:' + key) ? `<button class="mnote" data-noteterm="${esc(key)}" aria-label="Edit the note for ${esc(key)}"><span aria-hidden="true">${ic('note')}</span> ${esc(noteOf('term:' + key))}</button>` : '';
// the card under the map: a note on the whole plan (it shows on the Advisor tab)
function planNotesCard() {
  const n = Object.keys(NOTES).filter(k => k !== 'plan').length + (MAP ? MAP.items.filter(i => i.holder && i.holder.note && MAP.placed.has(i.id)).length : 0);
  return `<div class="card nplan"><h2 class="h2">Notes for your advisor</h2>
   <p class="small" style="margin:4px 0 10px">Write anything you want to ask or remember. Add a note to a term with its ${ic('note')} button, or to a class or choice by opening it. Every note shows in the summary below, next to what it’s about${n ? `. You have ${n} other note${n > 1 ? 's' : ''} on this map` : ''}.</p>
   <label class="cap" for="planNote">My note on the whole plan</label>
   <textarea id="planNote" class="ntext" data-note="plan" data-about="The whole plan" maxlength="${NOTE_MAX}" rows="3" placeholder="e.g. Can I still study abroad in junior year on this plan?">${esc(noteOf('plan'))}</textarea></div>`;
}
// warn before the page closes with notes in it (the browser shows its own wording)
addEventListener('beforeunload', e => { if (Object.keys(NOTES).length) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- gathering every note, in the order of the map ---------- */
function itemAbout(it, m) {
  const k = m.placed.get(it.id), when = k != null ? tKey(m.terms[k]) : 'not placed yet';
  if (it.holder) return `${holderType(it.holder.type).label} placeholder: ${it.holder.name} (${when})`;
  if (slotState(it) === 'open') return `Choose a class: ${slotName(it)} (${when})`;
  return `${itemTitle(it)} (${when})`;
}
function allNotes(m) {
  const out = [], seen = new Set(), add = (key, about, text) => { if (text) out.push({ key, about, text }); seen.add(key); };
  add('plan', 'The whole plan', noteOf('plan'));
  m.terms.slice(0, m.endIdx + 1).forEach((t, k) => {
    add('term:' + tKey(t), tKey(t), noteOf('term:' + tKey(t)));
    m.items.filter(i => m.placed.get(i.id) === k).forEach(i => { add('item:' + i.id, itemAbout(i, m), i.holder ? i.holder.note : noteOf('item:' + i.id)); });
  });
  m.unplaced.forEach(i => add('item:' + i.id, itemAbout(i, m), noteOf('item:' + i.id)));
  // notes on things no longer on this map (another path, an updated DARS, a removed class) are kept and listed last
  Object.entries(NOTES).forEach(([key, n]) => { if (!seen.has(key)) out.push({ key, about: n.about, text: n.text, gone: true }); });
  return out;
}
// "Questions for my advisor": each sentence of a note that asks something
const Q_START = /^(ask|check|confirm|find out|verify|see if|make sure|does|do|did|can|could|is|are|am|should|would|will|may|how|what|when|where|which|who|why|whether)\b/i;
function noteQuestions(list) {
  const out = [];
  list.forEach(n => n.text.split(/\n+|(?<=[.?!])\s+/).map(s => s.trim()).filter(Boolean).forEach(s => { if (/\?$/.test(s) || Q_START.test(s)) out.push({ q: s, about: n.about }); }));
  return out;
}

/* ---------- the advising view ---------- */
const fmtDate = iso => { const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso); return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
function advFacts() {
  const P = S.profile;
  const prog = `${P.major || 'Program not found in the DARS'}${P.degree ? ', ' + P.degree : ''}${P.option ? ' · ' + P.option + ' option' : ''}`;
  const extra = [...(P.majors2 || []).map(x => `${x.name} (second major)`), ...(P.minors || []).map(x => `${x.name} minor${x.src === 'bulletin' ? ' (preview from the Bulletin, not its own DARS)' : ''}`)];
  return [
    ['Program', prog + (extra.length ? ' + ' + extra.join(', ') : '')],
    ['Catalog year', P.catalog || 'Not found in the DARS'],
    ['Earned credits', P.earned != null ? `${P.earned}${P.ip ? ` (+ ${P.ip} in progress)` : ''}${P.total ? ` of ${P.total}` : ''}` : 'Not found in the DARS'],
    ['DARS run on', P.prepared ? fmtDate(P.prepared) : 'Date not found in the pasted DARS'],
  ];
}
function advPaths() {
  const all = PATHS.map(x => pathStats(x.id)), by = Object.fromEntries(all.map(s => [s.p, s])), cur = by[M.path], name = id => PATHS.find(x => x.id === id).name;
  const when = s => s.short ? 'later than the map can show' : tKey(s.grad);
  const vs = s => { if (s.short || cur.short) return ''; const d = termsBetween(s.grad, cur.grad) || -termsBetween(cur.grad, s.grad); return d > 0 ? `, ${d} term${d > 1 ? 's' : ''} sooner` : d < 0 ? `, ${-d} term${d < -1 ? 's' : ''} later` : ', same time'; };
  const chosen = `${name(M.path)}: graduates ${when(cur)} · ${cur.terms} terms left · about ${cur.avg} credits a term, heaviest ${cur.heavy} · ${cur.summers ? `${cur.summers} summer${cur.summers > 1 ? 's' : ''}` : 'no summers'}`;
  const others = all.filter(s => s.p !== M.path).map(s => `${name(s.p)} would finish ${when(s)}${vs(s)} (about ${s.avg} cr./term${s.summers ? `, ${s.summers} summer${s.summers > 1 ? 's' : ''}` : ''})`).join('; ');
  return { name: name(M.path), pace: `about ${cur.avg} credits a term, ${cur.summers ? `${cur.summers} summer${cur.summers > 1 ? 's' : ''}` : 'no summers'}`, chosen, others: `Other paths: ${others}.` };
}
function advSources() {
  const C = campus(), O = C.offerings && C.offerings(), D = C.degreeMaps && C.degreeMaps(), K = C.catalog && C.catalog();
  return [
    `Courses and prerequisites: ${K ? K.source : 'PSU Bulletin'} (CampusPath’s data file doesn’t record the date it was retrieved)`,
    ...(O && O.generated ? [`Class schedule and offerings: retrieved ${fmtDate(O.generated)}`] : []),
    ...(D && D.generated ? [`PSU degree maps: retrieved ${fmtDate(D.generated)}`] : []),
    `Credit limits (21 without approval, 12 for full-time): PSU 2026–27 Bulletin, retrieved ${fmtDate(PSU_LIMITS.retrieved)}`,
  ];
}
function advLabel(i) {
  if (i.reg) return 'Registered';
  if (i.holder) return 'Placeholder';
  const st = slotState(i);
  return st === 'open' ? 'To choose' : st === 'suggested' ? 'Suggested' : st === 'picked' ? 'My choice' : '';
}
function advRow(i, tagged = true) {
  const c = i.code && course(i.code), lab = advLabel(i), note = i.holder ? i.holder.note : noteOf('item:' + i.id);
  const name = i.holder ? `${holderType(i.holder.type).label}: ${i.holder.name}` : slotState(i) === 'open' ? slotName(i) : itemTitle(i);
  const sub = i.holder ? '' : slotState(i) === 'open' ? slotNeed(i) : c ? c.t : (i.sub || '');
  return `<tr><td><b>${esc(name)}</b>${sub ? `<span class="psub">${esc(sub)}</span>` : ''}${note ? `<span class="pnote"><b>Note:</b> ${esc(note)}</span>` : ''}</td>${tagged ? `<td>${lab ? `<span class="ptag">${esc(lab)}</span>` : ''}</td>` : ''}<td class="pcr">${slotState(i) === 'open' ? '≈' : ''}${i.cr}</td></tr>`;
}
/* ---------- the Advisor tab: three outputs, each with its own job, all read from advModel() ----------
   Email: a short brief the advisor reads before the meeting. PDF: the complete record the student keeps and shares;
   it follows the on-screen page (At a glance → next term → graduation map → to discuss → sources). Print: a worksheet
   to work through in the meeting, with room to write. Every graphic and the worksheet use only black, gray, white and
   stripes, so black-and-white ink keeps every difference (no color carries meaning). */
const TSHORT = { Fall: 'Fa', Winter: 'Wi', Spring: 'Sp', Summer: 'Su' };
const termShort = t => `${TSHORT[t.season] || t.season} ${String(t.year).slice(2)}`;
// the last words of the page, the PDF and the worksheet
const ADV_FINAL = 'Made with CampusPath, a student-built planner. Your DARS and your advisor have the final word.';
const ADV_ASK = () => `After your meeting, tell us if your advisor agreed: ${FEEDBACK.to}`;
// the credit picture: earned, in progress or registered (both counted on the DARS), planned on this map, not planned yet
function advGlance(m) {
  const P = S.profile, total = P.total || (campus().defaults || {}).total || 180, earned = Math.max(0, P.earned || 0), ip = Math.max(0, P.ip || 0), g = Math.max(0, m.gradIdx);
  // registered classes are already in the DARS's in-progress credits, so the map's planned credits leave them out
  let planned = 0; for (const i of m.items) { const k = m.placed.get(i.id); if (k != null && k <= g && !i.reg) planned += i.cr || 0; }
  for (let k = 0; k <= g; k++) planned += m.open[k] || 0;
  planned = Math.max(0, Math.min(planned, total - earned - ip));
  const left = Math.max(0, total - earned - ip - planned);
  return { total, earned, ip, planned, left, grad: tKey(m.terms[g]), termsLeft: g + 1, avg: (() => { let t = 0; for (let k = 0; k <= g; k++) t += (m.used[k] || 0) + (m.open[k] || 0); return Math.round(t / (g + 1)); })(), known: P.earned != null };
}
const ADV_FILL = { earned: '#111', ip: 'url(#advStripe)', plan: '#c4c4c4', left: '#fff' };
const ADV_LEG = [['earned', 'Earned'], ['ip', 'In progress or registered'], ['plan', 'Planned on this map'], ['left', 'Not planned yet']];
const ADV_DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="advStripe" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff"/><rect width="2" height="5" fill="#111"/></pattern></defs></svg>';
function svgProgress(g) {
  const W = 640, H = 30, tot = Math.max(g.total, g.earned + g.ip + g.planned + g.left) || 1, segs = [['earned', g.earned], ['ip', g.ip], ['plan', g.planned], ['left', g.left]];
  let x = 0;
  const rects = segs.map(([k, v]) => { const w = v / tot * W, r = w > 0 ? `<rect x="${x.toFixed(1)}" y="1" width="${w.toFixed(1)}" height="${H}" fill="${ADV_FILL[k]}" stroke="#111" stroke-width="1"/>` : ''; x += w; return r; }).join('');
  const label = `Credits toward ${g.total}: ${g.earned} earned, ${g.ip} in progress or registered, ${g.planned} planned on this map${g.left ? `, ${g.left} not planned yet` : ''}.`;
  return `<figure class="pfig"><svg class="pgfx" viewBox="0 0 ${W} ${H + 2}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">${rects}<rect x="0.5" y="1" width="${W - 1}" height="${H}" fill="none" stroke="#111" stroke-width="1.5"/></svg>
   <ul class="plegend">${ADV_LEG.filter(([k]) => k !== 'left' || g.left).map(([k, l]) => `<li><i class="psw ${k}"></i>${l} <b>${{ earned: g.earned, ip: g.ip, plan: g.planned, left: g.left }[k]}</b></li>`).join('')}<li class="ptot">of <b>${g.total}</b> credits to graduate</li></ul></figure>`;
}
// credits in each term, next term first; the graduation term is marked
function svgTerms(m) {
  const n = m.endIdx + 1, g = Math.max(0, m.gradIdx), cw = Math.min(64, 640 / n), W = Math.max(cw * n, 200), top = 18, bh = 96;
  const tot = k => (m.used[k] || 0) + (m.open[k] || 0), maxCr = Math.max(20, ...[...Array(n).keys()].map(tot)), y = v => top + bh - v / maxCr * bh;
  const cols = [...Array(n).keys()].map(k => {
    const t = m.terms[k], u = m.used[k] || 0, o = m.open[k] || 0, x = k * cw + cw * 0.17, w = cw * 0.66, mid = k * cw + cw / 2;
    return `${u ? `<rect x="${x.toFixed(1)}" y="${y(u).toFixed(1)}" width="${w.toFixed(1)}" height="${(top + bh - y(u)).toFixed(1)}" fill="#555" stroke="#111"/>` : ''}
     ${o ? `<rect x="${x.toFixed(1)}" y="${y(u + o).toFixed(1)}" width="${w.toFixed(1)}" height="${(y(u) - y(u + o)).toFixed(1)}" fill="url(#advStripe)" stroke="#111"/>` : ''}
     <text x="${mid.toFixed(1)}" y="${(y(u + o) - 4).toFixed(1)}" text-anchor="middle" class="gnum">${u + o}</text>
     <text x="${mid.toFixed(1)}" y="${top + bh + 14}" text-anchor="middle" class="glab${k === 0 ? ' gb' : ''}">${termShort(t)}</text>
     ${k === 0 ? `<text x="${mid.toFixed(1)}" y="${top + bh + 27}" text-anchor="middle" class="gsub">next</text>` : ''}${k === g ? `<text x="${mid.toFixed(1)}" y="${top + bh + 27}" text-anchor="middle" class="gsub gb">▲ grad</text>` : ''}`;
  }).join('');
  const label = `Credits per term from ${tKey(m.terms[0])} to ${tKey(m.terms[n - 1])}; graduation in ${tKey(m.terms[g])}.`;
  return `<figure class="pfig"><svg class="pgfx" viewBox="0 0 ${W} ${top + bh + 32}" role="img" aria-label="${esc(label)}"><line x1="0" y1="${top + bh}" x2="${W}" y2="${top + bh}" stroke="#111"/>${cols}</svg>
   <ul class="plegend"><li><i class="psw dark"></i>Classes on the map</li><li><i class="psw ip"></i>Open credits (electives or anything you choose)</li></ul></figure>`;
}
// next term's week: each class an outlined box with its code and time
function svgWeek(sol) {
  const placed = sol.opts.filter(o => !o.skip), all = placed.flatMap(o => o.meets); if (!all.length) return '';
  const days = WK_DAYS.filter(d => d !== 'S' || all.some(mt => mt.d === 'S'));
  const start = Math.floor(Math.min(8 * 60, ...all.map(mt => mt.b)) / 60) * 60, end = Math.ceil(Math.max(17 * 60, ...all.map(mt => mt.e)) / 60) * 60;
  const L = 46, W = 640, cw = (W - L) / days.length, top = 20, px = 0.42, H = (end - start) * px;
  const hours = []; for (let t = start; t <= end; t += 60) hours.push(t);
  const grid = hours.map(t => `<line x1="${L}" y1="${(top + (t - start) * px).toFixed(1)}" x2="${W}" y2="${(top + (t - start) * px).toFixed(1)}" stroke="#bbb" stroke-width="0.6"/><text x="${L - 5}" y="${(top + (t - start) * px + 3).toFixed(1)}" text-anchor="end" class="gsub">${wkClock(t)}</text>`).join('')
    + days.map((d, i) => `<text x="${(L + i * cw + cw / 2).toFixed(1)}" y="12" text-anchor="middle" class="glab gb">${wkDayName(d)}</text><line x1="${(L + i * cw).toFixed(1)}" y1="${top}" x2="${(L + i * cw).toFixed(1)}" y2="${(top + H).toFixed(1)}" stroke="#bbb" stroke-width="0.6"/>`).join('');
  const boxes = placed.flatMap(o => o.meets.filter(mt => days.includes(mt.d)).map(mt => {
    const i = days.indexOf(mt.d), x = L + i * cw + 3, y = top + (mt.b - start) * px, h = Math.max(14, (mt.e - mt.b) * px);
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(cw - 6).toFixed(1)}" height="${h.toFixed(1)}" fill="#fff" stroke="#111" stroke-width="1.4" rx="2"/><text x="${(x + 4).toFixed(1)}" y="${(y + 11).toFixed(1)}" class="gnum">${esc(o.code)}</text>${h >= 26 ? `<text x="${(x + 4).toFixed(1)}" y="${(y + 22).toFixed(1)}" class="gsub">${wkClock(mt.b)}–${wkClock(mt.e)}</text>` : ''}`;
  })).join('');
  return `<figure class="pfig"><svg class="pgfx" viewBox="0 0 ${W} ${(top + H + 4).toFixed(0)}" role="img" aria-label="Weekly calendar of next term’s classes">${grid}<rect x="${L}" y="${top}" width="${W - L}" height="${H.toFixed(1)}" fill="none" stroke="#111"/>${boxes}</svg></figure>`;
}
// next term: the sections picked on the Next term tab (built here if the student answered the term questions)
function advWeek() {
  if (typeof wkCurrent !== 'function') return null;
  if (!wkCurrent() && typeof TQ === 'object' && TQ.done) { try { wkBuild(); } catch (e) { /* no schedule: the section says so */ } }
  const cur = wkCurrent(); if (!cur) return null;
  const { r, sol } = cur, rows = sol.opts.filter(o => !o.skip).flatMap(o => o.secs.map(s => ({ code: o.code, title: (course(o.code) || {}).t || '', type: s.type || 'Section', crn: String(s.crn), when: meetText(s), fmt: s.meth || MODES[s.m] || '', who: (s.f || []).join(', ') || 'TBA' })));
  return { term: termName(r.term), r, sol, rows, crns: wkCRNs(sol), credits: wkCredits(sol, r), asOf: r.asOf ? fmtAsOf(r.asOf) : null, left: (r.asks || []).map(a => `${a.c.code}: ${a.why}`) };
}
function viewAdvising() {
  const P = S.profile, m = buildMap(), gl = advGlance(m), pl = advPaths(), notes = allNotes(m), qs = noteQuestions(notes), wk = advWeek(), next = m.terms[0];
  const oc = m.items.filter(i => slotState(i) === 'open' && m.placed.has(i.id)), holders = m.items.filter(i => i.holder && m.placed.has(i.id)), claims = P.claims || [];
  const nextHold = holders.filter(i => m.placed.get(i.id) === 0);
  const term = (t, k) => {
    const list = m.items.filter(i => m.placed.get(i.id) === k), key = tKey(t), open = m.open[k], tn = noteOf('term:' + key);
    if (!list.length && !open && !tn) return '';
    const tagged = list.some(i => advLabel(i));
    return `<section class="pterm"><h3>${key}${k === 0 ? ' · next term' : ''}${k === Math.max(0, m.gradIdx) ? ' · graduation term' : ''} <span>${m.used[k] + open} credits${open ? ` (${open} open for electives)` : ''}</span></h3>${tn ? `<p class="pnote"><b>Note:</b> ${esc(tn)}</p>` : ''}
     <table><thead><tr><th>Class</th>${tagged ? '<th>Status</th>' : ''}<th class="pcr">Cr.</th></tr></thead><tbody>${list.map(i => advRow(i, tagged)).join('')}${open ? `<tr class="popen"><td>Open credits: electives, a minor, or anything you choose</td>${tagged ? '<td></td>' : ''}<td class="pcr">${open}</td></tr>` : ''}</tbody></table></section>`;
  };
  const ics = wk ? '<button class="btn soft" id="advIcs">Download calendar (.ics)</button>' : '';
  return `<section class="wrap advwrap">${ADV_DEFS}
   <div class="card advsend noprint"><div><h1 style="margin:0">Send to your advisor</h1><p class="small" style="margin:6px 0 0">Everything your advisor needs on one page: where you stand, next term’s classes and CRNs, your graduation map, and your questions. Check it over below, then send it.</p></div>
    <div class="note" style="background:var(--warning-bg)"><span>${ic('alert')}</span><span>${NOTE_HINT}</span></div>
    <ol class="advsteps">
     <li><b>Email it.</b><span class="acts"><label class="sr" for="advTo">Your advisor’s email</label><input class="sinput" id="advTo" type="email" autocomplete="off" placeholder="Your advisor’s email" ><button class="btn soft" id="advMail">Open an email</button></span><span class="small">A short summary for your advisor to read before you meet. Attach the PDF from step 2.</span></li>
     <li><b>Download it.</b><span class="acts"><button class="btn primary" id="advPdf">Download PDF (letter size)</button>${ics}</span><span class="small">A complete copy of your plan to keep and share.${ics ? ' The class schedule file adds next term’s classes to your calendar.' : ''}</span></li>
     <li><b>Print it.</b><span class="acts">${FRAMED ? '' : '<button class="btn soft" id="advPrint">Print</button>'}</span><span class="small">${FRAMED ? 'Printing isn’t available in this view. To print, open the PDF from step 2 and print it from there.' : 'A worksheet for your meeting, with room to write answers and next steps.'}</span></li>
    </ol></div>
   ${planNotesCard()}
   ${wk && typeof wkIcsNote === 'function' && wkIcsNote() ? `<div class="noprint">${wkIcsNote()}</div>` : ''}
   <article class="paper" aria-label="Graduation plan for advising">
    <header class="phead"><h2 class="ptitle">Graduation plan · draft for advising</h2><p>Prepared by the student with CampusPath on ${fmtDate(new Date().toISOString())}. A draft to discuss, not an official plan.</p></header>

    <section class="pblock"><h2>At a glance</h2>
     <dl class="pfacts">${advFacts().map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
     <div class="pkeys"><div><span>Projected graduation</span><b>${esc(gl.grad)}</b></div><div><span>Terms left</span><b>${gl.termsLeft}</b></div><div><span>Credits a term (average)</span><b>${gl.avg}</b></div><div><span>Questions for the advisor</span><b>${qs.length}</b></div></div>
     ${gl.known ? svgProgress(gl) : '<p class="psmall">Earned credits weren’t found in the DARS, so the credit bar is left out.</p>'}
     <p><b>Path:</b> ${esc(pl.chosen)}</p><p class="psmall">${esc(pl.others)}</p>${M.target ? `<p>I need to graduate by <b>${esc(M.target)}</b>${m.gradIdx > m.targetIdx ? ', and this path runs past it' : ', and this path meets it'}.</p>` : ''}${noteOf('plan') ? `<p class="pnote"><b>My note on the whole plan:</b> ${esc(noteOf('plan'))}</p>` : ''}</section>

    <section class="pblock"><h2>Next term: ${esc(tKey(next))} registration</h2>
     ${wk ? `<p class="psmall">The sections I picked on CampusPath’s Next term page${wk.asOf ? `, class schedule as of ${esc(wk.asOf)}` : ''}. Seats change quickly: confirm in PSU’s Class Schedule before registering.</p>
     <div class="pcrn"><span>CRNs to register</span><b>${esc(wk.crns.join('  ·  '))}</b><span>${wk.credits} credits</span></div>
     ${svgWeek(wk.sol)}
     <table class="psec"><thead><tr><th>Class</th><th>Type</th><th>CRN</th><th>Days and time</th><th>Format</th><th>Instructor</th></tr></thead><tbody>${wk.rows.map(x => `<tr><td><b>${esc(x.code)}</b><span class="psub">${esc(x.title)}</span></td><td>${esc(x.type)}</td><td>${esc(x.crn)}</td><td>${esc(x.when)}</td><td>${esc(x.fmt)}</td><td>${esc(x.who)}</td></tr>`).join('')}</tbody></table>
     ${wk.left.length ? `<p class="psmall"><b>Not scheduled yet:</b> ${esc(wk.left.join(' '))}</p>` : ''}`
     : `<p class="psmall">No class times picked for ${esc(tKey(next))} yet.<span class="noprint"> Open the <a href="#plan/current-term">Next term</a> tab to pick sections; they’ll show here with their CRNs.</span></p>`}
     ${nextHold.length ? `<p class="psmall"><b>Also this term (no class times):</b> ${nextHold.map(i => `${esc(holderType(i.holder.type).label)}: ${esc(i.holder.name)}, ${i.cr} credits`).join('; ')}</p>` : ''}</section>

    <section class="pblock"><h2>Graduation map, term by term</h2>
     ${svgTerms(m)}
     <p class="psmall">Projected graduation: <b>${tKey(m.terms[Math.max(0, m.gradIdx)])}</b>${m.unplaced.length ? `. ${m.unplaced.length} required class${m.unplaced.length > 1 ? 'es don’t' : ' doesn’t'} fit yet: ${esc(m.unplaced.map(itemTitle).join(', '))}` : ''}${m.minorLeft.length ? `. Minor classes that don’t fit yet: ${esc(m.minorLeft.map(itemTitle).join(', '))}` : ''}${m.dm.map ? `. The order follows PSU’s degree map: ${esc(m.dm.map.title)}` : ''}.</p>
     ${m.terms.slice(0, m.endIdx + 1).map(term).join('')}</section>

    <section class="pblock"><h2>To discuss</h2>
     <h3>Questions for my advisor (${qs.length})</h3>${qs.length ? `<ol>${qs.map(q => `<li>${esc(q.q)} <span class="psub">About: ${esc(q.about)}</span></li>`).join('')}</ol>` : '<p class="psmall">No questions in my notes yet. Any note that ends in “?” or starts with words like Ask, Check or Confirm shows up here.</p>'}
     <h3>Classes still to choose (${oc.length})</h3>${oc.length ? `<ul>${oc.map(i => `<li><b>${esc(slotName(i))}</b> (${esc(slotNeed(i))}), ${tKey(m.terms[m.placed.get(i.id)])}, about ${i.cr} credits</li>`).join('')}</ul>` : '<p class="psmall">None. Every requirement has a class.</p>'}
     ${holders.length ? `<h3>Placeholders (${holders.length})</h3><ul>${holders.map(i => `<li><b>${esc(holderType(i.holder.type).label)}:</b> ${esc(i.holder.name)}, ${tKey(m.terms[m.placed.get(i.id)])}, ${i.cr} credits${i.reqName ? ` · <b>Pending:</b> I’d like it to count toward ${esc(i.reqName)}; please confirm` : ''}</li>`).join('')}</ul>` : ''}
     ${claims.length ? `<h3>Pending claims (${claims.length})</h3><p class="psmall">Things I said are done that my DARS doesn’t show yet. They’re left out of this plan.</p><ul>${claims.map(c => `<li><b>Pending:</b> ${esc(c.label)}</li>`).join('')}</ul>` : ''}
     ${notes.some(n => n.gone) ? `<h3>Other notes</h3><p class="psmall">About things that aren’t on this map right now.</p><ul>${notes.filter(n => n.gone).map(n => `<li><b>${esc(n.about)}:</b> ${esc(n.text)}</li>`).join('')}</ul>` : ''}</section>

    <footer class="pfoot"><h2>Where the data comes from</h2><ul>${advSources().map(s => `<li>${esc(s)}</li>`).join('')}</ul><p><b>${ADV_FINAL}</b></p></footer>
   </article>
   ${advWorksheet(advModel())}
   <div class="card advsend advend noprint"><p class="small" style="margin:0"><b>Checked it over?</b> Download the PDF to keep, then email your advisor.</p><span class="acts"><button class="btn primary" id="advPdf2">Download PDF (letter size)</button><button class="tlink" id="advToTop">Email it ↑</button></span></div>
   <div class="card advsend advend noprint" id="advAgree"><p class="small" style="margin:0"><b>Did your advisor agree?</b> After your meeting, tell us at ${esc(FEEDBACK.to)}. Each answer opens your own email app with just that answer.</p><span class="acts">${['Yes', 'Mostly', 'No'].map(a => `<a class="tlink" href="${esc(agreeHref(a))}">${a}</a>`).join('')}</span></div></section>`;
}
/* ---------- Email: a brief the advisor reads before the meeting ----------
   Plain text in the student's own email app; the student attaches the PDF. Nothing is sent by CampusPath.
   Long lists are capped so the mailto link stays short enough for every email app. */
const ADV_MAIL_MAX = 1800;
const advClip = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
function advMailBody(D, nq) {
  const g = D.glance, wk = D.week, qs = D.questions, more = n => n > 0 ? [`…and ${n} more in the attached PDF.`] : [], L = [];
  L.push('Hi,', '', `Could we meet before ${D.nextName} registration to go over my graduation plan? The full plan is attached as a PDF. It’s a draft I made with CampusPath, not an official plan.`, '');
  L.push(`Program: ${D.program}`, `Projected graduation: ${g.grad} (${g.termsLeft} term${g.termsLeft > 1 ? 's' : ''} left)`);
  L.push(g.known ? `Credits: ${g.earned} earned${g.ip ? ` + ${g.ip} in progress` : ''} of ${g.total} needed (${Math.max(0, g.total - g.earned - g.ip)} to go)` : 'Credits: my DARS didn’t show my earned credits');
  L.push(`Path: ${D.pathName} (${D.pace})`); if (D.deadline) L.push(D.deadline);
  if (wk) { L.push('', `${wk.term} classes I plan to register for (${wk.credits} credits):`); wk.rows.forEach(x => L.push(`- ${x.code} ${x.type}: CRN ${x.crn}`)); }
  if (qs.length) { L.push('', 'Questions I’d like to cover:'); qs.slice(0, nq).forEach((q, i) => L.push(`${i + 1}. ${advClip(q.q, 200)}`)); L.push(...(nq ? more(qs.length - nq) : [`All ${qs.length} are in the attached PDF.`])); }
  if (D.confirm.length) { L.push('', 'Needs your confirmation:'); D.confirm.slice(0, 4).forEach(c => L.push(`- ${advClip(c, 160)}`)); L.push(...more(D.confirm.length - 4)); }
  if (D.choices.length) L.push('', `Classes still to choose: ${D.choices.length} (listed in the PDF).`);
  L.push('', 'Thank you!');
  return L.join('\n');
}
function advMailHref(to) {
  const D = advModel();
  let n = Math.min(6, D.questions.length), body = advMailBody(D, n);
  while (body.length > ADV_MAIL_MAX && n > 0) body = advMailBody(D, --n);   // fewer questions in the email, never a cut-off line
  return mailHref(String(to || '').trim(), `Advising: my graduation plan (${D.nextName} registration)`, body);
}
/* ---------- Print: a worksheet for a 30-minute meeting ----------
   Print-only (the screen shows the full page; the PDF is the complete record). Letter portrait, black and white,
   with boxes to tick and lines to write on. Every question, row, decision and term stays whole on a page, and each
   heading stays with its first item (index.html, .worksheet). */
function advWorksheet(D) {
  const g = D.glance, wk = D.week, box = '<i class="wsbox"></i>', lines = n => `<div class="wslines">${'<i></i>'.repeat(n)}</div>`;
  const sec = (title, items, cls = '') => `<section class="wsblock${cls}"><div class="wskeep"><h3>${title}</h3>${items[0] || ''}</div>${items.slice(1).join('')}</section>`;
  const qs = D.questions.length ? D.questions.map((q, i) => `<div class="wsq"><p>${box}<b>${i + 1}.</b> ${esc(q.q)}<span class="wssub">About: ${esc(q.about)}</span></p>${lines(2)}</div>`)
    : [1, 2, 3].map(n => `<div class="wsq"><p class="wsline">${box}<b>${n}.</b><i></i></p>${lines(2)}</div>`);
  const next = wk ? [`<p class="wssub">Sections picked on CampusPath${wk.asOf ? `, class schedule as of ${esc(wk.asOf)}` : ''} · ${wk.credits} credits. Tick each one once you’re registered.</p>
     <table><thead><tr><th class="wsck">Registered</th><th>Class</th><th>CRN</th><th>Days and time</th></tr></thead><tbody>${wk.rows.map(x => `<tr><td class="wsck">${box}</td><td><b>${esc(x.code)}</b> ${esc(x.type)}</td><td>${esc(x.crn)}</td><td>${esc(x.when)}</td></tr>`).join('')}</tbody></table>`]
    : [`<p>No class times picked for ${esc(D.nextName)} yet. Pick them with your advisor, or on CampusPath’s Next term page.</p>`];
  if (wk && wk.left.length) next.push(`<p class="wssub"><b>Not scheduled yet:</b> ${esc(wk.left.join(' '))}</p>`);
  if (D.nextHold.length) next.push(`<p class="wssub"><b>Also this term (no class times):</b> ${esc(D.nextHold.join('; '))}</p>`);
  const decide = [...D.choices.map(c => `<b>Choose a class:</b> ${esc(c)}`), ...D.confirm.map(c => `<b>Confirm:</b> ${esc(c)}`)]
    .map(t => `<div class="wsdec"><p>${box}${t}</p><p class="wsline">Decision:<i></i></p></div>`);
  const map = `<table><thead><tr><th>Term</th><th>Classes</th><th class="wscr">Cr.</th></tr></thead><tbody>${D.terms.map(t => `<tr><td><b>${esc(t.key)}</b>${t.marks.length ? `<span class="wssub">${esc(t.marks.join(', '))}</span>` : ''}</td><td>${esc([...t.rows.map(r => r.short), ...(t.open ? [`${t.open} open credit${t.open > 1 ? 's' : ''}`] : [])].join(', '))}</td><td class="wscr">${t.credits}</td></tr>`).join('')}</tbody></table>`;
  return `<article class="worksheet printonly" aria-label="Advising worksheet">
   <header class="wshead"><h2>Advising worksheet</h2><p>${esc(D.program)} · ${esc(D.date)}</p><p class="wsfill"><span class="wsline">Advisor:<i></i></span><span class="wsline">Meeting date:<i></i></span></p></header>
   <dl class="wsglance"><div><dt>Projected graduation</dt><dd>${esc(g.grad)}</dd></div><div><dt>Credits done / needed</dt><dd>${g.known ? `${g.earned} / ${g.total}${g.ip ? `<span class="wssub">+ ${g.ip} in progress</span>` : ''}` : 'Not on the DARS'}</dd></div><div><dt>Terms left</dt><dd>${g.termsLeft}</dd></div><div><dt>Path</dt><dd>${esc(D.pathName)}<span class="wssub">${esc(D.pace)}</span></dd></div></dl>
   ${D.deadline ? `<p class="wssub">${esc(D.deadline)}</p>` : ''}
   ${sec('Questions to cover', qs)}
   ${sec(`Next term: ${esc(D.nextName)} registration`, next)}
   ${sec('Decisions to make', decide.length ? decide : ['<p class="wssub">Nothing to decide: every requirement has a class, and nothing is waiting for confirmation.</p>'])}
   ${sec('Graduation map at a glance', ['<p class="wssub">Projected, term by term. The PDF has every class with its title, credits and notes.</p>' + map])}
   ${sec('Next steps / to do', [`<div class="wschecks">${`<p class="wsline">${box}<i></i></p>`.repeat(5)}</div>`], ' wswhole')}
   ${sec('Advisor’s notes', [lines(8)], ' wswhole')}
   <footer class="wsfoot"><p>${esc(ADV_ASK())}</p><p><b>${ADV_FINAL}</b></p></footer>
  </article>`;
}
/* ---------- the PDF: US Letter, built in the page (pdf.js) ----------
   The Claude artifact viewer runs pages in a sandbox that blocks the browser's print window and ordinary
   downloads, so print() does nothing there. The viewer's `downloads` capability can save a file the page makes,
   so the advising page builds a real PDF and hands it over; the student prints that PDF. Outside the viewer
   (opened from its own files), the PDF downloads normally and the Print button uses the browser's print window. */
let ADV_DL = null;                                         // the viewer's downloads namespace, once it answers (null outside the viewer)
if (window.claude && typeof claude.use === 'function') claude.use('downloads').then(d => { ADV_DL = d; }).catch(() => {});
const FRAMED = (() => { try { return self !== top; } catch (e) { return true; } })();
function advModel() {
  const P = S.profile, m = MAP || buildMap(), pl = advPaths(), notes = allNotes(m), g = Math.max(0, m.gradIdx), facts = advFacts(), date = fmtDate(new Date().toISOString());
  const terms = m.terms.slice(0, m.endIdx + 1).map((t, k) => {
    const list = m.items.filter(i => m.placed.get(i.id) === k), key = tKey(t), open = m.open[k], marks = [...(k === 0 ? ['next term'] : []), ...(k === g ? ['graduation term'] : [])];
    return { key, marks, name: [key, ...marks].join(' · '), credits: m.used[k] + open, open, note: noteOf('term:' + key), rows: list.map(i => {
      const c = i.code && course(i.code), so = slotState(i) === 'open';
      return { name: i.holder ? `${holderType(i.holder.type).label}: ${i.holder.name}` : so ? slotName(i) : itemTitle(i), sub: i.holder ? '' : so ? slotNeed(i) : c ? c.t : (i.sub || ''),
        short: i.holder ? i.holder.name : so ? `Choose: ${slotName(i)}` : i.reg ? itemTitle(i) : i.code || itemTitle(i),   // the worksheet's one-line term: codes, comma-joined
        tag: advLabel(i), note: i.holder ? i.holder.note : noteOf('item:' + i.id), cr: (so ? '~' : '') + i.cr };
    }) };
  }).filter(t => t.rows.length || t.open || t.note);
  const oc = m.items.filter(i => slotState(i) === 'open' && m.placed.has(i.id)), holders = m.items.filter(i => i.holder && m.placed.has(i.id));
  // what the advisor has to confirm: placeholders the student wants counted toward a requirement, and pending claims
  const confirm = [...holders.filter(i => i.reqName).map(i => `${holderType(i.holder.type).label}: ${i.holder.name} (${tKey(m.terms[m.placed.get(i.id)])}) counts toward ${i.reqName}`),
    ...(P.claims || []).map(c => `${c.label}: done, but not on my DARS yet`)];
  const lead = [`Projected graduation: ${tKey(m.terms[g])}.`, m.unplaced.length ? `Not placed yet: ${m.unplaced.map(itemTitle).join(', ')}.` : '', m.minorLeft.length ? `Minor classes that don't fit yet: ${m.minorLeft.map(itemTitle).join(', ')}.` : '', m.dm.map ? `The order follows PSU's degree map: ${m.dm.map.title}.` : ''].filter(Boolean).join(' ');
  const bars = [...Array(m.endIdx + 1).keys()].map(k => ({ label: termShort(m.terms[k]), used: m.used[k] || 0, open: m.open[k] || 0, next: k === 0, grad: k === g }));
  return { date, made: `Prepared ${date} by the student with CampusPath. A draft to discuss with an advisor, not an official plan.`, facts, program: facts[0][1], glance: advGlance(m), pathName: pl.name, pace: pl.pace, chosen: pl.chosen, others: pl.others, confirm,
    deadline: M.target ? `I need to graduate by ${M.target}${m.gradIdx > m.targetIdx ? ', and this path runs past it' : ', and this path meets it'}.` : '', planNote: noteOf('plan'), lead, terms, bars, nextName: tKey(m.terms[0]),
    choices: oc.map(i => `${slotName(i)} (${slotNeed(i)}), ${tKey(m.terms[m.placed.get(i.id)])}, about ${i.cr} credits`),
    holders: holders.map(i => `${holderType(i.holder.type).label}: ${i.holder.name}, ${tKey(m.terms[m.placed.get(i.id)])}, ${i.cr} credits${i.reqName ? `. Pending: I'd like it to count toward ${i.reqName}; please confirm` : ''}`),
    nextHold: holders.filter(i => m.placed.get(i.id) === 0).map(i => `${holderType(i.holder.type).label}: ${i.holder.name}, ${i.cr} credits`),
    claims: (P.claims || []).map(c => `Pending: ${c.label}`), questions: noteQuestions(notes), other: notes.filter(n => n.gone), sources: advSources(), week: advWeek() };
}
function advPdf() {
  const D = advModel(), doc = new PdfDoc('Graduation plan'), L = 54, W = PDF_LETTER.w - 2 * L, TOP = PDF_LETTER.h - 54, BOT = 60;
  // black-and-white only: black, grays and stripes carry every difference
  const INK = [0.07, 0.07, 0.07], MUTED = [0.33, 0.33, 0.33], RULE = [0.75, 0.75, 0.75], NOTE_BG = [0.93, 0.93, 0.93], BAR = [0.2, 0.2, 0.2], WHITE = [1, 1, 1], DARK = [0.33, 0.33, 0.33], LIGHT = [0.77, 0.77, 0.77], GRID = [0.73, 0.73, 0.73];
  let y = 0; const page = () => { doc.addPage(); y = TOP; };
  const box = (x, yb, w, h, color = INK, wd = 0.8) => { doc.line(x, yb, x + w, yb, color, wd); doc.line(x + w, yb, x + w, yb + h, color, wd); doc.line(x + w, yb + h, x, yb + h, color, wd); doc.line(x, yb + h, x, yb, color, wd); };
  const stripes = (x, yb, w, h) => { doc.rect(x, yb, w, h, WHITE); for (let sx = x + 1.5; sx < x + w; sx += 3.2) doc.line(sx, yb, sx, yb + h, INK, 1); };
  const T = (x, yy, s, font = 'F1', size = 9, color = INK, align = 'left') => { const e = pdfEnc(s), w = pdfWidth(e, font, size); doc.text(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, yy, e, font, size, color); return w; };
  const P = (text, o = {}) => { const font = o.bold ? 'F2' : 'F1', size = o.size || 10, x = L + (o.indent || 0), w = W - (o.indent || 0), lh = size * 1.32, lines = pdfWrap(text, font, size, w);
    return { h: lines.length * lh + (o.gap == null ? 4 : o.gap), draw: y0 => lines.forEach((ln, i) => doc.text(x, y0 - size - i * lh, ln, font, size, o.color || INK)) }; };
  const NOTE = (label, text, indent = 0) => { const size = 9.5, lh = size * 1.32, pad = 5, x = L + indent + 10, w = W - indent - 16, lab = pdfEnc(label + ' '), labW = pdfWidth(lab, 'F2', size);
    const lines = pdfWrap(text, 'F1', size, w - labW); const h = lines.length * lh + pad * 2;
    return { h: h + 4, draw: y0 => { doc.rect(L + indent, y0 - h, W - indent, h, NOTE_BG); doc.rect(L + indent, y0 - h, 2.5, h, BAR); doc.text(x, y0 - pad - size, lab, 'F2', size, INK); lines.forEach((ln, i) => doc.text(x + labW, y0 - pad - size - i * lh, ln, 'F1', size, INK)); } }; };
  const H2 = (text, num) => ({ h: 30, draw: y0 => { if (num) { doc.rect(L, y0 - 21, 16, 16, INK); T(L + 8, y0 - 17, String(num), 'F2', 10, WHITE, 'center'); } T(L + (num ? 22 : 0), y0 - 17, text, 'F2', 13, INK); doc.line(L, y0 - 25, L + W, y0 - 25, INK, 0.8); } });
  const H3 = text => P(text, { bold: true, size: 10.5, gap: 3 });
  const LI = (text, mark) => { const b = P(text, { indent: 20, gap: 2 }), m = pdfEnc(mark); return { h: b.h, draw: y0 => { doc.text(L + 16 - pdfWidth(m, 'F1', 10), y0 - 10, m, 'F1', 10, INK); b.draw(y0); } }; };
  const ROW = r => {   // class | status | credits
    const cw = [W - 170, 128, 42], s = 9.5, lh = s * 1.3, nf = r.plain ? 'F1' : 'F2', name = pdfWrap(r.name, nf, s, cw[0] - 8), sub = r.sub ? pdfWrap(r.sub, 'F1', 8.5, cw[0] - 8) : [], tag = r.tag ? pdfWrap(r.tag, 'F1', 8.5, cw[1] - 6) : [];
    const note = r.note ? NOTE('Note:', r.note, 8) : null, hText = Math.max(name.length * lh + sub.length * 8.5 * 1.3, tag.length * 8.5 * 1.3), h = 6 + hText + (note ? note.h + 2 : 0) + 4;
    return { h, draw: y0 => { let yy = y0 - 6;
      name.forEach(ln => { doc.text(L + 4, yy - s, ln, nf, s, r.plain ? MUTED : INK); yy -= lh; }); sub.forEach(ln => { doc.text(L + 4, yy - 8.5, ln, 'F1', 8.5, MUTED); yy -= 8.5 * 1.3; });
      tag.forEach((ln, i) => doc.text(L + cw[0], y0 - 6 - 8.5 - i * 8.5 * 1.3, ln, 'F1', 8.5, MUTED));
      const cr = pdfEnc(r.cr); doc.text(L + W - 4 - pdfWidth(cr, 'F1', s), y0 - 6 - s, cr, 'F1', s, INK);
      if (note) note.draw(y0 - 6 - hText - 2);
      doc.line(L, y0 - h + 1, L + W, y0 - h + 1, [0.86, 0.86, 0.86]); } };
  };
  const THEAD = () => ({ h: 16, draw: y0 => { [['Class', L + 4], ['Status', L + W - 170]].forEach(([t, x]) => doc.text(x, y0 - 10, pdfEnc(t), 'F2', 8, MUTED)); const c = pdfEnc('Cr.'); doc.text(L + W - 4 - pdfWidth(c, 'F2', 8), y0 - 10, c, 'F2', 8, MUTED); doc.line(L, y0 - 14, L + W, y0 - 14, RULE); } });
  const GAP = h => ({ h, draw: () => {} });
  const place = b => { if (y - b.h < BOT) page(); b.draw(y); y -= b.h; };
  const group = bs => { const h = bs.reduce((s, b) => s + b.h, 0); if (h <= TOP - BOT) { if (y - h < BOT) page(); } else if (bs.length > 1 && y - bs[0].h - bs[1].h < BOT) page(); bs.forEach(place); };
  const section = (title, bs, num) => { const all = [H2(title, num), ...bs]; if (all.reduce((s, b) => s + b.h, 0) <= 150) return group(all); group(all.slice(0, 2)); all.slice(2).forEach(place); };
  // graphics
  const LEGEND = items => ({ h: 16, draw: y0 => { let x = L; items.forEach(([kind, label]) => { const yb = y0 - 11; if (kind === 'earned' || kind === 'dark') doc.rect(x, yb, 9, 9, kind === 'dark' ? DARK : INK); else if (kind === 'ip') stripes(x, yb, 9, 9); else if (kind === 'plan') doc.rect(x, yb, 9, 9, LIGHT); box(x, yb, 9, 9, INK, 0.6); x += 13 + T(x + 13, yb + 1.5, label, 'F1', 8.5, INK) + 14; }); } });
  const PROGRESS = g => { const tot = Math.max(g.total, g.earned + g.ip + g.planned + g.left) || 1, segs = [['earned', g.earned], ['ip', g.ip], ['plan', g.planned], ['left', g.left]];
    return { h: 30, draw: y0 => { let x = L; const yb = y0 - 24, h = 20; segs.forEach(([k, v]) => { const w = v / tot * W; if (w <= 0) return; if (k === 'earned') doc.rect(x, yb, w, h, INK); else if (k === 'ip') stripes(x, yb, w, h); else if (k === 'plan') doc.rect(x, yb, w, h, LIGHT); box(x, yb, w, h, INK, 0.6); x += w; }); box(L, yb, W, h, INK, 1.2); } }; };
  const KEYS = g => ({ h: 40, draw: y0 => { const cells = [['PROJECTED GRADUATION', g.grad], ['TERMS LEFT', String(g.termsLeft)], ['CREDITS A TERM (AVERAGE)', String(g.avg)], ['QUESTIONS FOR THE ADVISOR', String(D.questions.length)]], cw = W / 4;
    cells.forEach(([k, v], i) => { const x = L + i * cw; box(x + 1, y0 - 36, cw - 6, 34, INK, 0.6); T(x + 7, y0 - 12, k, 'F2', 6.5, MUTED); T(x + 7, y0 - 28, v, 'F2', 12, INK); }); } });
  const TERMBARS = bars => { const n = bars.length, cw = Math.min(46, W / Math.max(1, n)), bh = 80, maxCr = Math.max(20, ...bars.map(b => b.used + b.open));
    return { h: bh + 46, draw: y0 => { const base = y0 - 12 - bh, yv = v => base + v / maxCr * bh; doc.line(L, base, L + cw * n, base, INK, 0.8);
      bars.forEach((b, k) => { const x = L + k * cw + cw * 0.17, w = cw * 0.66, mid = L + k * cw + cw / 2;
        if (b.used) { doc.rect(x, base, w, yv(b.used) - base, DARK); box(x, base, w, yv(b.used) - base, INK, 0.6); }
        if (b.open) { stripes(x, yv(b.used), w, yv(b.used + b.open) - yv(b.used)); box(x, yv(b.used), w, yv(b.used + b.open) - yv(b.used), INK, 0.6); }
        T(mid, yv(b.used + b.open) + 3, String(b.used + b.open), 'F2', 7.5, INK, 'center');
        T(mid, base - 10, b.label, b.next ? 'F2' : 'F1', 7.5, INK, 'center');
        if (b.next) T(mid, base - 19, 'next', 'F1', 7, MUTED, 'center'); if (b.grad) T(mid, base - 19, '^ grad', 'F2', 7, INK, 'center'); }); } }; };
  const WEEK = sol => { const placed = sol.opts.filter(o => !o.skip), all = placed.flatMap(o => o.meets); if (!all.length) return null;
    const days = WK_DAYS.filter(d => d !== 'S' || all.some(mt => mt.d === 'S')), start = Math.floor(Math.min(8 * 60, ...all.map(mt => mt.b)) / 60) * 60, end = Math.ceil(Math.max(17 * 60, ...all.map(mt => mt.e)) / 60) * 60;
    const LX = 40, cw = (W - LX) / days.length, px = 0.3, H = (end - start) * px;
    return { h: H + 26, draw: y0 => { const top = y0 - 16, yt = t => top - (t - start) * px;
      days.forEach((d, i) => { T(L + LX + i * cw + cw / 2, y0 - 10, wkDayName(d), 'F2', 8, INK, 'center'); doc.line(L + LX + i * cw, top, L + LX + i * cw, top - H, GRID, 0.5); });
      for (let t = start; t <= end; t += 60) { doc.line(L + LX, yt(t), L + W, yt(t), GRID, 0.5); T(L + LX - 4, yt(t) - 3, wkClock(t), 'F1', 7, MUTED, 'right'); }
      box(L + LX, top - H, W - LX, H, INK, 0.8);
      placed.forEach(o => o.meets.filter(mt => days.includes(mt.d)).forEach(mt => { const i = days.indexOf(mt.d), x = L + LX + i * cw + 2.5, h = Math.max(11, (mt.e - mt.b) * px), yb = yt(mt.b) - h;
        doc.rect(x, yb, cw - 5, h, WHITE); box(x, yb, cw - 5, h, INK, 1.1); T(x + 3, yt(mt.b) - 9, o.code, 'F2', 7.5, INK); if (h >= 21) T(x + 3, yt(mt.b) - 18, `${wkClock(mt.b)}-${wkClock(mt.e)}`, 'F1', 6.5, MUTED); })); } }; };
  const SECROW = (x, head) => { const cols = [[0, 112], [112, 52], [164, 44], [208, 112], [320, 70], [390, W - 390]], s = head ? 7.5 : 8.5, f = head ? 'F2' : 'F1';
    const cells = head ? ['Class', 'Type', 'CRN', 'Days and time', 'Format', 'Instructor'] : [`${x.code} ${x.title}`, x.type, x.crn, x.when, x.fmt, x.who];
    const wrapped = cells.map((c, i) => pdfWrap(c, i === 0 && !head ? 'F2' : f, s, cols[i][1] - 6)), h = Math.max(...wrapped.map(w => w.length)) * s * 1.3 + 6;
    return { h, draw: y0 => { wrapped.forEach((ls, i) => ls.forEach((ln, j) => doc.text(L + cols[i][0] + 2, y0 - 3 - s - j * s * 1.3, ln, i === 0 && !head ? 'F2' : f, s, head ? MUTED : INK))); doc.line(L, y0 - h + 1, L + W, y0 - h + 1, head ? RULE : [0.86, 0.86, 0.86]); } }; };
  const CRNBOX = wk => ({ h: 34, draw: y0 => { box(L, y0 - 30, W, 28, INK, 1.4); T(L + 10, y0 - 13, 'CRNS TO REGISTER', 'F2', 7, MUTED); T(L + 10, y0 - 25, wk.crns.join('   '), 'F2', 11, INK); T(L + W - 10, y0 - 20, `${wk.credits} credits`, 'F1', 9, INK, 'right'); } });

  page();
  place(P('Graduation plan', { bold: true, size: 18, gap: 2 })); place(P(D.made, { size: 9.5, color: MUTED, gap: 10 }));
  // 1. At a glance
  place(H2('At a glance', 1));
  for (let i = 0; i < D.facts.length; i += 2) {      // facts in two columns
    const pair = D.facts.slice(i, i + 2), cells = pair.map(([k, v]) => ({ k: pdfEnc(k.toUpperCase()), v: pdfWrap(v, 'F1', 10, W / 2 - 16) })), h = 12 + Math.max(...cells.map(c => c.v.length)) * 13 + 6;
    place({ h, draw: y0 => cells.forEach((c, j) => { const x = L + j * (W / 2); doc.text(x, y0 - 9, c.k, 'F2', 7.5, MUTED); c.v.forEach((ln, n) => doc.text(x, y0 - 22 - n * 13, ln, 'F1', 10, INK)); }) });
  }
  place(GAP(4)); place(KEYS(D.glance)); place(GAP(4));
  if (D.glance.known) { const g = D.glance; group([PROGRESS(g), LEGEND([['earned', `Earned ${g.earned}`], ['ip', `In progress or registered ${g.ip}`], ['plan', `Planned ${g.planned}`], ...(g.left ? [['left', `Not planned yet ${g.left}`]] : [])]), P(`Credits toward the ${g.total} needed to graduate.`, { size: 8.5, color: MUTED, gap: 6 })]); }
  place(P(`Path: ${D.chosen}`, { bold: true })); place(P(D.others, { size: 9.5, color: MUTED })); if (D.deadline) place(P(D.deadline)); if (D.planNote) place(NOTE('My note on the whole plan:', D.planNote));
  place(GAP(8));
  // 2. Next term
  const wk = D.week;
  if (wk) {
    const wg = WEEK(wk.sol);
    group([H2(`Next term: ${D.nextName} registration`, 2), P(`The sections I picked on CampusPath's Next term page${wk.asOf ? `, class schedule as of ${wk.asOf}` : ''}. Seats change quickly: confirm in PSU's Class Schedule before registering.`, { size: 9, color: MUTED, gap: 6 }), CRNBOX(wk), ...(wg ? [wg] : [])]);
    group([SECROW(null, true), ...wk.rows.map(x => SECROW(x))]);        // the sections table stays on one page when it fits
    if (wk.left.length) place(P(`Not scheduled yet: ${wk.left.join(' ')}`, { size: 9, color: MUTED }));
  } else section(`Next term: ${D.nextName} registration`, [P(`No class times picked for ${D.nextName} yet.`, { size: 9.5, color: MUTED })], 2);
  if (D.nextHold.length) place(P(`Also this term (no class times): ${D.nextHold.join('; ')}`, { size: 9, color: MUTED }));
  place(GAP(8));
  // 3. Graduation map
  group([H2('Graduation map, term by term', 3), TERMBARS(D.bars), LEGEND([['dark', 'Classes on the map'], ['ip', 'Open credits (electives or anything you choose)']]), P(D.lead, { size: 9, color: MUTED, gap: 6 })]);
  // terms flow down the page: a term that fits stays whole; one that doesn't starts here when its heading and two
  // classes fit (so no big blank gap), and carries on under "(continued)" with the column headings repeated
  const termTitle = t => `${t.name}  ·  ${t.credits} credits${t.open ? ` (${t.open} open for electives)` : ''}`, sum = bs => bs.reduce((s, b) => s + b.h, 0);
  D.terms.forEach(t => {
    const head = [P(termTitle(t), { bold: true, size: 10.5, gap: 3 }), ...(t.note ? [NOTE('Note:', t.note)] : []), THEAD()];
    const rows = [...t.rows.map(ROW), ...(t.open ? [ROW({ name: 'Open credits: electives, a minor, or anything you choose', sub: '', tag: '', note: '', cr: String(t.open), plain: true })] : [])];
    if (sum(head) + sum(rows) <= y - BOT) { head.forEach(place); rows.forEach(place); place(GAP(8)); return; }
    if (rows.length < 4 || y - BOT < sum(head) + sum(rows.slice(0, 2))) page();
    head.forEach(place);
    rows.forEach((r, i) => {
      const lastTwo = i === rows.length - 2 && y - r.h >= BOT && y - r.h - rows[i + 1].h < BOT;
      if (y - r.h < BOT || lastTwo) { page(); place(P(`${t.name} (continued)`, { bold: true, size: 10.5, gap: 3 })); place(THEAD()); }
      place(r);
    });
    place(GAP(8));
  });
  // 4. To discuss
  // each heading moves to the next page with its first item, so no heading is left alone at the bottom of a page
  place(GAP(4));
  const sub = (head, items) => { group([...head, items[0]]); items.slice(1).forEach(place); }, none = t => [P(t, { size: 9.5, color: MUTED })];
  sub([H2('To discuss', 4), H3(`Questions for my advisor (${D.questions.length})`)], D.questions.length ? D.questions.map((q, i) => LI(`${q.q}  (About: ${q.about})`, `${i + 1}.`)) : none('No questions in my notes yet.'));
  sub([H3(`Classes still to choose (${D.choices.length})`)], D.choices.length ? D.choices.map(c => LI(c, '•')) : none('None. Every requirement has a class.'));
  sub([H3(`Placeholders (${D.holders.length})`)], D.holders.length ? D.holders.map(c => LI(c, '•')) : none('None.'));
  sub([H3(`Pending claims (${D.claims.length})`)], D.claims.length ? [...none('Things I said are done that my DARS doesn’t show yet. They’re left out of this plan.'), ...D.claims.map(c => LI(c, '•'))] : none('None.'));
  if (D.other.length) sub([H3('Other notes')], D.other.map(n => LI(`${n.about}: ${n.text}`, '•')));
  place(GAP(8));
  section('Where the data comes from', [...D.sources.map(s => LI(s, '•')), P(ADV_ASK(), { size: 8.5, color: MUTED, gap: 4 }), P(ADV_FINAL, { bold: true, gap: 0 })]);
  // footer on every page
  const n = doc.pages.length;
  doc.pages.forEach((ops, i) => { doc.cur = ops; doc.line(L, 44, L + W, 44, RULE); doc.text(L, 32, pdfEnc('CampusPath · draft for advising, not an official plan · Your DARS and your advisor have the final word'), 'F1', 7.5, MUTED); const pg = pdfEnc(`Page ${i + 1} of ${n}`); doc.text(L + W - pdfWidth(pg, 'F1', 7.5), 32, pg, 'F1', 7.5, MUTED); });
  return doc.bytes();
}
// Saves a file the page made (the advising PDF, the class-schedule calendar). Nothing is uploaded anywhere.
// msg: { what: 'the PDF', saved: toast after saving, instead: what to do when saving isn't possible }. Resolves true when saved.
async function saveFile(name, data, type, msg) {
  if (ADV_DL) {                                                // inside the Claude viewer: its downloads capability asks the student, then saves
    try { await ADV_DL.save({ filename: name, data: new Blob([data], { type }) }); toast(msg.saved); return true; }
    catch (e) { const c = e && e.code; if (c === 'declined') return false; toast(c === 'rate_limited' ? 'A save is already waiting for your answer' : c === 'host_unavailable' ? `This app can’t save files. Open CampusPath in a browser on a computer to save ${msg.what}` : `Couldn’t save ${msg.what} here. ${msg.instead}`); return false; }
  }
  if (FRAMED) { toast(`Saving files isn’t allowed in this view. ${msg.instead}`); return false; }
  try {                                                        // opened on its own: an ordinary download
    const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(msg.saved); return true;
  } catch (e) { toast(`Couldn’t save ${msg.what} here. ${msg.instead}`); return false; }
}
async function saveAdvisingPdf() {
  const instead = FRAMED ? 'Open CampusPath in its own browser tab to save it.' : 'Try Print instead.';   // the print window doesn’t open in a framed view
  let bytes; try { bytes = advPdf(); } catch (e) { toast('Couldn’t make the PDF. ' + instead); return; }
  const d = new Date(), name = `CampusPath graduation plan ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.pdf`;   // the student's own date, not UTC
  await saveFile(name, bytes, 'application/pdf', { what: 'the PDF', saved: 'PDF saved. Attach it to your email to your advisor', instead });
}
function bindAdvising() {
  const pn = $('#view .nplan'); if (pn) { bindNoteFields(pn); const t = pn.querySelector('textarea'); t.onchange = () => render(); }   // the summary below picks up the note when you leave the box
  $('#advPdf').onclick = saveAdvisingPdf;
  const p2 = $('#advPdf2'); if (p2) p2.onclick = saveAdvisingPdf;
  const up = $('#advToTop'); if (up) up.onclick = () => { scrollTo({ top: 0, behavior: 'smooth' }); const to = $('#advTo'); if (to) to.focus({ preventScroll: true }); };
  const pr = $('#advPrint'); if (pr) pr.onclick = () => print();
  const ml = $('#advMail'); if (ml) ml.onclick = () => { const to = $('#advTo').value.trim(); if (to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { toast('That email address doesn’t look right'); return; } location.href = advMailHref(to); };
  const ics = $('#advIcs'); if (ics && typeof saveWeekIcs === 'function') ics.onclick = saveWeekIcs;
}
