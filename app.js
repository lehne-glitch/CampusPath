/* =====================================================================
   CAMPUSPATH — DARS-first planner
   1 Upload DARS → 2 Review what was found → 3 Plan next term (+ course detail)

   Where the data comes from
   - WHAT you still need: your DARS (uAchieve "Audit Results" report). Each unmet
     sub-requirement lists its courses ("Course List: BA 211Z, 213Z, 301 …").
   - WHAT those courses are: the college's Bulletin, pre-parsed into
     data/<campus>-catalog.js (titles, credits, descriptions, prerequisites).
   Everything runs in the browser; the report is never uploaded.
   Add a college: add an entry to CAMPUSES and generate its catalog file.
   ===================================================================== */
'use strict';
const CAMPUSES = {
  psu: {
    id: 'psu', name: 'Portland State University', short: 'PSU', system: 'Quarter system',
    detect: /PORTLAND\s+STATE|\bPSU\b|PDX\.EDU/i,
    catalog: () => (window.CAMPUSPATH_CATALOGS || {}).psu,
    offerings: () => (window.CAMPUSPATH_OFFERINGS || {}).psu,          // tools/fetch-offerings.js snapshot
    defaults: { total: 180, upper: 62, gpa: 2.0 },
    catalogUrl: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/',
    scheduleUrl: 'https://app.banner.pdx.edu/StudentRegistrationSsb/ssb/term/termSelection?mode=search',
    // instructor lookups open these sites in a new tab; CampusPath never copies or averages their ratings (their terms forbid scraping)
    rmpSchoolId: 775, coursicleSlug: 'pdx',
    cpgUrl: 'https://app.banner.pdx.edu/cpg/',
    degreeMaps: () => (window.CAMPUSPATH_DEGREE_MAPS || {}).psu,       // tools/fetch-degree-maps.js snapshot
    // PSU map pages that hold several versions, so they can't be shown as one plan
    degreeMapPages: [['Physics (B.A.)', 'physics-bachelor-arts'], ['Physics (B.S.)', 'physics-bachelor-science'], ['Music Education (B.M.)', 'music-education-bachelor-music'], ['Environmental Science (B.A.)', 'environmental-science-bachelor-arts'], ['Environmental Science (B.S.)', 'environmental-science-bachelor-science'], ['Applied Health and Fitness (B.A.)', 'applied-health-and-fitness-bachelor-arts'], ['Applied Health and Fitness (B.S.)', 'applied-health-and-fitness-bachelor-science'], ['Political Science (B.A.)', 'political-science-bachelor-arts'], ['Political Science (B.S.)', 'political-science-bachelor-science']].map(([n, p]) => [n, `https://www.pdx.edu/registration/${p}-2026-27-degree-maps`]),
    minors: () => (window.CAMPUSPATH_MINORS || {}).psu,                // data/psu-minors.js, checked by hand against the Bulletin site
    programs: () => (window.CAMPUSPATH_PROGRAMS || {}).psu,            // data/psu-programs.js: majors and certificates, written by hand from the Bulletin site
    calendarUrl: 'https://www.pdx.edu/registration/academic-calendar',
    // PSU Academic Calendar: [classes begin, classes end, grades available]. Add the new year's dates each summer;
    // past the last term listed, CampusPath asks which classes have started instead of guessing.
    calendar: {
      'Fall 2025': ['2025-09-29', '2025-12-07', '2025-12-17'], 'Winter 2026': ['2026-01-05', '2026-03-15', '2026-03-25'],
      'Spring 2026': ['2026-03-30', '2026-06-07', '2026-06-17'], 'Summer 2026': ['2026-06-22', '2026-09-20', '2026-09-23'],
      'Fall 2026': ['2026-09-28', '2026-12-06', '2026-12-16'], 'Winter 2027': ['2027-01-04', '2027-03-14', '2027-03-24'],
      'Spring 2027': ['2027-03-29', '2027-06-06', '2027-06-16'], 'Summer 2027': ['2027-06-21', '2027-09-19', '2027-09-22'],
    },
    scheduleNote: 'confirm sections in the PSU Class Schedule before registering',
    // University Studies: PSU's recommended general-education sequence, one course per term by class year.
    // A stage is added to every plan when the DARS shows it unmet and the student has reached that year.
    unst: [
      { key: 'fyi', re: /FIRST[ -]YEAR INQUIRY|FRESHMAN INQUIRY|\bFRINQ\b/, year: 0, cr: 5, name: n => `Freshman Inquiry ${n} of 3`, sub: 'UNST 1xx · year-long theme, taken Fall → Winter → Spring', match: c => /^UNST 1[0-6]\d[A-Z]?$/.test(c) },   // sections can carry a letter (UNST 124B)
      // year 0 for SINQ: transfer/AP students are often placed straight into it
      { key: 'sinq', re: /SOPHOMORE INQUIRY|\bSINQ\b/, year: 0, cr: 4, name: () => 'Sophomore Inquiry', sub: 'UNST 2xx · any order · each one opens a junior cluster', match: c => /^UNST 2\d\d$/.test(c) && !/^UNST 29\d/.test(c) },
      { key: 'cluster', re: /UPPER[ -]DIVISION CLUSTER/, year: 2, cr: 4, after: 'sinq', name: () => 'Upper-Division Cluster course', sub: '300/400-level “U” course in the cluster your Sophomore Inquiry opened', match: c => /^[A-Z]+ [34]\d\dU$/.test(c) },
      { key: 'cap', re: /SENIOR CAPSTONE|UNST CAPSTONE|CAPSTONE/, year: 3, cr: 6, name: () => 'Senior Capstone', sub: 'UNST 421 · community-based, 6 credits', match: c => c === 'UNST 421' },
    ],
    // World-language subjects whose courses run as year-long sequences (101 Fall → 102 Winter → 103 Spring; 201/202/203 the same)
    languages: ['AR', 'ASL', 'CHN', 'FR', 'GER', 'GRK', 'HEB', 'IT', 'JPN', 'KOR', 'LAT', 'NORW', 'PER', 'PORT', 'RUS', 'SPAN', 'SWAH', 'SWED', 'TUR', 'VIET'],
    // PSU degree requirements (2026–27 Bulletin), used when a student switches B.A. ↔ B.S. and the DARS checked the other one.
    // Only a B.A. requires a second language. Credits already taken in matching subjects count (an estimate — the DARS decides).
    degrees: (() => {
      const W = s => s.split(' ').map(x => x + ' ***');
      const SCI = W('BI CH G PH ESM EES SCI'), MATH = W('MTH STAT');
      const AL = W('ARH ART ENG FILM FR GER JPN SPAN CHN KOR RUS LING PHL TA MUS WR COMM WLL'), SSC = W('ANTH BST CCJ CHLA EC GEOG INTL PS PSY SOC USP WS');
      const FPA = W('ARCH ARH ART D DES FILM MUS MUP TA');
      return {
        'B.A.': { name: 'Bachelor of Arts', parts: [
          { title: 'Second Language Competency — through the 203 level', language: true },
          { title: 'Complete a minimum of 3 credits in the area of Fine and Performing Arts', cr: 3, codes: FPA },
          { title: 'Complete a minimum of 7 credits in the Arts and Letters Academic Distribution area', cr: 7, codes: AL },
          { title: 'Complete a minimum of 3 credits in the Science Distribution area', cr: 3, codes: [...SCI, ...MATH] },
          { title: 'Complete a minimum of 7 credits in the Science/Social Science Distribution area', cr: 7, codes: [...SCI, ...MATH, ...SSC] }] },
        'B.S.': { name: 'Bachelor of Science', parts: [
          { title: 'Complete 1 Math/Stat course (minimum 3 credits)', cr: 3, codes: MATH, minNum: 101 },
          { title: 'Complete 1 year of science (minimum 10 credits)', cr: 10, codes: SCI },
          { title: 'Check for at least 2 lab science courses (minimum of 6 credits)', cr: 6, codes: SCI, courses: 2 },
          { title: 'Complete 10 credits from the Arts & Letters and/or Social Science Distribution areas', cr: 10, codes: [...AL, ...SSC] }] },
      };
    })(),
    // University Honors Program audits (program BA-UHP etc.) list Honors blocks instead of University Studies.
    // Each stage is matched to its block in the DARS; the block's own course list supplies the options.
    honorsStages: [
      { key: 'fyi', re: /FOUNDATIONS|FIRST[ -]YEAR REQUIREMENT|GLOBAL CITY/, year: 0, cr: 5, seq: ['HON 101', 'HON 102', 'HON 103'], name: n => `Honors: The Global City ${n} of 3`, sub: 'HON 101 → 102 → 103 · first-year Honors sequence' },
      { key: 'methods', re: /HONORS.*METHODS/, year: 0, cr: 4, codes: ['HON 202', 'HON 203', 'HON 201'], name: () => 'Honors methods course', sub: 'HON 201 / 202 / 203 · any order · from your Honors audit' },
      { key: 'junior', re: /HONORS JUNIOR/, year: 2, cr: 4, codes: ['HON 407'], name: () => 'Honors junior seminar', sub: 'HON 407 first (4 credits required), then 8 more from HON 360/401/404/405/407' },
      { key: 'senior', re: /HONORS SENIOR REQUIREMENT/, year: 3, cr: 4, codes: ['HON 403'], name: () => 'Honors thesis', sub: 'HON 403 · 6 credits total, including the thesis prospectus' },
    ],
    // Lecture & lab sets PSU's B.S. lab-science requirement lists as taken together
    labSets: 'ANTH 350&350L|BI 201&204|BI 202&205|BI 203&206|BI 234&235|BI 336&337|BI 360&361|CH 104Z&124Z|CH 105&108|CH 106&109|CH 221Z&227Z|CH 222Z&228Z|CH 223Z&229Z|CH 320&321|CH 334&337|ESM 320&323|ESM 321&324|ESM 322&325|G 201&204|G 202&205|G 203&206|PH 201&214|PH 202&215|PH 203&216|PH 211&214|PH 212&215|PH 213&216|PH 221&214|PH 222&215|PH 223&216'.split('|'),
    // Friendly names for DARS sub-requirements (matched on "SECTION + SUB TITLE", upper-case)
    names: [
      [/FINE AND PERFORMING ARTS/, 'Fine & Performing Arts'],
      [/SCIENCE\/SOCIAL SCIENCE/, 'Science / Social Science'],
      [/ARTS (AND|&) LETTERS AND\/OR SOCIAL/, 'Arts & Letters / Social Science'],
      [/ARTS (AND|&) LETTERS/, 'Arts & Letters'],
      [/SCIENCE DISTRIBUTION/, 'Science distribution'],
      [/SECOND LANGUAGE/, 'Second language'],
      [/DOMESTIC FOCUS/, 'Race & Ethnic Studies · U.S. focus'],
      [/INTERNATIONAL FOCUS/, 'Race & Ethnic Studies · international'],
      [/SGRN/, 'Race & Ethnic Studies · SGRN course'],
      [/SOPHOMORE INQUIRY/, 'Sophomore Inquiry'],
      [/UPPER DIVISION CLUSTER/, 'Upper-Division Cluster'],
      [/MATH\/STAT COURSE/, 'Math / Stat course'],
      [/YEAR OF SCIENCE/, 'Year of science'],
      [/LAB SCIENCE/, 'Lab science courses'],
      [/JUNIOR\/SENIOR LEVEL ELECTIVE/, 'Junior/senior EE/ECE elective'],
      [/ADDITIONAL JUNIOR OR SENIOR/, 'Upper-division technical elective'],
      [/JUNIOR LEVEL ELECTIVE/, 'Junior-level ECE/EE elective'],
      [/SENIOR LEVEL ELECTIVE/, 'Senior-level ECE/EE elective'],
      [/UPPER DIVISION MANAGEMENT COURSES OR FROM APPROVED/, 'Management or approved elective'],
      [/UPPER DIVISION MANAGEMENT/, 'Upper-division Management elective'],
      [/ADDITIONAL WR COURSE/, 'Second writing course'],
    ],
    // Requirements whose DARS block has no course list: how to find matching catalog courses
    special: [
      { re: /SOPHOMORE INQUIRY/, match: c => /^UNST 2\d\d/.test(c), subjects: 'UNST 2xx Sophomore Inquiry courses', perCourse: 4 },
      { re: /UPPER DIVISION CLUSTER/, match: c => /\d{3}U$/.test(c), subjects: '300/400-level “U” cluster courses', after: /SOPHOMORE INQUIRY/, perCourse: 4 },
      { re: /SECOND LANGUAGE/, sequence: true, subjects: 'next course in a language you’ve started' },
    ],
  },
};
const TIMELINES = [{ id: 'standard', label: 'Standard · 4 years', cr: 14 }, { id: 'fast', label: 'Faster · 16 cr/term', cr: 16 }, { id: 'light', label: 'Lighter · 12 cr/term', cr: 12 }, { id: 'part', label: 'Part-time · 8 cr/term', cr: 8 }];
const RANKINGS = [{ id: 'balanced', label: 'Balanced progress' }, { id: 'fastest', label: 'Fastest to graduate' }, { id: 'lightest', label: 'Lightest workload' }];
const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'];
const YEARS = ['First year', 'Second year', 'Third year', 'Fourth year', 'Fifth year +'];

/* ---------- state + helpers ---------- */
const S = { hub: false, step: 1, raw: '', profile: null, target: 14, modes: 'PHO', timeline: 'standard', ranking: 'balanced', sel: 0, plans: [], pasteTab: 'paste' };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chip = (t, k = '') => `<span class="chip ${k}">${esc(t)}</span>`;
const campus = () => CAMPUSES[(S.profile && S.profile.campus) || 'psu'];
const termName = t => t ? `${t.season} ${t.year}` : '—';
const titleCase = s => s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Of|The|For|In|Or|To|From|With)\b/g, w => w.toLowerCase()).replace(/\b(Psu|Gpa|Unst|Sgrn|Resr|Ba|Bs|Us)\b/g, w => w.toUpperCase());

/* ---------- catalog access ---------- */
// Courses in PSU's Class Schedule that aren't in the Bulletin yet (new courses like FIN 218). The schedule gives only
// a title and credits, so prerequisites, standing rules and which requirement it fills are unknown (newCourse: true).
let NEW_COURSES = null;
function newCourses() {
  if (NEW_COURSES) return NEW_COURSES; NEW_COURSES = {};
  const O = campus().offerings && campus().offerings(); if (!O) return NEW_COURSES;
  for (const [k, sch] of Object.entries(O.schedule).sort()) for (const [code, c] of Object.entries(sch.courses))
    if (c.t && !NEW_COURSES[code]) NEW_COURSES[code] = { t: c.t, cr: c.cr || null, term: `${sch.season} ${sch.year}` };
  return NEW_COURSES;
}
function course(code) {
  const cat = campus().catalog(); const r = cat && cat.courses[code];
  if (!r) {
    const n = cat && newCourses()[code]; if (!n || !n.cr) return null;
    return { code, t: titleCase(n.t), min: n.cr, max: n.cr, cr: n.cr, d: '', preText: '', rules: [], notes: [], prep: [], standing: 0, newCourse: true, seenIn: n.term };
  }
  const [t, min, max, d, preText, rules, notes, prep, standing] = r;
  return { code, t, min, max, cr: min || max || (/\d[LR]$/.test(code) ? 0 : 4), d, preText, rules: (rules || []).map(([any, f]) => ({ any, conc: !!(f & 1), soft: !!(f & 2) })), notes: notes || [], prep: prep || [], standing: standing || 0 };
}
/* ---------- classes taken together: a lecture and its lab, or any Bulletin corequisite ---------- */
// Sources: the Bulletin's "Corequisite:" lines, "Lab for …" titles, "concurrent enrollment" in a lab's own rules, L/R suffixes,
// and the lab sets PSU's DARS lists (campus config). code → [codes it goes with], best source first.
let MATES = null;
const LAB_TITLE = /\blab(oratory)?\b|\brecitation\b|\bworkshop\b/i;
function mateTable() {
  if (MATES) return MATES; MATES = {};
  const cat = campus().catalog().courses, subj = new Set(Object.keys(cat).map(c => c.split(' ')[0]));
  const find = t => [...t.matchAll(/\b([A-Z][A-Za-z]{0,4})\s(\d{3}[A-Z]{0,2})\b/g)].map(m => `${m[1].toUpperCase()} ${m[2]}`).filter(c => subj.has(c.split(' ')[0]) && cat[c]);
  const pair = (a, b) => { if (a === b || !cat[a] || !cat[b]) return; (MATES[a] = MATES[a] || []).includes(b) || MATES[a].push(b); (MATES[b] = MATES[b] || []).includes(a) || MATES[b].push(a); };
  for (const [c, r] of Object.entries(cat)) {
    const note = (r[6] || []).find(n => /^Corequisite:/.test(n)), codes = note ? find(note) : [];
    if (codes.length && codes.length < 3) codes.forEach(x => pair(c, x));       // three or more means "one of these": can't tell which
  }
  for (const set of campus().labSets || []) { const [a, b] = set.split('&'), s = a.split(' ')[0]; pair(a, /^[A-Z]/.test(b) ? b : `${s} ${b}`); }
  for (const [c, r] of Object.entries(cat)) {
    const m = /^(.+ \d{3}[A-Z]?)([LR])$/.exec(c); if (m) pair(c, m[1]);
    if (!LAB_TITLE.test(r[0])) continue;
    if (/^Lab for/i.test(r[0])) find(r[0]).forEach(x => pair(c, x));
    (r[5] || []).filter(([, f]) => f & 1).forEach(([any]) => any.forEach(x => pair(c, x)));
  }
  return MATES;
}
const matesOf = code => mateTable()[code] || [];
// groups of codes (from a list) that belong in the same term: Map code → [the other codes]
function togetherIn(codes) {
  const has = new Set(codes), parent = {}, root = c => parent[c] && parent[c] !== c ? root(parent[c]) : c;
  const join = (a, b) => { const x = root(a), y = root(b); if (x !== y) parent[x] = y; };
  const cat = campus().catalog().courses, taken = new Set();
  const labLike = c => cat[c] && (LAB_TITLE.test(cat[c][0]) || /\d[LR]$/.test(c) || (cat[c][1] || 0) <= 2);
  for (const c of codes) {
    if (!labLike(c)) continue;
    const opts = matesOf(c).filter(x => has.has(x)), pick = opts.find(x => !labLike(x)) || opts[0];     // PH 214 goes with whichever of PH 201/211/221/231 is in the list
    if (pick) { join(c, pick); taken.add(c); taken.add(pick); }
  }
  for (const c of codes) if (!taken.has(c) && !labLike(c)) { const m = matesOf(c).filter(x => has.has(x) && !labLike(x)); if (m.length === 1) join(c, m[0]); }
  const out = new Map(); for (const c of codes) { const r = root(c), others = codes.filter(x => x !== c && root(x) === r); if (others.length) out.set(c, others); }
  return out;
}

/* class standing a course needs: the Bulletin's text ("junior standing") or the Class Schedule's registration restriction */
const LEVELS = ['Freshman', 'Sophomore', 'Junior', 'Senior'], LEVEL_CR = [0, 45, 90, 135];
function restriction(code) {
  const O = campus().offerings && campus().offerings(), t = S.profile && S.profile.nextTerm; if (!O || !t) return null;
  const sch = O.schedule[`${t.year}${TERM_CODE[t.season]}`]; if (!sch) return null;
  const c = sch.courses[code] || sch.courses[code.replace(/Z$/, '')]; return c && c.r || null;
}
function minStanding(code) { const c = course(code), r = restriction(code); return Math.max(c ? c.standing : 0, r && r.min || 0); }
// standing unknown (no earned credits in the report and none given) → never filter on a guess; rows get "Check class standing"
const standingOK = code => S.profile.year == null || minStanding(code) <= S.profile.year;
const levelOf = cr => cr >= 135 ? 3 : cr >= 90 ? 2 : cr >= 45 ? 1 : 0;
// standing once this term's in-progress credits are graded and count as earned
const yearAfterPost = () => Math.max(S.profile.year, levelOf((S.profile.earned || 0) + (S.profile.ip || 0)));
// 'now' = can register today · 'later' = allowed once this term's grades post · 'no' = needs a higher standing than that
function standingStatus(code) { const need = minStanding(code); if (S.profile.year == null) return need ? 'unknown' : 'now'; return need <= S.profile.year ? 'now' : need <= yearAfterPost() ? 'later' : 'no'; }
const num = code => parseInt((code.split(' ')[1] || '0'), 10);

