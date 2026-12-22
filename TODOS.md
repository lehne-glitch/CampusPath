# TODOS

## Build plan (from the CEO, Eng and Design reviews, 2026-12-22)

Goal: PSU students turn their DARS into a term-by-term plan that they and their advisor trust, and they graduate on time.

The full reasoning and the decision IDs (D…, E…, 1A…) are in the private review plan at `~/.gstack/projects/CampusPath/ceo-plans/2026-12-22-campuspath-product-plan.md`.

**Rules that hold for every task:**
- Never guess a value the DARS doesn't state.
- Nothing auto-saves.
- Tests use made-up audits only.
- PSU traffic goes only through `pipeline/`, at most 1 request every 3 s.
- Seats show only as coarse status, never numbers.
- Never remove features or design elements.
- Freshman Inquiry stays in year 1.

**Suggested order:**
1. T1, so the nightly data runs.
2. T3 and T4, which are small and touch the same file (`notes.js`).
3. T7 and T8 together, because seats need published data.
4. T5, after you approve the quiz questions.
5. T6 runs alongside, and launch waits on it.

Lanes that can run in parallel: A = T3 + T4, B = T5, C = T7 + T8. All three share `tools/tests/run.js`, so merge them one at a time.

### Your tasks (only you can do these)

- [ ] **T1 (P1, ~20 min): make the nightly run work while you're signed out** (D14)
  - In Task Scheduler, open "CampusPath nightly data". Choose "Run whether user is logged on or not", tick "Wake the computer to run this task", and untick "Start only if on AC power".
  - Set `CAMPUSPATH_CONTACT` as a user environment variable. Without it, `run.js` exits with code 2.
  - In OneDrive, set the CampusPath folder to "Always keep on this device".
  - Save a GitHub sign-in on the PC, which T8 needs to push.
  - Verify: a 2–4 am run shows up in `pipeline/state/runs.json` on a night you were signed out.
- [ ] **T6 (P1 for launch): accuracy checks with real students** (SX-1, SX-4, SX-5, D8, D10, D12)
  - Run your 3 students through CampusPath and have an advisor check each plan. Keep the results log outside the repo, and record consent, never DARS text.
  - Launch bar: at least 3 advisor-checked students and no "wrong" left. A "mostly" that names a wrong fact counts as wrong.
  - Check one student's minor DARS on their own device, or in a scratch folder outside the repo that you delete the same day.
  - Send the made-up sample-student PDF to 2–3 PSU advisors (at least 1). If no one replies in 2 weeks, the footer ships anyway. Suggestions to remove anything come back to you.
  - Each "wrong" becomes a made-up test fixture plus a fix.
- [ ] **Quiz testers (D8):** find 2–3 undecided or exploring students to try the quiz once T5 ships. Their verdict decides whether to keep it (see T5).
- [ ] **Registration dates:** fill in the `registrationOpens` dates in `pipeline/config.js`.

### Build tasks

- [ ] **T3 (P2, CC ~15 min): feedback address and the advisor-agreement ask** (SX-2, D4, D7, 1C)
  - In `helper.js`, set `FEEDBACK.to = 'campuspath@gmail.com'`. This is a deliberate exception to the "addresses live in config.js" rule, because browser code can't load `pipeline/config.js`.
  - Add a screen link on the Advisor page: "Did your advisor agree? Yes / Mostly / No". It's a mailto link, with the address also shown as plain text. The email body holds only the answer and an empty comment line, never DARS or plan text.
  - In `feedbackHref()` (`helper.js:27`), make emails from the Advisor page say "Advisor", not "Graduation Map".
  - The printout and the PDF end with: the sources list, then the small line "After your meeting, tell us if your advisor agreed: campuspath@gmail.com", then the bold final sentence (T4).
  - Replace the old tests at `tools/tests/run.js:587-589`, which check that feedback is off.
  - Verify: `node tools/tests/run.js` and verify-campuspath on `#plan/advising` and the print view.
- [ ] **T4 (P2, CC ~10 min): one shared footer sentence and a short PDF footer** (SX-4, D3, D6)
  - Add one constant in `notes.js`: "Made with CampusPath, a student-built planner. Your DARS and your advisor have the final word." Use it in the page (`:244`), the text copy (`:278`) and the PDF body (`:437`).
  - The PDF footer on every page (`:440`) reads "CampusPath · draft for advising, not an official plan · Your DARS and your advisor have the final word" plus "Page n of N".
  - Add a test that the footer fits the 504 pt line width.
  - Verify: `node tools/tests/run.js`, then open a downloaded PDF.
- [ ] **D-T1 (P2, CC ~10 min): draft the 4 quiz questions for your approval** (7B)
  - Write 4 short multiple-choice questions. Tie each answer to one or more of the 8 `EXPLORE_FIELDS` groups in `explore.js`.
  - Nothing ships until you approve the wording.
- [ ] **T5 (P2, CC ~1 h): interest quiz trial in Explore majors** (SX-6, D15, E8, 1B, 4A, 2B, 6A)
  - Entry: the "Not sure?" note at `explore.js:70`, not the unrouted home card. The questions open inline above the list, with no new screen and nothing in the URL.
  - Each question is a short bold line, and its answers are the existing pill buttons (`pill lg`, `aria-pressed`), one pick per question. No cards, no icons.
  - Under the quiz heading, the line "Suggestions from CampusPath, not PSU".
  - Answers choose fields, and the list below filters. A "Clear answers" link resets them.
  - Empty or all-skipped state, in the plain note style: "Nothing lined up with those answers, which is common. Here are all PSU majors; try Browse by field or change an answer." The full list stays below.
  - Accessibility: each question is `role=group` with `aria-labelledby`, and Tab, Enter and Space work. A polite live line reads "Showing N majors in M fields". Phones at 600 px or narrower: pills wrap and are 44 px tall.
  - Replace the old test at `tools/tests/run.js:552`, which checks the "coming soon" note.
  - Fallback: if the testers dislike it or it fits them poorly, remove the quiz and keep Browse by field.
  - Verify: `node tools/tests/run.js`, plus verify-campuspath at 375 px and with only the keyboard.
