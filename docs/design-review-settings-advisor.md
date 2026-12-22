# Design review: Settings and Advisor (2026-12-21)

Walked with the sample DARS at desktop (646 px pane) and phone (375 px). PSU elements (green header, lime bar, green actions, cards) stay as they are.
Text contrast already passes everywhere checked (muted text 6.4:1, links 5.65:1, chips 5.72:1). No sideways scrolling on either page at 375 px. No console errors.

## Steps taken

1. Loaded the sample DARS, built the map, opened Settings at desktop size.
2. Scrolled Settings top to bottom and opened "What we read from your DARS".
3. Measured buttons, labels, toggle states, the pathway bar legend and card accent colors.
4. Opened Advisor at desktop size and scrolled every section to the footer.
5. Repeated both pages at phone size (375 x 812).
6. Measured text contrast and checked the print rules.

## Settings

| # | Issue | Evidence | Suggested fix |
|---|---|---|---|
| S1 | The pathway legend doesn't match the bar. The dots are blue, purple and red; the bar is dark green, light green and red. | measured: `assets/dot-blue.svg`, `dot-purple.svg` in app.js:1236 vs bar segments `#55701b`, `#6d8d24` | Draw the dots in the bar's own colors. |
| S2 | Catalog year and Next term cards have a red top stripe while their chip says "Detected". Red reads as a problem. | measured: `var(--red)` passed in app.js:1218-1219 | Use red only for missing values (`miss`); green or neutral otherwise. |
| S3 | Every unmet requirement shows a red "Unfulfilled" chip. For a first-year student that's a wall of red. | screenshot | Neutral "Still needed" chip; keep red for real problems. |
| S4 | "0 / 62 Upper-division credits" is in red for the same reason. | screenshot | Neutral color until it's actually at risk. |
| S5 | Two buttons do the same thing: "Replace your DARS" at the top and "Import a new DARS" at the bottom. | app.js:1203 and 1262 | Keep one. |
| S6 | Optional extras ("Add my second major's DARS", "Add my minor's DARS") use the dark primary button, as loud as Export. | screenshot | Soft buttons for optional actions. |
| S7 | Two "Edit" styles: underlined links in the settings table, plain gray text on the cards. | screenshot | One style. |
| S8 | The "What we read" cards leave holes: Catalog year and Next term each sit alone in a two-column row. | screenshot | Let cards fill the row, or list them as rows like the settings table. |
| S9 | Five card "Edit" buttons have no label, so a screen reader hears "Edit" five times with no subject. | measured: 5 of 14 Edit buttons have no `aria-label` | Add "Edit: Catalog year" etc. |
| S10 | The B.A./B.S. and Fr/So/Ju/Se toggles don't say which one is on to a screen reader. | measured: `aria-pressed` is null on all 6 | Add `aria-pressed`. |
| S11 | On a phone the settings table squeezes three columns; questions wrap to three lines. | screenshot at 375 px | Stack the question above its answer on phones, Edit at the right. |
| S12 | "Current term" scheduling sits inside Settings, where nobody looks for it. | screenshot | Move it out, or keep only a link to Current term. |

## Advisor

| # | Issue | Evidence | Suggested fix |
|---|---|---|---|
| A1 | Step 3 says "The class schedule file adds next term's classes to your calendar" when there's no such button (no schedule planned yet). | notes.js:206 prints the sentence whether or not `ics` is empty | Show that sentence only with the button. |
| A2 | Status pills in the term tables break across 2-3 lines inside a rounded outline ("Choose a class · not chosen yet"), and the text touches the border. Worse on phones. | screenshot, desktop and 375 px | Shorter labels ("To choose", "Suggested") on one line, or plain text. |
| A3 | Two numbering styles on one page: green circles 1-3 in the send box, black squares 1-5 in the plan below. | screenshot | Drop the numbers in the plan, or style them as plain section headings. |
| A4 | The page has two `h1`s ("Send to your advisor" and "Graduation plan · draft for advising"). | measured | Make the plan title an `h2` on screen. |
| A5 | The page is 5,161 px tall on desktop and 6,555 px on a phone, and the send buttons are only at the top. | measured | A small "Download PDF / Copy" bar at the end, or jump links to each section. |
| A6 | Empty sections still show: "Placeholders (0) None.", "Pending claims (0) None.", "Questions (0)". | screenshot | Hide empty sections on screen; keep them in print only if the advisor needs them. |
| A7 | The blank "Advisor's notes" lines are meant for paper but take up screen space. | screenshot | Show them only when printing. |
| A8 | "Where the data comes from" lays out in three uneven columns with a stray bold line on the right. | screenshot | Heading on top, list below, one column. |
| A9 | "Notes stay in this page only... they're gone when you reload" is the most important warning on the page but is small gray text at the end of the send box. | screenshot | Show it as a warning note, near the top. |
| A10 | Every term table repeats a "Status" column header even when no class in that term has a status (Winter 2027). | screenshot | Drop the column when it's empty. |

## Already fine

- Text contrast passes WCAG AA on both pages.
- Print hides the header, help button, toasts and pop-ups.
- No sideways scrolling at 375 px.
- The email field has a proper label.