/* ---------- term offerings (Class Schedule if published, else Course Projections Guide) ---------- */
const TERM_CODE = { Winter: '01', Spring: '02', Summer: '03', Fall: '04' }, CPG_T = { Winter: 'WI', Spring: 'SP', Summer: 'SU', Fall: 'FA' };
function offering(code, term = S.profile && S.profile.nextTerm) {
  const O = campus().offerings && campus().offerings(); if (!O || !term) return { st: 'unknown' };
  const label = termName(term), variants = [...new Set([code, code.replace(/Z$/, ''), /\d$/.test(code) ? code + 'Z' : code])];
  const sch = O.schedule[`${term.year}${TERM_CODE[term.season]}`];
  if (sch) {
    let hit = variants.map(v => sch.courses[v]).find(Boolean);
    if (!hit) {                                                    // UNST 220 → sections listed as UNST 220A, 220B…
      const keys = Object.keys(sch.courses).filter(k => variants.some(v => k.length === v.length + 1 && k.startsWith(v) && /[A-Y]$/.test(k)));
      if (keys.length) hit = keys.reduce((a, k) => { const c = sch.courses[k]; return { s: a.s + (c.s || 0), m: [...new Set((a.m + c.m).split(''))].join(''), ...(c.x || a.x ? { x: [...(a.x || []), ...(c.x || [])] } : {}) }; }, { s: 0, m: '' });
    }
    // asOf: when the section data was refreshed · seatsAt: when seat statuses were captured, only while fresh (seats.js)
    const tc = `${term.year}${TERM_CODE[term.season]}`, seatsAt = typeof seatStatusAt === 'function' ? seatStatusAt(tc) : null;
    return hit ? { st: 'sched', label, asOf: sch.updated || (O.updated && O.updated.sections) || O.generated, ...(seatsAt ? { seatsAt } : {}), ...hit } : { st: 'not', src: 'Class Schedule', label };
  }
  const tok = CPG_T[term.season] + String(term.year).slice(2);
  const lettered = Object.keys(O.projections).filter(k => variants.some(v => k.length === v.length + 1 && k.startsWith(v) && /[A-Y]$/.test(k)));
  const merged = lettered.length ? lettered.map(k => O.projections[k]).sort((a, b) => (b.match(/:o/g) || []).length - (a.match(/:o/g) || []).length)[0] : null;
  for (const v of [...variants, '_lettered']) {
    const p = v === '_lettered' ? merged : O.projections[v]; if (p == null) continue;
    const m = new RegExp(tok + ':(\\w+)').exec(p);
    if (!m || m[1][0] === 'x') return { st: 'not', src: 'Course Projections Guide', label };
    return { st: m[1][0] === 't' ? 'tent' : 'proj', online: /n/.test(m[1]), label };
  }
  return { st: 'unknown', label };
}
const MODES = { P: 'in person', H: 'hybrid', O: 'online', A: 'department-arranged' };
const MODE_PICK = [['P', 'In person'], ['H', 'Hybrid'], ['O', 'Online']];
// Class format preference (in memory only; starts with every format). For a course in the posted Class Schedule:
// 'ok' = a section in a preferred format · 'no' = none of its sections are · 'unknown' = format not posted
// (projected-only courses, or "department-arranged" sections), which is never filtered on a guess.
function formatFit(code, term) {
  const pick = S.modes || 'PHO'; if (pick.length === 3) return 'ok';
  const o = offering(code, term); if (o.st !== 'sched' || !o.m) return 'unknown';
  if ([...o.m].some(m => pick.includes(m))) return 'ok';
  return o.m.includes('A') ? 'unknown' : 'no';
}
const modeText = m => m.split('').map(x => MODES[x]).filter(Boolean).join(', ');
// the class-schedule data is refreshed nightly by pipeline/run.js; if a few nights fail, say how old it is
function staleNote() {
  const at = seatsAsOf(); if (!at) return '';
  const days = Math.floor((Date.now() - Date.parse(at)) / 864e5); if (days < 3) return '';
  return `<div class="note" style="background:var(--warning-bg)"><span>${ic('clock')}</span><span>CampusPath’s class schedule data was last updated ${esc(fmtAsOf(at))} (${days} days ago). Sections and offerings may have changed. Double-check in the <a href="${campus().scheduleUrl}" target="_blank" rel="noopener">Class Schedule ↗</a>.</span></div>`;
}
// Course-card chips: when it's offered, plus "Oregon common course" for CCN Z courses (transfer.js).
function offerChip(code) { return offerOnlyChip(code) + (typeof ccnChip === 'function' ? ccnChip(code) : ''); }
function offerOnlyChip(code) {
  const o = offering(code);
  if (o.st === 'sched') { const si = seatInfo(o), full = si && (si.st === 'full' || si.st === 'wait'), n = si && si.sections ? si.n : o.s;
    return chip(`${o.label} · ${n} section${n > 1 ? 's' : ''}${o.m ? ' · ' + modeText(o.m) : ''}${full ? ' · ' + seatShort(si) : ''}`, full ? 'bad' : formatFit(code) === 'no' ? 'warn' : 'ok'); }
  if (o.st === 'proj') return chip(`Projected ${o.label}`, 'teal');
  if (o.st === 'tent') return chip(`Tentative ${o.label}`, 'warn');
  if (o.st === 'not') return chip(`Not offered ${o.label}`, 'bad');
  return chip('Check schedule', 'slate');
}
// courses we never recommend as electives (variable "special studies", research, internships…)
const recOK = (code, c) => c && c.min > 0 && !/^(199|299|399|40\d|410)$/.test(code.split(' ')[1]) && !/special studies|research|reading and conference|practicum|internship|thesis|cooperative|field ?work|workshop|independent study|capstone/i.test(c.t);

/* =====================================================================
   DARS READER (uAchieve "Audit Results" — PSU's DARS)
   ===================================================================== */
