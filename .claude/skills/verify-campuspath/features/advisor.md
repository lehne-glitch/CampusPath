# Advisor page

The student's plan for their advisor, with three outputs, each for its own job: an email brief the advisor reads before the meeting, a PDF the student keeps and shares (the complete record), and a printed worksheet to work through in the meeting. CampusPath never sends anything: "Open an email" opens the student's own email app.

## Sub-features

- **1 Email it:** a field labelled "Your advisor's email" and an "Open an email" button, which opens a mailto in the student's own app. The body is a short brief: program, projected graduation, credits, path, next term's CRNs, the first questions, what needs confirming.
- **2 Download it:** "Download PDF (letter size)", plus "Download calendar (.ics)" once next term has a schedule.
- **3 Print it:** "Print" prints the worksheet (`article.worksheet`, print-only): questions with answer lines, next term's CRNs with Registered boxes, decisions, the map term by term, next steps and advisor's notes. In a framed view there is no Print button; the help says to print the PDF.
- **The plan** (`article` "Graduation plan for advising") has five sections: "At a glance", "Next term: <term> registration", "Graduation map, term by term", "To discuss", and "Where the data comes from". The PDF has the same sections, numbered 1 to 4.
- **Notes** live only on the page and are gone on reload.

## How to get to it (user POV)

Once a DARS is loaded, choose the "Advisor" tab in the top bar (`#plan/advising`).

## Driving it with the built-in browser

1. Build a map from the sample (see import-and-map.md).
2. `find` "Advisor" in the navigation and click it.
3. **Proof:** the hash is `#plan/advising` and the h1 is "Send to your advisor". All five h2 sections are present, and the steps read Email it, Download it, Print it. "At a glance" shows "Business Administration, B.A. · Management & Leadership option", "Fall 2026", "44 (+ 12 in progress) of 180" and "Spring 2030", and that graduation term matches the map's `.stat` card.
4. For "Open an email", type a made-up address (such as advisor@example.edu), click the button, and check that no network request went out (`read_network_requests`). The mailto is handed to the operating system, not sent.

## Gotchas

- The "At a glance" figures must match the map exactly. A mismatch means the two pages read different state.
- The PDF is built in the page by `pdf.js` (no library). A download prompt needs the user's OK, so capture the button's existence instead of saving a file.
- The worksheet is hidden on screen. To look at it without printing, add a temporary style that hides `.advwrap>:not(.worksheet)` and shows `.worksheet` (reading only; it changes no state).
