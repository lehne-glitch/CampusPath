/* =====================================================================
   HELPER — a chat-style box for things the DARS can't say
   Built in, no AI: it recognizes set situations, asks before it changes
   anything, and says so when it doesn't understand. Nothing typed in the
   chat is sent anywhere or saved ("Request a feature" is a separate box that
   says it sends). A requirement the student says they've met is
   taken out of the plan but listed as PENDING until a new DARS shows it,
   with PSU's official steps. Every change can be undone.
   ===================================================================== */
'use strict';
const HL = {
  lang: ['Second Language Requirements', 'https://www.pdx.edu/world-languages/second-language-requirements'],
  langAdmit: ['Second Language Admission Requirement', 'https://www.pdx.edu/admissions/second-language-admission-requirement'],
  langForm: ['Document Review Request form', 'https://docs.google.com/forms/d/e/1FAIpQLSfxk6RqFLiFMd3RNXNllXoWUZXGTxyNh84DX7fwMX22pxEeSA/viewform'],
  records: ['Official Records Policy', 'https://www.pdx.edu/admissions/official-records-policy'],
  transfer: ['How Credits Transfer', 'https://www.pdx.edu/admissions/how-credits-transfer'],
  arc: ['Academic Requirements Committee petitions', 'https://www.pdx.edu/registration/academic-requirements-committee-petitions'],
  advising: ['Find your advisor', 'https://www.pdx.edu/advising/pathways'],
};
const hl = k => `<a href="${HL[k][1]}" target="_blank" rel="noopener">${HL[k][0]} ↗</a>`;
const H = { open: false, log: [], ask: null };
/* The Advisor page's “Did your advisor agree?” opens the student's own email app with a subject and a short
   starter; nothing is sent or stored by CampusPath, and the DARS is never put in the email. */
