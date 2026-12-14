---
name: verify-campuspath
description: Drive the real CampusPath web app (the static PSU degree planner in this repo) in the built-in browser, the way a student does, and capture proof that a change works. Use after any change to index.html, app.js, setup.js, map.js, schedule.js, notes.js or data/*.js, before saying a UI change is done.
---

# Verify CampusPath

CampusPath is a static site: `index.html` plus plain `*.js` files and `data/*.js`, with no build step. Everything is drawn by JavaScript into `#view`. The surface is the web UI. The pipeline (`pipeline/`) and the unit tests are separate. Run `node tools/tests/run.js` and `node tools/tests/pipeline.js` for those, but they don't prove the UI.

Hard rules from the project:
- **Use only the made-up sample DARS** (the "Try a sample DARS" button) or a fixture in `tools/tests/fixtures/`. Never paste a real student's DARS. If you ever copy a real audit to scratch space, delete it when you're done.
- **Nothing may auto-save.** The app stores a student's answers only on an explicit click. Every run checks this (see Evidence).

## Launch

Use the built-in browser's preview tools, not a shell:

1. `preview_start` with `{ "name": "campuspath" }`. It runs `npx --yes http-server@14.1.1 -p 8765 -c-1 .` from `.claude/launch.json`.
2. **Read the port from the result.** If 8765 is busy (often another `http-server` from an earlier session), the tool picks the next free port, such as 8766. Use the `tabId` and URL it returns. Keep its `serverId` for cleanup.
3. **Load the app fresh:** `navigate` the tab to `http://localhost:<port>/`. `preview_start` can reuse an already-open tab without reloading it, which would leave you driving an old page with old state.
4. **Ready** means the tab shows the heading "Import your DARS" with the "Try a sample DARS" button. A server that only answers HTTP isn't ready.

There's no database, no seed step and no login. Each fresh tab starts empty because nothing is saved.

## Doctor

Run this first, and again whenever something looks off. It changes nothing. Run it with `javascript_tool` on the tab:

```js
({ url: location.href,
   app: document.title,
   theme: document.documentElement.dataset.theme || null,
   view: !!document.querySelector('#view'),
   dataLoaded: [...document.scripts].filter(s => /data\//.test(s.src)).length })
```

It's healthy when `app` is "CampusPath", `view` is true and `dataLoaded` is 7. Then call `read_console_messages` with `onlyErrors: true`, which should return nothing. If the port isn't the one `preview_start` gave you, you're on someone else's server: stop and start your own.

**Isolation.** Every `preview_start` tab is its own page with no shared saved state, so two runs can go side by side on different ports. Never stop a server you didn't start. Earlier sessions often leave an `http-server` on 8765.

## Drive

- **Find elements by text after every click.** Each click re-renders `#view`, so any `ref_N` from before the click goes stale. Use `find` with the visible text (or `read_page`), then click the new ref.
- **Prefer stable handles:** button text, ARIA roles and labels, the element ids listed below, and hash routes (`#plan`, `#plan/map`, `#plan/current-term`, `#plan/advising`, `#plan/settings`, `#explore-majors`, `#gpa`).
- **Don't set app state through JavaScript.** Use `javascript_tool` only to read state, as in Doctor and Evidence.

The core journey, proved 2026-12-14:

| Step | Do | Handle | Expect |
|---|---|---|---|
| 1 | Click "Try a sample DARS" | `#sample` | A "Sample loaded" card. The paste box (`#darsText`) fills with the made-up audit for "Sample, Student, A". |
| 2 | Find "Continue" again, then click it | `#analyze` | The sample has no gaps, so the "Set up your map" dialog (`[role=dialog]`) opens and its live preview shows "Spring 2030". A real DARS may open the gap pop-up first: answer it, then click "Continue" (`#gDone`). |
| 3 | Click "Build my map" | `#sNext` | Hash `#plan/map`, heading "Your graduation map", and three `.stat` cards: "Spring 2030 Projected graduation · within 4 years", "180 / 180 Credits by graduation", and a count of open class choices. |

The other features are in [`features/README.md`](features/README.md).

## Evidence

For each proof, record:

1. **The action:** the steps you clicked, by visible text.
2. **The state afterwards,** from `javascript_tool`:
   ```js
   ({ hash: location.hash,
      h1: (document.querySelector('#view h1') || {}).textContent,
      stats: [...document.querySelectorAll('.stat')].map(s => s.innerText.replace(/\s+/g, ' ').trim()),
      dialog: !!document.querySelector('[role=dialog]'),
      localStorage: Object.keys(localStorage),
      sessionStorage: Object.keys(sessionStorage) })
   ```
   `localStorage` and `sessionStorage` must be empty unless the journey clicked an explicit save, such as "Save my times in this browser". Any other key is a privacy bug.
3. **A screenshot** (`computer` with action `screenshot`) of the final state. The tool saves the image in the session's temporary `tool-results` folder, which may not last, so copy it next to the evidence file as `<YYYY-MM-DD>-<feature>.jpg`.
4. **Console errors** from `read_console_messages` with `onlyErrors: true`. There should be none.

Write the proof to `.claude/verify-evidence/<YYYY-MM-DD>-<feature>.md` in this repo, with the steps, the state JSON, the screenshot path and the console result. Proof standards:
- Go through the real path a student takes. Don't call internal functions or set `S`, `M` or other globals.
- Capture what happened and the state it led to, not just the final screen.
- Check side effects too: storage, and downloads when a feature makes one.

## Cleanup

1. `preview_stop` with the `serverId` that **your** `preview_start` returned. Never stop a server you didn't start, and never kill by process name: the `http-server` on 8765 may belong to the user or to another session.
2. Nothing else needs undoing. The app saves nothing unless you clicked a save button, and if you did, the tab is gone with the server.
3. Keep `.claude/verify-evidence/`. That's the proof.
