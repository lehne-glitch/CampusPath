# CampusPath design rules

This file lists the design rules the app already follows. The CSS in `index.html` is the source of truth. If you change a rule there, update it here too. New screens should reuse these rules and add no new colors or sizes.

## Who uses it, and where

PSU students plan their terms on a laptop or phone, often in daylight or in an advising office, and print the result for their advisor. So the app uses a light theme, calm surfaces, dense but readable text, and output that prints cleanly.

## Themes and color

`CP_THEME` in `index.html` picks one of two themes. Every component reads the same slots.

| Slot | psu-concept (default) | public | Use |
|---|---|---|---|
| `--brand` | `#6d8d24` | `#2b7a85` | Large surfaces and borders |
| `--brand-strong` | `#55701b` | `#1f6f78` | Buttons and link text. Passes WCAG AA with white and on white |
| `--brand-dark` | `#213921` | `#17323a` | Header and footer |
| `--accent` | `#cfd82d` | `#f2b84b` | Thin highlights and progress only, never text |
| `--brand-tint` | `#eef3e2` | `#e6f2f3` | Soft fills |

These neutrals and status colors stay the same in both themes:

| Token | Value | Use |
|---|---|---|
| `--surface-page` / `--surface-card` / `--surface-subtle` | `#f5f6f3` / `#fff` / `#f0f2ec` | Page, card, quiet fill |
| `--border` | `#dfe3d8` | Hairlines |
| `--ink` / `--muted` | `#1b1f1a` / `#5a6157` | Body text / secondary text |
| `--success` on `--success-bg` | `#256b29` on `#e8f3e6` | Done, open, on track |
| `--warning` on `--warning-bg` (`--warning-line`) | `#7a5200` on `#fff6db` (`#e8c766`) | Be careful: acting on this has a cost |
| `--danger` on `--danger-bg` | `#b3261e` on `#fbeaea` | Blocked, full, an error |
| `--slate` on `--slate-bg` | `#4b5563` on `#eef0f2` | Unknown, or no data |

Color always comes with text. A status is never shown by color alone.

## Type

- There is one typeface: Open Sans, with system fonts as the fallback.
- Body text is 14/21. `.small` (12/18, muted) is for notes and sources only.
- Headings:
  - `.hero h1`: 48/66, weight 800. On phones it shrinks to between 28 and 40 px.
  - Page `h1`: 36/42, weight 800. 30/34 on phones.
  - Modal title: 30/36, weight 800.
  - `.h2`: 18/24, weight 600.
  - `.h3`: 14/20, weight 600.
- `.cap` labels: 11/14, weight 600, uppercase, letter-spacing .06em, muted.

## Shape

There are three corner sizes plus the pill shape:
- 12 px for cards, notes and modals.
- 6 px for controls and inputs.
- 3 px for thin bars.
- 999 px for pills, chips and steps.

`--card-shadow` is one soft, offset shadow. There are no glows and no gradients.

## Breakpoints

| Width | What changes |
|---|---|
| ≤1300px | Columns rebalance and side padding drops to 40 px. Stepper labels hide, except the current step |
| ≤1100px | All stepper labels hide |
| ≤860px | Single column. The two map stats stack |
| ≤600px | Chips wrap, rows stack, and buttons in results go full width |
| ≤420px | Smallest phones: the tightest spacing |

On phones, every control has a touch target at least 44 px tall: buttons, pills, tabs, links in lists and inputs (see the rule near the end of the CSS).

## Components and what they mean

- **`.note`** is a soft-tint box with an icon, 12 px corners and 14 px padding. It holds context and help.
- **Warning note** is a `.note` on `--warning-bg` with the alert icon. Use it only when acting on the information has a real cost, such as seat data that isn't live, or the Advisor caution.
- **`.chip`** is a 12/18 pill at weight 600. Its tones are `ok`, `warn`, `bad` and `slate`. Seat status maps as Open = ok, Filling up = warn, Waitlist = warn, Full = bad, and no data = slate. Seat numbers are never shown.
- **`.pill` / `.pill lg`** are toggle buttons with `aria-pressed`. Browse by field and the interest quiz both use them.
- **`.btn`** is a button. The primary button uses `--brand-strong` with white text.
- **`.stat`** is a card for a figure on the Graduation Map.
- Icons are line icons only, never emoji.

## Motion

Motion is quick, quiet and ease-out. It confirms an action and never decorates.

- **Hover:** background, border and text colors change over 150 ms.
- **Press:** buttons, pills and tabs scale to .97 for 80 ms. Classes on the map don't, because they drag.
- **New screen:** when the route changes, `#view` fades in and rises 5 px over 180 ms (`cp-enter`, added in `render()`). Re-rendering the same screen, like typing or dragging, doesn't replay it.
- **Modals:** the scrim fades in, and the dialog fades in and scales from .98 to 1 over 160 ms.
- **Toasts:** slide up and fade in over 200 ms.
- **Folds:** a `<details>` chevron turns as it opens.
- **Map:** a dropped class settles into its term, and "show me" flashes the next class to choose.
- There's no bounce, and nothing moves while you drag or type.
- Every element's resting style is visible. Content never waits on an animation.
- `prefers-reduced-motion: reduce` turns all of it off.

## Copy

- Use plain utility language that says where you are, what's here and what to do next.
- Name sources and dates ("Seats as of …", "updated …").
- The last line of every plan output is "Your DARS and your advisor have the final word."

## Privacy shapes the design

- Nothing auto-saves. Every save or send is an explicit button.
- Answers, including quiz answers, never go into the URL hash.