const NAME_LINE = /^[A-Z][A-Za-z'’.-]+,\s*[A-Z][A-Za-z'’.-]+(?:,\s*[A-Z][A-Za-z'’. -]+)?$/;   // "Last, First, Middle"
const PII = /student\s*id|\b9\d{8}\b|\S+@\S+\.\S+|^\s*(student(\s+name)?|name|advisor|address|e-?mail)\s*[:#]/i;
const NOISE = /^=== page|^https?:\/\/|^\d{1,2}\/\d{1,2}\/\d{2},.*(Audit|PM|AM)|^Expand All|^Collapse All|^Privacy Policy$|^Copyright|^SelfService Version|^Select your style|^Skip navigation|^Audits$|^Settings$|^Audit Result|^\*+ ?NOTE ?\*+$|^You must have the free Adobe/i;
// Legend (from the report itself): T… = transfer/AP grade, -- = no transfer grade used, RE = current registration,
// >R = repeatable course, >X = no credit/no GPA, LD/UD = lower/upper-division credit, *** = any course number.
const ROW = /^(Fa|Wi|Sp|Su)(\d{2})\s+([A-Z]{1,5})\s+(\d{3}[A-Z]{0,2}|LD|UD|CREDIT|\*\*\*)(?:\s+([A-Z0-9]{1,4}))?\s+(\d{1,2}\.\d{2})\s+(\S+)(?:\s+(>\S+))?\s*(.*)$/;
const SEAS = { FA: 'Fall', WI: 'Winter', SP: 'Spring', SU: 'Summer' };
const SMALL = new Set(['and', 'of', 'the', '&', 'or', 'for', 'in', 'to', 'a', 'an', 'from', 'with', 'on', 'at', 'by', '-', '–', '/']);
const tkey = t => t.year * 10 + SEASONS.indexOf(t.season);

function isHeader(l, prev) {
  if (l.length < 3 || l.length > 80 || /[\d*,:;]|\.\)?$|-$|—$/.test(l)) return false;
  if (prev && (/,$/.test(prev) || /\b(and|or|the|of|to|from|with|in|for|a|your|this|these|their|its|our)$/i.test(prev))) return false;
  const words = l.split(/\s+/).filter(w => /[A-Za-z]/.test(w) && !SMALL.has(w.toLowerCase()));
  if (!words.length) return false;
  return words.filter(w => /^[(“"]?[A-Z]/.test(w)).length / words.length >= 0.75;
}
function kindOf(name, desc) {
  const n = name.toUpperCase();
  if (/TOTAL CREDIT/.test(n)) return 'total';
  if (/RESIDENCE/.test(n)) return 'residence';
  if (/(MAJOR|MINOR) GPA|^GPA/.test(n)) return 'gpa';
  if (/ELECTIVE CREDITS/.test(n) || /not specifically applied/i.test(desc)) return 'leftover';
  if (/MAJOR REQUIREMENTS|^MAJOR\b|\bMAJOR$/.test(n)) return 'major';
  if (/\bOPTION$|CONCENTRATION|\bTRACK$|EMPHASIS/.test(n)) return 'option';
  if (/\bMINOR\b/.test(n)) return 'minor';
  if (/WRITING/.test(n)) return 'writing';
  if (/RACE|ETHNIC/.test(n)) return 'resr';
  if (/^BACHELOR OF|DEGREE$/.test(n)) return 'degree';
  if (/UNIVERSITY STUDIES|\bUNST\b/.test(n)) return 'unst';
  return 'other';
}
// "BA 211Z , 213Z , 301  OR  496  MGMT 3** , 4**  ART ***  HON 201 [TOPIC]  WR 228(Fa17 OR AFTER)  ECE 311 TO 499  PH 221 OR 211"
// Returns codes; .alts holds "X OR Y" pairs (take one, not both). Ranges become "ECE 311-499".
function parseList(text) {
  const out = []; out.alts = []; let subj = null, orFrom = null;
  const NUM = /^(\d{3}[A-Z]{0,2}|\d\*\*|\*{3,})$/;
  const toks = text.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ').split(/[\s,&]+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === 'OR') { orFrom = out[out.length - 1] || null; continue; }
    if (t === 'TO' && out.length) {                                        // "ECE 311 TO 499" / "ME 311 TO ME 499"
      let j = i + 1; if (toks[j] === subj) j++;
      if (toks[j] && /^\d{3}$/.test(toks[j])) { const last = out.pop(); out.push(`${last}-${toks[j]}`); i = j; }
      continue;
    }
    if (/^[A-Z]{1,5}$/.test(t) && t !== 'AND' && toks[i + 1] && NUM.test(toks[i + 1])) { subj = t; continue; }
    if (subj && NUM.test(t)) {
      const code = `${subj} ${/^\*+$/.test(t) ? '***' : t}`;
      out.push(code);
      if (orFrom && orFrom !== code) out.alts.push([orFrom, code]);
      orFrom = null;
    }
  }
  const uniq = [...new Set(out)]; uniq.alts = out.alts; return uniq;
}
const isWild = c => /[*-]/.test(c.split(' ')[1] || '');
const wildMatch = (pat, code) => {
  const [ps, pn] = pat.split(' '), [cs, cn] = code.split(' '); if (ps !== cs) return false;
  const r = /^(\d{3})-(\d{3})$/.exec(pn); if (r) { const n = parseInt(cn, 10); return n >= +r[1] && n <= +r[2]; }
  return pn === '***' || (pn[1] === '*' && cn[0] === pn[0]);
};

// The DARS web page saved with the browser's own Print → PDF puts the "Requirement" / "Sub-Requirement" labels and the
// status in a left column, so they land glued to or between title lines:
//   "RequirementTotal Credit Hour/GPA Requirement" / "Unfulfilled"
//   "Sub- 3) Second Language Admission Deficiency --" / "Requirement" / "To clear deficiency…" / "Unfulfilled"
// Rewrite those into the copied-page form ("Requirement: X" / "Requirement Unfulfilled", "Sub-Requirement Unfulfilled 3) …").
function unprintPage(L) {
  if (!L.some(l => /^Sub-(\s|$)/.test(l))) return L;
  const STAT = /^(Unfulfilled|Complete|In Progress|In)(?=$|[A-Z(“"])/;
  const stopAt = x => /^(Sub-(\s|$)|Needs:|Earned:|In-Prog|Course List:|Not From:)/.test(x) || ROW.test(x) || /Taken\)?$/.test(x);
  const status = (j) => {                      // status at line j (maybe "In" / "Progress" on two lines); returns [status, rest, linesUsed]
    const s = STAT.exec(L[j] || ''); if (!s) return null;
    let st = s[1], rest = L[j].slice(st.length).trim(), used = 1;
    if (st === 'In') { if (/^Progress\b/.test(rest)) rest = rest.replace(/^Progress\s*/, ''); else if (!rest && L[j + 1] === 'Progress') used = 2; else return null; st = 'In Progress'; }
    return [st, rest, used];
  };
  const out = [];
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    let m = /^Sub-(?:\s+(.*))?$/.exec(l);
    if (m) {
      let title = (m[1] || '').trim(); if (!title && /^(\d+|OR)\)/.test(L[i + 1] || '')) title = L[++i];
      let label = false, st = '', more = [], j = i + 1;
      for (; j < L.length && j <= i + 6 && !(label && st); j++) {
        let x = L[j]; if (stopAt(x)) break;
        if (!label && /^Requirement(?!:)/.test(x)) { label = true; x = x.slice('Requirement'.length).trim(); if (!x) continue; }
        else if (label && /^Requirement(?!:)/.test(x)) break;
        const s = !st && status(j);
        if (s) { st = s[0]; j += s[2] - 1; if (s[1]) more.push(s[1]); continue; }
        more.push(x);
      }
      out.push(`Sub-Requirement${st ? ' ' + st : ''} ${title}`.trim(), ...more); i = j - 1; continue;
    }
    m = /^Requirement(?!:)(?=[A-Z])(.+)$/.exec(l);
    let name = m ? m[1].trim() : null;
    if (!name && l === 'Requirement' && L[i + 1] && !status(i + 1)) name = L[++i];
    if (name) {
      const s = status(i + 1);
      out.push(`Requirement: ${name}`, `Requirement${s ? ' ' + s[0] : ''}`);
      if (s) { i += s[2]; if (s[1]) out.push(s[1]); }
      continue;
    }
    out.push(l);
  }
  return out;
}
function parseDars(raw) {
  const P = { skipped: 0, lines: 0, campus: null, degree: null, degreeName: null, programTitle: null, programCode: null, catalog: null,
    rows: [], completed: [], inProgress: [], sections: [], earned: null, ip: null, needs: null, total: null, upperReq: null, upperNeeds: null, gpa: null, minGpa: null, found: {} };
  // Two layouts are supported: the printed PDF (Print/Download) and text copied from the web page.
  let all = String(raw).replace(/\r/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/(Degree Audit Reporting System)[^\n]*/i, '$1')                     // copied page header ends with the student's name
    .split('\n').flatMap(l => l.split(/\s+(?=Sub-Requirement\b)/))               // several sub-requirements glued onto one line
    .map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  all = unprintPage(all);
  // completeness evidence: printed PDFs end each page with "<audit url> 3/7"; every layout ends with the advising notice
  const pageMarks = all.map(l => /^https?:\/\/\S+\s+(\d{1,2})\/(\d{1,2})$/.exec(l)).filter(Boolean);
  if (pageMarks.length) { P.pageTotal = +pageMarks[0][2]; P.pagesSeen = [...new Set(pageMarks.map(m => +m[1]))]; }
  P.reachedEnd = all.some(l => /This report is intended as an advising tool|^SelfService Version|^Copyright ©/i.test(l));
  const legend = all.findIndex(l => /^Legend$/i.test(l)); if (legend > 0) all = all.slice(0, legend);
  const lines = [];
  all.forEach((l, i) => {
    if (NOISE.test(l)) return;
    if (i < 15 && NAME_LINE.test(l)) { P.skipped++; return; }
    if (PII.test(l)) {
      // printed pages can put "Program BS-MAL Catalog Fall 2026 Student ID 9…" on one line: drop only the ID part
      const rest = l.replace(/student\s*id\s*:?\s*\d*/ig, ' ').replace(/\b9\d{8}\b/g, ' ').replace(/\S+@\S+\.\S+/g, ' ').replace(/\s+/g, ' ').trim();
      P.skipped++;
      if (rest && !PII.test(rest) && /\b(Program|Catalog)\b/.test(rest)) lines.push(rest);
      return;
    }
    lines.push(l);
  });
  P.lines = lines.length;
  const text = lines.join('\n');
  const explicit = lines.some(l => /^Requirement:/.test(l));                        // copied web page labels every block
  for (const c of Object.values(CAMPUSES)) if (c.detect.test(text)) { P.campus = c.id; break; }
  // header
  const dl = lines.find(l => /^(Bachelor|Master|Associate) of /i.test(l));
  if (dl) {
    const m = /^(Bachelor|Master|Associate) of ([A-Za-z ]+?)\s*-\s*(?:([A-Z]{2,5})\s*:\s*)?(.+)$/i.exec(dl);
    if (m) {
      P.degreeName = `${titleCase(m[1])} of ${titleCase(m[2])}`; P.programTitle = m[4].trim();
      // The words name the degree. The code after the dash names the MAJOR, not the degree:
      // "Bachelor of Science - BA: Management & Leadership" is a B.S. in Business Administration (BA).
      P.programAbbr = m[3] || null;
      const ab = { 'ARTS': 'BA', 'SCIENCE': 'BS', 'FINE ARTS': 'BFA', 'MUSIC': 'BM', 'APPLIED SCIENCE': 'BAS' }[m[2].toUpperCase().trim()];
      if (ab) P.degree = ab.split('').join('.') + '.';
    }
  }
  let m = /Program(?: Code)?\s+([A-Z]{1,5}-[A-Z0-9]{1,8})\b/.exec(text); if (m) P.programCode = m[1];
  m = /Catalog(?: Year)?\s+(Fall|Winter|Spring|Summer)\s+(20\d{2})/i.exec(text); if (m) P.catalog = `${titleCase(m[1])} ${m[2]}`;
  m = /Prepared\s+On:?\s+(\d{1,2})\/(\d{1,2})\/(20\d{2})/i.exec(text); if (m) P.prepared = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;   // the DARS run date, for the advising printout
  m = /required of (\d{2,3})|minimum of (\d{2,3}) credits/i.exec(text); if (m) P.total = +(m[1] || m[2]);
  m = /(\d{2,3}) Upper\s*Division credits|Minimum of (\d{2,3}) upper division/i.exec(text); if (m) P.upperReq = +(m[1] || m[2]);
  m = /GPA Hours\s+[\d.]+\s+Points\s+([0-4]\.\d+)\s+GPA/i.exec(text) || /GPA currently is:\s*([0-4]\.\d+)\s*GPA/i.exec(text) || /(?:PSU|CUMULATIVE)\s+GPA[^\d\n]{0,20}([0-4]\.\d+)/i.exec(text); if (m) P.gpa = +m[1];
  m = /cumulative GPA of ([0-4]\.\d+)/i.exec(text); if (m) P.minGpa = +m[1];
  // "24.00 GPA Hours 79.20 Points 3.30 GPA": PSU's own GPA totals, the base for the GPA calculator
  m = /([\d.]+)\s+GPA Hours\s+([\d.]+)\s+Points\s+([0-4]\.\d+)\s+GPA/i.exec(text); if (m) { P.gpaHours = +m[1]; P.gpaPoints = +m[2]; P.gpa = +m[3]; }

  // a minor's audit names the minor in its header ("Minor in Psychology")
  const bodyAt = lines.findIndex(l => /requirements? remains? unmet|requirements? (has|have) been (met|completed)|^Requirement/i.test(l));
  P.minorTitle = lines.slice(0, bodyAt > 0 ? bodyAt : 20).find(l => /\bminor\b/i.test(l) && l.length < 90 && !/certificate|baccalaureate/i.test(l)) || null;
  if (P.minorTitle && !P.programTitle) P.programTitle = null;

  // body: sections → numbered sub-requirements → needs / course lists / course rows
  const startAt = Math.max(0, lines.findIndex(l => /requirements? remains? unmet|requirements? (has|have) been (met|completed)|Welcome to your requested/i.test(l)));
  let sec = null, sub = null, mode = null, lastRow = null, lastRowAt = -9;
  const newSec = (name, status) => { sec = { name, status: status || null, desc: [], subs: [], earnedSG: null, needsSG: null, earnedCr: null, ipCr: null, needsCr: null, needsCourses: null, ipCourses: 0, taken: [] }; P.sections.push(sec); sub = null; mode = null; };
  const newSub = (n, title, status) => { sub = { n, title, status: status || null, info: !n && !status, list: '', notFrom: '', needsCr: null, needsCourses: null, needsSG: null, ip: /in progress/i.test(status || ''), taken: [] }; sec.subs.push(sub); mode = 'title'; };
  const target = () => sub || sec;
  for (let i = startAt; i < lines.length; i++) {
    const l = lines[i], prev = lines[i - 1] || '';
    let r = ROW.exec(l);
    if (r) {
      const rawNum = r[4];
      const row = { term: { season: SEAS[r[1].toUpperCase()], year: 2000 + +r[2] }, subj: r[3], num: rawNum, code: /^\d/.test(rawNum) ? `${r[3]} ${rawNum}` : null,
        cr: +r[6], grade: r[7], flag: r[8] || '', title: r[9] || '', src: 'psu' };
      row.st = /^(RE|IP)$/.test(row.grade) ? 'ip' : /^(F|NP|W|X|U|I|TX|TF)$/.test(row.grade) || row.cr === 0 || row.flag === '>X' ? 'fail' : 'done';
      if (/^T/.test(row.grade) || row.grade === '--') row.src = 'transfer';
      P.rows.push(row); lastRow = row; lastRowAt = i; if (target()) (target().taken = target().taken || []).push(row); mode = null; continue;
    }
    // copied layout puts the course title on the next line ("Fa25 WR 121Z PA5 4.00 A" / "COMPOSITION I")
    if (lastRow && lastRowAt === i - 1 && !lastRow.title && l === l.toUpperCase() && !/^(PROCESSED AS|AP EXAM|IB EXAM|CLEP|[A-Z]{2,8}):/.test(l) && !/^(Requirement|Sub-Requirement|Course List|Needs|Earned)/i.test(l)) { lastRow.title = l; continue; }
    m = /^(PROCESSED AS|AP EXAM|IB EXAM|CLEP|[A-Z]{2,8}):\s*(.*)$/.exec(l);
    if (m && lastRow && i - lastRowAt <= 3) {
      if (m[1] === 'PROCESSED AS') { const c = /([A-Z]{1,5}) (\d{3}[A-Z]{0,2})/.exec(m[2]); if (c) { const to = `${c[1]} ${c[2]}`; if (lastRow.code && lastRow.code !== to) lastRow.asCode = lastRow.code; lastRow.code = to; } }   // "FIN 218 … PROCESSED AS: FIN 318": counts as FIN 318 (code); the student registered for FIN 218 (asCode), which is what they see and what the schedule looks up
      else if (/EXAM|CLEP/.test(m[1])) lastRow.src = m[1].startsWith('AP') ? 'AP' : m[1].split(' ')[0];
      else { lastRow.src = 'transfer'; lastRow.from = m[1]; if (!lastRow.code) lastRow.equiv = m[2]; }
      continue;
    }
    if (explicit) {
      // some copies (pasted into an email, some browsers) split the heading over three lines:
      // "Requirement: University Writing" / "Requirement Unfulfilled" / "University Writing"
      const st = /^Requirement(?:\s+(Complete|Unfulfilled|In Progress))?$/i.exec(lines[i + 1] || '');
      if ((m = /^Requirement:\s*(.+)$/i.exec(l)) && st) {
        const name = m[1].trim(); newSec(name, st[1]); i++;
        if ((lines[i + 1] || '').toLowerCase() === name.toLowerCase()) i++;
        continue;
      }
      m = /^Requirement:\s*(.+?)\s+Requirement(?:\s+(Complete|Unfulfilled|In Progress))?\s+\1$/i.exec(l) || /^Requirement:\s*(.+?)\s+Requirement(?:\s+(Complete|Unfulfilled|In Progress))?\b/i.exec(l);
      if (m) { newSec(m[1].trim(), m[2]); continue; }
      m = /^Sub-Requirement\s*(Complete|Unfulfilled|In Progress)?\s*(?:(\d+|OR)\))?\s*(.*)$/i.exec(l);
      if (m && sec) { newSub(m[2] || null, m[3], m[1]); continue; }
    }
    if (!sec && i > startAt && (explicit || !isHeader(l, prev))) continue;
    m = /^(\d+|OR)\)\s*(.*)$/.exec(l);
    if (m && sec) { newSub(m[1], m[2], null); continue; }
    if ((m = /^Earned:\s*(.*)$/i.exec(l))) { const t = target(); if (t) { const c = /([\d.]+)\s*Credits?/i.exec(m[1]), g = /(\d+)\s*Sub-?groups?/i.exec(m[1]); if (c) t.earnedCr = +c[1]; if (g) t.earnedSG = +g[1]; } mode = null; continue; }
    if ((m = /^In-Prog(?:ress:|->:)\s*(.*)$/i.exec(l))) { const t = target(); if (t) { const c = /([\d.]+)\s*Credits?/i.exec(m[1]); if (c) t.ipCr = +c[1]; t.ip = true; } mode = null; continue; }
    if ((m = /^Needs:\s*(.*)$/i.exec(l))) { const t = target(); if (t) { const c = /([\d.]+)\s*Credits?/i.exec(m[1]), k = /(\d+)\s*(?:Sets?\/)?Courses?/i.exec(m[1]), g = /(\d+)\s*Sub-?groups?/i.exec(m[1]); if (c) t.needsCr = +c[1]; if (k) t.needsCourses = +k[1]; if (g) t.needsSG = +g[1]; } mode = null; continue; }
    if ((m = /^Course List:\s*(.*)$/i.exec(l))) { if (sub) { sub.list += ' ' + m[1]; mode = 'list'; } continue; }
    if ((m = /^Not From:\s*(.*)$/i.exec(l))) { if (sub) { sub.notFrom += ' ' + m[1]; mode = 'not'; } continue; }
    if (/(Credits?|Courses?|Hours?|SETS?) Taken\)?$|^\(\s*[\d.]+\s+Hours Taken\)/i.test(l)) {
      const tk = /([\d.]+)\s*(?:Credits?|Hours?) Taken|(\d+)\s*(?:Courses?|SETS?) Taken/i.exec(l); if (tk && sub) sub.takenAmt = +(tk[1] || tk[2]);   // progress, even without course rows
      mode = null; continue;
    }
    if (mode === 'title' && sub && (explicit || !isHeader(l, prev))) { sub.title += ' ' + l; continue; }
    if (!explicit && isHeader(l, prev)) { newSec(l); continue; }
    if (mode === 'list' && sub && /\d|\*\*\*/.test(l)) { sub.list += ' ' + l; continue; }
    if (mode === 'not' && sub && /\d/.test(l)) { sub.notFrom += ' ' + l; continue; }
    if (sec && !sub) sec.desc.push(l);
  }
  // tidy sections
  for (const s of P.sections) {
    s.kind = kindOf(s.name, s.desc.join(' '));
    for (const b of s.subs) {
      b.title = b.title.replace(/\s+/g, ' ').trim();
      b.saysCompleted = /--\s*Completed\b/i.test(b.title);
      b.done = b.status ? /^complete/i.test(b.status) || b.info : b.saysCompleted || (b.needsCr == null && b.needsCourses == null && b.needsSG == null && !b.ip);
      if (b.info) b.done = true;
      b.title = b.title.replace(/\s*-+\s*Completed\b.*$/i, '').replace(/\s*-{1,3}\s*$/, '').trim();
      b.codes = parseList(b.list); b.alts = b.codes.alts; b.not = parseList(b.notFrom);
    }
    // Printed layout has no status labels. A block that "Needs 3 Sub-groups" but shows only 2 unmet ones also has an
    // unmet sub-requirement with no "Needs:" line (e.g. "Second Language Competency"): one with no courses applied.
    if (s.needsSG && !s.subs.some(b => b.status)) {
      const unmet = s.subs.filter(b => !b.done && !b.info).length;
      if (unmet < s.needsSG) s.subs.filter(b => b.done && !b.saysCompleted && !b.info && !(b.taken || []).length && !b.takenAmt).slice(0, s.needsSG - unmet).forEach(b => { b.done = false; b.inferred = true; });
    }
  }
  // totals
  const tot = P.sections.find(s => s.kind === 'total');
  if (tot) {
    P.earned = tot.earnedCr; P.ip = tot.ipCr; P.needs = tot.needsCr;
    const ud = tot.subs.find(b => /upper division/i.test(b.title));
    if (ud) { const req = /(\d{2,3})/.exec(ud.title); P.upperReq = req ? +req[1] : P.upperReq; P.upperNeeds = ud.needsCr != null ? ud.needsCr : 0; }
  }
  // courses (dedupe by code/term; a course appears in several blocks)
  const seen = new Map();
  for (const r of P.rows) { const k = (r.code || `${r.subj} ${r.num}`) + '|' + r.term.season + r.term.year; if (!seen.has(k)) seen.set(k, r); else if (r.src !== 'psu') seen.get(k).src = r.src; }
  const rows = [...seen.values()];
  P.completed = rows.filter(r => r.st === 'done'); P.inProgress = rows.filter(r => r.st === 'ip');
  // "Second Language Admission Deficiency — complete two quarters of a college-level second language": an admission
  // deficiency, not the B.A. requirement (through 203). It needs only the number of quarters the DARS states,
  // less any language courses the DARS already applied to it.
  const QN = { one: 1, two: 2, three: 3 };
  for (const s of P.sections) for (const b of s.subs) {
    if (b.done || !/ADMISSION DEFICIENCY/i.test(b.title) || !/LANGUAGE/i.test(b.title)) continue;
    const q = /\b(one|two|three|\d)\s+quarters?\b/i.exec(b.title); if (!q) continue;
    b.langDeficiency = true;
    b.needsCourses = Math.max(0, (QN[q[1].toLowerCase()] || +q[1]) - (b.taken || []).filter(r => r.st !== 'fail').length);
    if (!b.needsCourses) b.done = true;
  }
  const sum = a => a.reduce((s, r) => s + r.cr, 0);
  // never invent totals: if the report has no "Total Credit Hour" block, earned credits stay unknown (the pop-up asks)
  P.rowCredits = sum(P.completed);
  if (P.ip == null) P.ip = sum(P.inProgress);
  // program / option
  const maj = P.sections.find(s => s.kind === 'major'), opt = P.sections.find(s => s.kind === 'option');
  P.major = maj ? titleCase(maj.name.replace(/\s*Major Requirements?$/i, '').replace(/\s+Major$/i, '').replace(/^Major\s*[-:]\s*/i, '')) : (P.programTitle || null);
  P.option = opt ? (P.programTitle && /&/.test(P.programTitle) && opt.name.replace(/\s*Option$/i, '').replace(/ and /i, ' & ').toLowerCase() === P.programTitle.toLowerCase() ? P.programTitle : opt.name.replace(/\s*Option$/i, '')) : null;
  // In progress or registered? The DARS grades both "RE", but each row has its term, and PSU publishes when terms start:
  // a class whose term hasn't begun yet is only registered for. Terms past the published calendar are asked about, never guessed.
  P.allIp = P.inProgress.slice(); P.ipAll = P.ip; P.out = new Set(); P.claims = [];
  P.ipTerms = [...new Map(P.allIp.map(r => [tkey(r.term), r.term])).values()].sort((a, b) => tkey(a) - tkey(b));
  P.termState = Object.fromEntries(P.ipTerms.map(t => [termName(t), termState(t)]));
  P.stateUnknown = P.ipTerms.some(t => P.termState[termName(t)] == null);
  P.stale = P.ipTerms.filter(t => P.termState[termName(t)] === 'graded');
  // planned term = the first term registered for (the student is asked which to plan), else the term after the latest dated course
  const dated = rows.filter(r => r.term).sort((a, b) => tkey(b.term) - tkey(a.term));
  P.latestTerm = dated.length ? dated[0].term : null;
  settleTerms(P);
  // Class standing is set by EARNED credits (in-progress credits count once grades post): 0–44 fr, 45–89 so, 90–134 jr, 135+ sr
  P.year = P.yearAuto = P.earned == null ? null : P.earned >= 135 ? 3 : P.earned >= 90 ? 2 : P.earned >= 45 ? 1 : 0;
  // Degree type, from three clues: the header ("Bachelor of Science - BS: …"), the program code ("BS-MAL"),
  // and the degree block the DARS actually checks ("Bachelor of Arts Degree"). The header/code win; a mismatch is flagged.
  const ABBR = { BA: 'B.A.', BS: 'B.S.', BFA: 'B.F.A.', BM: 'B.M.', BAS: 'B.A.S.' };
  const blk = P.sections.find(s => s.kind === 'degree' && /^BACHELOR OF/i.test(s.name));
  P.degreeBlock = blk ? (/SCIENCE/i.test(blk.name) && !/APPLIED/i.test(blk.name) ? 'B.S.' : /ARTS/i.test(blk.name) ? 'B.A.' : null) : null;
  const codeDeg = ABBR[((P.programCode || '').split('-')[0] || '').toUpperCase()] || null;
  P.degreeHeader = P.degree || null;
  P.degree = P.degreeHeader || codeDeg || P.degreeBlock;
  P.degreeConflict = !!(P.degree && P.degreeBlock && P.degree !== P.degreeBlock);
  P.sections.forEach((s, i) => { s.sid = String(i); });                // stays the same when blocks are added or swapped
  P.rawSections = P.baseSections = P.sections; P.minors = []; P.majors2 = [];
  applyDegree(P);
  return P;
}
/* ---------- which classes are in progress, and which are only registered for ---------- */
const today = () => S.today || (S.raw === SAMPLE ? '2026-11-10' : (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date()));
// 'future' (classes haven't begun) · 'now' · 'ended' (classes over, grades not posted) · 'graded' · null (not in the published calendar)
function termState(t, date = today()) {
  const cal = campus().calendar || {}, hit = cal[termName(t)];
  if (hit) return date < hit[0] ? 'future' : date <= hit[1] ? 'now' : date < hit[2] ? 'ended' : 'graded';
  const known = Object.keys(cal).map(k => { const [season, year] = k.split(' '); return { season, year: +year, d: cal[k] }; }).sort((a, b) => tkey(a) - tkey(b));
  if (!known.length) return null;
  const first = known[0], last = known[known.length - 1];
  if (tkey(t) > tkey(last) && date <= last.d[1]) return 'future';
  if (tkey(t) < tkey(first) && date >= first.d[0]) return 'graded';
  return null;
}
const started = t => { const s = termState(t); return s != null && s !== 'future'; };
// split the DARS's "RE" classes by term state, then choose which term to plan
function settleTerms(P) {
  P.regTerms = P.ipTerms.filter(t => P.termState[termName(t)] === 'future');
  P.planChoices = []; P.termSkipped = null;
  if (!P.latestTerm) { P.nextTerm = null; return; }                       // unknown → the pop-up asks
  let t = after(P.latestTerm), guard = 0;
  while (started(t) && guard++ < 12) { P.termSkipped = t; t = after(t); } // that term's classes have already begun
  if (P.regTerms.length) { P.planChoices = [...P.regTerms, t]; t = P.regTerms[0]; }
  setPlanTerm(P, t);
}
// Classes registered for BEFORE the planned term count as finished by then; classes registered for IN it are kept in the plan
// (the student can try it without them); classes registered for after it just hold their term in the map.
function setPlanTerm(P, t) {
  P.nextTerm = t; const k = tkey(t), reg = r => P.termState[termName(r.term)] === 'future';
  P.inProgress = P.allIp.filter(r => !reg(r) || tkey(r.term) < k);
  P.regNow = P.allIp.filter(r => reg(r) && tkey(r.term) === k);
  P.regLater = P.allIp.filter(r => reg(r) && tkey(r.term) > k);
  const not = [...P.regNow, ...P.regLater, ...P.inProgress.filter(r => r.code && P.out.has(r.code))];
  P.ip = P.ipAll == null ? null : Math.max(0, P.ipAll - not.reduce((s, r) => s + r.cr, 0));
  const prior = [...P.completed, ...P.inProgress].filter(r => r.term && tkey(r.term) < k).sort((a, b) => tkey(b.term) - tkey(a.term));
  P.lastTerm = prior.length ? prior[0].term : P.latestTerm;
  if (P === S.profile && ((P.minors || []).length || (P.majors2 || []).length)) rebuildMinors(P);       // a previewed minor counts what's finished by then
}
const regKept = P => [...(P.regNow || []), ...(P.regLater || [])].filter(r => !(r.code && P.out.has(r.code)));
// "UNST 125B" (a section) → the catalog's UNST 125; classes the catalog doesn't have keep what the DARS says
// the code a student knows a class by: what they registered for, and what it counts as when PSU processed it as another course
const rowName = r => r.asCode ? `${r.asCode} (counts as ${r.code})` : (r.code || r.subj);
function courseOfRow(r) {
  const c = r.code && (course(r.code) || course(r.code.replace(/[A-Y]$/, '')));
  return c || { code: r.code || `${r.subj} ${r.num}`, t: titleCase(r.title || r.code || r.subj), min: r.cr, max: r.cr, cr: r.cr, d: '', preText: '', rules: [], notes: [], prep: [], standing: 0, fromDars: true };
}
// try the plan without a class the DARS lists as registered/in progress (or put it back)
function setOut(code, isOut) { const P = S.profile; if (isOut) P.out.add(code); else P.out.delete(code); if (P.nextTerm) setPlanTerm(P, P.nextTerm); S.sel = 0; }

/* ---------- B.A. / B.S.: use the DARS degree block when it matches, otherwise PSU's rules for the chosen degree ---------- */
function applyDegree(P) {
  const def = campus().degrees && campus().degrees[P.degree];
  const blk = P.rawSections.find(s => s.kind === 'degree' && /^BACHELOR OF/i.test(s.name));
  P.degreeEstimated = false;
  if (def && blk && P.degreeBlock && P.degreeBlock !== P.degree) {
    P.sections = P.rawSections.filter(s => s !== blk).concat(synthDegree(P, def));
    P.degreeEstimated = true;
  } else P.sections = P.rawSections;
}
function synthDegree(P, def) {
  const taken = [...P.completed, ...P.inProgress, ...regKept(P)].filter(r => r.code);
  const credIn = (codes, minNum) => taken.filter(r => codes.some(c => wildMatch(c, r.code)) && (!minNum || num(r.code) >= minNum)).reduce((s, r) => s + r.cr, 0);
  const sub = (n, title, codes, done, needsCr, courses) => {
    const cl = codes.slice(); cl.alts = [];
    return { n: String(n), title, status: done ? 'Complete' : 'Unfulfilled', info: false, list: '', notFrom: '', needsCr: done ? null : needsCr, needsCourses: done ? null : (courses || null), needsSG: null, ip: false, taken: [], codes: cl, alts: [], not: [], done, saysCompleted: false, synthetic: true };
  };
  const subs = def.parts.map((p, i) => {
    if (p.language) {
      const reached = taken.some(r => campus().languages.includes(r.code.split(' ')[0]) && /^20[3-9]|^[3-4]/.test(r.code.split(' ')[1]));
      return sub(i + 1, p.title, [], reached, null);
    }
    const need = Math.max(0, p.cr - credIn(p.codes, p.minNum));
    return sub(i + 1, p.title, p.codes, need === 0, need, p.courses);
  });
  return { sid: 'deg', name: `${def.name} Degree (estimated)`, kind: 'degree', synthetic: true, status: subs.every(b => b.done) ? 'Complete' : 'Unfulfilled', desc: [], subs,
    earnedSG: subs.filter(b => b.done).length, needsSG: subs.filter(b => !b.done).length, earnedCr: null, ipCr: null, needsCr: null, needsCourses: null, taken: [] };
}
function after(t) { if (t.season === 'Fall') return { season: 'Winter', year: t.year + 1 }; if (t.season === 'Winter') return { season: 'Spring', year: t.year }; return { season: 'Fall', year: t.year }; }

/* =====================================================================
   REQUIREMENTS → required groups + elective needs
   ===================================================================== */
function have() {
  const P = S.profile, done = new Set(), ip = new Set(), reg = new Set(), out = P.out || new Set();
  for (const r of P.completed) if (r.code) done.add(r.code);
  for (const cl of P.claims || []) if (cl.type === 'course') done.add(cl.code);                    // told us in the helper; shown as pending
  for (const r of P.inProgress) if (r.code && !out.has(r.code)) ip.add(r.code);
  for (const r of regKept(P)) if (r.code) reg.add(r.code);
  // all = finished before the planned term (prerequisites) · cover = also registered for (requirements already spoken for)
  const all = new Set([...done, ...ip]);
  return { done, ip, reg, all, cover: new Set([...all, ...reg]) };
}
// something the student said they've already met (helper.js); pending until a new DARS shows it
const claimed = key => (S.profile.claims || []).find(c => c.type === 'met' && c.key === key);
const langClaim = () => (S.profile.claims || []).find(c => c.type === 'lang');
// credits of classes the student says they've finished that the DARS doesn't show: count toward 180, never toward class standing
const pendingCr = () => (S.profile.claims || []).reduce((s, c) => s + (c.cr || 0), 0);
function shortTitle(b) { return b.title.replace(/\s+--.*$/, '').replace(/\s+\(.*$/, '').replace(/^(Complete|Check for)\s+/i, '').replace(/\s*-+\s*$/, '').replace(/\s{2,}/g, ' ').slice(0, 60).replace(/\s+\S*$/, m => b.title.length > 60 ? '…' : m); }
function niceName(sec, b) { if (sec.kind === 'minor') return shortTitle(b) || titleCase(sec.name); const key = (sec.name + ' ' + b.title).toUpperCase().replace(/-/g, ' ').replace(/\s+/g, ' '); const hit = campus().names.find(([re]) => re.test(key)); return hit ? hit[1] : shortTitle(b) || titleCase(sec.name); }
function requirements() {
  const P = S.profile, H = have(), groups = [], electives = [], unknownGroups = [];
  const A = P.answers || { groups: {}, areas: {} };
  const out = P.out || new Set(), claims = (P.claims || []).filter(c => c.type === 'course'), usedClaim = new Set();
  P.sections.forEach((s, si) => s.subs.forEach((b0, bi) => {
    // classes the student is trying the plan without: the DARS had counted them, so their requirement opens up again
    const back = out.size ? [...new Map((b0.taken || []).filter(r => r.st === 'ip' && r.code && out.has(r.code)).map(r => [r.code, r])).values()] : [];
    if ((b0.done || b0.ip && b0.needsCr == null && b0.needsCourses == null) && !back.length) return;
    let b = b0;
    if (back.length) {
      const codes = [...new Set([...b0.codes, ...back.map(r => r.code.replace(/^(UNST \d{3})[A-Y]$/, '$1'))])]; codes.alts = b0.alts;
      const cr = back.reduce((n, r) => n + r.cr, 0), open = b0.needsCr == null && b0.needsCourses == null;
      b = { ...b0, codes, done: false, needsCr: b0.needsCr != null ? b0.needsCr + cr : open && b0.codes.some(isWild) ? cr : null, needsCourses: b0.needsCourses != null ? b0.needsCourses + back.length : open && !b0.codes.some(isWild) ? back.length : null };
    }
    const spec = b.codes.filter(c => !isWild(c)), wild = b.codes.filter(isWild);
    const program = ['major', 'option', 'minor'].includes(s.kind);
    const pairs = b.alts || [];
    const partnerDone = c => pairs.some(([a, z]) => (a === c && H.cover.has(z)) || (z === c && H.cover.has(a)));   // took PH 211, so PH 221 isn't needed
    const remaining = spec.filter(c => !H.cover.has(c) && !partnerDone(c));
    const id = `${s.sid ?? si}.${bi}`;
    // how many courses are still needed: from the DARS ("Needs: 2 Courses"), or the student's answer — never assumed
    let need = b.needsCourses != null ? b.needsCourses : b.needsSG != null ? b.needsSG : b.needsCr != null && remaining.length ? Math.max(1, Math.round(b.needsCr / (course(remaining[0]) || { cr: 4 }).cr)) : null;
    if (need == null && typeof A.groups[id] === 'number') need = A.groups[id];
    if (program && spec.length && !wild.length && spec.length <= 16) {
      if (!remaining.length || claimed('req:' + shortTitle(b))) return;
      const told = claims.filter(c => spec.includes(c.code)); told.forEach(c => usedClaim.add(c.code));
      if (need != null && told.length) { need -= told.length; if (need <= 0) return; }
      if (need == null) { unknownGroups.push({ id, sec: s, sub: b, label: shortTitle(b), courses: remaining, answered: A.groups[id] }); return; }
      groups.push({ id, sec: s, sub: b, label: shortTitle(b), courses: remaining, need: Math.min(need, remaining.length), needCr: b.needsCr, order: groups.length,
        alts: pairs.filter(([a, z]) => remaining.includes(a) && remaining.includes(z)) });
    } else if (b.codes.length || b.advisor || campus().special.some(x => x.re.test((s.name + ' ' + b.title).toUpperCase().replace(/-/g, ' ')))) {
      const ans = A.areas[id];
      // lists of course SETS ("PH 202 & 215": both count together) — "Needs 1 Credit, 1 Set" means one more whole set,
      // so the need is counted in sets, not as a 1-credit gap a single lab could fill
      const sets = / & /.test(b.list) && b.needsCourses != null;
      const e = { id, sec: s, sub: b, name: niceName(s, b), codes: b.codes, not: b.not, needsCr: sets ? null : b.needsCr ?? (typeof ans === 'number' ? ans : null), needsCourses: b.needsCourses ?? b.needsSG, program, sets };
      if (claimed('req:' + e.name)) return;
      // a class the student told us about fills one open area at most (the DARS decides where it really counts)
      for (const c of claims) {
        if (usedClaim.has(c.code) || !e.codes.some(p => isWild(p) ? wildMatch(p, c.code) : p === c.code) || (e.not || []).some(p => isWild(p) ? wildMatch(p, c.code) : p === c.code)) continue;
        if (e.needsCr == null && e.needsCourses == null) continue;
        usedClaim.add(c.code); if (e.needsCr != null) e.needsCr -= c.courseCr; if (e.needsCourses != null) e.needsCourses -= 1;
      }
      if (e.needsCr != null && e.needsCr <= 0 || e.needsCr == null && e.needsCourses != null && e.needsCourses <= 0) return;
      electives.push(e);
    }
  }));
  // section-level needs with no numbered subs (e.g. "University Studies - Sophomore Inquiry: Needs 2 Sub-groups")
  P.sections.forEach((s, si) => {
    if (s.subs.some(b => !b.info) || (s.needsSG == null && s.needsCr == null && s.needsCourses == null)) return;
    if (['total', 'residence', 'gpa', 'leftover'].includes(s.kind)) return;
    const fake = { title: s.name, codes: [], not: [] };
    if (claimed('req:' + niceName(s, fake))) return;
    if (s.kind === 'minor' || campus().special.some(x => x.re.test(s.name.toUpperCase().replace(/-/g, ' ')))) electives.push({ id: `${s.sid ?? si}`, sec: s, sub: fake, name: niceName(s, fake), codes: [], not: [], needsCr: s.needsCr, needsCourses: s.needsCourses ?? s.needsSG, program: false });
  });
  // a requirement that must wait for another (Cluster after Sophomore Inquiry)
  const keyOf = e => (e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ');
  const shown = electives.filter(e => { const sp = campus().special.find(x => x.re.test(keyOf(e))); return !(sp && sp.after && electives.some(o => o !== e && sp.after.test(keyOf(o)))); });
  shown.forEach(e => { e.unknownAmt = e.needsCr == null && e.needsCourses == null; });
  return { groups, electives: shown, allElectives: electives, unknownGroups };
}
/* ---------- University Honors Program: the next Honors course, from the Honors blocks in the audit ---------- */
function honorsSlot(blockUnmet) {
  const P = S.profile, C = campus(), H = have(), term = P.nextTerm;
  for (const st of C.honorsStages) {
    const secs = P.sections.filter(s => st.re.test(s.name.toUpperCase()) && blockUnmet(s));
    if (!secs.length) continue;
    if (claimed('unst:' + st.key)) continue;
    if (st.year > P.year) return null;                               // the next Honors stage isn't due yet
    if ([...(P.regNow || [])].some(r => r.code && !P.out.has(r.code) && /^HON /.test(r.code))) return null;   // already registered for one this term
    let n = null, opts;
    if (st.seq) {
      const taken = st.seq.filter(c => H.cover.has(c)).length;
      n = taken ? taken + 1 : (TERM_POS[term.season] || 0); if (!n || n > 3) return null;
      opts = [st.seq[n - 1]];
    } else {
      const fromAudit = secs.flatMap(s => s.subs.filter(b => !b.done).flatMap(b => b.codes)).filter(c => !isWild(c));
      opts = [...new Set([...st.codes, ...fromAudit])];
    }
    opts = opts.filter(c => !H.cover.has(c) && course(c) && standingOK(c)).map(c => ({ c, o: offering(c) })).filter(x => x.o.st !== 'not')
      .sort((a, b) => offerRank(a.o) - offerRank(b.o)).map(x => x.c);
    if (!opts.length) return null;
    return { ...st, honors: true, n, label: st.name(n), options: opts, cr: st.cr };
  }
  return null;
}
/* Freshman Inquiry: which of the theme's 3 terms a course is (UNST 125 Sustainability → 2 = Winter), from the catalog */
function fyiPos(code) {
  const cat = campus().catalog().courses, base = code.replace(/[A-Z]$/, ''), r = cat[base]; if (!r) return null;
  const theme = Object.keys(cat).filter(c => /^UNST 1\d\d$/.test(c) && cat[c][0] === r[0]).sort();
  return theme.length === 3 ? theme.indexOf(base) + 1 : null;
}
// the Freshman Inquiry courses the DARS still lists for this student, in sequence order
function fyiRemaining(secs) {
  const H = have(), cat = campus().catalog().courses;
  const out = [...(S.profile.out || [])].map(c => c.replace(/[A-Y]$/, '')).filter(c => /^UNST 1/.test(c));   // trying the plan without it
  const covered = new Set([...H.cover].map(c => c.replace(/^(UNST \d{3})[A-Y]$/, '$1')));
  return [...new Set([...secs.flatMap(s => s.subs.filter(b => !b.done).flatMap(b => b.codes)), ...out])].filter(c => !isWild(c) && cat[c] && !covered.has(c)).sort();
}
/* ---------- University Studies slot for next term (PSU's recommended sequence) ---------- */
function unstSlot() {
  const P = S.profile, C = campus(); S.fyiNote = null; if (!C.unst) return null;
  const pool = P.sections.filter(s => s.kind === 'unst' || /INQUIRY|CLUSTER|UNIVERSITY STUDIES/i.test(s.name));
  const blockUnmet = s => s.status ? !/complete/i.test(s.status) : !!(s.needsSG || s.needsCr || s.needsCourses || s.subs.some(b => !b.done && !b.ip));
  if (C.honorsStages && P.sections.some(s => /UNIVERSITY HONORS/i.test(s.name))) return honorsSlot(blockUnmet);
  const unmet = st => pool.some(s => st.re.test(s.name.toUpperCase()) && blockUnmet(s)) || pool.some(s => s.subs.some(b => !b.done && !b.ip && !b.info && st.re.test(b.title.toUpperCase())));
  if ((P.regNow || []).some(r => r.code && !P.out.has(r.code) && C.unst.some(st => st.match(r.code.replace(/^(UNST \d{3})[A-Y]$/, '$1')) && st.key !== 'cluster'))) return null;   // already registered for this term's University Studies course
  const stage = C.unst.find(st => st.year <= P.year && unmet(st) && !claimed('unst:' + st.key) && !(st.after && unmet(C.unst.find(x => x.key === st.after)) && !claimed('unst:' + st.after)));
  if (!stage) return null;
  const term = P.nextTerm, cat = C.catalog().courses, H = have();
  let n = null, codes = Object.keys(cat).filter(stage.match);
  if (stage.key === 'fyi') {
    if (term.season === 'Summer') return null;
    // continue the theme already started (UNST 101 → 102), else the matching term of every theme
    const prior = [...H.cover].filter(stage.match).sort().pop();
    n = { Fall: 1, Winter: 2, Spring: 3 }[term.season];
    const fromDars = fyiRemaining(pool.filter(s => stage.re.test(s.name.toUpperCase())));
    if (fromDars.length) { codes = [fromDars[0]]; n = fyiPos(fromDars[0]) || n; }           // the DARS names the courses left in the theme
    else if (prior) { codes = [`UNST ${num(prior) + 1}`].filter(c => cat[c]); n = codes[0] ? fyiPos(codes[0]) || n : n; }
    else { const byTitle = {}; codes.forEach(c => (byTitle[cat[c][0]] = byTitle[cat[c][0]] || []).push(c)); codes = Object.values(byTitle).filter(g => g.length === 3).map(g => g.sort()[n - 1]); }
  }
  // each Freshman Inquiry course runs in its own term; never suggest the Winter one for Spring
  if (stage.key === 'fyi' && n && TERM_POS[term.season] !== n) { S.fyiNote = `${stage.name(n)}${codes[0] ? ` (${codes[0]})` : ''} runs in ${['Fall', 'Winter', 'Spring'][n - 1]}, and your DARS doesn’t show you registered for it. Freshman Inquiry is meant to be finished in your first year, so ask an advisor how to stay on track.`; return null; }
  // the DARS-named Freshman Inquiry course stays even when the schedule doesn't list it; its chip then says "Not offered"
  const keepFyi = stage.key === 'fyi' && codes.length === 1;
  codes = codes.filter(c => !H.cover.has(c) && standingOK(c)).map(c => ({ c, o: offering(c) })).filter(x => keepFyi || x.o.st !== 'not')
    .sort((a, b) => offerRank(a.o) - offerRank(b.o) || (b.o.o || 0) - (a.o.o || 0)).map(x => x.c);   // open classes above full ones
  // format preference: keep only options with a section in a preferred format; if none do, keep them all and say so
  const inFormat = codes.filter(c => formatFit(c) !== 'no');
  const formatMiss = codes.length > 0 && !inFormat.length;
  return { ...stage, n, label: stage.name(n), options: formatMiss ? codes : inFormat, cr: stage.cr, formatMiss };
}

/* prerequisite check: every clause needs one of its codes done/in progress,
   or (concurrent) in the same plan, or (soft) has a non-course route we can't verify */
function preStatus(c, plan = []) {
  const H = have(), res = { ok: true, clauses: [], missing: [], concurrent: [], soft: [] };
  for (const cl of c.rules) {
    const met = cl.any.find(x => H.all.has(x)), inPlan = cl.conc && cl.any.find(x => plan.includes(x));
    const st = met ? 'met' : inPlan ? 'concurrent' : cl.soft ? 'soft' : 'missing';
    res.clauses.push({ ...cl, st, via: met || inPlan });
    if (st === 'missing') { res.ok = false; res.missing.push(cl.any); }
    if (st === 'concurrent') res.concurrent.push(inPlan);
    if (st === 'soft') res.soft.push(cl.any);
  }
  return res;
}
function canEverAdd(c, pool) { return c.rules.every(cl => cl.any.some(x => have().all.has(x)) || cl.soft || (cl.conc && cl.any.some(x => pool.includes(x)))); }

/* ---------- plan builder: combinations of required classes for next term ---------- */
/* ---------- world-language sequence: keep students on the 101/201-Fall, 102/202-Winter, 103/203-Spring path ---------- */
const TERM_POS = { Fall: 1, Winter: 2, Spring: 3 };
function langCode(subj, level, pos) { const cat = campus().catalog().courses, z = `${subj} ${level}0${pos}Z`, n = `${subj} ${level}0${pos}`; return cat[z] ? z : cat[n] ? n : null; }
function languagePlan() {
  const P = S.profile, C = campus(); if (!C.languages) return null;
  const re = /SECOND LANGUAGE|LANGUAGE COMPETENCY|FOREIGN LANGUAGE/;
  const open = P.sections.flatMap(s => s.subs.filter(b => !b.done && !b.ip && re.test(b.title.toUpperCase())));
  const full = open.some(b => !b.langDeficiency) || P.sections.some(s => re.test(s.name.toUpperCase()) && (s.status ? !/complete/i.test(s.status) : !!(s.needsSG || s.needsCr)));
  // only an admission deficiency (e.g. B.S. students: "two quarters of a college-level language") → that many courses, not 203
  const deficit = !full && open.find(b => b.langDeficiency), told = langClaim();
  if (!full && !deficit) return null;
  if (told && (deficit || told.scope === 'ba')) return null;             // the student says it's met: pending (helper.js)
  const limit = deficit ? deficit.needsCourses : null;
  let best = null;                                                     // furthest course reached in any language
  for (const code of have().cover) {
    const [subj, n] = code.split(' '); if (!C.languages.includes(subj)) continue;
    const m = /^([12])0([123])/.exec(n); if (!m) continue;
    const k = +m[1] * 10 + +m[2]; if (!best || k > best.k) best = { subj, k, level: +m[1], pos: +m[2] };
  }
  const term = P.nextTerm, tp = TERM_POS[term.season] || 0;
  if (!best) return { subj: null, next: null, tp, term, limit, deficiency: !!deficit };
  if (best.k >= 23) return null;                                       // reached 203
  const level = best.pos === 3 ? best.level + 1 : best.level, pos = best.pos === 3 ? 1 : best.pos + 1;
  const next = langCode(best.subj, level, pos); if (!next) return null;
  let t = term, guard = 0; while ((TERM_POS[t.season] || 0) !== pos && guard++ < 6) t = after(t);
  return { subj: best.subj, next, pos, tp, onPath: pos === tp, onPathTerm: t, term, limit, deficiency: !!deficit };
}
// sections of a course in the most recent posted schedule for a given season (for "8 sections in Fall vs 1 in Winter")
function sectionsInSeason(code, season) {
  const O = campus().offerings && campus().offerings(); if (!O) return null;
  const t = Object.values(O.schedule).filter(x => x.season === season).sort((a, b) => b.year - a.year)[0]; if (!t) return null;
  const o = offering(code, { season: t.season, year: t.year }); return { n: o.st === 'sched' ? o.s : 0, label: `${t.season} ${t.year}` };
}

function buildPlans() {
  const { groups } = requirements(), slot = unstSlot();
  // classes the student added from the catalog go into every option
  S.pinned = (S.pinned || []).filter(code => course(code));
  const pins = S.pinned.map(code => { const c = course(code), st = standingStatus(code); return { code, c, cr: c.cr, pinned: true, standing: st, later: st === 'later', g: { id: 'pin', label: 'Added by you', sec: { kind: 'pin', name: 'Added by you' }, courses: [code], need: 1, order: -1 } }; });
  // classes already registered for in this term stay in every option (unless the student tries the plan without one)
  const P0 = S.profile, regs = (P0.regNow || []).filter(r => !(r.code && P0.out.has(r.code))).map(r => { const c = courseOfRow(r); return { code: r.code || c.code, c, cr: r.cr, reg: true, standing: 'now', later: false, g: { id: 'reg', label: 'Registered', sec: { kind: 'reg', name: 'Registered' }, courses: [], need: 1, order: -2 } }; });
  const fixedCodes = [...regs, ...pins].map(x => x.code);
  const pinCr = pins.reduce((s, p) => s + p.cr, 0) + regs.reduce((s, p) => s + p.cr, 0);
  const T = S.target - (slot ? slot.cr : 0) - pinCr;
  const items = [];
  const swapped0 = new Set(isFresh(P0) ? [] : (P0.regNow || []).filter(r => r.code && P0.out.has(r.code)).map(r => r.code));    // trying this term without it (starting fresh: every class is fair game again)
  for (const g of groups) for (const code of g.courses) { const c = course(code); if (c && !swapped0.has(code) && !S.pinned.includes(code) && !items.some(i => i.code === code)) items.push({ code, c, g, cr: c.cr }); }
  // second language: the next course in the sequence, only in its standard term unless the student opts out
  const lang = languagePlan(); S.lang = lang;
  const langReg = regs.some(r => campus().languages.includes(r.code.split(' ')[0]));
  if (lang && lang.next && !langReg && (lang.onPath || S.langAnyPath) && !S.pinned.includes(lang.next) && !items.some(i => i.code === lang.next)) {
    const c = course(lang.next);
    if (c) items.push({ code: lang.next, c, cr: c.cr, g: { id: 'lang', label: `Second language · ${lang.subj}`, sec: { kind: 'degree', name: 'Second language' }, courses: [lang.next], need: 1, order: groups.length } });
  }
  const pool = [...items.map(i => i.code), ...fixedCodes];
  const notOffered = items.filter(i => offering(i.code).st === 'not');
  // the student's class-format preference: required classes with no section in a preferred format sit out (and are listed)
  const wrongFormat = items.filter(i => !notOffered.includes(i) && formatFit(i.code) === 'no');
  items.forEach(i => { i.standing = standingStatus(i.code); i.later = i.standing === 'later'; });
  // 'no' = needs more credits than even this term will bring; 'later' only when the student asked for register-now classes
  const tooEarly = items.filter(i => !notOffered.includes(i) && !wrongFormat.includes(i) && (i.standing === 'no' || (S.nowOnly && i.later)));
  const can = i => canEverAdd(i.c, pool) && !notOffered.includes(i) && !tooEarly.includes(i) && !wrongFormat.includes(i);
  // a class and its lab (or other corequisite) go in the same term: both, or neither
  const together = togetherIn([...new Set([...items.map(i => i.code), ...fixedCodes])]), itemOf = new Map(items.map(i => [i.code, i]));
  items.forEach(i => { i.with = (together.get(i.code) || []).filter(c => itemOf.has(c)); });
  const elig = items.filter(i => can(i) && i.with.every(c => can(itemOf.get(c))));
  const blocked = items.filter(i => !elig.includes(i) && !notOffered.includes(i) && !tooEarly.includes(i) && !wrongFormat.includes(i));
  S.wrongFormat = wrongFormat;
  S.tooEarly = tooEarly.filter(i => i.standing === 'no'); // "take with X" only counts when X itself can be added (BA 303 needs BA 301 alongside, and BA 301 is blocked)
  const ready = items.filter(i => canEverAdd(i.c, [])).map(i => i.code);
  S.laterAll = items.filter(i => i.later && !notOffered.includes(i) && canEverAdd(i.c, ready));
  const unlocks = code => items.filter(i => i.c.rules.some(cl => cl.any.includes(code))).length;
  const partnerOf = x => { const p = (x.g.alts || []).find(pr => pr.includes(x.code)); return p ? p.find(c => c !== x.code) : null; };
  const isChoice = g => g.need === 1 && g.courses.length > 1;
  const keyPart = x => partnerOf(x) ? 'alt:' + [x.code, partnerOf(x)].sort().join('/') : isChoice(x.g) ? 'choice:' + x.g.id : x.code;
  const altsFor = (x, codes) => partnerOf(x) ? (elig.some(o => o.code === partnerOf(x)) ? [partnerOf(x)] : [])
    : isChoice(x.g) ? elig.filter(o => o.g === x.g && o.code !== x.code && preStatus(o.c, codes).ok).map(o => o.code) : [];
  const orderOf = it => it.g.order * 100 + it.g.courses.indexOf(it.code);
  const combos = [];
  (function walk(i, list, cr) {
    if (list.length && cr <= T && list.every(it => it.with.every(c => list.some(x => x.code === c))) && list.every(it => preStatus(it.c, [...list.map(x => x.code), ...fixedCodes]).ok)) combos.push({ list: [...list], cr });
    if (list.filter(x => x.cr > 2).length >= 5 || list.length >= 9) return;
    for (let j = i; j < elig.length; j++) {
      const it = elig[j]; if (cr + it.cr > T) continue;
      if (list.filter(x => x.g === it.g).length >= it.g.need) continue;          // e.g. STAT 241 *or* 243Z
      if (list.some(x => partnerOf(x) === it.code)) continue;                    // "PH 221 OR 211": never both
      walk(j + 1, [...list, it], cr + it.cr);
    }
  })(0, [], 0);
  const maxOrd = Math.max(1, ...items.map(orderOf));
  const score = p => {
    const ul = p.list.reduce((s, x) => s + unlocks(x.code), 0), ord = p.list.reduce((s, x) => s + (1 - orderOf(x) / (maxOrd + 1)), 0), gap = T - p.cr;
    const langB = (p.list.some(x => x.g.id === 'lang') ? 10 : 0) - 9 * p.list.filter(x => x.g.sec.kind === 'minor').length;   // required classes first; minor classes fill what's left               // keep the language sequence moving whenever it's in play
    if (S.ranking === 'fastest') return p.cr * 2 + ul * 1.5 + ord * .5 + langB;
    if (S.ranking === 'lightest') return -Math.abs(p.list.length - 2) * 4 - p.cr * .4 + ul + ord * .3 + langB;
    return -gap * 6 + ul * .8 + ord * 1.2 + langB;                             // fill the term first, then unlock the most
  };
  // a class with no open seats ranks below one that has them ("pick one of" groups take the open course first);
  // a required class that's full still appears, with a warning (seats.js noSeatsNote)
  const fullPen = new Map(elig.map(x => [x.code, offerRank(offering(x.code)) === 1 ? 3 : 0]));
  combos.forEach(p => p.score = score(p) - p.list.reduce((s, x) => s + fullPen.get(x.code), 0)); combos.sort((a, b) => b.score - a.score);
  if (!combos.length && (slot || pins.length || regs.length)) combos.push({ list: [], cr: 0, score: 0 });
  const plans = [], seen = new Set();
  // options must really differ: swapping one "pick one of" course for another (STAT 241 ↔ 243Z) is the same option
  const sig = p => p.list.map(keyPart).sort().join('|');
  for (const p of combos) {
    const k = sig(p); if (seen.has(k)) continue; seen.add(k);
    const codes = p.list.map(y => y.code);
    plans.push({ ...p, list: p.list.map(x => ({ ...x, alts: altsFor(x, codes) })) }); if (plans.length === 3) break;
  }
  // "1 of these courses": the class CampusPath picked is a Suggestion; the student's own pick (choices.js) replaces it in every option that has it
  const CH = P0.choice || {};
  plans.forEach(p => {
    p.list = p.list.map(x => {
      const want = CH[x.g.id]; if (!want) return x;
      if (want === x.code) return { ...x, chosen: true };
      const y = elig.find(o => o.code === want && o.g === x.g);
      if (!y || p.list.some(o => o.code === want)) return x;
      const codes = p.list.map(o => o.code === x.code ? want : o.code);
      return preStatus(y.c, [...codes, ...fixedCodes]).ok ? { ...y, alts: altsFor(y, codes), chosen: true } : x;
    });
    p.cr = p.list.reduce((s, x) => s + x.cr, 0);
  });
  plans.forEach(p => p.later = p.list.some(x => x.later));
  // If every option needs a class the student can't add until grades post, make the last one register-now
  let swapped = false;
  if (plans.length && plans.every(p => p.later)) {
    const now = combos.find(p => !p.list.some(x => x.later) && !seen.has(sig(p)));
    if (now) { const codes = now.list.map(y => y.code); plans[Math.min(2, plans.length)] = { ...now, list: now.list.map(x => ({ ...x, alts: altsFor(x, codes) })), later: false, nowPick: true }; swapped = true; }
  }
  // If every option fills the term, make the last one leave room for an elective your audit needs (e.g. 12 + 2 cr. arts)
  if (!swapped && plans.length === 3 && plans.every(p => p.cr === T)) {
    const needs = new Set(requirements().electives.map(electiveNeedCr).filter(x => x != null));
    const roomy = combos.find(p => p.cr < T && needs.has(T - p.cr) && !seen.has(sig(p)));
    if (roomy) { const codes = roomy.list.map(y => y.code); plans[2] = { ...roomy, list: roomy.list.map(x => ({ ...x, alts: altsFor(x, codes) })), room: requirements().electives.find(e => electiveNeedCr(e) === T - roomy.cr).name }; }
  }
  // classes added from the catalog, then the University Studies course, lead every option
  if (pins.length || regs.length) plans.forEach(p => { p.list = [...regs, ...pins, ...p.list]; p.cr += pinCr; p.later = p.later || pins.some(x => x.later); });
  if (slot) {
    const want = (P0.choice || {}).unst, first = want && slot.options.includes(want) ? want : slot.options[0], c0 = first && course(first);
    const it = { code: first || 'UNST', slot, cr: slot.cr, chosen: !!want && first === want, c: { t: c0 ? c0.t : slot.label, rules: [], notes: [], cr: slot.cr }, g: { label: 'University Studies', sec: { kind: 'unst', name: 'University Studies' }, courses: [] }, alts: slot.options.filter(c => c !== first).slice(0, 4) };
    plans.forEach(p => { const n = p.list.filter(x => x.reg).length; p.list = [...p.list.slice(0, n), it, ...p.list.slice(n)]; p.cr += slot.cr; });
  }
  S.plans = plans; S.sel = Math.min(S.sel, Math.max(0, plans.length - 1)); S.blocked = blocked; S.items = items; S.notOffered = notOffered; S.slot = slot;
  return true;
}

/* ---------- electives that fit the leftover credits ---------- */
function electiveOptions(e, left) {
  const cat = campus().catalog().courses, H = have(), sp = campus().special.find(x => x.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')));
  let codes;
  if (e.codes.length) {
    const spec = e.codes.filter(c => !isWild(c)), wild = e.codes.filter(isWild);
    codes = [...spec.filter(c => cat[c]), ...(wild.length ? Object.keys(cat).filter(c => wild.some(w => wildMatch(w, c))) : [])];
  } else if (sp && sp.match) codes = Object.keys(cat).filter(sp.match);
  else if (sp && sp.sequence) {
    const subjects = new Set([...H.all].map(c => c.split(' ')[0]));
    codes = Object.keys(cat).filter(c => subjects.has(c.split(' ')[0]) && num(c) >= 200 && num(c) < 300 && (cat[c][7] || []).concat(...(cat[c][5] || []).map(r => r[0])).some(x => H.all.has(x)));
  } else codes = [];
  const notSet = e.not || [], need = electiveNeedCr(e);
  left = need == null ? left : left > 0 ? Math.min(left, need) : need;                                  // aim for the credits this requirement needs
  return [...new Set(codes)].filter(c => !H.cover.has(c) && !notSet.some(n => isWild(n) ? wildMatch(n, c) : n === c))
    .map(course).filter(c => recOK(c.code, c) && preStatus(c).ok && standingOK(c.code) && formatFit(c.code) !== 'no').map(c => { const o = offering(c.code); return { ...c, off: o.st, offRank: offerRank(o) }; }).filter(c => c.off !== 'not')
    .sort((a, b) => fitRank(a, left) - fitRank(b, left) || a.offRank - b.offRank || num(a.code) - num(b.code));   // open, then full, then projected, then unknown
}
const fitRank = (c, left) => c.min <= left && left <= c.max ? 0 : c.cr < left ? 1 + (left - c.cr) : 10 + (c.cr - left);
// credits a requirement area still needs: the DARS amount, or N courses × the usual credits of the courses on its list
// (taken from the catalog, not assumed); null when neither the report nor the student said
const typMemo = new Map();
function typicalCr(e) {
  const key = e.sec.name + '|' + e.sub.title + '|' + e.codes.join(); if (!typMemo.has(key)) typMemo.set(key, typicalRaw(e));
  return typMemo.get(key);
}
function typicalRaw(e) {
  const cat = campus().catalog().courses, sp = campus().special.find(x => x.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')));
  const v = Object.keys(cat).filter(c => cat[c][1] > 0 && (e.codes.length ? e.codes.some(p => isWild(p) ? wildMatch(p, c) : p === c) : !!(sp && sp.match && sp.match(c)))).slice(0, 300).map(c => cat[c][1]).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
}
function electiveNeedCr(e) { if (e.needsCr != null) return e.needsCr; if (e.needsCourses != null) { const t = typicalCr(e); return t ? t * e.needsCourses : null; } return null; }

/* =====================================================================
   VIEWS
   ===================================================================== */
const GLOWS = { 1: [['glow-a1', -1000, -360, 960, 880], ['glow-a2', 20, -320, 960, 840], ['glow-a3', -360, 480, 880, 700]],
  2: [['glow-b1', 120, -380, 920, 800], ['glow-b2', -1040, -40, 840, 780]],
  3: [['glow-c1', -1080, -320, 940, 820], ['glow-c2', 120, 220, 880, 780], ['glow-c3', 20, -360, 880, 760]] };
GLOWS[4] = GLOWS[3];
const inFlow = () => !S.hub && !(typeof X === 'object' && X.on) && !(typeof G === 'object' && G.on);       // the DARS flow (not the hub, Explore majors or the GPA calculator)
function paintGlows() { $('#glows').innerHTML = GLOWS[inFlow() ? S.step : 1].map(([f, x, y, w, h]) => `<img src="assets/${f}.svg" width="${w}" height="${h}" alt="" style="left:calc(50% + ${x}px);top:${y}px">`).join(''); }
// the tabs: Explore majors · Graduation Map · Next term · Advisor, with Settings on its own in the top-right corner
// (#navSet). Import DARS is the homepage (the logo),
// not a tab. The map, Next term and Advisor open once a DARS is loaded; Explore majors (with its interest quiz) needs none
// (Next term comes after the map: move classes between terms first, then plan next term’s sections); Settings always opens, to load a saved plan
function paintHeader() {
  const nav = $('#nav'); if (!nav) return;
  const P = S.profile, canMap = !!(P && P.nextTerm && (P.earned != null || P.year != null)), cur = inFlow() ? S.step : 0;
  const items = [['#explore-majors', 'Explore majors', typeof X === 'object' && X.on, true], ['#plan/map', 'Graduation Map', cur === 4 && !S.advising, canMap], ['#plan/current-term', 'Next term', cur === 3, canMap], ['#plan/advising', 'Advisor', cur === 4 && !!S.advising, canMap]];
  const st = $('#navSet'); if (st && st.setAttribute) { if (cur === 2) st.setAttribute('aria-current', 'page'); else st.removeAttribute('aria-current'); }
  nav.innerHTML = items.map(([h, l, on, ok]) => `<a href="${h}"${on ? ' aria-current="page"' : ''}${ok ? '' : ' aria-disabled="true" tabindex="-1"'}>${l}</a>`).join('');
}
function go(n, advising, week) {
  // never plan from a guess: next-term planning needs the term; the map also needs earned credits or standing
  // the Next term page: no questions first. It opens on schedules built from sensible defaults, with the
  // “Fit it to your life” questions as a pop-up over them the first time (schedule.js)
  if (n === 3 && week && typeof TQ === 'object' && !TQ.done && S.profile && S.profile.nextTerm) { if (!TQ.a) TQ.a = tqDefaults(); TQ.a.work = workList(TQ.a); tqApply(TQ.a); TQ.done = true; TQ.sheetPending = true; }
  if (n === 3 && !week) n = 4;                                                       // the standalone term planner is gone: each term opens from the map
  if (n >= 3 && !S.profile) n = 1;                                   // no DARS yet: only Import DARS and Settings open
  if (n >= 3 && !S.profile.nextTerm) { toast('Set your next term in Settings first'); n = 2; }
  if (n === 4 && S.profile.earned == null && S.profile.year == null) { toast('The graduation map needs your earned credits or class standing'); n = S.step === 4 ? 2 : S.step; }
  if (n === 3) buildPlans();
  if (n === 1 && S.profile && S.step > 1) { S.backStep = S.step; S.raw = ''; S.pasteTab = 'paste'; }       // a fresh box for the updated DARS
  if (n >= 2 && S.profile) initMapFor();
  X.on = false; if (typeof G === 'object') G.on = false; S.hub = false; S.step = n; S.advising = !!advising && n === 4; S.week = !!week && n === 3; render(); scrollTo(0, 0);   // week: choosing class times (schedule.js)
}
// a student's saved map, per program (setup.js calls this too, before it applies the setup answers)
function initMapFor() { if (S.mapFor === S.profile) return; if (S.keepMap) { Object.assign(M, M_BLANK(), S.keepMap); offMemo.clear(); S.keepMap = null; toast('Kept your map changes'); } else loadMapPrefs(); S.mapFor = S.profile; }
const bind = [];
// hub.js draws the hub and keeps the URL hash in step (syncHash); viewMap lives in map.js, the helper in helper.js
// the screen render() last drew: a new one fades in (index.html #view.cp-enter); a re-render of the same screen doesn't
let shownScreen = null;
function render() {
  paintHeader(); paintGlows();
  const screen = [S.hub, typeof X === 'object' && X.on && (X.title || ''), typeof G === 'object' && G.on, S.step, S.advising, S.week].join('|'), view = $('#view');
  if (screen !== shownScreen && view && view.classList) { view.classList.remove('cp-enter'); void view.offsetWidth; view.classList.add('cp-enter'); shownScreen = screen; }
  if (S.hub) { $('#view').innerHTML = viewHub(); bindHub(); }
  else if (typeof X === 'object' && X.on) { $('#view').innerHTML = viewExplore(); bindExplore(); }
  else if (typeof G === 'object' && G.on) { $('#view').innerHTML = viewGpa(); bindGpa(); }   // GPA calculator (gpa.js)
  else if (S.step === 4 && S.advising) { $('#view').innerHTML = viewAdvising(); bindAdvising(); }   // the Advisor tab (notes.js)
  else if (S.step === 3 && S.week) { $('#view').innerHTML = viewWeek(); bindWeek(); }               // choosing class times (schedule.js)
  else { $('#view').innerHTML = ({ 1: () => viewUpload(), 2: () => viewReview(), 3: () => viewPlan(), 4: () => viewMap() })[S.step](); bind[S.step](); }
  document.querySelectorAll('[data-unclaim]').forEach(b => b.onclick = () => helperUndo(+b.dataset.unclaim));
  document.querySelectorAll('[data-unhold]').forEach(b => b.onclick = () => holderUnlink(b.dataset.unhold)); if (typeof drawHelper === 'function') drawHelper();
  if (typeof syncHash === 'function') syncHash();
}

/* ---------- A · Upload ---------- */
function viewUpload() {
  if (typeof X === 'object' && X.on) return viewExplore();
  return `<section class="import">
 <div class="row"><h1>Import your DARS</h1>${S.profile ? '<button class="tlink" id="backTo">Back to my map</button>' : ''}</div>
 <p class="small" style="margin:0;font-size:14px">Paste or upload your degree audit. <span class="infoi" tabindex="0" aria-label="More about importing">i<span class="tip">Start with the DARS for your major. Have a minor or second major? Setup asks for it next. Name, student ID and email lines are skipped, and nothing is uploaded.</span></span></p>
 <div class="card paste">
  <div class="tabs" role="tablist"><button role="tab" data-tab="paste" class="${S.pasteTab === 'paste' ? 'on' : ''}">Paste text</button><button role="tab" data-tab="file" class="${S.pasteTab === 'file' ? 'on' : ''}">Upload file</button></div>
  <textarea id="darsText" class="${S.pasteTab === 'paste' ? '' : 'hidden'}" spellcheck="false" aria-label="DARS report text" placeholder="Paste your whole DARS here (in DARS: My Audit → Audit Results, Ctrl+A, Ctrl+C)">${esc(S.raw)}</textarea>
  <label class="drop ${S.pasteTab === 'file' ? '' : 'hidden'}" id="drop"><input type="file" id="file" accept=".pdf,.txt,.htm,.html" hidden><span style="font-size:24px">⇪</span><b>Drop your DARS PDF here</b><span>In DARS choose Print → Save as PDF · PDF, HTML or text</span></label>
  <div class="msg" id="msg"></div>
  <div class="row firstacts" style="justify-content:flex-end"><button class="btn soft" id="sample">Try a sample DARS</button><button class="btn primary" id="analyze">Continue</button></div>
 </div>
 <p class="tlinks"><button class="tlink" id="explore">Explore majors without a DARS</button></p>
</section>`;
}
async function readFile(f) {
  const name = f.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    if (!window.pdfjsLib) {
      await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise; const out = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent(); const rows = new Map();
      for (const it of tc.items) { if (!it.str) continue; const y = Math.round(it.transform[5] / 3); if (!rows.has(y)) rows.set(y, []); rows.get(y).push({ x: it.transform[4], w: it.width, s: it.str }); }
      [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, r]) => {   // same joining as tools/extract-pdf.js
        r.sort((a, b) => a.x - b.x); let s = '', end = null;
        for (const it of r) { if (end !== null) { const g = it.x - end; s += g < 0.8 ? '' : g < 7 ? ' ' : '  '; } s += it.s; end = it.x + it.w; }
        if (s.trim()) out.push(s.trim());
      });
    }
    return out.join('\n');
  }
  const t = await f.text();
  if (/\.html?$/.test(name)) return htmlText(new DOMParser().parseFromString(t, 'text/html').body);
  return t;
}
// Saved DARS pages put each course and each "Needs: 2.00 Credits" in a table row, one value per cell.
// A simple row becomes one line ("Fa25 WR 121Z PA6 4.00 B+ COMPOSITION I"); blocks become line breaks.
function htmlText(root) {
  const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|TABLE|TBODY|THEAD|TR|TD|TH|SECTION|ARTICLE|HEADER|FOOTER|PRE|BLOCKQUOTE)$/;
  const simpleRow = tr => tr.textContent.length < 300 && !tr.querySelector('div,p,br,ul,ol,li,h1,h2,h3,h4,pre');
  const walk = n => {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(n.tagName)) return '';
    if (n.tagName === 'BR') return '\n';
    if (n.tagName === 'TR' && simpleRow(n)) return '\n' + [...n.children].map(td => td.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ') + '\n';
    const inner = [...n.childNodes].map(walk).join('');
    return BLOCK.test(n.tagName) ? `\n${inner}\n` : inner;
  };
  return walk(root).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}
// Re-analyzing an updated DARS keeps the student's choices: map changes, credits, minors and pending notes (same program, this page only)
function carryOver(P) {
  const O = S.profile; S.keepMap = null; P.sample = S.raw === SAMPLE; if (!O) return;
  if (P.sample || O.sample) { S.pinned = []; S.modes = 'PHO'; if (O.sample && !P.sample) { setTarget(14); S.ranking = 'balanced'; } return; }   // never carry the made-up student's choices into a real plan
  if (P.programCode && P.programCode === O.programCode) S.keepMap = JSON.parse(JSON.stringify(M));
  P.minors = (O.minors || []).map(m => m.src === 'dars' ? { ...m, old: true } : m);
  P.majors2 = (O.majors2 || []).filter(m => !sameProgram(m.name, P.major)).map(m => ({ ...m, old: true }));
  const doneNow = new Set(P.completed.map(r => r.code));
  P.claims = (O.claims || []).filter(c => c.type !== 'course' || !doneNow.has(c.code));
}
function analyze(force) {
  force = force === true;
  const ta = $('#darsText'); if (ta) S.raw = ta.value;
  if (!S.raw.trim()) { $('#msg').innerHTML = `<div class="card small">Paste your DARS text or upload the PDF first.</div>`; return; }
  if (!campus().catalog()) { $('#msg').innerHTML = `<div class="card small">${chip('Catalog missing', 'bad')} data/psu-2026-27-catalog.js didn’t load — keep it next to campuspath.html.</div>`; return; }
  const P = parseDars(S.raw);
  if (!P.rows.length && !P.sections.length) { $('#msg').innerHTML = `<div class="card" style="border-color:var(--warning)"><b>That doesn’t look like a DARS report</b><p class="small" style="margin:6px 0 0">${P.lines} lines read. Open DARS → My Audit → Audit Results, then copy the whole page (Ctrl+A) or save it as PDF. Course rows look like <code>Fa25 WR 121Z PA5 4.00 A COMPOSITION I</code>.</p></div>`; return; }
  if (looksLikeMinor(P) && !hasMajorBlock(P) && !force) {
    openModal(`<div class="mhead"><div>${chip('Start with your major', 'warn')}<h2>This looks like a minor’s DARS</h2></div><button class="x" data-close aria-label="Close">✕</button></div><p class="small" style="margin:0">CampusPath needs your <b>major’s</b> DARS first, because it has your degree, general education and credit totals. ${S.profile ? 'To add this minor to your current results, go back to them and choose “Add my minor’s DARS.”' : 'After it’s analyzed, you can add this one as a second report.'}</p><p class="small" style="margin:0">Why we think so: ${P.minorTitle ? `its heading says “${esc(P.minorTitle.slice(0, 60))}”` : 'its requirements are labeled as a minor’s'}, and it has no major or bachelor’s degree section.</p><div class="acts"><button class="btn primary" data-close>Paste my major’s DARS</button>${S.profile ? '<button class="btn soft" id="asMinor">Add it as my minor</button>' : ''}<button class="btn ghost" id="notMinor">It’s my major’s DARS</button></div>`);
    $('#notMinor').onclick = () => { closeModal(); analyze(true); };
    const am = $('#asMinor'); if (am) am.onclick = () => { const raw = S.raw; closeModal(); go(S.backStep || 2); minorDarsModal(raw); };
    return;
  }
  carryOver(P);
  // answers to the gap questions live only in memory for this page — never saved
  P.answers = { groups: {}, areas: {}, unst: {} };
  S.profile = P; S.sel = 0; S.plans = []; S.pinned = []; S.q = ''; S.langAnyPath = false; S.nowOnly = false; S.mapFor = null; S.fourOk = false; S.gapLog = {}; helperReset();
  if (typeof TQ === 'object') { TQ.done = false; }                    // a new DARS: the term questions are asked again (answers kept as the starting point)
  if (P.minors.length || P.majors2.length) rebuildMinors(P);
  const gaps = findGaps(P);
  if (gaps.length) openGaps(gaps); else afterGaps();       // gaps first (what the DARS didn't say), then the setup questions (setup.js)
}
// switch which term is being planned (Winter you're registered for, or the Spring after it)
// fresh = plan the term as if the student weren't registered yet: every class registered for in it is left out (each can be put back)
const FRESH = 'fresh:';
function choosePlanTerm(t, fresh) {
  const P = S.profile; P.out = P.out || new Set();
  for (const r of P.allIp) if (r.code && termName(r.term) === termName(t) && P.termState[termName(r.term)] === 'future') { if (fresh) P.out.add(r.code); else if (fresh === false) P.out.delete(r.code); }
  setPlanTerm(P, t); applyDegree(P); S.sel = 0; S.plans = [];
}
const isFresh = P => !!(P.nextTerm && (P.regNow || []).length && P.regNow.every(r => !r.code || P.out.has(r.code)));
const planTermPicker = () => { const P = S.profile; return (P.planChoices || []).length > 1 ? `<label class="target"><span class="small">Planning</span><select class="ctl" id="planTerm" aria-label="Which term to plan">${P.planChoices.flatMap(t => { const reg = P.regTerms.some(r => termName(r) === termName(t)), on = termName(t) === termName(P.nextTerm), fr = on && isFresh(P);
    return [`<option ${on && !fr ? 'selected' : ''} value="${termName(t)}">${termName(t)}${reg ? ' · keep registered classes' : ''}</option>`].concat(reg ? [`<option ${fr ? 'selected' : ''} value="${FRESH}${termName(t)}">${termName(t)} · start fresh</option>`] : []); }).join('')}</select></label>` : ''; };
function bindPlanTerm() { const s = $('#planTerm'); if (s) s.onchange = () => { const fresh = s.value.startsWith(FRESH); choosePlanTerm(S.profile.planChoices.find(t => termName(t) === s.value.replace(FRESH, '')), fresh); go(S.step); }; }
bind[1] = () => {
  if (typeof X === 'object' && X.on) { bindExplore(); return; }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { const ta = $('#darsText'); if (ta) S.raw = ta.value; S.pasteTab = b.dataset.tab; render(); });
  $('#sample').onclick = () => { S.pasteTab = 'paste'; S.raw = SAMPLE; render(); $('#darsText').scrollTop = 0; $('#msg').innerHTML = `<p class="small samplemsg">${chip('Sample loaded', 'ok')} This is a made-up student’s DARS. Choose <b>Continue</b> to see how CampusPath works.</p>`; $('#analyze').focus(); };
  $('#explore').onclick = () => { const ta = $('#darsText'); if (ta) S.raw = ta.value; openExplore(); };
  $('#analyze').onclick = () => analyze();
  const bk = $('#backTo'); if (bk) bk.onclick = () => { S.raw = ''; go(S.backStep || 2); };
  const drop = $('#drop'), file = $('#file');
  const take = async f => {
    if (!f) return; $('#msg').innerHTML = `<div class="card small">Reading ${esc(f.name)} in your browser…</div>`;
    try { S.raw = await readFile(f); S.pasteTab = 'paste'; render(); $('#msg').innerHTML = `<div class="card small">${chip('Loaded', 'ok')} ${esc(f.name)} — nothing was uploaded. Choose Continue when ready.</div>`; }
    catch (e) { $('#msg').innerHTML = `<div class="card small">${chip('Couldn’t read file', 'bad')} Copy the report text and use Paste text instead.</div>`; }
  };
  file.onclick = () => { file.value = ''; };                              // so the same file can be chosen again after it changes
  file.onchange = () => take(file.files[0]);
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => take(e.dataTransfer.files[0]));
};

