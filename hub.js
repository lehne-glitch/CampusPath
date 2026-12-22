/* =====================================================================
   HUB + ROUTES
   The first screen: a set of doors, one per tool, with nothing in between.
   Lanes and cards come from HUB_LANES below; to add a tool, add a card
   (status 'live' needs a route in ROUTES, 'coming-soon' leads nowhere).

   Every screen has a URL hash so links, bookmarks and the back button work:
     #home                 the homepage: Import DARS (also the bare URL). The old hub of doors (viewHub) isn’t routed for now
     #plan                 DARS flow, step 1 (paste / upload)
     #plan/review          step 2 · #plan/next-term step 3 · #plan/map step 4
     #plan/advising        the Advisor tab: the plan and next term’s classes, for an advisor (notes.js)
     #plan/current-term    Current term: class times for next term (schedule.js); #plan/schedule still opens it
     #explore-majors       Explore majors; #explore-majors/<map title> one map
     #gpa                  the GPA calculator (gpa.js): off for now (GPA_ON), so #gpa opens the homepage
   Hashes hold only the screen, never anything the student entered.
   ===================================================================== */
'use strict';
const GPA_ON = false;   // the GPA calculator is set aside for now (user, Dec 14); gpa.js stays, nothing links to it
const HUB_LANES = [
  { id: 'current', title: 'I’m a current student', cards: [
    { id: 'plan', title: 'Plan my next term or map my graduation', desc: 'Paste or upload your DARS to get next-term class options and a term-by-term path to graduation.', target: '#plan', status: 'live' },
    GPA_ON && { id: 'gpa', title: 'GPA calculator', desc: 'Your term and overall GPA, and the grades you’d need to reach a goal. Works with or without a DARS.', target: '#gpa', status: 'live' },
  ] },
  { id: 'choosing', title: 'I’m choosing what to study', cards: [
    { id: 'explore-majors', title: 'Explore majors', desc: 'PSU’s official four-year plans for each major. No DARS needed.', target: '#explore-majors', status: 'live' },
    { id: 'interests', title: 'Find majors that fit my interests', desc: 'Coming soon: a few questions that point you to PSU majors worth a look.', target: '#interests', status: 'coming-soon' },
    // the minors browser ranks minors against the student's DARS (minors.js compareMinors), so it can't open without one yet
    { id: 'minors', title: 'Browse minors and certificates', desc: 'Coming soon: browse PSU minors and certificates without a DARS.', target: '#minors', status: 'coming-soon' },
  ] },
  { id: 'college', title: 'I’m choosing a college', cards: [
    { id: 'transfer', title: 'Plan a transfer', desc: 'Coming soon: see how community college classes, like PCC’s, carry over to a PSU major.', target: '#transfer', status: 'coming-soon' },
    { id: 'find-college', title: 'Find a college', desc: 'Coming soon: help comparing colleges for what you want to study.', target: '#find-college', status: 'coming-soon' },
  ] },
];
HUB_LANES.forEach(l => { l.cards = l.cards.filter(Boolean); });   // drops cards that are switched off (GPA_ON)
const FLOW_HASH = ['#plan', '#plan/settings', '#plan/map', '#plan/map'];   // step 3 (the old term planner) now shows the map

/* ---------- the hub ---------- */
function hubCard(c) {
  if (c.status !== 'live') return `<div class="card hcard soon"><div class="chips">${chip('Coming soon', 'slate')}</div><h3 class="h3">${esc(c.title)}</h3><p class="small">${esc(c.desc)}</p></div>`;
  let { title, desc, target } = c;
  if (c.id === 'plan' && S.profile) {             // a plan is already loaded in this page: pick it back up where the student left it
    const where = ['Import DARS', 'Settings', 'Graduation map', 'Graduation map'][S.step - 1];
    title = S.profile.sample ? 'Continue the sample plan' : 'Continue my plan';
    desc = `Back to ${where.toLowerCase()}${S.profile.major ? ` for ${S.profile.major}` : ''}. You can paste a new DARS from there.`;
    target = FLOW_HASH[S.step - 1];
  }
  return `<a class="card hcard" href="${target}"><h3 class="h3">${esc(title)}</h3><p class="small">${esc(desc)}</p><span class="hgo" aria-hidden="true">Open →</span></a>`;
}
// one primary action; the other live tools are quiet text links (HUB_LANES still lists every tool, coming-soon ones stay off screen)
function viewHub() {
  const P = S.profile, live = HUB_LANES.flatMap(l => l.cards).filter(c => c.status === 'live' && c.id !== 'plan');
  return `<section class="home">
   <h1>Your path to graduation</h1>
   <p>Paste your DARS, answer a few questions, and get a term-by-term map.</p>
   ${P ? `<a class="btn primary" href="${FLOW_HASH[S.step - 1]}">Continue my plan</a>` : '<a class="btn primary" href="#plan">Import DARS</a>'}
   <p class="tlinks">${live.map(c => `<a class="tlink" href="${c.target}">${esc(c.title)}</a>`).join('')}</p>
  </section>`;
}
function bindHub() { /* cards are plain # links; the click listener at the bottom opens their tool */ }

