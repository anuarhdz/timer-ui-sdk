---
name: run-timer-ui-sdk
description: Build, run, and drive the timer app (timer-ui-sdk). Use when asked to start or run the app, check a change in a real browser, take a screenshot of the calendar or timer, smoke test it, or run its tests, on a clean Linux or cloud machine or on a Mac.
---

A time-tracking calendar (TanStack Start on a Cloudflare Worker, built with
Vite+). Serve the build, then drive it with `driver.mjs`, which reads one
command per line and runs a headless Chromium with an empty profile.

Paths are relative to the repo root. `vp` is the project's own, so run it
through `pnpm exec`; no global install is needed.

## Prerequisites

Node.js 24 and pnpm 12. On a machine without pnpm:

```bash
npm install -g pnpm@12.29.0
```

## Setup

```bash
pnpm install --frozen-lockfile
```

On Linux, install the browser and its system libraries (needs root). The driver
falls back to any Chromium or Chrome already there, so try it first if downloads
are blocked, or set `CHROMIUM_PATH`.

```bash
pnpm exec playwright-core install --with-deps chromium
```

## Run (agent path)

```bash
pnpm exec vp build
nohup pnpm exec vp preview --port 4179 --strictPort > /tmp/timer.log 2>&1 &
echo $! > /tmp/timer.pid
curl -sf -o /dev/null --retry 60 --retry-delay 1 --retry-connrefused http://localhost:4179/
```

Run the smoke test. It tracks time, edits, drags and deletes an entry, and
checks the phone layout in dark mode:

```bash
node .claude/skills/run-timer-ui-sdk/driver.mjs < .claude/skills/run-timer-ui-sdk/smoke.txt
```

Then drive the part you changed:

```bash
node .claude/skills/run-timer-ui-sdk/driver.mjs <<'EOF'
nav
add Standup | 09:00 | 09:30
add Planning | 09:00 | 10:00
show .entry:has-text("Planning")
ss overlap
errors
EOF
```

It exits with 1 at the first command that fails and saves `failure.png`.
Screenshots go to `.cloudflare/shots/` (gitignored). **Look at them.**

| command | what it does |
| --- | --- |
| `nav [path]` | Opens the app and waits until it's interactive |
| `add <text> \| <start> \| <end> [\| <day offset>]` | Saves an entry and reloads. An empty end leaves it running |
| `click`, `rightclick`, `wait`, `gone` `<selector>` | Playwright selectors |
| `show <selector>` | Scrolls it into view, for a screenshot |
| `fill <selector> = <text>` | Types into a field |
| `press <key>` | Such as `Escape` or `Shift+ArrowDown` |
| `drag <dx> <dy> <selector>` | A real mouse drag, in pixels |
| `size <w>x<h>`, `theme dark\|light` | Viewport and color scheme |
| `count <n>`, `errors` | Fail on another number of saved entries, or on page errors |
| `entries`, `eval <js>`, `ss [name]` | Print storage, run JavaScript, take a screenshot |

Stop it:

```bash
kill "$(cat /tmp/timer.pid)"
```

## Test

```bash
pnpm exec vp check
pnpm exec vp test run
```

## Gotchas

- **Rebuild and restart the preview after every change.** A running one keeps
  serving the old build.
- **`npx` fails here** with `EBADDEVENGINES`, because the project requires pnpm.
  Use `pnpm exec`.
- **Only one `vp dev` runs per checkout.** A second one stops on
  `vite:command-lock`, even on another port. `vp preview` has no such lock.
- **The server sends no calendar.** It renders in the browser, so `curl` can't
  show whether the page works, and clicks before hydration are lost. `nav` waits.
- **The calendar opens at the current time.** Entries at other hours are out of
  view, so `show` one before `ss`, or the screenshot looks empty.
- **An hour is about 56 pixels, and drags snap to 15 minutes.** A move under 6
  pixels counts as a click and opens the entry.
- **Entries live in `localStorage`, per origin.** Never point the driver or test
  data at a browser someone tracks time in.
- **Pushing publishes.** Workers Builds deploys `main` to production, and any
  other branch to a public preview.