/* ---------- B · Review ---------- */
function pcard(key, label, val, sub, state, accent) {
  if (state === 'miss') accent = 'var(--red)';                                  // red means "not found", nothing else
  const st = { det: chip('Detected', 'ok'), est: chip('Estimated', 'warn'), miss: chip('Not found', 'bad'), edit: chip('Edited', 'violet') }[state];
  return `<div class="card pcard"><div class="accent" style="background:${accent}"></div><div class="cap">${label}</div><div class="pval">${esc(val)}</div><div class="small">${esc(sub)}</div><div class="pfoot">${st}<button class="tlink" data-edit="${key}" aria-label="Edit: ${label}">Edit</button></div></div>`;
}
function reqRows() {
  const out = [];
  for (const s of S.profile.sections) {
    if (['residence', 'gpa', 'leftover'].includes(s.kind)) continue;
    const realSub = b => !b.info && (b.codes.length || b.needsCr != null || b.needsCourses != null || b.needsSG != null || (b.taken || []).length || b.ip || b.inferred || b.saysCompleted);
    const hasData = s.status || s.subs.some(realSub) || s.earnedSG != null || s.needsSG != null || s.needsCr != null || s.earnedCr != null;
    if (!hasData || out.some(o => o.name === s.name)) continue;
    const needs = s.needsSG || s.needsCr || s.needsCourses || s.subs.some(b => !b.done && !b.ip);
    const ip = s.ipCr || s.subs.some(b => b.ip) || (s.taken || []).some(r => r.st === 'ip');
    let status = s.status ? (/^complete/i.test(s.status) ? 'ok' : /progress/i.test(s.status) ? 'ip' : 'bad') : needs ? 'bad' : ip ? 'ip' : 'ok';
    if (s.kind === 'total') status = (S.profile.ip || 0) > 0 ? 'ip' : needs ? 'bad' : 'ok';
    const parts = s.earnedSG != null || s.needsSG != null ? [s.earnedSG || 0, (s.earnedSG || 0) + (s.needsSG || 0)] : null;
    let name = s.kind === 'total' ? 'Total credit / GPA' : s.kind === 'major' ? `${s.major2 || S.profile.major} major` : titleCase(s.name).replace(/ Requirements?$/, '');
    out.push({ name: s.name, label: name + (parts && parts[1] > 1 ? ` · ${parts[0]} of ${parts[1]} parts` : ''), status, kind: s.kind });
  }
  // put total last, like the design
  return out.filter(r => r.kind !== 'total').concat(out.filter(r => r.kind === 'total'));
}
function viewReview() {
  if (!S.profile) return viewSettingsEmpty();                       // no DARS yet: load a saved plan (setup.js)
  const P = S.profile, C = campus(), f = P.found;
  const total = P.total || C.defaults.total, upperReq = P.upperReq || C.defaults.upper, upper = P.upperNeeds != null ? Math.max(0, upperReq - P.upperNeeds) : 0;
  const known = P.earned != null, earned = P.earned || 0, ip = P.ip || 0, needs = P.needs != null ? P.needs : known ? Math.max(0, total - earned - ip) : null;
  const minG = P.minGpa || C.defaults.gpa, w = n => Math.max(0, n / total * 100);
  const reqs = reqRows(), half = Math.ceil(reqs.length / 2);
  const rrow = r => `<div class="reqrow"><span>${esc(r.label)}</span>${r.status === 'ok' ? chip('Complete', 'ok') : r.status === 'ip' ? chip('In progress', 'warn') : chip('Still needed', 'slate')}</div>`;
  const named = P.completed.filter(r => r.code), generic = P.completed.filter(r => !r.code);
  const doneChip = r => r.src === 'psu' ? chip(`${r.code} · ${r.grade}`) : chip(`${r.code} · ${r.src === 'AP' ? 'AP' : 'transfer'}`, 'violet');
  const genericCr = generic.reduce((s, r) => s + r.cr, 0);
  const ipTerm = P.inProgress[0] ? termName(P.inProgress[0].term) : '';
  const prog = P.major ? `${P.major}${P.degree ? ', ' + P.degree : ''}` : (P.programTitle || 'Not recognized');
  return `<section class="wrap settings">
 <div class="head"><div><h1>Settings</h1><p>Change an answer and your map rebuilds.</p></div><a class="btn ghost" id="setReplace" href="#plan">Replace your DARS</a></div>
 ${saveCardHTML()}
 ${setupSettingsCard()}
 ${typeof tqSettingsCard === 'function' ? tqSettingsCard() : ''}
 <div class="card"><details class="dars-readout"><summary>What we read from your DARS</summary>
 ${gapNotes()}
 <div class="cols">
  <div class="col l">
   <div class="prow">
    ${pcard('school', 'School', C.name, C.system, f.campusAnswered ? 'edit' : 'det', 'var(--purple)')}
    <div class="card pcard"><div class="accent" style="background:var(--primary)"></div><div class="cap">Program / pathway</div><div class="pval">${esc(prog)}</div>
     <div class="small">${esc(P.option ? `${P.option} option` : (P.programTitle && P.major ? P.programTitle : 'No option / concentration found'))}</div>
     <div class="seg" role="radiogroup" aria-label="Degree type">${['B.A.', 'B.S.'].map(d => `<button role="radio" aria-checked="${P.degree === d}" class="${P.degree === d ? 'on' : ''}" data-deg="${d}">${d === 'B.A.' ? 'B.A.' : 'B.S.'}<span>${d === 'B.A.' ? ' · Arts' : ' · Science'}</span></button>`).join('')}</div>
     <div class="small">${P.degreeEstimated ? `Your audit checks ${P.degreeBlock} requirements, so ${P.degree} requirements are estimated from PSU’s rules${P.degree === 'B.S.' ? ' (no second language)' : ''}. Confirm your degree with an advisor.` : P.degree === 'B.A.' ? 'B.A. includes a second language through 203.' : P.degree === 'B.S.' ? 'B.S. has no language requirement.' : 'Choose your degree type.'}${P.sections.some(s => s.subs.some(b => b.langDeficiency && !b.done)) ? ' Your DARS does list a second-language admission deficiency (two quarters, for example 101 and 102), which applies to any degree.' : ''}</div>
     <div class="pfoot">${!P.major ? chip('Not found', 'bad') : P.degreeChoice ? chip('Set by you', 'violet') : P.degreeConflict ? chip('Check degree', 'warn') : chip('Detected', 'ok')}<button class="tlink" data-edit="program" aria-label="Edit: Program / pathway">Edit</button></div></div>
    ${P.catalog ? pcard('catalog', 'Catalog year', P.catalog, `${P.catalog.slice(-4)}–${String(+P.catalog.slice(-4) + 1).slice(2)} Bulletin${P.programCode ? ' · ' + P.programCode : ''}`, f.catalogAnswered ? 'edit' : 'det', 'var(--primary)')
      : pcard('catalog', 'Catalog year', 'Unknown', 'Not in your report. CampusPath’s course data is from the 2026–27 Bulletin.', 'miss', 'var(--red)')}
    ${pcard('classes', 'Classes taken', `${named.length} courses`, `${known ? earned : 'unknown'} cr. earned · ${ip} cr. in progress`, P.rows.length ? 'det' : 'miss', 'var(--purple)')}
    ${P.yearAuto == null && P.year == null ? `<div class="card pcard"><div class="accent" style="background:var(--primary)"></div><div class="cap">Class standing</div><div class="pval">Unknown</div>
     <div class="small">Your report didn’t list earned credits, so courses with standing rules are flagged “check yours.” Pick your standing if you know it.</div>
     <div class="seg" role="radiogroup" aria-label="Class standing">${LEVELS.map((l, i) => `<button role="radio" aria-checked="false" data-year="${i}">${l.slice(0, 2)}<span>${l.slice(2)}</span></button>`).join('')}</div>
     <div class="pfoot">${chip('Not found', 'bad')}</div></div>` : `<div class="card pcard"><div class="accent" style="background:var(--primary)"></div><div class="cap">Class standing</div><div class="pval">${LEVELS[P.year]}</div>
     <div class="small">${earned} earned credits${P.year < 3 ? ` · ${LEVELS[P.year + 1].toLowerCase()} at ${LEVEL_CR[P.year + 1]}` : ''}${ip && P.yearAuto < 3 && earned + ip >= LEVEL_CR[P.yearAuto + 1] ? ` · you’ll reach it once your ${ip} in-progress credits post` : ''}</div>
     <div class="seg" role="radiogroup" aria-label="Class standing">${LEVELS.map((l, i) => `<button role="radio" aria-checked="${P.year === i}" class="${P.year === i ? 'on' : ''}" data-year="${i}">${l.slice(0, 2)}<span>${l.slice(2)}</span></button>`).join('')}</div>
     <div class="pfoot">${P.year === P.yearAuto ? chip(P.earnedAnswered ? 'From your answer' : 'From earned credits', 'ok') : chip('Set by you', 'violet')}</div></div>`}
    ${P.nextTerm ? pcard('term', P.planChoices && P.planChoices.length ? 'Planning' : 'Next term', termName(P.nextTerm), (P.regNow || []).length ? (isFresh(P) ? `Starting fresh, without your ${P.regNow.length} registered class${P.regNow.length > 1 ? 'es' : ''}` : `You’re registered for ${P.regNow.length} class${P.regNow.length > 1 ? 'es' : ''}`) : P.termSkipped ? `${termName(P.termSkipped)} classes have already started` : P.lastTerm ? `After your ${termName(P.lastTerm)} classes` : 'From your answer', f.termEdited ? 'edit' : P.lastTerm ? 'det' : 'edit', 'var(--primary)')
      : pcard('term', 'Next term', 'Unknown', 'No class in your report has a term date. Use Edit to set it.', 'miss', 'var(--red)')}
   </div>
   <div class="card" style="display:flex;flex-direction:column;gap:14px">
    <div class="ohead"><div><h2 class="h2">Your pathway</h2><div class="small">${esc(P.major || 'Program')}${P.degree ? ` (${P.degree})` : ''}${P.option ? ` → ${esc(P.option)} option` : ''}${(P.majors2 || []).length ? ` + ${P.majors2.map(m => esc(m.name)).join(', ')} (second major)` : ''} · ${total} credits to graduate</div></div>${needs == null ? chip('Credits to go: unknown', 'slate') : chip(`${needs} credits to go`, needs ? 'slate' : 'ok')}</div>
    ${known ? `<div class="cbar"><i style="width:${w(earned)}%;background:var(--primary)"></i><i style="width:${w(ip)}%;background:var(--purple)"></i><i style="width:${w(needs)}%;background:var(--border)"></i></div>
    <div class="legend"><span><i class="ldot" style="background:var(--primary)"></i>${earned} earned</span><span><i class="ldot" style="background:var(--purple)"></i>${ip} in progress</span><span><i class="ldot" style="background:var(--border)"></i>${needs} still needed</span></div>`
    : `<p class="small" style="margin:0">Your report didn’t include the total-credits block, so CampusPath can’t show credit progress. (The classes it found add up to ${P.rowCredits} credits, which can leave out transfer or test credit.)</p>`}
    <div class="stats">
     <div class="stat"><b style="color:${upper >= upperReq ? 'var(--success)' : 'var(--text)'}">${upper} / ${upperReq}</b><span>Upper-division credits</span></div>
     <div class="stat"><b style="color:${P.gpa == null ? 'var(--muted)' : P.gpa >= minG ? 'var(--success)' : 'var(--danger)'}">${P.gpa != null ? P.gpa.toFixed(2) : '—'}</b><span>GPA · ${minG} minimum${typeof GPA_ON !== 'undefined' && GPA_ON ? ' · <a href="#gpa">GPA calculator →</a>' : ''}</span></div>
     <div class="stat"><b style="color:var(--violet)">${mapGrad()}</b><span>Projected graduation</span></div>
    </div>
   </div>
   ${major2ReviewCard()}
   ${minorReviewCard()}
   <div class="card"><h2 class="h2">Requirement status from your audit</h2>
    ${reqs.length ? `<div class="reqgrid"><div>${reqs.slice(0, half).map(rrow).join('')}</div><div>${reqs.slice(half).map(rrow).join('')}</div></div>` : `<p class="small">No requirement blocks were recognized. Plans need the DARS requirement lists — copy the whole Audit Results page.</p>`}
   </div>
  </div>
  <div class="col r">
   <div class="card" style="display:flex;flex-direction:column;gap:12px">
    <h2 class="h2">Classes found</h2>
    <div class="cap">Completed</div><div class="chips">${named.map(doneChip).join('') || '<span class="small">None found</span>'}${generic.length ? chip(`+${genericCr} cr. general / transfer credit`, 'slate') : ''}</div>
    <div class="cap">In progress${ipTerm ? ' · ' + esc(ipTerm) : ''}</div><div class="chips">${P.inProgress.map(r => chip(rowName(r), 'warn')).join('') || '<span class="small">None</span>'}</div>
    ${[...new Map([...(P.regNow || []), ...(P.regLater || [])].map(r => [termName(r.term), r.term])).values()].map(t => `<div class="cap">Registered · ${termName(t)}</div><div class="chips">${P.allIp.filter(r => termName(r.term) === termName(t)).map(r => chip(rowName(r), 'teal')).join('')}</div>`).join('')}
    <p class="small" style="margin:0">In-progress classes are treated as finished when planning your next term.${(P.regTerms || []).length ? ` Registered classes are ones whose term hasn’t started yet, by PSU’s <a href="${C.calendarUrl}" target="_blank" rel="noopener">Academic Calendar ↗</a>.` : ''}${P.skipped ? ` ${P.skipped} line${P.skipped > 1 ? 's' : ''} with your name or ID ${P.skipped > 1 ? 'were' : 'was'} skipped.` : ''}</p>
   </div>
   ${P.nextTerm ? planTermPicker() : '<p class="small" style="margin:0">CampusPath needs to know which term you’re planning. Use Edit on the Next term card.</p>'}
   ${P.earned == null && P.year == null ? '<p class="small" style="margin:0">The graduation map needs your earned credits or class standing, which weren’t in your report. Pick your standing above.</p>' : ''}
  </div>
 </div></details></div></section>`;
}
// the map's projected graduation term (the same figure as the map's first stat), or — when there's no map yet
function mapGrad() {
  const P = S.profile; if (!P || !P.nextTerm || (P.earned == null && P.year == null)) return '—';
  try { const m = buildMap(); return m.unplaced.length || m.creditShort ? 'Later than shown' : tKey(m.gradIdx >= 0 ? m.terms[m.gradIdx] : P.nextTerm); } catch (e) { return '—'; }
}
function setTarget(n, fromTimeline) { S.target = n; if (!fromTimeline) { const t = TIMELINES.find(t => t.cr === n); if (t) S.timeline = t.id; } }
bind[2] = () => {
  bindSaveCard(); const ag = $('#again'); if (ag) ag.onclick = () => go(1);
  if (!S.profile) return;
  if (typeof bindTqSettings === 'function') bindTqSettings();
  bindMinors(); bindMajors2(); bindSetupSettings(); bindPlanTerm();
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editCard(b.dataset.edit));
  document.querySelectorAll('[data-year]').forEach(b => b.onclick = () => { S.profile.year = +b.dataset.year; S.plans = []; render(); });
  document.querySelectorAll('[data-deg]').forEach(b => b.onclick = () => { setDegree(b.dataset.deg); render(); toast(`Planning for a ${b.dataset.deg}`); });
};
function setDegree(d) {
  const P = S.profile; P.degree = d; P.degreeChoice = d;
  P.degreeConflict = !!(P.degreeBlock && P.degreeBlock !== d);
  applyDegree(P); S.plans = []; S.sel = 0;
}

