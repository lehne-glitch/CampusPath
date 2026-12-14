# Current term (class times)

Schedules exactly the classes in the map's next-term box. There's no pop-up: the page opens on default schedules, with an inline "Fit <term> to your life" panel that updates them live.

## Sub-features

- **"Fit <term> to your life" panel** (bindTune in schedule.js):
  - Class format (Prefer in-person / online / hybrid, Any mix, Only certain formats). "Only certain formats" is a hard filter.
  - "Which <term> classes?": open now, or include ones not posted yet, marked "Projected".
  - Other commitments: job, internship, other.
  - A can't / prefer-not time grid, with one button per half hour, labelled like "Mon 7 am: free", plus "Clear my times".
  - "Looks good" folds the panel away.
- **Schedules:** up to three cards ("Schedule 1 Best fit …"), "Lock", and "Every time ›".
- **Outputs:** "Copy my CRNs", "Download my class schedule" (an .ics file), "Save my times in this browser" (the only save on this page; it's explicit), and "Open Settings".

## How to get to it (user POV)

Build a map first (see import-and-map.md), then choose the filled button "Plan my <next term> schedule →" on the map. The "Current term" tab goes to the same page.

## Driving it with the built-in browser

1. From the map, `find` "Plan my" and click the "Plan my … schedule →" button.
2. **Proof:** the hash is `#plan/current-term`, the h1 is "Current term · <term>" (Winter 2027 for the sample on 2026-12-14), the h2 "Fit <term> to your life" shows, and at least one "Schedule 1" card exists.
3. To prove the tuning works, click a grid cell such as "Mon 9 am: free" with "Can't" selected. Then check that no schedule card still meets on Monday at that time, and that the cell's label changed.

## Gotchas

- The published offerings data has no section-level times yet, so real data may show "no section times". The sample still builds schedules.
- The page must never quietly swap in a class that isn't in the map's box. Compare the schedule's courses against the map's next-term column.
- "Save my times in this browser" is the one allowed storage write here. Only expect a `localStorage` key after clicking it.
