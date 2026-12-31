import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, Game, test } from './helpers';

const fixture = (n: string) => JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/v1-${n}.json.gz`, import.meta.url))).toString()) as Record<string, unknown>;
/** Writes saves from version 1.0.0 into the browser, the way that version left them. */
async function seed(page: Page, puts: [store: string, key: string, value: unknown][]) {
  await page.goto('./');
  await page.getByRole('button', { name: 'New sandbox' }).waitFor();
  await page.evaluate((all) => new Promise<void>((done, fail) => {
    const r = indexedDB.open('cyberrange', 1);
    r.onsuccess = () => {
      const tx = r.result.transaction([...new Set(all.map((x) => x[0]))], 'readwrite');
      for (const [store, key, value] of all) tx.objectStore(store).put(value, key);
      tx.oncomplete = () => { r.result.close(); done(); };
      tx.onerror = () => fail(tx.error);
    };
  }), puts);
  await page.reload();
}
const box = async (l: Locator) => (await l.boundingBox())!;
const inside = async (page: Page) => page.evaluate(() => {
  const a = document.querySelector('.area')!.getBoundingClientRect();
  return [...document.querySelectorAll('.window:not([hidden])')].map((w) => [w.getAttribute('aria-label'), w.getBoundingClientRect()] as const)
    .filter(([, r]) => r.left < a.left - 1 || r.top < a.top - 1 || r.right > a.right + 1 || r.bottom > a.bottom + 1).map(([n]) => n);
});

test('floor 2 outage: map, ping and tracert agree, and a snapshot brings PRN-2F back', async ({ page }) => {
  const g = new Game(page);
  await g.sandbox();
  let c = await g.open('Range Console');
  await g.tab(c, /Snapshots/);
  await c.getByLabel('Snapshot name').fill('Clean');
  await g.btn('Save snapshot', c).click();
  await g.tab(c, 'Inject faults');
  await c.getByRole('button', { name: 'Inject Floor 2 uplink down' }).click();
  const n = await g.open('Network');
  const node = (id: string) => n.locator(`.react-flow__node[data-id="${id}"]`);
  await expect(node('SW-2F')).toContainText('Check port');
  await expect(node('PRN-2F')).toContainText('Unreachable');
  await expect(node('PRN-1F')).not.toContainText('Unreachable');
  await node('PRN-2F').click();
  await expect(n.getByLabel('Device details')).toContainText('The path to it is broken further up');
  const t = await g.open('Terminal');
  const run = async (line: string) => { await t.getByLabel('Command').fill('clear'); await t.getByLabel('Command').press('Enter'); await t.getByLabel('Command').fill(line); await t.getByLabel('Command').press('Enter'); return t.locator('.term-out').innerText(); };
  expect(await run('ping PRN-1F')).toContain('received 2');
  for (const line of ['ping PRN-2F', 'tracert PRN-2F', 'trace PRN-2F']) expect(await run(line)).not.toMatch(/CORE-SW:\d|shut ?down|powered off/i);
  expect(await run('ping PRN-2F')).toContain('received 0');
  c = await g.open('Range Console');
  await g.tab(c, /Snapshots/);
  await c.getByRole('button', { name: 'Restore Clean' }).click();
  await g.btn('Restore').click();
  await g.open('Terminal');
  expect(await run('ping PRN-2F')).toContain('received 2');
  await g.open('Network');
  await expect(node('PRN-2F')).not.toContainText('Unreachable');
});

test('phone updated while locked: no claim of access until the unlock, then the watch passes', async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  await g.verify();
  const said = await g.ask('Sarah Mitchell', 'Please update the saved Wi-Fi password on your phone');
  await expect(said).toContainText('will not connect yet');
  await expect(page.locator('.vitals')).toContainText('locked out');
  const c = await g.open('Case File');
  await g.tab(c, 'Verify');
  await expect(c).toContainText('Ask Sarah in Chat to try signing in');
  await g.unlock('Sarah Mitchell');
  await g.watch('Passed');
  await expect(await g.ask('Sarah Mitchell', 'Can you try signing in now?')).toContainText('everything looks normal');
  await expect(page.locator('.vitals')).toContainText('not locked');
});

test('closing report: filler comes back with reasons, the draft survives a reload, the debrief shows the rationale', async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  await g.verify();
  await g.ask('Sarah Mitchell', 'Please update the saved Wi-Fi password on your phone');
  await g.unlock('Sarah Mitchell');
  await g.watch('Passed');
  await g.handoff('Systems Admin');
  await g.pinEvent('NPS01', 'id:6273 user:s.mitchell');
  await g.handoff('SOC Analyst');
  let c = await g.open('Case File');
  await g.tab(c, 'Close case');
  await c.getByLabel('Root cause').selectOption({ label: 'A personal device still using the old password' });
  await c.getByLabel('Scope').selectOption({ label: 'One account, no wider effect' });
  await c.getByLabel('Data exposure').selectOption({ label: 'No sign of data exposure' });
  await c.getByLabel('Summary').fill('The problem is now resolved and everything is working fine again for the user.');
  await c.getByLabel("Reset Sarah's password").check();
  await g.btn('Close case', c).click();
  const review = c.getByLabel('Review of your report');
  await expect(review).toContainText('link at least one pinned record');
  await expect(review).toContainText(`"Reset Sarah's password" is not in the case record`);
  await expect(review).toContainText('would fit any ticket');
  await expect(g.btn('Submit as it is', c)).toHaveCount(0);
  await page.reload();
  c = await g.open('Case File');
  await g.tab(c, 'Close case');
  await expect(c.getByLabel('Summary')).toHaveValue(/The problem is now resolved/);
  await c.getByLabel("Reset Sarah's password").uncheck();
  await c.getByRole('group', { name: 'Evidence that supports this' }).getByRole('checkbox').first().check();
  await c.getByLabel("Had the saved Wi-Fi password on Sarah's phone updated").check();
  await c.getByLabel('The 15-minute watch passed').check();
  await c.getByLabel('Summary').fill('Her mobile kept trying the old wireless credentials. She replaced them, I unlocked her, and it stayed quiet for fifteen minutes.');
  await g.btn('Close case', c).click();
  const d = g.win('Debrief');
  await g.tab(d, 'Report');
  await expect(d).toContainText('after it had been returned 1 time');
  await expect(d.locator('blockquote')).toContainText('Her mobile kept trying');
  await expect(d).toContainText(/Why the report scored \d+(\.\d)? of 20/);
  await expect(d).toContainText('Done, but not reported');
});

test('a printer queue reports at once what was printed', { tag: '@cross-browser' }, async ({ page }) => {
  const g = new Game(page);
  await g.sandbox();
  await g.win('Range Console').getByRole('button', { name: 'Inject Blocked print queue' }).click();
  const s = await g.open('Servers');
  await g.tab(s, 'Print queues');
  await expect(s).toContainText('A failed document blocks the queue');
  await s.getByRole('button', { name: 'Cancel job Q1-forecast.pdf' }).click();
  await expect(page.locator('.toasts')).toContainText('2 waiting documents printed on PRN-2F');
  await expect(s.locator('.printed')).toContainText('Payslips-March.pdf');
});

test('the theme is remembered and applies everywhere', { tag: '@cross-browser' }, async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const g = new Game(page);
  await g.sandbox();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const s = await g.open('Settings');
  await s.getByLabel('Same as my system').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('the task bar follows the case and a handoff offers a direct switch', { tag: '@cross-browser' }, async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  const brief = page.getByRole('region', { name: 'Current task' });
  await expect(brief).toContainText('Help Desk');
  await expect(brief).toContainText('Confirm that the caller really is Sarah');
  await g.btn('Open Tickets', brief).click();
  await g.verify();
  await expect(brief).toContainText('Ask Sarah what changed');
  await g.ask('Sarah Mitchell', 'Where did you change your password?', true);
  await expect(brief).toContainText('Hand the case to a role');
  await g.btn('Open Case File', brief).click();
  const c = g.win('Case File');
  await expect(c.getByRole('tab', { name: /Handoffs/ })).toHaveAttribute('aria-selected', 'true');
  await c.getByLabel('Note').fill('Locked twice since the change.');
  await g.btn('Send handoff', c).click();
  await expect(page.locator('.toasts')).toContainText('Choose Systems Admin at the top of the screen');
  await g.btn('Switch to Systems Admin', c).click();
  await expect(page.getByRole('group', { name: 'Working as' }).getByRole('button', { name: /^Systems Admin/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(brief).toContainText('Find the lockout in the logs');
});

test('windows snap, restore, stay on screen and keep keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const g = new Game(page);
  await g.incident(1);
  const area = await box(page.locator('.area'));
  const [c, t] = [g.win('Case File'), g.win('Tickets')];
  // The first two windows open side by side.
  const [a, b] = [await box(c), await box(t)];
  expect(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)).toBeLessThanOrEqual(0);
  const start = a;
  // Drag to the left edge, then pull it loose again.
  await page.mouse.move(start.x + 250, start.y + 15);
  await page.mouse.down();
  await page.mouse.move(area.x + 4, area.y + 200, { steps: 5 });
  await expect(page.locator('.ghost')).toBeVisible();
  await page.mouse.up();
  let r = await box(c);
  expect([Math.round(r.x), Math.round(r.width), Math.round(r.height)]).toEqual([0, 683, Math.round(area.height)]);
  await page.mouse.move(r.x + 300, r.y + 15);
  await page.mouse.down();
  await page.mouse.move(r.x + 420, r.y + 60, { steps: 5 });
  await page.mouse.up();
  expect(Math.round((await box(c)).width)).toBe(Math.round(start.width));
  // Keyboard: snap right, back, and never past the edge.
  await c.locator('.grip').focus();
  await page.keyboard.press('Control+ArrowRight');
  expect(Math.round((await box(c)).x)).toBe(683);
  await page.keyboard.press('Control+ArrowDown');
  expect(Math.round((await box(c)).width)).toBe(Math.round(start.width));
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
  expect(await inside(page)).toEqual([]);
  // The menu offers the same.
  await c.locator('.grip').click();
  await g.btn('Left half', c).click();
  r = await box(c);
  expect(Math.round(r.x)).toBe(0);
  // A smaller browser window pulls everything back in.
  await page.setViewportSize({ width: 1024, height: 640 });
  await expect.poll(() => inside(page)).toEqual([]);
  // F6 and closing move the focus to a window, and at last to the Apps button.
  await page.keyboard.press('F6');
  await expect(page.locator('.window:focus, .window :focus')).toHaveCount(1);
  await expect(t).toBeFocused();
  await g.btn('Minimize Tickets').click();
  await expect(c).toBeFocused();
  await g.btn('Close Case File').click();
  await expect(page.locator('.start')).toBeFocused();
  await page.getByRole('navigation', { name: 'Open windows' }).getByRole('button', { name: /Tickets/ }).click();
  await expect(t).toBeFocused();
});

test('unsaved text in a window survives minimizing it', async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  const t = await g.open('Tickets');
  await t.getByLabel('Note').fill('Half a thought');
  await g.btn('Minimize Tickets').click();
  await g.open('Tickets');
  await expect(t.getByLabel('Note')).toHaveValue('Half a thought');
});

test('v1.0 saves: all modes and snapshots open, windows are pulled back on screen', async ({ page }) => {
  await seed(page, [['incident', 'current', fixture('incident-open')], ['career', 'current', fixture('career-shift3')], ['sandbox', 'current', fixture('sandbox')], ['snapshots', 'v1-clean', fixture('snapshot')]]);
  const g = new Game(page);
  await expect(page.getByRole('region', { name: 'Career' })).toContainText('Shift 3 of 5');
  await g.btn('Continue case').click();
  await g.skipTour();
  await expect(page.locator('.where')).toContainText('INC-2041');
  await expect(g.win('Chat')).toBeVisible();
  expect(await inside(page)).toEqual([]);
  const s = await g.open('Settings');
  await g.btn('Check replay', s).click();
  await expect(s).toContainText('Identical');
  await g.btn('Save and return to menu', s).click();

  await g.btn('Continue career').click();
  await g.skipTour();
  await expect(page.locator('.where')).toContainText('Shift 3 of 5');
  await g.open('Settings');
  await g.btn('Restart this shift').click();
  await g.btn('Restart shift').click();
  await expect(g.btn('Start shift 3', await g.open('My Shift'))).toBeVisible();
  await g.btn('Save and return to menu', await g.open('Settings')).click();

  await g.btn('Continue sandbox').click();
  await g.skipTour();
  const c = await g.open('Range Console');
  await g.tab(c, /Snapshots/);
  await c.getByRole('button', { name: 'Restore Clean company' }).click();
  await g.btn('Restore').click();
  await expect(page.locator('.toasts')).toContainText('Restored "Clean company"');
});

test('a case closed in v1.0 keeps its own scoring, and a damaged save does not hide the others', async ({ page }) => {
  await seed(page, [['incident', 'current', fixture('incident-closed')], ['sandbox', 'current', { session: { version: 7, config: { mode: 'sandbox' } }, windows: [], savedAt: 1 }]]);
  const g = new Game(page);
  await expect(page.getByRole('alert')).toContainText('The saved sandbox game could not be read');
  await g.btn('Continue case').click();
  await g.skipTour();
  const d = await g.open('Debrief');
  await g.tab(d, 'Report');
  await expect(d).toContainText('This case was closed in version 1.0');
});

for (const theme of ['light', 'dark'] as const) for (const [name, size] of [['laptop', { width: 1366, height: 768 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`${theme} theme on a ${name}: contrast, map labels and controls`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: theme });
    const axe = async (what: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(r.violations.map((v) => `${what}: ${v.id} on ${v.nodes.map((x) => x.target.join(' ')).slice(0, 4).join(' | ')}`)).toEqual([]);
    };
    await page.goto('./');
    await page.getByRole('button', { name: 'New sandbox' }).waitFor();
    await axe('home');
    const g = new Game(page);
    await g.sandbox();
    await g.win('Range Console').getByRole('button', { name: 'Inject Floor 2 uplink down' }).click();
    const n = await g.open('Network');
    await n.getByLabel('Trace a device').fill('PRN-2F');
    await g.btn('Trace', n).click();
    await expect(n.locator('.react-flow__node[data-id="PRN-2F"]')).toContainText('Unreachable');
    // Measured on screen, after zooming: every name can be read and none is cut off.
    const smallest = () => n.locator('.flow').evaluate((f) => {
      const zoom = new DOMMatrix(getComputedStyle(f.querySelector('.react-flow__viewport')!).transform).a;
      return Math.min(...[...f.querySelectorAll('.node strong')].map((e) => parseFloat(getComputedStyle(e).fontSize) * zoom));
    });
    await expect.poll(smallest).toBeGreaterThanOrEqual(10.5);
    expect(await n.locator('.node').evaluateAll((l) => l.filter((e) => {
      const b = e.getBoundingClientRect(), r = document.createRange();
      return [...e.querySelectorAll('strong, small')].some((x) => { r.selectNodeContents(x); const t = r.getBoundingClientRect(), s = x.getBoundingClientRect(); return t.right > b.right || s.top < b.top || s.bottom > b.bottom; });
    }).map((e) => e.textContent))).toEqual([]);
    for (const b of ['Zoom in', 'Zoom out', 'Show the whole map']) { const r = await box(g.btn(b, n)); expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(36); }
    expect(await n.locator('.flow').evaluate((f) => [...f.querySelectorAll('.react-flow__panel button')].flatMap((b) => {
      const r = b.getBoundingClientRect();
      return [...f.querySelectorAll('.node')].filter((e) => { const q = e.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map((e) => e.textContent);
    }))).toEqual([]);
    await axe('network');
    for (const app of ['Servers', 'SIEM', 'Directory', 'Settings', 'Handbook', 'Terminal', 'Chat', 'Event Viewer']) { await g.open(app); await page.waitForTimeout(80); await axe(app); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  });
}