/* ---------- Edit dialogs ---------- */
function editCard(k) {
  const P = S.profile; let body = '', title = '';
  const opt = (v, l, s) => `<option value="${esc(v)}" ${s ? 'selected' : ''}>${esc(l)}</option>`;
  if (k === 'school') { title = 'School'; body = `<label><span class="cap">College / university</span><select id="f1">${Object.values(CAMPUSES).map(c => opt(c.id, c.name, c.id === P.campus)).join('')}</select></label><p class="small">Each college needs its course catalog loaded into CampusPath. PSU is the first.</p>`; }
  if (k === 'program') { title = 'Program and pathway'; body = `
    <fieldset class="degpick"><legend class="cap">Degree type</legend>
     ${['B.A.', 'B.S.'].map(d => `<label class="check"><input type="radio" name="deg" value="${d}" ${P.degree === d ? 'checked' : ''}><span><b>${d === 'B.A.' ? 'Bachelor of Arts (B.A.)' : 'Bachelor of Science (B.S.)'}</b><span class="small">${d === 'B.A.' ? 'Includes a second language through the 203 level.' : 'No second-language requirement; adds math/stat and lab-science courses.'}</span></span></label>`).join('')}
     ${P.degreeBlock ? `<p class="small" style="margin:0">Your audit checks <b style="color:var(--ink)">${P.degreeBlock}</b> requirements. If you choose the other degree, CampusPath estimates its requirements from PSU’s rules.</p>` : ''}</fieldset>
    <label><span class="cap">Major</span><input id="f1" value="${esc(P.major || '')}"></label>
    <label><span class="cap">Option / concentration</span><input id="f2" value="${esc(P.option || '')}"></label>
    <p class="small" style="margin:0">Major and option names are for display. Their course requirements come from your DARS. To plan a different major or option, run a What-If audit in DARS and upload that instead.</p>`; }
  if (k === 'catalog') { title = 'Catalog year'; body = `<label><span class="cap">Catalog year</span><input id="f1" value="${esc(P.catalog)}"></label><p class="small">Course data in this version comes from the 2026–27 Bulletin.</p>`; }
  if (k === 'classes') { title = 'Classes taken'; body = `<label><span class="cap">Completed (one course code per line)</span><textarea id="f1">${P.completed.filter(r => r.code).map(r => r.code).join('\n')}</textarea></label><label><span class="cap">In progress</span><textarea id="f2" style="min-height:70px">${P.inProgress.filter(r => r.code).map(r => r.code).join('\n')}</textarea></label><p class="small">Changes here affect prerequisites only — requirement lists still come from your DARS.</p>`; }
  if (k === 'year') { title = 'Current year'; body = `<label><span class="cap">Class standing</span><select id="f1">${YEARS.map((y, i) => opt(i, y, i === P.year)).join('')}</select></label>`; }
  if (k === 'term') { const nt = P.nextTerm || { season: '', year: '' }; title = 'Next term'; body = `<label><span class="cap">Term</span><select id="f1">${['Fall', 'Winter', 'Spring', 'Summer'].map(s => opt(s, s, s === nt.season)).join('')}</select></label><label><span class="cap">Year</span><input id="f2" type="number" min="2020" max="2040" value="${nt.year}"></label>`; }
  openModal(`<div class="mhead"><h2 style="margin:0;font:800 24px/30px 'Open Sans',sans-serif">${title}</h2><button class="x" data-close aria-label="Close">✕</button></div><div class="form">${body}</div><div class="acts"><button class="btn primary" id="saveEdit">Save</button><button class="btn ghost" data-close>Cancel</button></div>`);
  $('#saveEdit').onclick = () => {
    if (k === 'school') { P.campus = $('#f1').value; P.found.campusGuessed = false; }
    if (k === 'program') {
      P.major = $('#f1').value.trim() || P.major; P.option = $('#f2').value.trim() || null;
      const d = (document.querySelector('#modalRoot input[name="deg"]:checked') || {}).value; if (d && d !== P.degree) setDegree(d);
    }
    if (k === 'catalog') { P.catalog = $('#f1').value.trim() || P.catalog; P.found.catalogGuessed = false; }
    if (k === 'classes') {
      const codes = id => [...new Set($(id).value.toUpperCase().split(/[\n,;]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => /^[A-Z]{1,5} \d{3}[A-Z]{0,2}$/.test(s)))];
      const mk = (code, st, prev) => prev.find(r => r.code === code) || { code, subj: code.split(' ')[0], cr: (course(code) || { cr: 4 }).cr, grade: st === 'ip' ? 'RE' : '✓', src: 'psu', st, term: P.lastTerm || P.nextTerm };
      P.completed = codes('#f1').map(c => mk(c, 'done', P.completed)).concat(P.completed.filter(r => !r.code));
      P.allIp = [...codes('#f2').map(c => mk(c, 'ip', P.inProgress)), ...(P.regNow || []), ...(P.regLater || [])];
      if (P.nextTerm) setPlanTerm(P, P.nextTerm); else P.inProgress = P.allIp.slice();
      applyDegree(P);                                                  // estimated degree areas count classes taken
    }
    if (k === 'year') { P.year = +$('#f1').value; P.found.yearEdited = true; }
    if (k === 'term') { const y = +$('#f2').value; if (y) { setPlanTerm(P, { season: $('#f1').value, year: y }); P.found.termEdited = true; } else { toast('Enter a year'); return; } }
    S.plans = []; closeModal(); render();
  };
}