- [ ] **T7 (P2, CC ~1 h): seat and waitlist status on the Current term page** (SX-7, D5, 1A, 2A, 5A, 6A, 7A)
  - First, confirm why your preview didn't show seats. Seat data exists only for Fall 2026 and Winter 2027, and statuses older than 36 hours are hidden (`seats.js:53`), so a next term outside those two shows nothing. Also fix the header of `data/psu-offerings.js`, which still says "No seat counts".
  - On `#plan/current-term`, put one yellow note under the section heading (the existing note style, `var(--warning-bg)` and the alert icon): "This isn't live. Seats as of <date, time>; check PSU's class search before you register." Include the PSU link.
  - Each class or section gets a chip: Open, Filling up, Waitlist or Full (`seatChip`, `seats.js:75`). Chips show text as well as color.
  - Replace the sentence at `app.js:1392` that says CampusPath doesn't show seat counts.
  - When data is stale or missing, the note becomes "No recent seat data for <term>. Check PSU's class search for seats." Classes then show "Check live seats" links and no chips.
  - The PSU link is 44 px tall on phones.
  - Seat data comes from the one nightly run only, with no extra runs during registration season.
  - Verify: verify-campuspath with Winter 2027 as next term, both with fresh data and with data older than 36 hours.
- [ ] **T8 (P1 for seats, CC ~30 min): auto-publish the nightly data** (E9)
  - After a good nightly run and green `node tools/tests/pipeline.js`, the Windows task commits only `data/psu-offerings.js` and `data/psu-updated.js`, by path, and pushes to main.
  - Prove four things: a failed run or a failed test pushes nothing, no other files are ever included, your local edits aren't swept in, and a failed push retries the next night.
  - This retires the rule "don't commit those two files while seat data is on". Until T7 and T8 ship, keep not committing them.
  - Verify: a pipeline test with a fake git, then one real night.

### Not in scope
- Integration with PSU systems behind a login (Banner, DARS APIs).
- Any CampusPath-side storage of student data.
- Seat chips on the Graduation Map. They go on Current term only.

### Ideas noted, not decided
- A "What changed since your last plan" note when a saved plan is imported.
- A "Copy CRNs" button on Current term.
- Privacy-safe usage counting. It conflicts with the nothing-stored rule unless designed for it.


## Infrastructure

### Move the nightly data run to GitHub Actions, with saved pipeline state

**What:** Run `pipeline/run.js --due` on a GitHub Actions schedule instead of the Windows task, keeping `pipeline/state/` between runs.

**Why:** The data would refresh even when the PC is off, and the run would be easier to automate and scale than a task on one machine.

**Pros:** No dependence on one PC being on at 2 am. Run history and failure emails come from GitHub.

**Cons:** It needs more new pieces than the Windows fix:
- `pipeline/state/` must be saved between runs, or every night starts fresh. Yearly jobs would then look due, the catalog would restart at page 0, and the page cache would be empty, so PSU would get much more traffic. GitHub's cache expires after 7 days unused.
- Nightly data commits need a home other than `main`, such as a data branch that Pages deploys from, or the local copy has to keep pulling about 365 bot commits a year.
- `pipeline/run.js` exits 0 when it starts outside the 2–4 am window. A late GitHub start would look like a success, and no failure email would go out.
- GitHub's servers may be rate-limited or blocked by PSU.

**Context:** This was chosen first, then reopened on 2026-12-22 after the plan review found that `pipeline/state/` is gitignored. The Windows "run whether signed in or not" fix ships first. Seat data must be off (`SEAT_DATA_ENABLED = false` in `pipeline/config.js`) before any cloud run that publishes. Put the check that the flag is off in the workflow, not in the test suite, so local seat-data design work keeps the tests green. The UA contact comes from a `CAMPUSPATH_CONTACT` repository secret. If PSU blocks GitHub's servers for 3 nights in a row, switch back to the Windows task. Keep that task disabled rather than deleted. The time window is set in `pipeline/config.js`. A cron near 10:05 UTC lands at 2:05 PST and 3:05 PDT, but GitHub can start late at busy times.

**Effort:** L (human) → M (CC+gstack)

**Priority:** P3

**Depends on:** a design for saving the pipeline state, plus a decision on where the data commits go.

## Design

### Write a DESIGN.md from the existing tokens

**What:** A short DESIGN.md naming the design rules that today live only in the index.html CSS: color variables, the type scale, three corner sizes, five breakpoints, 44 px phone targets, and the note and chip styles with what each color means.

**Why:** Every design review has to work these out again from the CSS and two past design commits (f67f4d2, e3ad1ff).

**Pros:** Reviews and builds can check against one page, and new screens reuse the right styles.

**Cons:** The file has to be kept in step with the CSS.

**Context:** Raised by /plan-design-review on 2026-12-22, the third design pass to rebuild the token list. The source of truth is the `:root` block in index.html (lines 16-21) plus the design-rules tests in tools/tests/run.js.

**Effort:** S (human) → S (CC+gstack)

**Priority:** P3

**Depends on:** nothing.
