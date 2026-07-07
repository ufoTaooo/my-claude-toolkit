// ─────────────────────────────────────────────────────────────────────────────
// verify-edge-extension — reusable harness
//
// Loads an unpacked MV3 extension in real Microsoft Edge (Playwright, channel
// msedge), exposes the extension's service worker for deterministic setup and
// state assertions, and runs a list of project-supplied scenarios. Captures
// console errors, takes animation-frozen screenshots, and returns a JSON summary.
//
// This file is GENERIC — it contains no project-specific scenarios or paths.
// Callers pass { extPath, scenarios, setup, artifactsDir }.
// ─────────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

// 1×1 transparent PNG used to stub favicon-CDN requests so they never error or
// hit the network (keeps runs deterministic + offline-safe).
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * verify(options) → summary
 *
 * options:
 *   extPath      {string}  Absolute path to the unpacked extension directory.
 *   scenarios    {Array}   [{ name, screenshot?, run(ctx) }] — each `run` throws
 *                          on failure (use ctx.assert). `screenshot` is an
 *                          optional selector to capture as evidence.
 *   setup        {function?} async (ctx) => state — runs once before scenarios;
 *                          its return value is exposed as ctx.state.
 *   artifactsDir {string}  Where screenshots + summary.json are written.
 *   channel      {string}  Playwright browser channel (default 'msedge').
 *   stubFavicons {boolean} Stub google favicon CDN with a 1×1 PNG (default true).
 *
 * The `ctx` passed to setup/scenarios exposes:
 *   ctx.page, ctx.sw, ctx.context, ctx.extId, ctx.state
 *   ctx.assert(cond, msg)              throw-on-false
 *   ctx.openDashboard(path='index.html')  goto chrome-extension://<id>/<path>
 *   ctx.swEval(fn, arg)               run fn inside the extension service worker
 *   ctx.shoot(name, selector?)        animation-frozen screenshot → artifactsDir
 */
export async function verify({
  extPath,
  scenarios,
  setup,
  artifactsDir,
  channel = 'msedge',
  stubFavicons = true,
}) {
  const summary = { ok: false, extPath, scenarios: [] };
  const consoleErrors = [];
  let scenarioErrors = [];
  let context;

  try {
    mkdirSync(artifactsDir, { recursive: true });
    const userDataDir = mkdtempSync(resolve(tmpdir(), 'verify-edge-profile-'));

    context = await chromium.launchPersistentContext(userDataDir, {
      channel,
      headless: false, // MV3 service workers require headed / new-headless
      args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`],
    });

    if (stubFavicons) {
      await context.route('**/www.google.com/s2/favicons**', route =>
        route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1x1 }),
      );
    }

    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const extId = new URL(sw.url()).host;

    const page = await context.newPage();
    page.on('console', m => {
      if (m.type() === 'error') { consoleErrors.push(m.text()); scenarioErrors.push(m.text()); }
    });
    page.on('pageerror', e => {
      consoleErrors.push('pageerror: ' + e.message); scenarioErrors.push('pageerror: ' + e.message);
    });

    const ctx = {
      context, page, sw, extId, artifactsDir,
      assert(cond, msg) { if (!cond) throw new Error(msg); },
      async openDashboard(path = 'index.html') {
        await page.goto(`chrome-extension://${extId}/${path}`, { waitUntil: 'domcontentloaded' });
      },
      swEval(fn, arg) { return sw.evaluate(fn, arg); },
      // Screenshot with the fadeUp-style entrance animations frozen to their end
      // state, targeting a specific element (headed Edge omits composited layers
      // from ancestor/full-page captures).
      async shoot(name, selector) {
        const path = resolve(artifactsDir, name.endsWith('.png') ? name : name + '.png');
        try { await page.evaluate(() => document.fonts && document.fonts.ready); } catch {}
        await page.waitForTimeout(200);
        const opts = { path, animations: 'disabled' };
        const el = selector ? page.locator(selector).first() : null;
        if (el && (await el.count()) && (await el.isVisible())) await el.screenshot(opts);
        else await page.locator('body').screenshot(opts);
        return path;
      },
    };

    ctx.state = setup ? await setup(ctx) : {};

    for (const sc of scenarios) {
      scenarioErrors = [];
      const slug = sc.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      let pass = true, note, shot;
      try {
        await sc.run(ctx);
        if (scenarioErrors.length) throw new Error(`console errors during scenario (${scenarioErrors.length})`);
        shot = await ctx.shoot(slug, sc.screenshot);
      } catch (e) {
        pass = false;
        note = String((e && e.message) || e);
        try { shot = await ctx.shoot(slug + '-FAIL'); } catch {}
      }
      summary.scenarios.push({ scenario: sc.name, pass, screenshot: shot, consoleErrors: [...scenarioErrors], note });
    }

    summary.extensionId = extId;
    summary.totalConsoleErrors = consoleErrors.length;
    summary.ok = summary.scenarios.every(s => s.pass) && consoleErrors.length === 0;
  } catch (err) {
    summary.error = String((err && err.message) || err);
  } finally {
    if (context) await context.close();
  }

  try {
    mkdirSync(artifactsDir, { recursive: true });
    writeFileSync(resolve(artifactsDir, 'summary.json'), JSON.stringify(summary, null, 2));
  } catch {}

  return summary;
}
