# Import DARS → setup → Graduation Map

A student pastes or uploads their DARS. CampusPath reads it, asks gap questions only for student-side problems, shows a one-screen setup with answers pre-picked from the DARS, and then draws a term-by-term graduation map.

## Sub-features

- **Paste text** (`#darsText`) or **Upload file** (`#file`: PDF, HTML or text; PDFs load pdf.js from cdnjs).
- **Sample DARS** (`#sample`): a made-up Business Administration B.A. student, "Sample, Student, A".
- **Gap pop-up** (gaps.js): appears only when the DARS is missing something the student must answer. "Continue" is `#gDone`.
- **Setup dialog** (setup.js): "Set up your map". Four rows (start, graduate-by, credits a term, summers), "Anything else?" chips, a live graduation preview, and "Build my map" (`#sNext`).
- **Map** (map.js): three `.stat` cards, a folded "Adjust my plan" section (start term, credits a term, summers, and Faster / Standard / Relaxed path tabs), "Notes (n)", term columns, and a "Plan my <term> schedule →" button.

## How to get to it (user POV)

1. Open the site. "Import your DARS" is the homepage (`#plan`).
2. Paste the DARS, or choose "Try a sample DARS", then choose "Continue".
3. Answer any gap questions, check the setup dialog, and choose "Build my map".

## Driving it with the built-in browser

1. `find` "Try a sample DARS" and click it. Expect a "Sample loaded" card.
2. `find` "Continue" again (the old ref is stale) and click it. Expect `[role=dialog]` with the heading "Set up your map" and a preview of "Spring 2030".
3. `find` "Build my map" and click it.
4. **Proof:** the hash is `#plan/map`, the h1 is "Your graduation map", and the `.stat` cards read "Spring 2030 Projected graduation · within 4 years" and "180 / 180 Credits by graduation". `localStorage` and `sessionStorage` are empty. The program line reads "Business Administration, B.A. · Management & Leadership option".

## Gotchas

- Every click re-renders `#view`, so look elements up again after each one.
- The sample has no gaps, so it never exercises the gap pop-up. To prove gap handling, paste a fixture from `tools/tests/fixtures/` that leaves something unanswered. Never use a real student's DARS.
- The sample's numbers depend on `data/*.js` and today's date, which sets the next term. If "Spring 2030" or "180 / 180" changes after a data refresh, find out why before you update this file.
- The map saves only when the student clicks save. Any storage key after this journey is a bug.