// The address lives here, not in pipeline/config.js: a deliberate exception, because browser code can't load config.js.
const FEEDBACK = { to: 'campuspath@gmail.com' };
const mailHref = (to, subject, body) => `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
// the answer and an empty comment line, nothing else: no DARS, no plan
const agreeHref = answer => mailHref(FEEDBACK.to, `Did my advisor agree? ${answer}`, `Answer: ${answer}\nComment: `);
const helperReset = () => { H.log = []; H.ask = null; };

/* ---------- "Request a feature": sent to the owner's private sheet (tools/feature-requests/) ---------- */
// The public Apps Script address. The same deliberate exception as FEEDBACK.to: browser code can't load config.js.
// While it's empty, the button isn't drawn.
const REQUESTS = { url: 'https://script.google.com/macros/s/AKfycbxgsZvVEsGandc_1GS1p2LYQWOPD4v5XFU6U7DJPhVwbcHXzH5T_c3PLeG7QBhLcFE/exec' };
const pageName = () => S.week ? 'Next term' : S.step === 4 && S.advising ? 'Advisor' : ({ 1: 'Import DARS', 2: 'Settings', 3: 'Next term', 4: 'Graduation Map' })[S.step] || 'Home';
async function sendRequest(body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
  try {
    // text/plain: Apps Script can't answer the preflight that a JSON content type would trigger
    const r = await fetch(REQUESTS.url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: stop.signal });
    return (await r.json()).ok === true;
  } catch (e) { return false; } finally { clearTimeout(timer); }
}
function requestModal() {
  openModal(`<div class="mhead"><h2>Request a feature</h2><button class="x" data-close aria-label="Close">✕</button></div>
   <form class="phform" id="rqForm">
    <label for="rqText"><b>What would you like CampusPath to do?</b><textarea class="ntext" id="rqText" maxlength="1000" rows="5" aria-describedby="rqHint"></textarea></label>
    <p class="small" style="margin:0" id="rqHint">Sent to the CampusPath team with the name of the page you’re on. Please leave out your name, student ID and DARS.</p>
    <div class="sr" aria-hidden="true"><input id="rqSite" name="website" tabindex="-1" autocomplete="off"></div>
    <p style="margin:0" id="rqMsg" role="status"></p>
    <div class="acts"><button class="btn primary" type="submit" id="rqSend">Send</button></div>
   </form>`);
  const form = $('#rqForm'), text = $('#rqText'), site = $('#rqSite'), msg = $('#rqMsg'), send = $('#rqSend'), page = pageName();
  text.focus();   // ready to type; openModal lands on the close button
  const tell = (t, bad) => { if (!form.isConnected) return toast(t); msg.className = bad ? 'serr' : ''; msg.textContent = t; };   // closed while sending: a toast says how it went
  form.onsubmit = async e => {
    e.preventDefault();
    if (send.disabled) return;
    const v = text.value.trim(); if (!v) { tell('Type the feature you’d like first.', true); text.focus(); return; }
    send.disabled = text.readOnly = true; tell('Sending…');
    const ok = await sendRequest({ text: v, page, website: site.value });
    send.disabled = text.readOnly = false;
    if (ok) text.value = '';
    tell(ok ? 'Sent. Thank you for the idea.' : 'Your request was not sent. Please try again.', !ok);
    send.focus();   // disabling it dropped the keyboard focus
  };
}

/* ---------- what's left that a student could say they've met ---------- */
function helperReqs() {
  const R = requirements(), P = S.profile, C = campus(), out = [], seen = new Set();
  const add = (key, label) => { if (!seen.has(key)) { seen.add(key); out.push({ key, label }); } };
  R.groups.forEach(g => add('req:' + shortTitle(g.sub), g.label));
  R.allElectives.forEach(e => { if (e.name !== 'Second language') add('req:' + e.name, e.name); });
  const honors = P.sections.some(s => /UNIVERSITY HONORS/i.test(s.name)), unmet = s => s.status ? !/complete/i.test(s.status) : !!(s.needsSG || s.needsCr || s.needsCourses);
  (honors ? C.honorsStages : C.unst || []).forEach(st => { if (P.sections.some(s => st.re.test(s.name.toUpperCase()) && unmet(s))) add('unst:' + st.key, st.key === 'fyi' ? (honors ? 'Honors first-year sequence' : 'Freshman Inquiry') : st.name(1)); });
  return out.filter(r => !claimed(r.key) && !/SOPHOMORE INQUIRY|CLUSTER|FRESHMAN|FIRST YEAR/i.test(r.key.startsWith('req:') ? r.label : ''));
}
const REQ_WORDS = [[/writing|\bwr\b|composition/i, /writing|\bWR\b/i], [/race|ethnic|resr/i, /Race|Ethnic/i], [/lab/i, /Lab science/i], [/science/i, /science/i], [/math|stat/i, /Math|STAT/i], [/fine|performing|\bart\b/i, /Fine/i], [/arts? (and|&) letters|humanities/i, /Arts & Letters/i], [/social science/i, /Social Science/i],
  [/freshman inquiry|frinq|first[- ]year inquiry/i, /Freshman Inquiry|first-year sequence/i], [/sophomore inquiry|sinq/i, /Sophomore Inquiry/i], [/cluster/i, /Cluster/i], [/capstone/i, /Capstone/i], [/honors/i, /Honors/i]];

/* ---------- understanding what was typed (fixed patterns only) ---------- */
const DONE = /\b(already|completed?|finished|fulfilled|satisf\w+|met|passed|took|taken|transferred|have credit|got credit|earned|did|done|tested out|waived|exempt|don'?t need|do not need)\b/i;
function helperTerm(t) { const m = /\b(fall|winter|spring|summer)\b\s*(?:of\s*)?(?:term\s*)?(20\d\d)?/i.exec(t); if (!m) return null; return { season: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), year: m[2] ? +m[2] : null }; }
function helperCodes(t) {
  const out = []; let subj = null, bad = [];
  for (const m of t.toUpperCase().matchAll(/\b(?:([A-Z]{1,5})[\s-]?)?(\d{3}[A-Z]{0,2})\b/g)) {          // "WR 121 and 122"
    if (m[1] && !/^(AND|OR|THE|TO|IN|AT|FOR|PLUS|TOOK|TAKE)$/.test(m[1])) subj = m[1]; if (!subj) continue;
    const code = `${subj} ${m[2]}`, c = [code, code + 'Z', code.replace(/Z$/, '')].find(x => course(x));
    if (c) out.push(c); else if (Object.keys(campus().catalog().courses).some(k => k.startsWith(subj + ' '))) bad.push(code);
  }
  return { codes: [...new Set(out)], bad: [...new Set(bad)] };
}
const helperWhen = (w, fn) => {                                              // a season without a year → ask which one
  const terms = []; let t = { ...S.profile.nextTerm }; for (let i = 0; i < 24; i++) { if (t.season === w.season) terms.push(t); t = nextAny(t); }
  if (w.year) { const hit = terms.find(x => x.year === w.year); return hit ? fn(hit) : say(`I can only change ${w.season} terms from ${termName(S.profile.nextTerm)} on.`); }
  if (terms.length === 1) return fn(terms[0]);
  return say(`Which ${w.season}?`, terms.slice(0, 4).map(x => [termName(x), () => fn(x)]));
};

function helperAnswer(text) {
  const t = ' ' + text.trim() + ' ', P = S.profile;
  if (!P) return say('Upload your DARS first. Then I can adjust the plan it makes.');
  const { codes, bad } = helperCodes(t), when = helperTerm(t), n = (/\b(\d{1,2})\s*(?:-| )?\s*(?:credits?|cr\b)/i.exec(t) || [])[1];
  const langWord = /\b(language|spanish|french|german|japanese|chinese|mandarin|russian|arabic|korean|italian|vietnamese|asl|sign language|biliteracy|bilingual|native speaker|native language)\b/i.test(t);

  if (/\b(undo|never ?mind|take that back|reverse that)\b/i.test(t)) return helperUndoMenu();
  if (/\bminor/i.test(t) && !/double major|second major/i.test(t)) return helperMinor(t);
  if (/\b(minor|double major|second major|change (my )?major|switch(ing)? (my )?major|different major|new major)\b/i.test(t)) return say(`<p>Your DARS only lists the requirements for the program it was run for, so I can’t know another program’s requirements without guessing.</p><p>In DARS, run a <b>What-If audit</b> for the major or minor you’re thinking about, then upload that report here. Your advisor can also help: ${hl('advising')}</p>`);
  if (/\b(b\.?a\.?|bachelor of arts|b\.?s\.?|bachelor of science)\b/i.test(t) && /\b(switch|change|instead|actually|i'?m|am|doing|getting|degree)\b/i.test(t) && !codes.length) {
    const d = /b\.?\s?s\.?\b|bachelor of science/i.test(t) ? 'B.S.' : 'B.A.';
    return say(P.degree === d ? `Your plan is already for a ${d}.` : `Switch your plan to a ${d}? ${d === 'B.A.' ? 'A B.A. needs a second language through 203.' : 'A B.S. has no second-language degree requirement and adds math/stat and lab science.'}`, P.degree === d ? [] : [[`Yes, plan a ${d}`, () => helperDo(`Degree set to ${d}`, () => { const old = P.degree; setDegree(d); return () => setDegree(old); })], ['No', () => say('Okay, nothing changed.')]]);
  }
  if (langWord && (DONE.test(t) || /\b(native|bilingual|biliteracy|fluent|placement|test|exam|high school|speak)\b/i.test(t)) && !codes.length) return helperLanguage();
  if (/\b(fail(ed|ing)?|withdr\w+|dropp?(ed|ing)?|retak\w+|won'?t pass|not going to pass|incomplete)\b/i.test(t)) return helperNotPassing(codes, bad);
  // "I'm doing an internship in Summer 2027", "studying abroad Fall 2027": offer a placeholder on the map (choices.js)
  const ph = /\b(intern(ship)?s?|co-?ops?|research(ing)?|stud(y|ying) abroad|abroad|exchange (program|term)|working|full[- ]time job|part[- ]time job)\b/i.exec(t);
  if (ph && when && !codes.length && !DONE.test(t)) { const w = ph[0].toLowerCase(), type = /intern/.test(w) ? 'internship' : /co-?op/.test(w) ? 'coop' : /research/.test(w) ? 'research' : /abroad|exchange/.test(w) ? 'abroad' : 'work'; return helperWhen(when, x => helperHolder(type, x, n ? +n : 0)); }
  if (/\b(graduat\w+|finish|done)\b/i.test(t) && when && !codes.length && !/\bcredits?\b/i.test(t)) return helperWhen(when, x => helperDo(`Aim to graduate in ${termName(x)}`, () => { const old = M.target; M.target = tKey(x); return () => { M.target = old; }; }));
  if (/\b(time off|term off|(?:take|taking|need|have) .{0,25}\boff\b|skip(ping)?|not (taking|going|attending|enroll)|break|leave of absence|study(ing)? abroad|gap (term|year))\b/i.test(t) && when) return helperWhen(when, x => say(`Plan no PSU classes in ${termName(x)}? Required classes move to other terms.${/abroad/i.test(t) ? ' If credits from studying abroad will count, your advisor can tell you which requirements they cover.' : ''}`, [[`Yes, ${termName(x)} off`, () => helperDo(`No classes in ${termName(x)}`, () => helperTermCr(x, 0))], ['No', () => say('Okay, nothing changed.')]]));
  if (n && !codes.length && !/transfer|\bap\b|\bib\b|clep|military|other (college|school)/i.test(t)) {
    if (+n > PSU_LIMITS.overloadAdviser) return say(`PSU terms above ${PSU_LIMITS.overloadAdviser} credits aren’t something I can plan. Talk with your advisor about heavier loads.`);
    if (+n > PSU_LIMITS.maxNoApproval && !M.overload) return say(`Above ${PSU_LIMITS.maxNoApproval} credits a term, PSU needs overload approval. Choose “Overload” for credits a term in Settings, under Your plan settings, first.`);
    if (when) return helperWhen(when, x => helperDo(`${n} credits in ${termName(x)}`, () => helperTermCr(x, +n)));
    if (/\b(per|each|every|a) (term|quarter)\b|\bterms?\b|\bfull[- ]time\b|\bonly\b|\bwant\b|\btake\b/i.test(t)) return say(`Plan ${n} credits for every term, or just one?`, [[`Every term`, () => helperDo(`${n} credits per term`, () => { const a = M.perTerm, b = S.target; M.perTerm = +n; setTarget(+n); S.fourOk = false; return () => { M.perTerm = a; setTarget(b); }; })], [`Just ${termName(P.nextTerm)}`, () => helperDo(`${n} credits in ${termName(P.nextTerm)}`, () => helperTermCr(P.nextTerm, +n))]]);
  }
  if (/\bsummer\b/i.test(t) && /\b(include|take|taking|want|willing|okay|ok|open|can|classes)\b/i.test(t) && !codes.length) { const no = /\b(no|not|don'?t|without|avoid|can'?t)\b/i.test(t); return helperDo(no ? 'Summer terms left out' : 'Summer terms included', () => { const old = M.summer; M.summer = !no; return () => { M.summer = old; }; }); }
  if (/\b(online|hybrid|in[- ]person|remote)\b/i.test(t) && !codes.length) {
    const only = [/in[- ]person/i.test(t) && 'P', /hybrid/i.test(t) && 'H', /online|remote/i.test(t) && 'O'].filter(Boolean), neg = /\b(no|not|don'?t|avoid|hate|can'?t)\b/i.test(t);
    const modes = neg ? ['P', 'H', 'O'].filter(m => !only.includes(m)) : only; if (!modes.length) return say('Which formats work for you? You can also set your class format on Next term.');
    const names = MODE_PICK.filter(([m]) => modes.includes(m)).map(([, l]) => l.toLowerCase()).join(' and ');
    return say(`Show only ${names} classes for ${termName(P.nextTerm)}?`, [['Yes', () => helperDo(`Formats: ${names}`, () => { const old = S.modes; S.modes = ['P', 'H', 'O'].filter(m => modes.includes(m)).join(''); return () => { S.modes = old; }; })], ['No', () => say('Okay, nothing changed.')]]);
  }
  const credits = n && /transfer|\bap\b|\bib\b|clep|military|other (college|school)/i.test(t) && !codes.length;
  if (credits) return say(`Are those ${n} credits missing from your DARS, with no specific class to name? I can count them toward your total as pending. They won’t change your class standing or fill a specific requirement.`, [[`Yes, ${n} credits`, () => helperClaim({ type: 'credits', cr: +n, label: `${n} transfer or test credits`, steps: ['Send official transcripts or score reports to PSU Admissions.', hl('records'), hl('transfer'), 'After PSU posts them, run a new DARS and import it.'] })], ['No', () => say('Okay, nothing changed. If you know the classes, name them, like “I took BA 211 at PCC.”')]]);
  if (/\b(can'?t|cannot|won'?t|don'?t want)\b/i.test(t) && codes.length) return say(`If ${codes.join(' and ')} ${codes.length > 1 ? 'are' : 'is'} required, I can’t drop the requirement. You can drag ${codes.length > 1 ? 'them' : 'it'} to another term on the Graduation map, or ask your advisor about a substitution. ${hl('advising')}`);
  if (codes.length && when && !DONE.test(t.replace(/\b(take|taking)\b/gi, ''))) return helperWhen(when, x => helperPlace(codes, x));
  if (codes.length && DONE.test(t)) return helperCourses(codes, bad);
  if (codes.length) return say(`What should I know about ${codes.join(' and ')}?`, [['I already completed it somewhere else', () => helperCourses(codes, bad)], ['I’m not passing or dropping it', () => helperNotPassing(codes, [])], ['I want to take it', () => say(`Which term? For example, “take ${codes[0]} in ${termName(P.nextTerm)}.” You can also add it with “+ add a class” on your Graduation Map.`)]]);
  if (bad.length) return say(`${bad.join(', ')} ${bad.length > 1 ? 'aren’t' : 'isn’t'} in PSU’s Bulletin or the Class Schedule, so I can’t match ${bad.length > 1 ? 'them' : 'it'} to a requirement. If it’s from another school, use the PSU course it transfers as. ${hl('transfer')}`);
  const word = REQ_WORDS.filter(([a]) => a.test(t));
  if (word.length && (DONE.test(t) || /requirement/i.test(t))) { const list = helperReqs().filter(r => word.some(([, b]) => b.test(r.label))); if (list.length) return helperMet(list); return say(`I don’t see an unfinished requirement like that in your DARS, so there’s nothing to take out.`); }
  if (DONE.test(t) && /requirement|class|course|credit/i.test(t)) return helperMet(helperReqs());
  return say(`<p>I didn’t understand that, and I don’t want to guess. I’m a set list of rules, not an AI. Here’s what I can help with:</p>${HELP_LIST}`, helperStarts());
}
const HELP_LIST = `<ul><li>A language or other requirement you’ve already met</li><li>Classes or credits that aren’t on your DARS yet</li><li>A class you’re failing or dropping</li><li>Taking a term off, or changing credits for a term</li><li>An internship, co-op, research or study abroad term, like “internship in Summer 2027”</li><li>Adding a class to a term</li><li>Summer terms, class formats, or a graduation date</li></ul>`;
const helperStarts = () => [['I already met my language requirement', () => helperLanguage()], ['I finished another requirement', () => helperMet(helperReqs())], ['I have credits not on my DARS', () => say('Name the classes, like “I took BA 211 at PCC,” or the amount, like “12 transfer credits.”')], ['I’m not passing a class', () => helperNotPassing([], [])]];

/* ---------- second language: PSU's published rules ---------- */
function helperLanguage() {
  const P = S.profile, re = /SECOND LANGUAGE|LANGUAGE COMPETENCY|FOREIGN LANGUAGE/;
  const open = P.sections.flatMap(s => s.subs.filter(b => !b.done && re.test(b.title.toUpperCase())).concat(re.test(s.name.toUpperCase()) && s.needsSG ? [s] : []));
  if (langClaim()) return say('Your language requirement is already marked as pending.', [['Undo it', () => helperUndo(P.claims.indexOf(langClaim()))]]);
  if (!open.length) return say('Your DARS doesn’t list an unfinished language requirement, so there’s nothing to change.');
  const ba = open.some(b => !b.langDeficiency), adm = open.some(b => b.langDeficiency);
  const done = (how, opt = {}) => {
    // opt.ba: can satisfy the B.A. requirement · opt.adm: can satisfy the admission requirement (PSU's Second Language Requirements page)
    if (ba && !opt.ba && !(adm && opt.adm)) return say(`<p>PSU says ${how.toLowerCase()} can’t be used for the <b>B.A. second-language requirement</b>, so I’ve kept those classes in your plan.</p><p>What can count: college credit for 203 or higher, the Oregon Seal of Biliteracy, or an approved proficiency exam.</p><p>${hl('lang')}</p>`, [['I have one of those', () => helperLanguage()], ['Okay', () => say('Nothing changed.')]]);
    const scope = ba && opt.ba ? 'ba' : 'admission', part = ba && adm && !opt.ba;
    helperClaim({ type: 'lang', scope, extraAL: scope === 'ba' && P.degree === 'B.A.' && !!opt.noCredit, label: `${scope === 'ba' ? 'Second language requirement' : 'Second-language admission requirement'} (${how})`,
      steps: [...(opt.steps || []), scope === 'ba' && opt.noCredit && P.degree === 'B.A.' ? 'PSU says B.A. students who show proficiency without credit need 3 more Arts & Letters credits, so the map adds them.' : '', hl('lang'), 'After PSU confirms it, run a new DARS and import it.'].filter(Boolean) });
    if (part) say('Your B.A. requirement (through 203) is still in your plan, because PSU doesn’t accept that for the B.A. requirement.');
  };
  const review = `Submit your documents with the ${hl('langForm')}.`, exam = 'Ask your advisor for the Advisor Language Proficiency Exam Referral. The department (world@pdx.edu) then emails you the next steps.';
  say(`<p>Your DARS shows ${ba ? 'the <b>B.A. second-language requirement</b>' : ''}${ba && adm ? ' and ' : ''}${adm ? 'the <b>second-language admission requirement</b>' : ''} as unfinished. How did you meet it?</p>`, [
    ['College classes elsewhere (203 or higher)', () => done('College credit', { ba: true, adm: true, steps: ['Send your official transcript to PSU Admissions.', hl('records'), review] })],
    ['College classes elsewhere (102 to 202)', () => done('College credit below 203', { adm: true, steps: ['Send your official transcript to PSU Admissions.', hl('records'), review] })],
    ['High school classes', () => done('High school credit', { adm: true, steps: ['Have your high school send official transcripts. PSU asks for two years of the same language, or the third year, with a C- or better.', hl('langAdmit')] })],
    ['Oregon Seal of Biliteracy', () => done('Oregon Seal of Biliteracy', { ba: true, adm: true, noCredit: true, steps: [review] })],
    ['AP, IB, CLEP, ACTFL, STAMP or another official exam', () => say(`<p>Did you already pass it with a score PSU accepts for ${ba ? 'the B.A. requirement' : 'the admission requirement'}? Scores differ by exam and language: ${hl('lang')}</p>`, [['Yes, and PSU gave me credit for it', () => done('Official exam with credit', { ba: true, adm: true, steps: ['Send the official score report to PSU.', hl('records'), review] })], ['Yes, but with no credit (or not sure)', () => done('Official exam score', { ba: true, adm: true, noCredit: true, steps: ['Send the official score report to PSU.', review] })], ['Not yet, or not sure', () => say(`<p>I’ve kept the language classes in your plan until you have a score PSU accepts.</p><p>${exam}</p><p>${hl('lang')}</p>`)]])],
    ['I took (or will take) a placement test', () => say(`<p>PSU says <b>informal placement tests can’t be used to fulfill the language requirement</b>. They only show which class to start in, so I’ve kept the classes in your plan.</p><p>If you already know the language, ask about an official proficiency exam instead, such as the department’s <b>Waiver Exam</b>, ALTA Writing, BYU FLATS or proctored WebCAPE. ${exam}</p><p>${hl('lang')}</p>`)],
    ['I went to school in another language', () => say(`Through which level? PSU asks for schooling through ${ba ? '<b>high school</b> for the B.A. requirement and ' : ''}at least <b>7th grade</b> for the admission requirement, with proof.`, [['Through high school', () => done('Schooling in another language', { ba: true, adm: true, noCredit: true, steps: ['Gather your diploma or transcript, with a notarized translation. Without proof, PSU asks you to take an approved exam.', review] })], ['Through 7th grade or more', () => done('Schooling in another language through 7th grade', { adm: true, steps: ['Gather your transcript, with a notarized translation.', review] })]])],
  ]);
}
function helperMet(list) {
  if (!list.length) return say('I don’t see any other unfinished requirement in your DARS.');
  say('Which requirement have you already met?', [...list.slice(0, 12).map(r => [r.label, () => say(`How did you meet <b>${esc(r.label)}</b>?`, [
    ['Classes at another college', () => helperClaim({ type: 'met', key: r.key, label: `${r.label} (another college)`, steps: ['Send your official transcript to PSU Admissions.', hl('records'), hl('transfer'), 'After PSU posts the credit, run a new DARS. If it still doesn’t count there, ask your advisor whether a petition makes sense.', hl('arc')] })],
    ['AP, IB, CLEP or another test', () => helperClaim({ type: 'met', key: r.key, label: `${r.label} (test credit)`, steps: ['Send official scores to PSU Admissions.', hl('records'), 'After PSU posts the credit, run a new DARS.'] })],
    ['An advisor waived or substituted it', () => helperClaim({ type: 'met', key: r.key, label: `${r.label} (waived or substituted)`, steps: ['Ask your advisor to confirm it’s recorded on your DARS. Major waivers come from your department; general requirements go through a petition.', hl('arc'), 'Run a new DARS once it shows.'] })],
    ['Something else, or I’m not sure', () => say(`I’ve left it in your plan so nothing is missed. Your advisor can tell you whether it counts: ${hl('advising')}`)]])]), ['None of these', () => say('Okay, nothing changed.')]]);
}
function helperMinor(t) {
  const words = dmNorm(t).split(' '), hit = minorList().map(m => ({ m, w: m.id.split(' ').filter(x => x !== 'and' && x.length > 2) })).filter(x => x.w.length && x.w.every(y => words.includes(y))).sort((a, b) => b.w.length - a.w.length)[0];
  const dars = ['Add my minor’s DARS', () => { H.open = false; drawHelper(); minorDarsModal(); }], all = ['Explore PSU minors', () => { H.open = false; drawHelper(); compareMinors(hit ? hit.m.name : ''); }];
  if (!hit) return say('<p>PSU runs a minor’s DARS separately from your major’s. If you’ve run it, add it here and I’ll plan its classes. You can also explore PSU’s minors first.</p>', [dars, all]);
  const m = hit.m, el = minorEligible(m);
  if (!el.ok) return say(`<p>The <b>${esc(m.name)}</b> minor doesn’t look open to you. ${esc(el.why)} <a href="${esc(m.url)}" target="_blank" rel="noopener">PSU’s page ↗</a></p><p>If you think that’s wrong, ask your advisor: ${hl('advising')}</p>`, [all]);
  return say(`<p>The <b>${esc(m.name)}</b> minor is ${m.total} credits in PSU’s 2026–27 Bulletin. <a href="${esc(m.url)}" target="_blank" rel="noopener">PSU’s page ↗</a></p><p>Its own DARS is the most accurate. Run an audit for the minor and add it, or preview it from the Bulletin first.</p>`, [dars, ...(m.rules.link ? [] : [['Preview it in my plan', () => { previewMinor(m.id); say(`Previewing the ${esc(m.name)} minor. It’s from the Bulletin, so add its DARS when you can.`, [['Undo', () => { removeMinor(m.id); say('Removed.'); }]]); }]]), all]);
}
function helperCourses(codes, bad) {
  const P = S.profile, hv = have(), fresh = codes.filter(c => !hv.cover.has(c)), old = codes.filter(c => hv.cover.has(c));
  if (!fresh.length) return say(`${old.join(' and ')} ${old.length > 1 ? 'are' : 'is'} already on your DARS, so it’s counted.`);
  say(`${old.length ? `${old.join(', ')} is already on your DARS. ` : ''}${bad.length ? `I can’t match ${bad.join(', ')} to a PSU course. ` : ''}Count <b>${fresh.join(', ')}</b> as finished? Only say yes if you have the credit (or a passing test score) and PSU accepts it as that course. I’ll mark it pending until your DARS shows it.`, [
    ['Yes, from another college', () => fresh.forEach(c => helperClaim({ type: 'course', code: c, courseCr: course(c).cr, cr: course(c).cr, label: `${c} (another college)`, steps: ['Send your official transcript to PSU Admissions, and check that it transfers as this course.', hl('records'), hl('transfer'), 'Then run a new DARS.'] }))],
    ['Yes, from a test (AP, IB, CLEP)', () => fresh.forEach(c => helperClaim({ type: 'course', code: c, courseCr: course(c).cr, cr: course(c).cr, label: `${c} (test credit)`, steps: ['Send official scores to PSU Admissions.', hl('records'), 'Then run a new DARS.'] }))],
    ['Not sure it counts', () => say(`I’ve left ${fresh.join(' and ')} in your plan. PSU’s transfer evaluation or your advisor can confirm: ${hl('transfer')}`)]]);
}
function helperNotPassing(codes, bad) {
  const P = S.profile, cur = P.allIp.filter(r => r.code && !P.out.has(r.code));
  const hit = cur.filter(r => codes.some(c => r.code === c || r.code.replace(/[A-Y]$/, '') === c));
  if (codes.length && !hit.length) return say(`${codes.join(' and ')} ${codes.length > 1 ? 'aren’t' : 'isn’t'} among your in-progress or registered classes, so there’s nothing to take out.`);
  const list = hit.length ? hit : cur; if (!list.length) return say('Your DARS doesn’t show any in-progress or registered classes.');
  const one = r => helperDo(`Plan as if ${r.code} isn’t completed`, () => { setOut(r.code, true); return () => setOut(r.code, false); }, `Its requirement is back in your plan, and classes that need it wait. Drop and withdrawal deadlines are on the <a href="${campus().calendarUrl}" target="_blank" rel="noopener">Academic Calendar ↗</a>. Talk with your advisor before dropping, because it can affect financial aid.`);
  if (hit.length === 1) return say(`Plan as if you won’t complete <b>${esc(hit[0].code)}</b> (${termName(hit[0].term)})?`, [['Yes', () => one(hit[0])], ['No', () => say('Okay, nothing changed.')]]);
  say('Which class?', [...list.map(r => [`${r.code} · ${termName(r.term)}`, () => one(r)]), ['None of these', () => say('Okay, nothing changed.')]]);
}
function helperPlace(codes, t) {
  const P = S.profile, key = tKey(t);
  for (const code of codes) {
    if (have().cover.has(code)) { say(`${code} is already on your DARS.`); continue; }
    const m = buildMap(), it = m.items.find(i => i.code === code && !i.reg), k = m.terms.findIndex(x => tKey(x) === key);
    if (k < 0) { say(`${key} isn’t in your map. ${t.season === 'Summer' ? 'Turn on summer terms first.' : ''}`); continue; }
    if (it) {
      const e = dropEffect(it.id, k);
      if (e.st === 'here') { say(`${code} is already planned for ${key}.`); continue; }
      if (e.st === 'no') { say(`I can’t put ${code} there. ${esc(e.why)}.`); continue; }
      const go = () => helperDo(`${code} in ${key}`, () => { const old = M.moves[it.id]; M.moves[it.id] = key; if (e.st === 'credits') M.termCr[key] = e.credits; return () => { if (old) M.moves[it.id] = old; else delete M.moves[it.id]; if (e.st === 'credits') delete M.termCr[key]; }; });
      if (e.st === 'ok') go(); else say(e.st === 'credits' ? `${key} would have ${e.credits} credits instead of ${e.cap}. Move it anyway?` : `That would move your graduation to ${tKey(e.grad)}. Move it anyway?`, [['Yes', go], ['No', () => say('Okay, nothing changed.')]]);
    } else {
      const ok = offeredIn(code, t);
      const go = () => helperDo(`${code} added to ${key}`, () => { M.added = M.added.filter(a => a.code !== code); M.added.push({ code, term: key }); return () => { M.added = M.added.filter(a => a.code !== code); }; });
      if (ok) go(); else say(`PSU’s data doesn’t show ${code} in ${key}. Add it anyway?`, [['Add it', go], ['No', () => say('Okay, nothing changed.')]]);
    }
  }
}
// a placeholder (internship, study abroad…) on the graduation map, after the student says yes; Undo takes it out again
function helperHolder(type, x, cr) {
  const T = holderType(type), key = tKey(x), m = buildMap(), k = m.terms.findIndex(t => tKey(t) === key), last = Math.max(0, m.gradIdx);
  if (k > last || (k < 0 && tkey(x) > tkey(m.terms[last]))) return say(`${key} is after your projected graduation (${tKey(m.terms[last])}), so I can’t add a placeholder there. If you’ll still be at PSU then, change “I need to graduate by” in Settings first.`);
  const add = () => helperDo(`${T.label} placeholder in ${termName(x)}${cr ? ` (${cr} credits)` : ''}`, () => { const h = { id: 'ph:' + Date.now().toString(36), type, name: T.label, cr, term: key, note: '', req: '' }; M.holders.push(h); return () => { M.holders = M.holders.filter(y => y !== h); }; },
    `It holds ${termName(x)} on your Graduation map${cr ? ` and counts ${cr} credits there` : ' with 0 credits'}. Click it on the map to rename it, change its credits, or mark a requirement it might fill (that stays pending until your advisor and DARS confirm it).`);
  const off = ['Take the term off at PSU instead', () => helperDo(`No classes in ${termName(x)}`, () => helperTermCr(x, 0))];
  say(`Add ${/^[AEIOU]/.test(T.label) ? 'an' : 'a'} <b>${T.label}</b> placeholder to your graduation map in ${termName(x)}${cr ? `, worth ${cr} credits` : ''}? It counts toward that term’s credits, and other classes move around it.${type === 'abroad' ? ' If credits from abroad will count toward a requirement, your advisor can tell you which.' : ''}`,
    [['Yes, add it', add], ...(type === 'abroad' || type === 'work' ? [off] : []), ['No', () => say('Okay, nothing changed.')]]);
}
function helperTermCr(t, n) { const k = tKey(t), old = M.termCr[k], oldT = S.target, next = termName(t) === termName(S.profile.nextTerm); M.termCr[k] = n; if (next && n > 0) S.target = n; S.fourOk = false; return () => { if (old == null) delete M.termCr[k]; else M.termCr[k] = old; S.target = oldT; }; }

/* ---------- making, listing and undoing changes ---------- */
function helperClaim(c) { const P = S.profile; P.claims.push(c); helperRefresh(); say(`<p>Done. <b>${esc(c.label)}</b> is out of your plan and marked <b>pending</b>, because your DARS doesn’t show it yet.</p><ul>${c.steps.map(s => `<li>${s}</li>`).join('')}</ul>`, [['Undo', () => helperUndo(P.claims.indexOf(c))]]); }
function helperUndo(i) { const P = S.profile; if (i < 0 || !P.claims[i]) return; const c = P.claims.splice(i, 1)[0]; helperRefresh(); say(`${esc(c.label)} is back in your plan.`); }
function helperDo(label, fn, extra) { const undo = fn(); helperRefresh(); say(`Done: <b>${esc(label)}</b>.${extra ? ' ' + extra : ''}`, [['Undo', () => { undo(); helperRefresh(); say(`Undone: ${esc(label)}.`); }]]); }
function helperUndoMenu() { const P = S.profile; if (!P.claims.length) return say('Use the Undo button under a change to reverse it. Nothing is marked pending right now.'); say('Undo which?', P.claims.map((c, i) => [c.label, () => helperUndo(i)])); }
function helperRefresh() { if (!S.profile) return; if ((S.profile.minors || []).length) rebuildMinors(S.profile); S.sel = 0; S.plans = []; if (S.step === 3) buildPlans(); if (S.step >= 2) render(); }
// "Pending" box on the Review, Plan and Map screens
function pendingNote() {
  const P = S.profile, hold = P && typeof holderPending === 'function' ? holderPending() : [];
  if (!P || (!(P.claims || []).length && !hold.length)) return '';
  const claims = (P.claims || []).length ? `<div class="small">You told CampusPath these are done, so they’re out of your plan. They don’t count at PSU until your DARS shows them.${pendingCr() ? ` ${pendingCr()} credits are counted toward your total, but not toward class standing.` : ''}</div><ul>${P.claims.map((c, i) => `<li><b>${esc(c.label)}</b> <button data-unclaim="${i}">Undo</button><br><span class="small">${c.steps.join(' ')}</span></li>`).join('')}</ul>` : '';
  // placeholders (choices.js) the student marked as filling a requirement: the requirement stays in the audit
  const holds = hold.length ? `<div class="small"${claims ? ' style="margin-top:8px"' : ''}>Placeholders on your graduation map that you marked as filling a requirement. <b>Pending: confirm with your advisor.</b> The requirement stays in your audit until a new DARS shows it’s met.</div><ul>${hold.map(({ h, e }) => `<li><b>${esc(holderType(h.type).icon)} ${esc(h.name)}</b> (${h.term}, ${h.cr} cr.) for <b>${esc(e.name)}</b> <button data-unhold="${esc(h.id)}">Don’t count it</button><br><span class="small">Ask your advisor or department whether it can count, and how to register it for credit (for example an internship or study-abroad course number). Then run a new DARS.</span></li>`).join('')}</ul>` : '';
  return `<div class="pend"><b>Pending: not confirmed by your DARS</b>${claims}${holds}</div>`;
}

/* ---------- the chat box ---------- */
function say(html, opts) { H.log.push({ html, opts: opts || [] }); drawHelper(); }
// the floating button folds to its icon while you scroll down through content, and opens again when you scroll up
let hLastY = 0;
addEventListener('scroll', () => { const y = scrollY, c = y > 240 && y > hLastY; hLastY = y; if (c === !!H.compact) return; H.compact = c;
  const b = typeof document.getElementById === 'function' && document.getElementById('hOpen'); if (b) b.classList.toggle('compact', c); }, { passive: true });
function drawHelper() {
  const root = $('#helperRoot'); if (!root) return;
  if (!S.profile || S.step < 2 || S.hub || X.on) { H.open = false; root.innerHTML = ''; return; }
  if (!H.open) { root.innerHTML = `<button class="hbtn${H.compact ? ' compact' : ''}" id="hOpen" aria-label="Something to add?">${ic('chat')}<span class="hbtxt" aria-hidden="true">Something to add?</span></button>`; const b = $('#hOpen'); if (b) b.onclick = () => { H.open = true; if (!H.log.length) H.log.push({ html: '<p>Tell me something your DARS doesn’t know, like “I already finished my language requirement” or “I’m taking Fall 2028 off.”</p><p>I’m a set list of rules, not an AI. What you type stays on this page and isn’t saved.</p>', opts: helperStarts() }); drawHelper(); const i = $('#hText'); if (i) i.focus(); }; return; }
  const last = H.log.length - 1;
  root.innerHTML = `<section class="hpanel" role="dialog" aria-label="CampusPath helper"><div class="hhead"><b class="h3">Something to add?</b><span class="hfb">${REQUESTS.url ? '<button class="tlink" id="hRequest">Request a feature</button>' : ''}<button class="x" id="hClose" aria-label="Close helper">✕</button></span></div>
   <div class="hlog" id="hLog" aria-live="polite">${H.log.map((m, i) => `<div class="hm ${m.me ? 'me' : ''}">${m.me ? esc(m.html) : m.html}</div>${i === last && m.opts && m.opts.length ? `<div class="hopts">${m.opts.map(([l], j) => `<button data-hopt="${j}">${esc(l)}</button>`).join('')}</div>` : ''}`).join('')}</div>
   <form class="hform" id="hForm"><input class="sinput" id="hText" autocomplete="off" maxlength="300" placeholder="Type here" aria-label="Message"><button class="btn primary" type="submit">Send</button></form></section>`;
  const log = $('#hLog'); if (log) log.scrollTop = log.scrollHeight;
  const rq = $('#hRequest'); if (rq) rq.onclick = requestModal;
  const c = $('#hClose'); if (c) c.onclick = () => { H.open = false; drawHelper(); };
  document.querySelectorAll('[data-hopt]').forEach(b => b.onclick = () => { const o = H.log[last].opts[+b.dataset.hopt]; H.log.push({ me: true, html: o[0] }); o[1](); drawHelper(); const i = $('#hText'); if (i) i.focus(); });
  const f = $('#hForm'); if (f) f.onsubmit = e => { e.preventDefault(); const v = $('#hText').value.trim(); if (!v) return; H.log.push({ me: true, html: v }); helperAnswer(v); const i = $('#hText'); if (i) i.focus(); };
}
