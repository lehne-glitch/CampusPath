/* =====================================================================
   SECTIONS, LIVE-SEAT LINKS, AND (WHEN TURNED ON) COARSE SEAT STATUS
   CampusPath never contacts PSU from the browser. It reads data/psu-offerings.js,
   which pipeline/run.js refreshes once a night (2–4 am Pacific).

   By default the data has section times only, and every section links to PSU's
   live class search for seats. If the pipeline's SEAT_DATA_ENABLED flag is on,
   each section also carries a coarse status, never a number:
     schedule[term].seatsAt = ISO time the counts were captured
     courses[code].x[i].ss  = 'open' | 'filling' | 'full' | 'wait'
     O.seatStaleHours       = hide statuses older than this (default 36)
     O.fill[code]           = { c: label, p: { "instructor|days|time": label } } (fill-speed hints, 2+ terms of history)
   Data format otherwise (sections, from the nightly job):
     courses: { "BI 251": { s: sections, m: formats (P/H/O/A), f: [instructors], r: restrictions,
       x: [ { crn, type, meth, m, days: "MW", b: "1000", e: "1150", sd, ed, hpw, f: [instructors], link, cr } ] } }
   ===================================================================== */
'use strict';
const DAY_NAMES = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };
const SEAT_LABEL = { open: 'Open', filling: 'Filling up', full: 'Full', wait: 'Waitlist' };
const SEAT_TONE = { open: 'ok', filling: 'warn', full: 'bad', wait: 'warn' };

// "Nov 19, 2:24 pm" (the year only when it isn't this year), in the student's own time zone
function fmtAsOf(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const opt = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  if (d.getFullYear() !== new Date().getFullYear()) opt.year = 'numeric';
  return d.toLocaleString('en-US', opt).replace(/\s?([AP])M$/, (m, x) => ' ' + x.toLowerCase() + 'm');
}
// "2:10 am today" / "2:10 am yesterday" / "Nov 19, 2:10 am"
function fmtSeatAsOf(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([AP])M$/, (m, x) => ' ' + x.toLowerCase() + 'm');
  const day = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toDateString(); };
  return d.toDateString() === day(0) ? `${t} today` : d.toDateString() === day(1) ? `${t} yesterday` : fmtAsOf(iso);
}
// when the section data was last refreshed (the next term's, else the file's)
function seatsAsOf(term) {
  const O = campus().offerings && campus().offerings(); if (!O) return null;
  term = term || (S.profile && S.profile.nextTerm);
  const sch = term && O.schedule[`${term.year}${TERM_CODE[term.season]}`];
  return (sch && sch.updated) || (O.updated && O.updated.sections) || O.generated || null;
}
const liveUrl = () => { const O = campus().offerings && campus().offerings(); return (O && O.liveSearchUrl) || campus().scheduleUrl; };
const liveLink = (txt = 'Class Schedule ↗') => `<a href="${liveUrl()}" target="_blank" rel="noopener">${txt}</a>`;
const liveSeatsLink = crn => `<a class="small" href="${liveUrl()}" target="_blank" rel="noopener"${crn ? ` title="Search for CRN ${esc(String(crn))}"` : ''}>Check live seats →</a>`;

/* ---------- coarse seat status (only when the pipeline sends it, and only while fresh) ---------- */
// the capture time of a term's statuses, or null when there are none or they're too old to show
function seatStatusAt(termCode) {
  const O = campus().offerings && campus().offerings(); if (!O || !O.schedule) return null;
  const sch = O.schedule[termCode]; if (!sch || !sch.seatsAt) return null;
  const age = Date.now() - Date.parse(sch.seatsAt);
  return age >= 0 && age <= (O.seatStaleHours || 36) * 36e5 ? sch.seatsAt : null;
}
const nextTermCode = () => { const t = S.profile && S.profile.nextTerm; return t ? `${t.year}${TERM_CODE[t.season]}` : null; };
// one section: 'open' · 'filling' · 'full' · 'wait' · 'unknown' (no status, or too old to trust)
function sectionState(x, termCode = nextTermCode()) {
  return x && x.ss && SEAT_LABEL[x.ss] && seatStatusAt(termCode) ? x.ss : 'unknown';
}
// a course (an offering() result): the best status among its sections in the formats `pick` allows
function seatInfo(o, pick) {
  if (!o || o.st !== 'sched' || !o.x || !o.x.length || !o.seatsAt) return null;
  const xs = pick ? o.x.filter(x => !x.m || pick.includes(x.m) || x.m === 'A') : o.x;
  const st = xs.map(x => x.ss).filter(s => SEAT_LABEL[s]);
  if (!st.length) return null;
  const best = ['open', 'filling', 'wait', 'full'].find(s => st.includes(s));
  return { st: best, asOf: o.seatsAt, n: xs.length, sections: true };
}
function seatText(si) {
  if (!si || !SEAT_LABEL[si.st]) return 'Check live seats';
  return `${SEAT_LABEL[si.st]}${si.asOf ? ` as of ${fmtSeatAsOf(si.asOf)}` : ''}`;
}
const seatShort = si => !si || !SEAT_LABEL[si.st] ? '' : SEAT_LABEL[si.st];
const seatTone = si => !si || !SEAT_LABEL[si.st] ? 'slate' : SEAT_TONE[si.st];
const seatChip = st => SEAT_LABEL[st] ? `<span class="chip ${SEAT_TONE[st]} seatchip">${SEAT_LABEL[st]}</span>` : '';
// for sorting: open classes first, then full ones, then projected, unknown, not offered
function offerRank(o) {
  if (!o) return 4;
  if (o.st === 'sched') { const si = seatInfo(o); return si && (si.st === 'full' || si.st === 'wait') ? 1 : 0; }
  return { proj: 2, tent: 2, unknown: 3, not: 5 }[o.st] ?? 4;
}