/* ---------- URL hash ↔ screen ---------- */
function routeOf() {
  if (S.hub) return '#home';
  if (X.on) return '#explore-majors' + (X.title ? '/' + encodeURIComponent(X.title) : '');
  if (G.on) return '#gpa';
  return S.step === 4 && S.advising ? '#plan/advising' : S.step === 3 && S.week ? '#plan/current-term' : FLOW_HASH[S.step - 1];
}
let hashReplace = false;
// called at the end of every render: a new screen gets its own history entry, a re-render of the same screen doesn't
function syncHash() {
  const want = routeOf(), cur = location.hash || '#home'; if (cur === want) { hashReplace = false; return; }
  try { history[hashReplace ? 'replaceState' : 'pushState'](null, '', want); } catch (e) { location.hash = want; }
  hashReplace = false;
}
// show the screen a hash names. From a bookmark, typed URL or back/forward (fromHash) the URL already says where we are,
// so a corrected hash (e.g. #plan/map with no DARS) replaces it; from a click (openRoute) the new screen gets its own entry.
function fromHash() { showRoute(location.hash || '#home', true); }
function showRoute(h, replace) {
  if (h === routeOf() && $('#view') && $('#view').innerHTML) return;   // already showing it (on first load nothing is drawn yet)
  if ($('#scrim')) closeModal();
  const cut = h.indexOf('/'), base = cut < 0 ? h : h.slice(0, cut), rest = cut < 0 ? '' : h.slice(cut + 1);
  hashReplace = replace;
  if (base === '#plan') {
    const adv = rest === 'advising', week = rest === 'schedule' || rest === 'current-term';
    let step = { '': 1, settings: 2, review: 2, 'next-term': 4, schedule: 3, 'current-term': 3, map: 4, advising: 4 }[rest] || 1;
    if (!S.profile && step !== 2) step = 1;                            // Settings opens without a DARS (load a saved plan)
    if (S.profile && step === S.step && !inFlow()) { S.hub = false; X.on = false; G.on = false; S.advising = adv; S.week = week; render(); scrollTo(0, 0); return; }   // "Continue my plan": exactly as it was left
    go(step, adv, week); return;
  }
  if (base === '#gpa' && GPA_ON) { S.hub = false; X.on = false; G.on = true; render(); scrollTo(0, 0); return; }
  G.on = false;
  if (base === '#explore-majors') {
    let title = null; try { title = rest ? decodeURIComponent(rest) : null; } catch (e) { title = null; }
    if (!X.on) X.from = null;                                        // arriving from another page: start at the top
    S.hub = false; exploreShow(title && exploreMaps().some(m => m.title === title) ? title : null); return;
  }
  X.on = false; go(1);                                    // #home, an empty hash, or a "coming soon" / unknown hash: the Import DARS homepage
}
addEventListener('hashchange', fromHash);
addEventListener('popstate', fromHash);
// In-app links (#home, hub cards) are opened here rather than by the browser: the claude.ai artifact viewer doesn't let a
// page follow its own # links, so waiting for hashchange would leave the click doing nothing. Modified clicks
// (new tab, etc.) are left to the browser.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); showRoute(a.getAttribute('href') || '#home', false);
});

// first render: open whatever screen the URL names (the bare URL is the hub)
if (location.hash && location.hash !== '#home') fromHash(); else go(1);
