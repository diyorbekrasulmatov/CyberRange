import type { Locator } from '@playwright/test';
import { expect, Game, test } from './helpers';

/**
 * Presses every distinct button on every tab of an app and reports those that change nothing visible.
 * Moving the clock or an old toast fading does not count as a response.
 */
async function press(w: Locator, seen: string[]) {
  return w.evaluate(async (win, done) => {
    const seen = new Set(done);
    let rows = 0;
    for (const b of win.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')) {
      if (b.closest('.titlebar') || b.matches('[role=tab], [aria-pressed=true], [aria-current=true], [aria-selected=true]')) continue;
      const text = (b.innerText || b.getAttribute('aria-label') || '').trim().split('\n')[0]!;
      if (seen.has(text) || text === 'Save and return to menu') continue;
      if (b.closest('.list') && ++rows > 3) continue;
      let changed = false;
      const o = new MutationObserver((list) => {
        for (const m of list) {
          const el = m.target instanceof Element ? m.target : m.target.parentElement!;
          if (el.closest('.clock')) continue;
          if (el.closest('.toasts') && !m.addedNodes.length) continue;
          changed = true;
        }
      });
      o.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      b.click();
      for (let i = 0; i < 20 && !changed; i++) await new Promise((r) => setTimeout(r, 25));
      o.disconnect();
      return { text, changed };
    }
    return null;
  }, seen);
}

async function crawl(g: Game, app: string) {
  const dead: string[] = [];
  const count = await (await g.open(app)).getByRole('tab').count();
  let pressed = 0;
  for (let i = 0; i < Math.max(1, count); i++) {
    const seen: string[] = [];
    for (let n = 0; n < 60; n++) {
      const w = await g.open(app);
      if (count) await w.getByRole('tab').nth(i).click();
      const r = await press(w, seen);
      if (!r) break;
      seen.push(r.text);
      pressed++;
      if (!r.changed) dead.push(`${app}, tab ${i}: ${r.text}`);
      while (await g.page.locator('dialog[open]').count()) await g.page.keyboard.press('Escape');
    }
  }
  return { dead, pressed };
}

for (const app of ['Range Console', 'Chat', 'Directory', 'Event Viewer', 'Servers', 'Network', 'SIEM', 'Handbook', 'Settings']) {
  test(`no dead controls: ${app}`, async ({ page }) => {
    const g = new Game(page);
    await g.sandbox();
    const { dead, pressed } = await crawl(g, app);
    expect(dead).toEqual([]);
    expect(pressed).toBeGreaterThan(1);
  });
}
for (const app of ['Case File', 'Tickets']) {
  test(`no dead controls: ${app}`, async ({ page }) => {
    const g = new Game(page);
    await g.incident(1);
    const { dead, pressed } = await crawl(g, app);
    expect(dead).toEqual([]);
    expect(pressed).toBeGreaterThan(2);
  });
}

test('the dead control check notices a button that does nothing', async ({ page }) => {
  const g = new Game(page);
  await g.sandbox();
  const w = await g.open('Settings');
  await w.locator('.pane').evaluate((pane) => { const b = document.createElement('button'); b.textContent = 'Planted'; pane.after(b); });
  expect((await crawl(g, 'Settings')).dead).toEqual(['Settings, tab 0: Planted']);
});