/* ---------- C · Plan ---------- */
const BARS = ['var(--primary)', 'var(--purple)', 'var(--teal)', 'var(--red)', 'var(--violet)'];
const grpChip = g => g.sec.kind === 'minor' ? chip(`${g.sec.minorName || 'Minor'} minor`, 'teal') : chip(g.label.length > 34 ? g.label.slice(0, 32) + '…' : g.label, g.sec.kind === 'option' ? 'bad' : /non-?business|stat|ec /i.test(g.label) ? 'teal' : 'violet');
function statusChip(it, plan) {
  if (it.c.newCourse) return chip('New course · prerequisites unknown', 'warn');
  const ps = preStatus(it.c, plan.map(x => x.code));
  if (!ps.ok) return chip(`Needs ${ps.missing.map(a => a.join(' or ')).join(', ')}`, 'bad');
  if (ps.concurrent.length) return chip(`Take with ${ps.concurrent.join(', ')}`, 'warn');
  const codes = plan.map(x => x.code), H = have(), mates = matesOf(it.code), inPlan = mates.filter(c => codes.includes(c));
  if (inPlan.length) return chip(`Same term as ${inPlan.join(', ')}`, 'teal');
  if (mates.length && !mates.some(c => H.cover.has(c)) && mates.some(c => (course(c) || {}).cr === 0 || LAB_TITLE.test((course(c) || { t: '' }).t))) return chip(`Take with ${mates.filter(c => course(c)).slice(0, 2).join(' or ')}`, 'warn');
  const note = it.c.notes.find(n => /^Check:/.test(n));
  if (note || ps.soft.length) return chip(note ? note.replace(/^Check:\s*/, 'Check: ').slice(0, 46) : 'Check placement', 'warn');
  return it.c.rules.length ? chip('Prerequisites met', 'ok') : chip('Open to all students', 'ok');
}
function viewPlan() {
  const P = S.profile, C = campus(), T = S.target, pl = S.plans[S.sel];
  const head = `<div class="head"><div><h1>Your ${termName(P.nextTerm)} plan</h1><p>${esc(P.major || 'Your program')}${P.degree ? ', ' + P.degree : ''}${P.option ? ' · ' + esc(P.option) + ' option' : ''} · built from your DARS and the ${C.short} catalog</p></div>
  <div class="ctrls">${planTermPicker()}<span class="small">Credits</span>${[12, 14, 16].map(n => `<button class="pill lg ${T === n ? 'on' : ''}" data-cr="${n}">${n}</button>`).join('')}
  <select class="ctl" id="timeline" aria-label="Graduation timeline">${TIMELINES.map(t => `<option value="${t.id}" ${S.timeline === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
  <select class="ctl" id="ranking" aria-label="Plan ranking">${RANKINGS.map(r => `<option value="${r.id}" ${S.ranking === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}</select>
  <span class="fmt" role="group" aria-label="Class formats you prefer"><span class="small">Format</span>${MODE_PICK.map(([m, l]) => `<label class="check"><input type="checkbox" data-mode="${m}" ${S.modes.includes(m) ? 'checked' : ''}><span><b>${l}</b></span></label>`).join('')}</span>${(S.laterAll || []).length ? `<label class="check"><input type="checkbox" id="nowOnly" ${S.nowOnly ? 'checked' : ''}><span><b>Register-now classes only</b></span></label>` : ''}${S.langAnyPath && S.lang && S.lang.next ? `<label class="check"><input type="checkbox" id="langAny" checked><span><b>Language off the standard path</b></span></label>` : ''}</div></div>`;
  if (!pl) {
    const wf = S.wrongFormat || [];
    if (wf.length) return `<section class="wrap">${head}${gapNotes()}${staleNote()}<div class="cols plancols"><div class="col pl"><div class="card"><h2 class="h2">None of your required classes fit the formats you picked for ${termName(P.nextTerm)}</h2>
      <p class="small">Not available in your chosen format: ${wf.map(i => `<button class="link" data-course="${i.code}">${i.code}</button> (${esc(modeText(offering(i.code).m))})`).join(', ')}. Check another format above to see them in your options.</p></div>${searchCard()}</div>
      <div class="col pr">${electivesCard(T)}</div></div></section>`;
    return `<section class="wrap">${head}${gapNotes()}${staleNote()}<div class="cols plancols"><div class="col pl"><div class="card"><h2 class="h2">${S.items.length ?'Your remaining required classes are waiting on prerequisites' : 'No remaining required classes were found in your DARS'}</h2>
      <p class="small">${S.items.length ? `Held back: ${S.blocked.map(i => `<button class="link" data-course="${i.code}">${i.code}</button>`).join(', ')}. Use the electives to fill this term.` : 'Either your major requirements are complete or in progress, or the report didn’t include requirement lists. Use the electives to fill this term.'}</p></div>${searchCard()}</div>
      <div class="col pr">${electivesCard(T)}</div></div></section>`;
  }
  const list = pl.list, left = T - pl.cr;
  const segs = list.map((it, i) => `<i style="width:${it.cr / T * 100}%;background:${BARS[i % BARS.length]}" title="${it.code}"></i>`).join('') + (left > 0 ? `<i class="open" style="width:${left / T * 100}%">${left} open</i>` : '');
  const codes = list.map(x => x.code);
  const nxt = S.blocked.find(b => b.c.rules.every(cl => cl.any.some(x => have().all.has(x) || codes.includes(x)) || cl.soft) && b.c.rules.some(cl => cl.any.some(x => codes.includes(x))));
  const via = nxt ? nxt.c.rules.flatMap(cl => cl.any.filter(x => codes.includes(x))) : [];
  const nxtNote = nxt ? `<div class="note"><span>${ic('unlock')}</span><span>Next term: <button data-course="${nxt.code}">${nxt.code}</button> (${esc(nxt.c.t)}) unlocks after ${[...new Set(via)].join(' and ')} — the catalog lists it as a prerequisite, so it isn’t in this plan.</span></div>` : '';
  const sub = list.length ? (list.find(x => !x.slot && !x.reg) || list[0]).g.label : '';
  const O = C.offerings && C.offerings();
  const notOff = (S.notOffered || []).filter(i => !list.some(x => x.code === i.code || (x.alts || []).includes(i.code)));
  const early = S.tooEarly || [];
  const byLevel = {}; early.forEach(i => (byLevel[minStanding(i.code)] = byLevel[minStanding(i.code)] || []).push(i.code));
  const earlyNote = early.length ? `<div class="note" style="background:var(--warning-bg)"><span>${ic('cap')}</span><span>${Object.entries(byLevel).map(([lv, cs]) => `${cs.slice(0, 5).map(c => `<button data-course="${c}">${c}</button>`).join(', ')}${cs.length > 5 ? '…' : ''} need${cs.length === 1 ? 's' : ''} ${LEVELS[lv].toLowerCase()} standing (${LEVEL_CR[lv]}+ earned credits)`).join('; ')}. You’re ${/^[AEIOU]/.test(LEVELS[P.year]) ? 'an' : 'a'} ${LEVELS[P.year].toLowerCase()} for ${termName(P.nextTerm)} registration${P.year === P.yearAuto && P.ip && P.earned + P.ip >= LEVEL_CR[P.year + 1] ? ', and you’ll move up once your in-progress credits post' : ''}.</span></div>` : '';
  const lastTerm = P.lastTerm ? termName(P.lastTerm) : 'this term';  const laterIn = list.filter(x => x.later), laterNeed = laterIn.length ? Math.max(...laterIn.map(x => minStanding(x.code))) : 0;
  const laterNote = laterIn.length
    ? `<div class="note" style="background:var(--warning-bg);flex-wrap:wrap"><span>${ic('hourglass')}</span><span style="flex:1;min-width:220px"><b>Register for ${laterIn.map(x => x.code).join(' and ')} after ${lastTerm} grades post.</b> ${laterIn.length > 1 ? 'These classes require' : 'This class requires'} ${LEVELS[laterNeed].toLowerCase()} standing (${LEVEL_CR[laterNeed]}+ earned credits). You have ${P.earned} earned credits now; your ${P.ip} in-progress credits will count once ${lastTerm} grades are posted, so you can add ${laterIn.length > 1 ? 'them' : 'it'} then, if seats remain. Ask your advisor whether an early override is possible.</span><button class="btn soft" id="nowOnlyBtn" style="text-decoration:none">Show classes I can register for now</button></div>`
    : S.nowOnly && (S.laterAll || []).length ? `<div class="note"><span>${ic('check')}</span><span style="flex:1">Showing only classes you can register for now. ${S.laterAll.map(i => i.code).join(', ')} will open to you after ${lastTerm} grades post.</span><button class="btn soft" id="nowOnlyBtn" style="text-decoration:none">Include them</button></div>` : '';
  const L = S.lang;
  let langNote = '';
  if (L && L.next && !list.some(x => x.code === L.next || x.reg && C.languages.includes(x.code.split(' ')[0])) && !L.onPath && !S.langAnyPath) {
    const nowS = offering(L.next), onS = sectionsInSeason(L.next, L.onPathTerm.season);
    langNote = `<div class="note" style="flex-wrap:wrap"><span>${ic('book')}</span><span style="flex:1;min-width:220px"><b>${L.next} fits best in ${termName(L.onPathTerm)}.</b> PSU language sequences run 101 and 201 in Fall, 102 and 202 in Winter, and 103 and 203 in Spring, and most sections follow that pattern${onS && onS.n ? ` (${L.next}: ${onS.n} section${onS.n > 1 ? 's' : ''} in ${onS.label}${nowS.st === 'sched' ? `, ${nowS.s} in ${termName(L.term)}` : nowS.st === 'not' ? `, none in ${termName(L.term)}` : ''})` : ''}. CampusPath leaves it out of ${termName(L.term)} to keep you on that path.</span>
     <label class="check"><input type="checkbox" id="langAny"><span><b>I’m OK taking language courses off the standard path</b></span></label></div>`;
  } else if (L && !L.next) {
    langNote = `<div class="note"><span>${ic('book')}</span><span>${L.deficiency ? `Your DARS lists a second-language admission deficiency: ${L.limit} quarter${L.limit === 1 ? '' : 's'} of a college-level language (for example 101 and 102). This isn’t the B.A. language requirement, so you don’t need to go through 203.` : 'Your degree needs a second language through the 203 level.'} Sequences start with 101 in Fall, then 102 in Winter and 103 in Spring. Search the catalog below (for example “Spanish” or “SPAN 101Z”) to add one.</span></div>`;
  }
  const notNote = notOff.length ? `<div class="note" style="background:var(--danger-bg)"><span>${ic('calendar')}</span><span>Not offered ${termName(P.nextTerm)}: ${notOff.slice(0, 6).map(i => `<button data-course="${i.code}">${i.code}</button>`).join(', ')}${notOff.length > 6 ? '…' : ''} — so ${notOff.length > 1 ? 'they’re' : 'it’s'} left out of these options.</span></div>` : '';
  const wf = S.wrongFormat || [], pickTxt = MODE_PICK.filter(([m]) => S.modes.includes(m)).map(([, l]) => l.toLowerCase()).join(' or ');
  const fmtNote = S.modes.length === 3 ? '' : `<div class="note" style="flex-wrap:wrap"><span>${ic('monitor')}</span><span style="flex:1;min-width:220px">${wf.length
      ? `<b>No ${pickTxt} section in ${termName(P.nextTerm)}:</b> ${wf.slice(0, 6).map(i => `<button data-course="${i.code}">${i.code}</button> (${esc(modeText(offering(i.code).m))})`).join(', ')}${wf.length > 6 ? ` and ${wf.length - 6} more` : ''}. ${wf.length > 1 ? 'They’re' : 'It’s'} left out of these options because of your format choice. Required classes still have to be taken eventually, so check other terms or add another format.`
      : `Showing classes with ${/^[aeiou]/.test(pickTxt) ? 'an' : 'a'} ${pickTxt} section in ${termName(P.nextTerm)}.`}${S.slot && S.slot.formatMiss ? ` No ${esc(S.slot.label.replace(/ \d of 3$/, ''))} option has ${/^[aeiou]/.test(pickTxt) ? 'an' : 'a'} ${pickTxt} section, so all options are shown.` : ''} Classes whose format isn’t posted yet (projected or department-arranged) aren’t filtered. The graduation map doesn’t use this choice, because PSU only posts formats one term ahead.</span></div>`;
  const outNow = (P.regNow || []).filter(r => r.code && P.out.has(r.code)), regIn = list.filter(x => x.reg);
  const regNote = !(P.regNow || []).length ? '' : `<div class="note" style="flex-wrap:wrap;background:var(--teal-bg)"><span>${ic('note')}</span><span style="flex:1;min-width:220px">${regIn.length ? `<b>You’re registered for ${regIn.map(x => esc(x.code)).join(', ')} (${regIn.reduce((s, x) => s + x.cr, 0)} credits).</b> CampusPath keeps ${regIn.length > 1 ? 'them' : 'it'} and fills the rest of the term. “Swap / drop” shows your options without a class.` : isFresh(P) ? `<b>Starting fresh:</b> this schedule leaves out the ${outNow.length} class${outNow.length > 1 ? 'es' : ''} you’re registered for in ${termName(P.nextTerm)}, and builds the term from scratch, so one may come back if it’s still a good fit. If you go with a schedule, you’ll need to drop ${outNow.length > 1 ? 'any of them' : 'it'} you’re not keeping, before PSU’s drop deadline.` : '<b>None of your registered classes are in these options.</b>'} CampusPath can’t change your registration; make any change in <a href="https://my.pdx.edu" target="_blank" rel="noopener">myPSU ↗</a>.${outNow.length ? ` Trying without: ${outNow.map(r => `${esc(r.code)} <button data-putback="${esc(r.code)}">put back</button>`).join(', ')}.` : ''}</span></div>`;
  const regRow = (it, i) => `<div class="crow"><span class="bar" style="background:${BARS[i % BARS.length]}"></span><div class="info"><div class="t">${esc(it.code)} — ${esc(it.c.t)}</div><div class="chips">${chip('Registered', 'teal')}${offerChip(it.c.code)}<button class="chip slate" data-without="${esc(it.code)}">Swap / drop</button></div></div><span class="c">${it.cr} cr.</span>${course(it.c.code) ? `<button class="link" data-course="${it.c.code}">Details ›</button>` : ''}</div>`;
  const row = (it, i) => it.reg ? regRow(it, i) : it.slot
    ? `<div class="crow" data-course="${it.code}"><span class="bar" style="background:${BARS[i % BARS.length]}"></span><div class="info"><div class="t">${esc(it.slot.label)}${it.slot.options.length ? `: ${it.code} — ${esc(it.c.t)}` : ''}</div><div class="small">${esc(it.slot.sub)}</div><div class="chips">${it.slot.honors ? chip('University Honors', 'violet') + chip('From your Honors audit', 'teal') : chip('University Studies', 'violet') + chip(`PSU sequence · ${YEARS[P.year].toLowerCase()}`, 'teal')}${it.slot.options.length ? offerChip(it.code) : chip('Pick in Class Schedule', 'slate')}${isPlanChoice(it) ? planChoiceChips(it) : ''}</div></div><span class="c">${it.cr} cr.</span>${it.slot.options.length ? `<button class="link" data-course="${it.code}">Details ›</button>` : ''}</div>`
    : `<div class="crow" data-course="${it.code}"><span class="bar" style="background:${BARS[i % BARS.length]}"></span><div class="info"><div class="t">${it.code} — ${esc(it.c.t)}</div><div class="chips">${it.later ? chip('Register after grades post', 'warn') : it.standing === 'unknown' ? chip(`Needs ${LEVELS[minStanding(it.code)].toLowerCase()} standing — check yours`, 'warn') : ''}${grpChip(it.g)}${it.g.id === 'lang' ? chip(S.lang && S.lang.onPath ? 'On the standard path' : 'Off the standard path', S.lang && S.lang.onPath ? 'ok' : 'warn') : ''}${statusChip(it, list)}${offerChip(it.code)}${it.pinned ? `<button class="chip slate" data-unpin="${it.code}" aria-label="Remove ${it.code} from your plan">✕ Remove</button>` : ''}${isPlanChoice(it) ? planChoiceChips(it) : it.alts && it.alts.length ? it.alts.map(a => `<button class="chip slate" data-course="${a}" title="Also satisfies this requirement">or ${a}</button>`).join('') : ''}</div></div><span class="c">${it.cr} cr.</span><button class="link" data-course="${it.code}">Details ›</button></div>`;
  return `<section class="wrap">${head}${gapNotes()}${staleNote()}
 <div class="cols plancols">
  <div class="col pl">
   <div class="otabs" role="tablist">${S.plans.map((q, i) => { const l = T - q.cr; return `<button class="otab ${i === S.sel ? 'on' : ''}" role="tab" aria-selected="${i === S.sel}" data-opt="${i}"><div class="row"><span class="h3">Option ${i + 1}</span>${q.nowPick ? chip('Register now', 'ok') : i === 0 ? chip('Top match', 'ok') : q.room ? chip('Room for elective', 'violet') : ''}</div><div class="cr"><b>${q.cr} credits</b><span class="small">${l > 0 ? l + ' cr. open' : 'full term'}${q.later ? ' · some after grades post' : ''}</span></div></button>`; }).join('')}</div>
   <div class="card ocard">
    <div class="ohead"><div><h2 class="h2">Option ${S.sel + 1} · Required classes</h2><div class="small">From your DARS: ${esc(sub)}${new Set(list.map(x => x.g)).size > 1 ? ' and more' : ''}</div></div><div class="big"><b>${pl.cr}</b><span>/ ${T} credits</span></div></div>
    <div class="sbar">${segs}</div>
    ${list.map(row).join('')}
    ${noSeatsNote(list)}${typeof weekChangesNote === 'function' ? weekChangesNote() : ''}${regNote}${S.fyiNote ? `<div class="note" style="background:var(--danger-bg)"><span>${ic('alert')}</span><span>${esc(S.fyiNote)}</span></div>` : ''}${laterNote}${langNote}${nxtNote}${earlyNote}${notNote}${fmtNote}
    <p class="small" style="margin:0">${O ? `Offerings from PSU’s Class Schedule and Course Projections Guide, updated ${esc(fmtAsOf(seatsAsOf()))}. ` : ''}Seat status in CampusPath comes from last night’s copy, not live: check seats in the <a href="${C.scheduleUrl}" target="_blank" rel="noopener">Class Schedule ↗</a> before you register, and later terms in the <a href="${C.cpgUrl}" target="_blank" rel="noopener">Course Projections Guide ↗</a>.</p>
   </div>
   ${searchCard()}
  </div>
  <div class="col pr">
   <div class="left"><div class="cap">Leftover elective credits</div><div class="lrow"><b>${left}</b><span>${left === 1 ? 'credit' : 'credits'} left in your ${T}-credit quarter</span></div>
    <p class="small" style="margin:0">${pl.room ? `Sized so ${esc(pl.room)} fits exactly — pick one below.` : left > 0 ? 'Fill them with a recommended elective below, or leave the room for a lighter term.' : 'This option fills your whole term. Electives below are for a future term.'}</p></div>
   ${minorPlanCards(left)}${electivesCard(left)}
   <div class="acts"><button class="btn primary" id="save">Save this plan</button><button class="btn ghost" id="copy">Copy as text</button><button class="btn soft" id="toWeek">Choose class times →</button><button class="btn soft" id="toMap">See my graduation map →</button></div>
  </div>
 </div>
 <p class="disclaim">CampusPath is a planning aid. Requirements come from your DARS; course details from the ${C.short} 2026–27 Bulletin. Confirm offerings and registration restrictions in the class schedule and with your advisor.</p>
 </section>`;
}
/* ---------- catalog search: find any course and add it to every option ---------- */
function searchCatalog(q) {
  q = (q || '').trim(); if (q.length < 2) return [];
  const cat = campus().catalog().courses, U = q.toUpperCase().replace(/\s+/g, ' ');
  const cm = /^([A-Z]{1,5})\s?(\d{1,3}[A-Z]{0,2})?$/.exec(U);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (const code of [...Object.keys(cat), ...Object.keys(newCourses()).filter(k => !cat[k] && /^\S+ [1-4]\d\d[A-Z]?$/.test(k))]) {
    const c = course(code); if (!c || !(c.cr > 0)) continue;
    const [subj, n] = code.split(' '); let score = 0;
    if (cm && subj === cm[1] && (!cm[2] || n.startsWith(cm[2]))) score = n === cm[2] ? 100 : 60 - n.length;
    else { const t = c.t.toLowerCase(); if (words.every(w => t.includes(w) || code.toLowerCase().includes(w))) score = 30 + (t.startsWith(words[0]) ? 5 : 0) - num(code) / 1000; }
    if (score > 0 && (cat[code] ? cat[code][1] > 0 : true)) out.push({ code, score });
  }
  return out.sort((a, b) => b.score - a.score || num(a.code) - num(b.code)).slice(0, 8).map(x => course(x.code));
}
function searchResultsHTML(q) {
  if ((q || '').trim().length < 2) return '';
  const res = searchCatalog(q);
  const asCode = /^([A-Za-z]{1,5})\s*(\d{3}[A-Za-z]?)$/.exec(q.trim());
  // a specific course code that's in neither the Bulletin nor the Class Schedule: say plainly it isn't supported yet
  const unsupported = asCode && !res.some(c => c.code.replace(/Z$/, '') === `${asCode[1].toUpperCase()} ${asCode[2].toUpperCase()}`.replace(/Z$/, ''))
    ? `<div class="note" style="background:var(--warning-bg)"><span>${ic('alert')}</span><span><b>${esc(asCode[1].toUpperCase() + ' ' + asCode[2].toUpperCase())} isn’t supported yet.</b> It isn’t in the ${campus().short} 2026–27 Bulletin or in CampusPath’s copy of the Class Schedule, so CampusPath can’t check its prerequisites, credits or offerings. If it’s a new course, look it up in the <a href="${campus().scheduleUrl}" target="_blank" rel="noopener">Class Schedule ↗</a> and ask your advisor how it fits your degree.</span></div>` : '';
  if (!res.length) return unsupported || `<p class="small" style="margin:0">No courses match “${esc(q)}”. Try a subject code like “MTH” or a word from the title.</p>`;
  const plan = S.plans[S.sel] ? S.plans[S.sel].list.map(x => x.code) : [];
  return unsupported + res.map(c => {
    const ps = preStatus(c), st = standingStatus(c.code), inPlan = plan.includes(c.code), added = (S.pinned || []).includes(c.code);
    const pre = c.newCourse ? chip('New · not in the Bulletin yet', 'warn') : c.rules.length ?(ps.ok ? chip('Prerequisites met', 'ok') : chip(`Needs ${ps.missing.map(a => a.join(' or ')).join(', ')}`.slice(0, 40), 'bad')) : '';
    const fmt = formatFit(c.code) === 'no' ? chip('Not in your chosen format', 'warn') : '';
    const stand = fmt + (st === 'later' ? chip('After grades post', 'warn') : st === 'no' ? chip(`${LEVELS[minStanding(c.code)]} standing`, 'bad') : '');
    return `<div class="sres"><div class="info"><button class="link" style="text-align:left" data-course="${c.code}">${c.code} — ${esc(c.t)}</button><div class="chips">${chip(`${c.min === c.max ? c.min : c.min + '–' + c.max} cr.`, 'slate')}${offerChip(c.code)}${pre}${stand}</div></div>
     ${added || inPlan ? `<span class="chip ok">${added ? 'Added' : 'In this option'}</span>` : `<button class="btn soft" data-pin="${c.code}">Add to plan</button>`}</div>`;
  }).join('');
}
function searchCard() {
  return `<div class="card search" style="display:flex;flex-direction:column;gap:12px"><div><h2 class="h2">Add a specific class</h2><p class="small" style="margin:4px 0 0">Search the ${campus().short} 2026–27 Bulletin by course code or title. A class you add goes into every option, and CampusPath fills the rest of the term around it.</p></div>
   <input id="catq" class="sinput" type="search" autocomplete="off" placeholder="Try “SPAN 201”, “MTH 2”, or “film”" aria-label="Search the course catalog" value="${esc(S.q || '')}">
   <div id="catres" class="sresults" aria-live="polite">${searchResultsHTML(S.q)}</div></div>`;
}
function pinCourse(code) { S.pinned = S.pinned || []; if (!S.pinned.includes(code)) S.pinned.push(code); S.sel = 0; buildPlans(); render(); toast(`Added ${code} to every option`); }
function unpinCourse(code) { S.pinned = (S.pinned || []).filter(c => c !== code); S.sel = 0; buildPlans(); render(); toast(`Removed ${code}`); }
function bindSearchResults() {
  document.querySelectorAll('#catres [data-pin]').forEach(b => b.onclick = () => pinCourse(b.dataset.pin));
  document.querySelectorAll('#catres [data-course]').forEach(b => b.onclick = () => courseModal(b.dataset.course));
}

function electivesCard(left) {
  const { electives } = requirements(), dots = ['dot-purple', 'dot-blue', 'dot-red', 'dot-teal'];
  const list = electives.filter(e => !e.sec.minorName && !(S.slot && S.slot.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase())) && !(S.lang && e.name === 'Second language') && !(S.slot && S.slot.honors && /UNIVERSITY HONORS/i.test(e.sec.name))).map(e => { const need = electiveNeedCr(e), opts = electiveOptions(e, left); return { ...e, need, opts, fit: need == null ? 4 : left <= 0 ? 3 : need === left ? 0 : need < left ? 1 : 2, over: need == null ? 0 : need - left }; })
    .filter(e => e.opts.length || !e.codes.length)
    .sort((a, b) => a.fit - b.fit || Math.abs(a.over) - Math.abs(b.over) || (a.program ? -1 : 1));
  const fitChip = e => e.need == null ? chip('Amount unknown', 'slate') : left <= 0 ? chip('Future term', 'slate') : e.fit === 0 ? chip('Perfect fit', 'ok') : e.fit === 1 ? chip('Fits', 'ok') : chip(`${e.over} cr. over`, 'warn');
  const needTxt = e => e.need == null && !e.needsCourses ? 'your report doesn’t say how much is left' : e.needsCourses && e.needsCr == null ? `needs ${e.needsCourses} course${e.needsCourses > 1 ? 's' : ''}` : `needs ${e.need} cr.`;
  const sp = e => campus().special.find(x => x.re.test((e.sec.name + ' ' + e.sub.title).toUpperCase().replace(/-/g, ' ')));
  const subjects = e => sp(e) ? sp(e).subjects : [...new Set(e.codes.map(c => c.split(' ')[0]))].slice(0, 5).join(' / ') + ' courses';
  const item = (e, i) => `<div class="elec"><div class="top2"><span class="nm"><img src="assets/${e.free ? 'dot-teal' : dots[i % dots.length]}.svg" width="8" height="8" alt="">${esc(e.name)}</span>${e.free ? chip('Flexible', 'slate') : fitChip(e)}</div>
  <div class="small">${e.free ? `counts toward the ${S.profile.total || campus().defaults.total}-credit total · any open course` : `${needTxt(e)} · ${esc(subjects(e))}`}</div>
  ${e.opts && e.opts.length ? `<button class="link" style="align-self:flex-start" data-browse="${i}" aria-expanded="false">Browse matching courses ›</button><ul class="hidden" id="br${i}">${e.opts.slice(0, 6).map(c => `<li><button class="link" style="font-size:12px;text-align:left" data-course="${c.code}">${esc(c.code)} — ${esc(c.t)}${c.off === 'sched' ? ' ✓' : ''}</button><b>${c.min === c.max ? c.min : c.min + '–' + c.max} cr.</b></li>`).join('')}${e.opts.some(c => c.off === 'sched') ? `<li class="small" style="border:0">✓ = in the ${termName(S.profile.nextTerm)} Class Schedule</li>` : ''}</ul>` : ''}</div>`;
  const free = { name: 'Free elective', free: true };
  const top = list.slice(0, 2), more = list.slice(2);
  return `<div class="card electives" style="display:flex;flex-direction:column;gap:12px"><h2 class="h2">Recommended electives</h2><p class="small" style="margin:0">Ranked by how well they fit your ${Math.max(0, left)} open credit${left === 1 ? '' : 's'} and what your audit still needs. Courses shown have their prerequisites met.</p>${top.map(item).join('')}${item(free, 9)}
 ${more.length ? `<div id="moreElec" class="hidden" style="display:flex;flex-direction:column;gap:12px">${more.map((e, i) => item(e, i + 10)).join('')}</div><button class="link" style="align-self:flex-start" id="moreBtn">Show ${more.length} more requirement${more.length > 1 ? 's' : ''} from your audit</button>` : ''}</div>`;
}
function planText() {
  const P = S.profile, pl = S.plans[S.sel], T = S.target;
  return [`CampusPath — ${termName(P.nextTerm)} plan (Option ${S.sel + 1})`, `${P.major || ''}${P.degree ? ', ' + P.degree : ''}${P.option ? ' · ' + P.option + ' option' : ''}`, '',
    ...pl.list.map(it => `${it.reg ? '[registered] ' : ''}${it.slot ? it.slot.label + ': ' : ''}${it.code}${it.alts && it.alts.length ? ' (or ' + it.alts.join(' / ') + ')' : ''} — ${it.c.t} (${it.cr} cr.)  [${it.g.label}]${isPlanChoice(it) ? (it.chosen ? ' [my choice]' : ' [Suggested by CampusPath]') : ''}`), '',
    `Total: ${pl.cr} / ${T} credits · ${T - pl.cr} elective credits open`, 'Confirm each class in the class schedule before registering.'].join('\n');
}
bind[3] = () => {
  bindPlanTerm();
  document.querySelectorAll('[data-without]').forEach(b => b.onclick = e => { e.stopPropagation(); setOut(b.dataset.without, true); buildPlans(); render(); toast(`Trying the plan without ${b.dataset.without}`); });
  document.querySelectorAll('[data-putback]').forEach(b => b.onclick = e => { e.stopPropagation(); setOut(b.dataset.putback, false); buildPlans(); render(); toast(`${b.dataset.putback} is back in your plan`); });
  document.querySelectorAll('[data-cr]').forEach(b => b.onclick = () => { setTarget(+b.dataset.cr); buildPlans(); render(); });
  $('#timeline').onchange = e => { S.timeline = e.target.value; setTarget(TIMELINES.find(t => t.id === S.timeline).cr, true); buildPlans(); render(); };
  $('#ranking').onchange = e => { S.ranking = e.target.value; S.sel = 0; buildPlans(); render(); };
  document.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => { S.sel = +b.dataset.opt; render(); });
  document.querySelectorAll('#view [data-course]').forEach(b => b.onclick = e => { e.stopPropagation(); courseModal(b.dataset.course); });
  document.querySelectorAll('#view [data-choose]').forEach(b => b.onclick = e => { e.stopPropagation(); planChoiceModal(b.dataset.choose); });
  document.querySelectorAll('[data-unpin]').forEach(b => b.onclick = e => { e.stopPropagation(); unpinCourse(b.dataset.unpin); });
  document.querySelectorAll('[data-mode]').forEach(b => b.onchange = () => {
    const next = MODE_PICK.map(([m]) => m).filter(m => m === b.dataset.mode ? b.checked : S.modes.includes(m)).join('');
    if (!next) { b.checked = true; toast('Keep at least one class format'); return; }
    S.modes = next; S.sel = 0; buildPlans(); render();
  });
  const la = $('#langAny'); if (la) la.onchange = () => { S.langAnyPath = la.checked; S.sel = 0; buildPlans(); render(); };
  const q = $('#catq'); let tmr = null;
  if (q) q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { S.q = q.value; $('#catres').innerHTML = searchResultsHTML(S.q); bindSearchResults(); }, 120); };
  bindSearchResults(); bindMinors();
  document.querySelectorAll('.electives [data-pin]').forEach(b => b.onclick = () => pinCourse(b.dataset.pin));
  document.querySelectorAll('[data-browse]').forEach(b => b.onclick = () => { const u = $('#br' + b.dataset.browse), hid = u.classList.toggle('hidden'); b.setAttribute('aria-expanded', String(!hid)); b.textContent = hid ? 'Browse matching courses ›' : 'Hide courses ⌃'; });
  const mb = $('#moreBtn'); if (mb) mb.onclick = () => { $('#moreElec').classList.remove('hidden'); mb.remove(); };
  const tm = $('#toMap'); if (tm) tm.onclick = () => go(4);
  const tw = $('#toWeek'); if (tw) tw.onclick = () => { W.sel = 0; openWeek(); };
  const setNow = v => { S.nowOnly = v; S.sel = 0; buildPlans(); render(); };
  const no = $('#nowOnly'); if (no) no.onchange = () => setNow(no.checked);
  const nb = $('#nowOnlyBtn'); if (nb) nb.onclick = () => setNow(!S.nowOnly);
  const save = $('#save'); if (save) save.onclick = () => { try { const all = JSON.parse(localStorage.getItem('cp-plans') || '[]'); all.unshift({ at: new Date().toISOString(), text: planText() }); localStorage.setItem('cp-plans', JSON.stringify(all.slice(0, 10))); toast('Plan saved in this browser'); } catch (e) { toast('Couldn’t save — try Copy as text'); } };
  const copy = $('#copy'); if (copy) copy.onclick = async () => { try { await navigator.clipboard.writeText(planText()); toast('Copied to clipboard'); } catch (e) { openModal(`<div class="mhead"><h2 style="margin:0;font:800 24px/30px 'Open Sans',sans-serif">Copy your plan</h2><button class="x" data-close>✕</button></div><div class="form"><textarea readonly style="min-height:220px">${esc(planText())}</textarea></div>`); } };
};

