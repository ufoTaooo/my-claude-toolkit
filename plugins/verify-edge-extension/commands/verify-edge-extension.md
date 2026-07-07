---
description: Smoke-test an unpacked MV3 browser extension in real Microsoft Edge by running project-supplied scenarios.
argument-hint: <EXTENSION_DIR> <SCENARIOS_FILE> [--artifacts <DIR>]
allowed-tools: Bash(node:*), Bash(npm:*)
---

You are running `verify-edge-extension`, which loads an unpacked MV3 browser
extension in **real Microsoft Edge** (via Playwright, `channel: msedge`), exposes
the extension's service worker, and runs a list of project-supplied scenarios —
asserting real browser state (`chrome.tabs` / `chrome.tabGroups` / …) and saving
a screenshot per scenario.

The harness lives at `${CLAUDE_PLUGIN_ROOT}/harness/run.mjs`. It requires
**Microsoft Edge installed** and a one-time Playwright install (no bundled
browser is downloaded — it drives the installed Edge).

Arguments provided by the user: `$ARGUMENTS`

Do the following:

1. Resolve two required arguments from `$ARGUMENTS`; if either is missing, ask —
   do not guess:
   - `EXTENSION_DIR` — the unpacked extension folder (the one containing
     `manifest.json`).
   - `SCENARIOS_FILE` — a `.mjs` module exporting `{ setup?, scenarios }`. See
     `${CLAUDE_PLUGIN_ROOT}/examples/tab-out-scenarios.mjs` for the shape and copy
     it as a template. `--artifacts <DIR>` is optional (default
     `./.verify-artifacts`).

2. Ensure dependencies once: if `${CLAUDE_PLUGIN_ROOT}/node_modules` is missing,
   run

   ```
   PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --prefix "${CLAUDE_PLUGIN_ROOT}"
   ```

3. Run the harness (a headed Edge window opens briefly — MV3 service workers
   require it):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/harness/run.mjs" \
     --ext "<EXTENSION_DIR>" \
     --scenarios "<SCENARIOS_FILE>" \
     [--artifacts "<DIR>"]
   ```

4. Parse the JSON summary printed to stdout. Report each scenario's PASS/FAIL,
   its screenshot path, and any console errors. Exit code **0** = all scenarios
   pass **and** zero console errors; **1** otherwise.

5. On failure, show the failing scenario's `note` (the failed assertion) and its
   `*-FAIL` screenshot, and help diagnose. **Never** weaken, skip, or delete a
   scenario to make the run pass — a change to a test standard is a separate,
   explicit decision.

Report results with evidence (per-scenario PASS/FAIL + screenshot paths); do not
claim success without a green run.