/* ---------- fill-speed hint (2+ past terms of history; otherwise nothing) ---------- */
const FILL_TEXT = {
  fast: 'Usually fills within 3 days of registration opening — register early.',
  twoWeeks: 'Usually fills within 2 weeks of registration opening.',
  seats: 'Usually still has seats after registration opens.',
};
function fillHint(code, x) {
  const O = campus().offerings && campus().offerings(); const f = O && O.fill && O.fill[code]; if (!f) return '';
  const key = x ? fillKey(x) : null, label = (key && f.p && f.p[key]) || f.c;
  return label && FILL_TEXT[label] ? `<span class="fillhint">${FILL_TEXT[label]}</span>` : '';
}
const fillKey = x => [(x.f || [])[0] || '', x.days || '', x.b || ''].join('|');

/* ---------- section list (course details) ---------- */
function clock(t) {
  if (!t || !/^\d{3,4}$/.test(t)) return '';
  const h = +t.slice(0, -2), m = t.slice(-2), ap = h >= 12 ? 'pm' : 'am';
  return `${h % 12 || 12}${m === '00' ? '' : ':' + m} ${ap}`;
}
function meetText(x) {
  if (!x.days) return x.m === 'O' ? 'No set meeting time (online)' : 'Time not posted';
  const days = [...x.days].map(d => DAY_NAMES[d] || d).join('/');
  return `${days} ${clock(x.b)}${x.e ? '–' + clock(x.e) : ''}`.trim();
}
// "Jan 4 – Feb 5" when a section runs only part of the term
function partTerm(x, term) {
  if (!x.sd || !x.ed) return '';
  const cal = campus().calendar && campus().calendar[termName(term)];
  if (cal && x.sd <= cal[0] && x.ed >= cal[1]) return '';
  const f = s => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return cal ? `Runs ${f(x.sd)} – ${f(x.ed)} only` : `${f(x.sd)} – ${f(x.ed)}`;
}
function sectionsBlock(code) {
  const P = S.profile, o = offering(code); if (o.st !== 'sched') return typeof wkPastPattern === 'function' ? wkPastPattern(code) : '';   // not posted yet: a past term's times, labeled as a pattern (schedule.js)
  const pick = S.modes || 'PHO', at = o.seatsAt, hint = fillHint(code);
  if (!o.x || !o.x.length) return `<div class="blk"><div class="cap">Sections in ${termName(P.nextTerm)}</div>
    <p class="small" style="margin:0">${o.s ? `${o.s} section${o.s === 1 ? '' : 's'}. ` : ''}CampusPath’s data doesn’t have each section’s days and times yet. See them, and live seats, in the ${liveLink()}.</p>${hint}</div>`;
  const rank = { open: 0, filling: 1, wait: 2, full: 3, unknown: 0 };
  const xs = [...o.x].sort((a, b) => rank[sectionState(a)] - rank[sectionState(b)] || (a.days ? 0 : 1) - (b.days ? 0 : 1) || String(a.b || '').localeCompare(String(b.b || '')));
  const row = x => {
    const st = sectionState(x), part = partTerm(x, P.nextTerm), outFmt = x.m && x.m !== 'A' && !pick.includes(x.m), sh = fillHint(code, x);
    // schedule.js: does it fit the times the student marked, and a button that puts it in the weekly schedule
    const fit = typeof wkSectionFit === 'function' ? wkSectionFit(code, x) : '', fitTxt = { fit: 'Fits your times', pref: 'In a “rather not” time', no: 'During your can’t-do times' }[fit];
    const use = typeof wkSectionFit === 'function' && x.crn ? `<button class="chip violet" data-usesec="${esc(code)}|${esc(String(x.crn))}">Put in my schedule</button>` : '';
    return `<tr class="${st === 'full' || st === 'wait' ? 'sfull' : ''}"><td><b>${esc(x.type || 'Section')}</b><span class="small">CRN ${esc(String(x.crn || '—'))}${x.link ? ` · linked “${esc(x.link)}”` : ''}</span>${use}</td>
      <td>${esc(meetText(x))}${part ? `<span class="small">${esc(part)}</span>` : ''}${fitTxt ? `<span class="small" style="color:var(--${fit === 'fit' ? 'success' : fit === 'pref' ? 'warning' : 'danger'})">${fitTxt}</span>` : ''}${sh && sh !== hint ? sh : ''}</td>
      <td>${esc(x.meth || MODES[x.m] || '—')}${outFmt ? `<span class="small">not a format you picked</span>` : ''}</td>
      <td>${esc((x.f || []).join(', ') || 'TBA')}</td>
      <td>${st !== 'unknown' ? seatChip(st) : ''}${liveSeatsLink(x.crn)}</td></tr>`;
  };
  const links = [...new Set(o.x.map(x => x.link).filter(Boolean))];
  const when = at ? `seats as of ${esc(fmtSeatAsOf(at))}` : `updated ${esc(fmtAsOf(seatsAsOf()))}`;
  return `<div class="blk"><div class="cap">Sections in ${termName(P.nextTerm)} · ${when}</div>${hint}
    <div class="stab-wrap"><table class="stab"><thead><tr><th scope="col">Section</th><th scope="col">Days and times</th><th scope="col">Format</th><th scope="col">Instructor</th><th scope="col">Seats</th></tr></thead>
    <tbody>${xs.map(row).join('')}</tbody></table></div>
    ${links.length ? `<p class="small" style="margin:0">Sections with the same link letters (${links.map(esc).join(', ')}) are taken together: register for one of each type with that link.</p>` : ''}
    <p class="small" style="margin:0">${at ? 'Seat status is a rough guide from last night. ' : ''}Seats change by the minute: check them in PSU’s live class search before you register (search by CRN).</p></div>`;
}