/* ---------- D · Course detail (catalog) ---------- */
/* the course details: shared by the course popup and the map's class popup */
function courseInfoHTML(code) {
  const c = course(code); if (!c) return '';
  const C = campus(), lvl = num(code);
  const it = (S.items || []).find(i => i.code === code), plan = S.plans && S.plans[S.sel] ? S.plans[S.sel].list.map(x => x.code) : [];
  const ps = preStatus(c, plan);
  const reqFor = it ? (it.g.sec.kind === 'option' ? 'Required for your option' : 'Required for your major') : null;
  const clause = cl => cl.any.join(' or ') + (cl.conc ? ' (or take at the same time)' : '') + (cl.soft ? ' (or placement / approval)' : '');
  const icon = st => st === 'met' ? chip('Done', 'ok') : st === 'concurrent' ? chip('Same term', 'warn') : st === 'soft' ? chip('Check', 'warn') : chip('Not yet', 'bad');
  const unl = (S.items || []).filter(i => i.c.rules.some(cl => cl.any.includes(code))).map(i => i.code);
  const unlocks = unl.length ? unl : Object.keys(C.catalog().courses).filter(k => (C.catalog().courses[k][5] || []).some(r => r[0].includes(code))).slice(0, 6);
  const where = it ? `${titleCase(it.g.sec.name).replace(/ Requirements?$/, '')} → ${it.g.label}` : null;
  const left = it ? it.g.courses.length : 0;
  return ` <div class="chips">${chip(`${c.min === c.max ? c.min : c.min + '–' + c.max} credits`)}${reqFor ? chip(reqFor, 'bad') : ''}${chip(`${lvl - lvl % 100}-level · ${lvl >= 300 ? 'upper' : 'lower'}-division`, 'slate')}</div>
 ${c.newCourse ? `<div class="pre bad"><b class="h3">New course — not in the 2026–27 Bulletin yet</b><p class="small" style="margin:0">${esc(code)} appears in PSU’s Class Schedule (${esc(c.seenIn)}), but not in the Bulletin CampusPath reads. CampusPath doesn’t know its description, prerequisites, or which requirement it counts toward, and won’t guess. Check the course in the <a href="${C.scheduleUrl}" target="_blank" rel="noopener">Class Schedule ↗</a> and ask your advisor where it fits in your degree.</p></div>`
   : `<div class="blk"><div class="cap">From the catalog</div><p>${esc(c.d || 'No description in the Bulletin.')}</p></div>`}
 ${typeof ccnBlock === 'function' ? ccnBlock(code) : ''}
 ${c.rules.length ? `<div class="pre ${ps.ok ? 'ok' : 'bad'}"><div class="row"><b class="h3">Prerequisite${c.rules.length > 1 ? 's' : ''}</b>${ps.ok ? chip(ps.concurrent.length ? 'Met with same-term class' : 'Met', 'ok') : chip('Not completed yet', 'bad')}</div>
   ${ps.clauses.map(cl => `<div class="row small"><span>${esc(clause(cl))}</span>${icon(cl.st)}</div>`).join('')}
   <p class="small" style="margin:0">${ps.ok ? `Your DARS shows what ${code} needs${ps.concurrent.length ? `, as long as you take ${ps.concurrent.join(' and ')} the same term` : ''}.` : `Your DARS doesn’t show ${ps.missing.map(a => a.join(' or ')).join(', ')}, so ${code} is held back. CampusPath adds it to a plan once ${ps.missing.length > 1 ? 'those are' : 'that is'} finished or in progress.`}</p>
   <p class="small" style="margin:0">Bulletin text: “${esc(c.preText)}”</p></div>`
  : c.newCourse ? '' : `<div class="pre ok"><div class="row"><b class="h3">No course prerequisites</b>${chip('Open to all students', 'ok')}</div>${c.notes.length ? `<p class="small" style="margin:0">${esc(c.notes.join(' · '))}</p>` : ''}</div>`}
 ${where ? `<div class="blk"><div class="cap">Where it counts on your audit</div><div class="srow"><span>${esc(where)}</span>${chip(`${it.g.need} of ${left} still needed`, 'violet')}</div></div>` : ''}
 ${unlocks.length ? `<div class="blk"><div class="cap">Unlocks</div><div class="chips">${unlocks.map(k => `<button class="chip teal" data-course="${k}">${k}</button>`).join('')}</div><p class="small">${unl.length ? 'Required classes in your DARS' : 'Courses'} that list ${code} as a prerequisite in the Bulletin.</p></div>` : ''}
 ${standingBlock(code)}
 ${offeringBlock(code)}
 ${instructorsBlock(code)}
 <div class="src">Catalog text: ${C.short} 2026–27 Bulletin. Offerings: PSU Class Schedule / Course Projections Guide snapshot — ${C.scheduleNote}.</div>
`;
}
function courseModal(code) {
  const c = course(code); if (!c) { toast(`${code} isn’t supported yet: it’s not in the 2026–27 Bulletin or the Class Schedule data`); return; }
  const C = campus(), H = have(), lvl = num(code);
  const it = (S.items || []).find(i => i.code === code), plan = S.plans[S.sel] ? S.plans[S.sel].list.map(x => x.code) : [];
  const ps = preStatus(c, plan);
  const reqFor = it ? (it.g.sec.kind === 'option' ? 'Required for your option' : 'Required for your major') : null;
  const clause = cl => cl.any.join(' or ') + (cl.conc ? ' (or take at the same time)' : '') + (cl.soft ? ' (or placement / approval)' : '');
  const icon = st => st === 'met' ? chip('Done', 'ok') : st === 'concurrent' ? chip('Same term', 'warn') : st === 'soft' ? chip('Check', 'warn') : chip('Not yet', 'bad');
  const unl = (S.items || []).filter(i => i.c.rules.some(cl => cl.any.includes(code))).map(i => i.code);
  const unlocks = unl.length ? unl : Object.keys(C.catalog().courses).filter(k => (C.catalog().courses[k][5] || []).some(r => r[0].includes(code))).slice(0, 6);
  const where = it ? `${titleCase(it.g.sec.name).replace(/ Requirements?$/, '')} → ${it.g.label}` : null;
  const left = it ? it.g.courses.length : 0;
  openModal(`<div class="mhead"><div>${chip(`${code}${it ? ' · ' + it.g.label.slice(0, 40) : ''}`, 'violet')}<h2>${esc(c.t)}</h2></div><button class="x" data-close aria-label="Close">✕</button></div>
 ${courseInfoHTML(code)}
 <div class="acts">${S.step === 3 && !(S.pinned || []).includes(code) && !plan.includes(code) ? `<button class="btn primary" data-pin="${code}">Add to plan</button>` : ''}${ps.ok ? '' : `<button class="btn ghost" disabled>${ic('lock')} Prerequisite: ${esc(ps.missing.map(a => a[0]).join(' & '))}</button>`}<a class="btn soft" href="${C.scheduleUrl}" target="_blank" rel="noopener">Class Schedule ↗</a><a class="btn soft" href="${C.cpgUrl}" target="_blank" rel="noopener">Projections Guide ↗</a><a class="btn ghost" href="${C.catalogUrl}" target="_blank" rel="noopener">Bulletin ↗</a></div>`);
  document.querySelectorAll('#modalRoot [data-course]').forEach(b => b.onclick = () => courseModal(b.dataset.course));
  document.querySelectorAll('#modalRoot [data-pin]').forEach(b => b.onclick = () => { closeModal(); pinCourse(b.dataset.pin); });
}

