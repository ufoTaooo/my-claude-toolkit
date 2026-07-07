// ─────────────────────────────────────────────────────────────────────────────
// Example scenarios for the "Tab Out" Edge extension's cross-window categories.
//
// This file is what a consuming project supplies via `--scenarios`. It shows the
// shape the harness expects: an optional `setup(ctx)` plus a `scenarios` array of
// { name, screenshot?, run(ctx) }. Copy this as a template for your own
// extension's scenarios.
//
//   node harness/run.mjs \
//     --ext /path/to/tab-out-edge/extension \
//     --scenarios examples/tab-out-scenarios.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { resolve } from 'node:path';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const SELECT_MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

// Selectors / SW helpers specific to the Tab Out dashboard.
const chip = id => `.page-chip[data-tab-id="${id}"]`;
const catChip = (title, id) => `[data-drop-category="${title}"] .cat-chip[data-tab-id="${id}"]`;
const groupsByTitle = (ctx, title) => ctx.swEval(t => chrome.tabGroups.query({ title: t }), title);
const tabInfo = (ctx, id) => ctx.swEval(async i => {
  const t = await chrome.tabs.get(i);
  return { windowId: t.windowId, groupId: t.groupId };
}, id);

export async function setup(ctx) {
  // Deterministic file:// tabs (group under "local-files", commit instantly).
  const dir = mkdtempSync(resolve(tmpdir(), 'tabout-tabs-'));
  const urls = [];
  for (let i = 0; i < 4; i++) {
    const p = resolve(dir, `tab${i}.html`);
    writeFileSync(p, `<!doctype html><title>Tab ${i}</title><h1>Tab ${i}</h1>`);
    urls.push('file://' + p);
  }

  // The dashboard uses window.prompt (new category) and window.confirm (delete).
  ctx.page.on('dialog', async d => {
    if (d.type() === 'prompt') await d.accept('Work');
    else await d.accept();
  });

  const ids = await ctx.swEval(async (u) => {
    const winA = await chrome.windows.create({ url: u[0] });
    await chrome.tabs.create({ windowId: winA.id, url: u[1] });
    const winB = await chrome.windows.create({ url: u[2] });
    await chrome.tabs.create({ windowId: winB.id, url: u[3] });
    await new Promise(r => setTimeout(r, 800)); // let file:// navigations commit
    const fileIds = async wid => (await chrome.tabs.query({ windowId: wid }))
      .filter(t => (t.url || t.pendingUrl || '').startsWith('file://')).map(t => t.id);
    return { winA: winA.id, winB: winB.id, aTabs: await fileIds(winA.id), bTabs: await fileIds(winB.id) };
  }, urls);

  await ctx.openDashboard('index.html');
  return ids;
}

export const scenarios = [
  {
    name: 'S1 cross-window no-move',
    screenshot: '[data-drop-category="Work"]',
    async run(ctx) {
      const { winB, bTabs } = ctx.state;
      const bTab = bTabs[0];
      await ctx.page.waitForSelector(chip(bTab), { timeout: 15000 });
      await ctx.page.click(chip(bTab), { modifiers: [SELECT_MOD] });
      await ctx.page.waitForSelector('#selectionBar', { state: 'visible' });
      await ctx.page.click('[data-sel-action="new"]');
      await ctx.page.waitForSelector('[data-drop-category="Work"]', { timeout: 15000 });

      const info = await tabInfo(ctx, bTab);
      ctx.assert(info.windowId === winB, `tab left its window (${info.windowId} !== ${winB})`);
      const gB = await groupsByTitle(ctx, 'Work');
      ctx.assert(gB.some(g => g.windowId === winB), 'no "Work" group in window B');
      ctx.assert((await ctx.page.locator(catChip('Work', bTab)).count()) === 1, 'tab not in Work card');
      ctx.assert(await ctx.page.locator('[data-drop-category="Work"]').first().isVisible(), 'Work card not visible');
    },
  },
  {
    name: 'S2 cross-window aggregation',
    screenshot: '[data-drop-category="Work"]',
    async run(ctx) {
      const { aTabs, bTabs } = ctx.state;
      const aTab = aTabs[0];
      await ctx.page.waitForSelector(chip(aTab), { timeout: 15000 });
      await ctx.page.click(chip(aTab), { modifiers: [SELECT_MOD] });
      await ctx.page.waitForSelector('#selectionBar', { state: 'visible' });
      await ctx.page.click('[data-sel-action="assign-toggle"]');
      await ctx.page.click('[data-sel-assign="Work"]');
      await ctx.page.waitForFunction(() => document.querySelectorAll('[data-drop-category="Work"]').length === 1);

      ctx.assert((await ctx.page.locator('[data-drop-category="Work"]').count()) === 1, 'expected exactly 1 Work card');
      const groups = await groupsByTitle(ctx, 'Work');
      ctx.assert(groups.length === 2, `expected 2 native Work groups, got ${groups.length}`);
      const hasA = await ctx.page.locator(catChip('Work', aTabs[0])).count();
      const hasB = await ctx.page.locator(catChip('Work', bTabs[0])).count();
      ctx.assert(hasA === 1 && hasB === 1, 'Work card missing a tab from one window');
    },
  },
  {
    name: 'S3 delete keeps tabs',
    screenshot: '[data-domain-id]',
    async run(ctx) {
      const watched = [ctx.state.aTabs[0], ctx.state.bTabs[0]];
      await ctx.page.click('[data-drop-category="Work"] [data-action="delete-category"]');
      await ctx.page.waitForFunction(() => document.querySelectorAll('[data-drop-category="Work"]').length === 0);

      const groups = await groupsByTitle(ctx, 'Work');
      ctx.assert(groups.length === 0, `Work groups still exist: ${groups.length}`);
      for (const id of watched) {
        const info = await tabInfo(ctx, id);
        ctx.assert(info.groupId === -1, `tab ${id} still grouped (${info.groupId})`);
      }
    },
  },
];

export default { setup, scenarios };
