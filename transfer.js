/* =====================================================================
   OREGON TRANSFER — Common Course Numbering and Major Transfer Maps
   Data: data/or-ccn.js and data/or-mtm.js, built by tools/extract-transfer.js
   from Oregon HECC's PDFs. Wording is copied from the PDFs. Nothing here is
   personalized and nothing is sent anywhere.
   - A PSU "Z" course on Oregon's CCN list gets an "Oregon common course" chip
     on course cards and a note in its details.
   - Explore majors shows the matching Major Transfer Map, when there is one,
     under PSU's degree map. A map lists the community colleges that signed
     it; that doesn't mean each one offers the degree yet, so we never say so.
   ===================================================================== */
'use strict';
const ORT = () => window.CAMPUSPATH_TRANSFER || {};
const ortDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'an unknown date'; };

/* ---------- Common Course Numbering ---------- */
// The CCN entry for a PSU course code, only when PSU lists it with the Z (so PSU has adopted it).
function ccnFor(code) {
  const m = /^([A-Z]+) (\d{3}Z)$/.exec(code || ''), C = ORT().ccn;
  if (!m || !C) return null;
  return C.courses.find(c => c.num === m[2] && c.prefixes.includes(m[1])) || null;
}
function ccnChip(code) { return ccnFor(code) ? chip('Oregon common course', 'teal') : ''; }
function ccnBlock(code) {
  const c = ccnFor(code), C = ORT().ccn; if (!c) return '';
  return `<div class="blk"><div class="cap">Oregon transfer</div><p><b>Oregon common course:</b> transfers the same across Oregon public colleges.</p>
   <p class="small" style="margin:0">On Oregon’s Common Course Numbering list since ${esc(String(c.year))} as “${esc(c.title)}” (${esc(String(c.cr))}${c.crMax ? '–' + esc(String(c.crMax)) : ''} credits). Other colleges may use ${c.prefixes.length > 1 ? 'another subject code: ' + c.prefixes.map(p => esc(p + ' ' + c.num)).join(', ') : 'the same code'}.
   Source: <a href="${esc(C.page)}" target="_blank" rel="noopener">Oregon HECC ↗</a>, <a href="${esc(c.src)}" target="_blank" rel="noopener">${esc(c.year)} CCN summary (PDF) ↗</a>, read ${ortDate(C.generated)}.</p></div>`;
}