/* who teaches it next term (public PSU Class Schedule), with links to look each instructor up elsewhere */
function instructorsBlock(code) {
  const C = campus(), P = S.profile, O = C.offerings && C.offerings(); if (!O || !P || !P.nextTerm) return '';
  const [subj, n] = code.split(' ');
  const coursicle = C.coursicleSlug ? `<a class="btn ghost" href="https://www.coursicle.com/${C.coursicleSlug}/courses/${encodeURIComponent(subj)}/${encodeURIComponent(n)}/" target="_blank" rel="noopener">${esc(code)} on Coursicle ↗</a>` : '';
  const sch = O.schedule[`${P.nextTerm.year}${TERM_CODE[P.nextTerm.season]}`];
  const note = '<p class="small" style="margin:0">Reviews and ratings stay on those sites. Their terms don’t allow other apps to copy their data, so CampusPath links to them instead of showing a score.</p>';
  if (!sch) return `<div class="blk"><div class="cap">Who’s teaching</div><p class="small" style="margin:0">The ${termName(P.nextTerm)} Class Schedule isn’t posted yet, so instructors aren’t known.</p><div class="acts">${coursicle}</div></div>`;
  const keys = Object.keys(sch.courses).filter(k => k === code || k === code.replace(/Z$/, '') || (k.length === code.length + 1 && k.startsWith(code) && /[A-Y]$/.test(k)));
  if (!keys.length) return '';                                                      // not offered: the block above says so
  const names = [...new Set(keys.flatMap(k => sch.courses[k].f || []))];
  if (!names.length) return `<div class="blk"><div class="cap">Who’s teaching ${termName(P.nextTerm)}</div><p class="small" style="margin:0">The Class Schedule doesn’t list an instructor yet. Instructors are often posted as “TBA” until closer to the term.</p><div class="acts">${coursicle}</div></div>`;
  return `<div class="blk"><div class="cap">Who’s teaching ${termName(P.nextTerm)}</div>
   ${names.slice(0, 8).map(nm => `<div class="srow"><span>${esc(nm)}</span>${C.rmpSchoolId ? `<a class="link" style="font-size:14px" href="https://www.ratemyprofessors.com/search/professors/${C.rmpSchoolId}?q=${encodeURIComponent(nm)}" target="_blank" rel="noopener">Rate My Professors ↗</a>` : ''}</div>`).join('')}
   ${names.length > 8 ? `<p class="small" style="margin:0">+${names.length - 8} more in the Class Schedule.</p>` : ''}
   <div class="acts">${coursicle}</div>${note}</div>`;
}
function standingBlock(code) {
  const need = minStanding(code), r = restriction(code), P = S.profile;
  if (!need && !(r && (r.col || r.maj))) return '';
  const st = standingStatus(code), ok = st === 'now';
  if (st === 'later') return `<div class="pre" style="background:var(--warning-bg);border-color:var(--gold-line,#4a3a1c)"><div class="row"><b class="h3">Registration restriction</b>${chip('Register after grades post', 'warn')}</div>
   <p class="small" style="margin:0">Requires ${LEVELS[need].toLowerCase()} standing (${LEVEL_CR[need]}+ earned credits)${r && r.col ? `; open to students in ${esc(r.col.join(' or '))}` : ''}. You have ${P.earned} earned credits; your ${P.ip} in-progress credits will count once ${P.lastTerm ? termName(P.lastTerm) : 'this term’s'} grades are posted, and you can register then.</p></div>`;
  const parts = [];
  if (need) parts.push(`${LEVELS[need]} standing or above (${LEVEL_CR[need]}+ earned credits)`);
  if (r && r.col) parts.push(`students in ${r.col.join(' or ')}`);
  if (r && r.maj) parts.push(`majors: ${r.maj.join(', ')}`);
  return `<div class="pre ${ok ? 'ok' : 'bad'}"><div class="row"><b class="h3">Registration restriction</b>${need ? (ok ? chip(`You’re ${LEVELS[P.year].toLowerCase()} — OK`, 'ok') : chip(`You’re ${LEVELS[P.year].toLowerCase()}`, 'bad')) : chip('Check', 'warn')}</div>
   <p class="small" style="margin:0">Open to ${esc(parts.join('; '))}. ${need && !ok ? `CampusPath leaves ${code} out until you reach ${LEVELS[need].toLowerCase()} standing.` : ''}</p></div>`;
}
function offeringBlock(code) {
  const O = campus().offerings && campus().offerings(); if (!O) return '';
  const o = offering(code), next = S.profile.nextTerm;
  const later = [after(next), after(after(next))].map(t => ({ t, o: offering(code, t) }));
  const ns = o.x && o.x.length ? o.x.length : o.s;
  const line = o.st === 'sched' ? `${ns} section${ns > 1 ? 's' : ''} · ${o.m.split('').map(m => MODES[m]).join(', ')}`
    : o.st === 'proj' ? `Projected${o.online ? ' (online available)' : ''} — the ${o.label} schedule isn’t posted yet` : o.st === 'tent' ? 'Tentatively projected — may change'
    : o.st === 'not' ? `Not in the ${o.src} for ${o.label}` : 'Not in PSU’s projections — check the Class Schedule';
  return `<div class="blk"><div class="cap">When it’s offered</div><div class="srow"><span>${termName(next)} — ${esc(line)}</span>${offerOnlyChip(code)}</div>
   <div class="chips">${later.map(x => chip(`${termName(x.t)}: ${{ sched: 'scheduled', proj: 'projected', tent: 'tentative', not: 'not offered', unknown: 'unknown' }[x.o.st]}`, x.o.st === 'not' ? 'bad' : x.o.st === 'unknown' ? 'slate' : x.o.st === 'tent' ? 'warn' : 'teal')).join('')}</div></div>${sectionsBlock(code)}`;
}

/* ---------- modal + toast ---------- */
let lastFocus = null;
function openModal(html) {
  lastFocus = document.activeElement;
  $('#modalRoot').innerHTML = `<div class="scrim" id="scrim"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $('#scrim').onclick = e => { if (e.target.id === 'scrim') closeModal(); };
  document.querySelectorAll('#modalRoot [data-close]').forEach(b => b.onclick = closeModal);
  const f = $('#modalRoot select,#modalRoot input,#modalRoot textarea,#modalRoot .x'); f && f.focus();
}
// the short note after a set of questions: no review screen, every answer can be changed later in Settings
function settingsNote(title, text) {
  openModal(`<div class="mhead"><h2 style="margin:0;font:800 24px/28px 'Open Sans',sans-serif">${esc(title)}</h2><button class="x" data-close aria-label="Close">✕</button></div><p style="margin:0">${esc(text)}</p><div class="snav"><button class="tlink" id="noteSettings">Open Settings</button><button class="btn primary" data-close>Got it</button></div>`);
  const o = $('#noteSettings'); if (o) o.onclick = () => { closeModal(); go(2); };
}
function closeModal() { $('#modalRoot').innerHTML = ''; lastFocus && lastFocus.focus && lastFocus.focus(); }
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#scrim')) closeModal(); });
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }

/* ---------- sample (fictional student, real DARS layout) ---------- */
const SAMPLE = `11/10/26, 3:54 PM My Audit - Audit Results Tab
Sample, Student, A
Bachelor of Arts - BA: Management & Leadership
Prepared On 11/10/2026 03:53 PM Program BA-MAL Catalog Year Fall 2026
Student ID 900000000
Welcome to your requested Degree Audit.
You're making progress: at least 1 requirement remains unmet.
Total Credit Hour/GPA Requirement
Student must complete a minimum of 180 credits, 62 Upper
Division credits, and a cumulative GPA of 2.5.
Earned: 44.00 Credits 1 Sub-group
In-Progress: 12.00 Credits
Needs: 124.00 Credits 1 Sub-group
1) Minimum of 62 upper division credit hours required --
Needs: 62.00 Credits
2) A cumulative GPA of 2.5 on all PSU credit is required -
Your PSU GPA currently is:
24.00 GPA Hours 79.20 Points 3.30 GPA
16.00 Credits Taken
University Writing
Earned: 2 Sub-groups
1) One lower division Writing course -- Completed
Fa25 WR 121Z 002 4.00 A- COMPOSITION I
2) Additional Writing Course -- Completed
Wi26 WR 227Z 001 4.00 B+ TECHNICAL WRITING
Race/Ethnic Studies
Needs: 3 Sub-groups
1)
Domestic Focus - Choose one course from the
following -
Needs: 3.00 Credits 1 Course
Course List: BST 202 , 203 , CHLA 201 , NAS 201 , WS 301
2) International Focus -
Choose one course from the following -
Needs: 3.00 Credits 1 Course
Course List: BST 206 , 211 , INTL 380 , PS 361U
3) Check for the required SGRN course.
Needs: 1 Course
Course List: BST 202 , 203 , CHLA 201 , NAS 201
Bachelor of Arts Degree
Complete all 5 sub-groups listed below.
Earned: 2 Sub-groups
Needs: 3 Sub-groups
1) Second Language Competency --
2) Complete a minimum of 3 credits in the area
of Fine and Performing Arts --
1.00 Credit Taken
Su25 MUS LD 1.00 TA MUSIC ENSEMBLE
Needs: 2.00 Credits
Course List: ARH *** ART *** MUS *** MUP *** TA *** FILM ***
3) Complete a minimum of 7 credits in the Arts and Letters
Academic Distribution area --
8.00 Credits Taken
4) Complete a minimum of 3 credits in the Science
Distribution area --
Needs: 3.00 Credits
Course List: BI *** CH *** G *** MTH *** PH *** STAT ***
5) Complete a minimum of 7 credits in the
Science/Social Science Distribution area --
8.00 Credits Taken
Sp24 PSY 201Z 4.00 TP PSYCHOLOGY
AP EXAM: AP 85
Sp25 EC 202 4.00 TP PRIN ECONOMICS (MACRO)
AP EXAM: AP 35
PROCESSED AS: EC 202Z
University Studies (UNST)
For detailed information see the PSU Bulletin.
University Studies - Sophomore Inquiry
Choose 2 different UNST Sophomore Inquiry courses.
Needs: 2 Sub-groups
University Studies - Upper Division Cluster
Complete 12 credits in one upper division cluster.
Needs: 1 Sub-group
Business Administration Major Requirements
Complete Business Core and Option listed below.
Earned: 2 Sub-groups
Needs: 7 Sub-groups
3) Required Business Core -- complete all courses
listed below --
1 Course Taken
Sp25 BA 101Z 4.00 TB INTRO TO BUSINESS
CLACK: BA 101Z
Needs: 10 Courses
Course List: BA 211Z , 213Z , 301 , 302 , 303 , 311 , 350 , 327 , 339 , 385
4) Complete BA 169Z and 300 OR
BA 205
Needs: 2 Courses
Course List:
BA 169Z , 300
5) Senior Capstone: Business Strategy
Needs: 1 Course
Course List: BA 495(Fa11 OR AFTER) OR 496
6) Complete STAT 241 or STAT 243Z --
Needs: 1 Course
Course List: STAT 241 , 243Z
7) Required Non-Business Core --
Complete EC 201Z and EC 202Z
Needs: 1 Course
Course List:
EC 201Z
8) Complete COMM 111Z --
In-Prog->: 1 Course Taken
Fa26 COMM 111Z 002 4.00 RE PUBLIC SPEAKING
Management and Leadership Option
Complete all subgroups below.
Needs: 3 Sub-groups
1) Required Management Courses --
Needs: 4 Courses
Course List:
MGMT 351 , 428 , 445 , 464
2) At least 4 hours from Upper Division Management courses
Needs: 4.00 Credits
Course List:
MGMT 3** , 4**
Elective Credits
Courses not specifically applied to the requirements above.
Fa26 SPAN 103Z 001 4.00 RE FIRST-YEAR SPANISH III
Fa26 PHL 201 001 4.00 RE INTRO TO PHILOSOPHY
Sp26 ART 115 001 4.00 B FOUNDATIONS 2D
Fa25 MTH 111Z 002 4.00 B+ PRECALCULUS I
Sp25 GEN LD 3.00 TP AP EXAM CREDIT
AP EXAM: AP 22
Wi26 PHL 202 001 4.00 A ELEMENTARY ETHICS
Sp26 HST 101 001 4.00 A- WESTERN CIVILIZATION
Wi26 SOC 200 002 4.00 B INTRODUCTION TO SOCIOLOGY
This report is intended as an advising tool to assist students
in evaluating progress toward a PSU baccalaureate degree.`;
// first render happens in hub.js, the last script, once every view is loaded