/* ---------- next-term plan: required classes with no open seats (only with fresh seat status) ---------- */
function noSeatsNote(list) {
  const P = S.profile, pick = S.modes || 'PHO', rows = [];
  for (const it of list) {
    if (it.reg || !it.code) continue;
    const o = offering(it.code), si = seatInfo(o, pick.length === 3 ? null : pick);
    if (!si || (si.st !== 'full' && si.st !== 'wait')) continue;
    const ideas = [];
    if (si.st === 'wait') ideas.push('join the waitlist');
    const all = pick.length === 3 ? null : seatInfo(o);
    if (all && (all.st === 'open' || all.st === 'filling')) ideas.push('try another format above: a section in a format you didn’t pick may have seats');
    const alts = (it.alts || []).filter(a => { const s = seatInfo(offering(a)); return s && (s.st === 'open' || s.st === 'filling'); });
    if (alts.length) ideas.push(`take ${alts.slice(0, 2).join(' or ')} instead, which fills the same requirement`);
    const later = [after(P.nextTerm), after(after(P.nextTerm))].map(t => ({ t, o: offering(it.code, t) })).find(x => x.o.st === 'sched' || x.o.st === 'proj' || x.o.st === 'tent');
    if (later) ideas.push(`plan it for ${termName(later.t)} (${later.o.st === 'sched' ? 'scheduled' : later.o.st === 'proj' ? 'projected' : 'tentatively projected'})`);
    ideas.push(`check the ${liveLink('live class search ↗')}, since seats open up as students change plans`);
    rows.push(`<li><b><button data-course="${esc(it.code)}">${esc(it.code)}</button> looked ${si.st === 'wait' ? 'full, with a waitlist' : 'full'}</b>${pick.length === 3 ? '' : ' in the formats you picked'} as of ${esc(fmtSeatAsOf(si.asOf))}. You could ${ideas.join('; ')}.</li>`);
  }
  if (!rows.length) return '';
  return `<div class="note" style="background:var(--danger-bg)"><span>${ic('seats')}</span><div><b>${rows.length === 1 ? 'A class in this option may be full' : `${rows.length} classes in this option may be full`}</b><ul class="seatlist">${rows.join('')}</ul></div></div>`;
}