/* ---------- Major Transfer Maps ---------- */
function mtmFor(program) {
  const D = ORT().mtm; if (!D) return [];
  return D.maps.filter(t => !t.missing && t.psu && t.psu.programs.some(p => typeof p === 'string' ? p === program : p && p.re && new RegExp(p.re).test(program)));
}
const mtmMissing = program => { const D = ORT().mtm; return D ? D.maps.filter(t => t.missing && (t.major === program || program.startsWith(t.major + ' '))) : []; };
const mtmDeg = { AST: 'Associate of Science Transfer', AAT: 'Associate of Arts Transfer', AAOT: 'Associate of Arts Oregon Transfer' };
// The PDFs' all-caps headings in sentence case (acronyms kept); mixed-case headings stay as printed.
const mtmHead = h => /^[^a-z]+$/.test(h) ? h.charAt(0) + h.slice(1).toLowerCase().replace(/\b(ba|hdfs|aaot|english)\b/g, w => w === 'english' ? 'English' : w.toUpperCase()) : h;
function mtmRow(r) {
  const label = r.area ? `<span class="cap" style="display:block;margin:0">${esc(r.area)}</span>` : '';
  return `<li${r.total ? ' class="tot"' : ''}><span>${label}${esc(r.text)}</span>${r.cr ? `<b>${esc(r.cr)} cr.</b>` : ''}</li>`;
}
// degreeName on the PSU map ('Bachelor of Arts' / 'Bachelor of Science'): say so when the transfer map names only the other one.
function mtmDegreeNote(t, psuDegree) {
  const b = t.bachelor || '', arts = /\bArts\b/.test(b), sci = /\bScience\b/.test(b);
  if (psuDegree === 'Bachelor of Arts' && sci && !arts) return `This transfer map is written for a ${esc(b)}; the PSU plan above is a B.A.`;
  if (psuDegree === 'Bachelor of Science' && arts && !sci) return `This transfer map is written for a ${esc(b)}; the PSU plan above is a B.S.`;
  return '';
}
function mtmBlock(program, psuDegree) {
  const maps = mtmFor(program), gone = mtmMissing(program), D = ORT().mtm;
  if (!maps.length && !gone.length) return '';
  const when = ortDate(D.generated);
  if (!maps.length) return `<section class="card xfer"><h2 class="h2">Oregon Transfer Map</h2><p class="small">Oregon lists a ${esc(gone[0].major)} Major Transfer Map, but its PDF was empty when CampusPath read it on ${when}, so it isn’t shown here. <a href="${esc(gone[0].src)}" target="_blank" rel="noopener">Try the PDF ↗</a> or see <a href="${esc(D.page)}" target="_blank" rel="noopener">Oregon’s transfer maps ↗</a>.</p></section>`;
  return maps.map(t => {
    const psu = (t.to || []).find(u => /Portland State/.test(u.name)), deg = mtmDegreeNote(t, psuDegree);
    const guess = t.psu.why && t.psu.why !== 'same major name' ? `CampusPath is guessing this map lines up with this PSU major: ${esc(t.psu.why)}.` : '';
    const tot = t.totals || {}, totals = [['Core Transfer Map', tot.ctm], ['Major courses', tot.major], ['Additional general education', tot.additionalGE], ['Map total', tot.mtm]].filter(x => x[1]);
    const pages = t.pages && t.pages.length ? ` (pages ${t.pages[0]}–${t.pages[t.pages.length - 1]})` : '';
    return `<section class="card xfer" aria-labelledby="mtm-${esc(t.id)}">
     <div class="row" style="gap:8px;flex-wrap:wrap"><h2 class="h2" id="mtm-${esc(t.id)}" style="margin:0">Coming from an Oregon community college?</h2>${(t.degrees || []).map(d => chip(d, 'teal')).join('')}</div>
     <p style="margin:8px 0 0">Oregon’s <b>${esc(t.major)} Major Transfer Map</b> lays out ${t.credits ? esc(String(t.credits)) + ' credits of ' : ''}community college classes for ${(t.degrees || []).map(d => 'an ' + esc(mtmDeg[d] || d) + ' (' + esc(d) + ')').join(' or ')}, toward a ${esc(t.bachelor || 'bachelor’s degree')} at the Oregon public universities that signed it.</p>
     <ul class="small xnotes">
      ${psu ? `<li>Portland State is one of them${psu.only ? `; the map’s note for PSU: “${esc(psu.only)}”` : ''}.</li>` : '<li>Portland State isn’t on this map’s list of universities.</li>'}
      ${deg ? `<li>${deg}</li>` : ''}${guess ? `<li>${guess}</li>` : ''}
      <li>The map names ${(t.from || []).length} community colleges that agreed to it. Not every college offers every Transfer Map yet, so ask yours whether it offers this degree.</li>
     </ul>
     <details class="xdet"><summary>Participating community colleges (${(t.from || []).length})</summary><p class="small">${(t.from || []).map(esc).join(' · ')}</p></details>
     <details class="xdet"><summary>The map’s requirements, as written</summary>
      <p class="small">Copied line by line from the PDF${pages}. PDF tables don’t always copy cleanly, so check the PDF before you register.</p>
      ${t.minimums && t.minimums.length ? `<h3 class="h3">Minimum requirements</h3><ul class="small">${t.minimums.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${totals.length ? `<div class="chips">${totals.map(([l, v]) => chip(`${l}: ${v} cr.`, 'slate')).join('')}</div>` : ''}
      ${(t.sections || []).map(s => `<h3 class="h3">${esc(mtmHead(s.h))}</h3><ul class="xrows">${s.rows.map(mtmRow).join('')}</ul>`).join('')}
      ${t.notes && t.notes.length ? `<h3 class="h3">Notes in the map</h3><ul class="small">${[...new Set(t.notes)].map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
     </details>
     <div class="src">Source: Oregon HECC, <a href="${esc(t.src)}" target="_blank" rel="noopener">${esc(t.major)} Major Transfer Map (PDF) ↗</a>, read ${when}. See all of <a href="${esc(D.page)}" target="_blank" rel="noopener">Oregon’s transfer maps ↗</a>.</div>
    </section>`;
  }).join('');
}
