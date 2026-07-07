# verify-edge-extension

End-to-end **smoke-test harness** for unpacked MV3 browser extensions. It loads
your extension in **real Microsoft Edge** (Playwright, `channel: msedge`), exposes
the extension's service worker for deterministic setup and state assertions, and
runs a list of scenarios **you** supply — asserting real browser state and saving
a screenshot per scenario.

## Why

Unit tests can't tell you whether an extension actually behaves in a real browser
— background service worker, `chrome.*` APIs, the popup/new-tab UI, and how they
interact across windows. This runs the real thing and asserts on real
`chrome.tabs` / `chrome.tabGroups` / … state, so a regression in end-to-end
behavior fails loudly.

The harness is **generic**; the scenarios are **yours**. You point it at any
unpacked extension and a scenarios file.

## What it does

1. Launches installed Edge with your unpacked extension loaded (no bundled
   browser download).
2. Waits for the MV3 service worker and derives the extension id.
3. Runs your `setup(ctx)` once (create tabs/windows via `chrome.*`, open the
   dashboard, register dialog handlers, …), then each scenario in order.
4. Captures console errors, takes an animation-frozen screenshot per scenario,
   and writes a JSON summary + screenshots to `.verify-artifacts/`.
5. Exits **0** if every scenario passes and there are zero console errors,
   **1** otherwise.

## Usage

### As a slash command

```
/verify-edge-extension <EXTENSION_DIR> <SCENARIOS_FILE> [--artifacts <DIR>]
```

### Directly

```bash
cd plugins/verify-edge-extension
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install   # one-time
node harness/run.mjs \
  --ext /path/to/your-extension \
  --scenarios ./examples/tab-out-scenarios.mjs
```

## Writing scenarios

A scenarios module exports `{ setup?, scenarios }` (or a default export of the
same shape). Each scenario is `{ name, screenshot?, run(ctx) }`; `run` throws on
failure (use `ctx.assert`). See
[`examples/tab-out-scenarios.mjs`](./examples/tab-out-scenarios.mjs) for a full
example (the Tab Out cross-window category feature).

The `ctx` passed to `setup` / `run` exposes:

| Member | Purpose |
| --- | --- |
| `ctx.page` | The Playwright `Page` for the extension UI |
| `ctx.sw` | The extension's service worker (for `chrome.*`) |
| `ctx.extId` | The loaded extension's id |
| `ctx.state` | Whatever `setup(ctx)` returned |
| `ctx.assert(cond, msg)` | Throw-on-false assertion |
| `ctx.openDashboard(path='index.html')` | `goto chrome-extension://<id>/<path>` |
| `ctx.swEval(fn, arg)` | Run `fn` inside the service worker |
| `ctx.shoot(name, selector?)` | Animation-frozen screenshot → artifacts |

## Prerequisites

- **Microsoft Edge** installed (the harness drives it via `channel: 'msedge'`).
- Node 18+ and a one-time `npm install` (installs Playwright; no browser
  download).
- A headed Edge window opens briefly during the run — MV3 service workers require
  headed / new-headless.

## Notes

- Favicon-CDN requests (`google.com/s2/favicons`) are stubbed with a 1×1 PNG so
  runs are deterministic and offline-safe, and third-party network noise never
  masquerades as an extension console error.
- Screenshots use Playwright's `animations: 'disabled'` and target a specific
  element, because entrance animations and headed compositing otherwise yield
  blank/half-painted captures.

## License

[MIT](../../LICENSE)
