# Advisor page

A page that prints in black and white, with a PDF version, for the student's advisor. It covers where the student stands, next term's CRNs and week, the map term by term, what to discuss, and notes. CampusPath never sends anything: "Open an email" opens the student's own email app.

## Sub-features

- **Save it:** "Download PDF (letter size)" and "Print".
- **Email it:** a field labelled "Your advisor's email" and an "Open an email" button, which opens a mailto in the student's own app.
- **Or paste it:** "Copy as text" and "Download my class schedule".
- **The plan** (`article` "Graduation plan for advising") has six sections: "1 At a glance", "2 Next term: <term> registration", "3 Graduation map, term by term", "4 To discuss", "5 Advisor's notes", and "Where the data comes from".
- **Notes** live only on the page and are gone on reload.

## How to get to it (user POV)

Once a DARS is loaded, choose the "Advisor" tab in the top bar (`#plan/advising`).

## Driving it with the built-in browser

1. Build a map from the sample (see import-and-map.md).
2. `find` "Advisor" in the navigation and click it.
3. **Proof:** the hash is `#plan/advising` and the h1 is "Send to your advisor". All six h2 sections are present. "At a glance" shows "Business Administration, B.A. · Management & Leadership option", "Fall 2026", "44 (+ 12 in progress) of 180" and "Spring 2030", and that graduation term matches the map's `.stat` card.
4. For "Open an email", type a made-up address (such as advisor@example.edu), click the button, and check that no network request went out (`read_network_requests`). The mailto is handed to the operating system, not sent.

## Gotchas

- The "At a glance" figures must match the map exactly. A mismatch means the two pages read different state.
- The PDF uses pdf.js from cdnjs and the browser's print dialog. A download prompt needs the user's OK, so capture the button's existence and the print layout instead of saving a file.
