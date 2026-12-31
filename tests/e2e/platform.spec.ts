import AxeBuilder from '@axe-core/playwright';
import { expect, Game, test } from './helpers';

const axe = async (page: Game['page'], what: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${what}: ${v.id} on ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`)).toEqual([]);
};

test('sandbox: inject, observe, edit, snapshot and restore', async ({ page }) => {
  const g = new Game(page);
  await g.sandbox();
  let c = await g.open('Range Console');
  await expect(c.locator('.strip')).toContainText('48');
  await g.tab(c, /Snapshots/);
  await c.getByLabel('Snapshot name').fill('Clean company');
  await g.btn('Save snapshot', c).click();
  await expect(c.getByText('Clean company')).toBeVisible();
  await g.tab(c, 'Inject faults');
  await c.getByRole('button', { name: 'Inject Stale phone password' }).click();
  await g.wait(15);
  await expect(page.locator('.vitals')).toContainText('1 locked accounts');
  await g.tab(c, 'Live effects');
  await expect(c).toContainText('Account s.mitchell was locked out');
  await expect(await g.ask('Sarah Mitchell', 'Is everything working for you?')).toContainText('locked');

  const n = await g.open('Network');
  await n.locator('.react-flow__node[data-id="AP-1F-LOBBY"]').click();
  await n.getByRole('button', { name: /^Shut down port/ }).click();
  await expect(n.locator('.react-flow__node[data-id="AP-1F-LOBBY"]')).toContainText('Check port');
  const d = await g.person('Yuki Mori');
  await d.getByLabel('Job title').fill('Lead Designer');
  await g.btn('Save profile', d).click();
  await expect(d).toContainText('Lead Designer, reports to');

  c = await g.open('Range Console');
  await g.tab(c, /Snapshots/);
  await c.getByRole('button', { name: 'Restore Clean company' }).click();
  await g.btn('Restore').click();
  await expect(page.locator('.vitals')).toContainText('0 locked accounts');
  await expect(c.locator('.strip')).toContainText('Network faults0', { useInnerText: false });
  await expect(await g.person('Yuki Mori')).toContainText('Brand Designer, reports to');
  await page.reload();
  await expect(page.locator('.vitals')).toContainText('0 locked accounts');
  c = await g.open('Range Console');
  await g.tab(c, /Snapshots/);
  await expect(c.getByText('Clean company')).toBeVisible();
});

test('saves survive a reload and stay separate by mode', { tag: '@cross-browser' }, async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  await g.verify();
  await g.wait(5);
  const s = await g.open('Settings');
  await g.btn('Check replay', s).click();
  await expect(s).toContainText('Identical');
  const print = await s.locator('.mono').innerText();
  const time = await page.locator('.clock b').innerText();
  await page.reload();
  await expect(page.locator('.clock b')).toHaveText(time);
  await expect(g.win('Settings')).toBeVisible();
  await g.btn('Check replay').click();
  await expect(g.win('Settings').locator('.mono')).toHaveText(print);

  await g.btn('Save and return to menu', g.win('Settings')).click();
  await g.btn('New sandbox').click();
  await g.skipTour();
  await g.win('Range Console').getByRole('button', { name: 'Inject Floor 2 uplink down' }).click();
  await page.locator('.start').click();
  await g.btn('Save and return to menu').click();
  await g.btn(/^Continue case/).click();
  await expect(page.locator('.clock b')).toHaveText(time);
  await expect(page.locator('.where')).toContainText('INC-2041');
  const t = await g.open('Tickets');
  await expect(t.getByText('Identity confirmed')).toBeVisible();

  await g.open('Settings');
  await g.btn('Reset to the beginning').click();
  await g.btn('Start again').click();
  await expect(page.locator('.clock b')).toHaveText('09:05');
  await g.open('Tickets');
  await expect(t.getByText('Identity confirmed')).toHaveCount(0);
});

test('windows, taskbar, clock and notifications work with mouse and keyboard', async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  const w = g.win('Case File');
  const box = async () => (await w.boundingBox())!;
  const a = await box();
  await page.mouse.move(a.x + 200, a.y + 15);
  await page.mouse.down();
  await page.mouse.move(a.x + 280, a.y + 75, { steps: 4 });
  await page.mouse.up();
  const b = await box();
  expect(Math.round(b.x - a.x)).toBe(80);
  expect(Math.round(b.y - a.y)).toBe(60);
  await w.locator('.grip').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowDown');
  const k = await box();
  expect(Math.round(k.x - b.x)).toBe(-24);
  expect(Math.round(k.height - b.height)).toBe(24);
  await g.btn('Minimize Case File').click();
  await expect(w).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Open windows' }).getByRole('button', { name: /Case File/ }).click();
  await expect(w).toBeVisible();
  await g.btn('Maximize Case File').click();
  await g.btn('Restore Case File').click();
  await g.btn('Close Case File').click();
  await expect(w).toHaveCount(0);
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.locator('.bell-menu')).toContainText('INC-2041');
  await page.keyboard.press('Escape');
  await expect(page.locator('.bell-menu')).toHaveCount(0);
  const before = await page.locator('.clock b').innerText();
  await page.locator('.clock').click();
  await g.btn(/Run the clock/).click();
  await expect(page.locator('.clock b')).not.toHaveText(before, { timeout: 12_000 });
  await g.btn(/Pause running clock/).click();
});

test('terminal reads and changes the same company as the windows', { tag: '@cross-browser' }, async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  await g.verify();
  const t = await g.open('Terminal');
  const run = async (line: string) => { await t.getByLabel('Command').fill(line); await t.getByLabel('Command').press('Enter'); };
  await run('net user s.mitchell');
  await expect(t.locator('.term-out')).toContainText('Account locked            Yes');
  await run('Unlock-ADAccount s.mitchell');
  await expect(page.locator('.vitals')).toContainText('not locked');
  await run('show ports SW-2F');
  await expect(t.locator('.err').last()).toContainText('Access denied');
  await t.getByLabel('Command').press('ArrowUp');
  await expect(t.getByLabel('Command')).toHaveValue('show ports SW-2F');
});

test('meets automated WCAG 2.1 AA checks: home and incident apps', async ({ page }) => {
  await page.goto('./');
  await page.getByText('Play a specific case number').waitFor();
  await axe(page, 'home');
  const g = new Game(page);
  await g.incident(2);
  for (const app of ['Case File', 'Tickets', 'Chat', 'Directory', 'Terminal', 'Handbook', 'Settings']) { await g.open(app); await page.waitForTimeout(250); await axe(page, app); await g.btn(`Close ${app}`).click(); }
});

for (const app of ['Range Console', 'Event Viewer', 'Servers', 'Network', 'SIEM']) {
  test(`meets automated WCAG 2.1 AA checks: ${app}`, async ({ page }) => {
    const g = new Game(page);
    await g.sandbox();
    const w = await g.open(app);
    await page.waitForTimeout(250);
    const tabs = w.getByRole('tab');
    for (let i = 0; i < Math.max(1, await tabs.count()); i++) { if (await tabs.count()) await tabs.nth(i).click(); await page.waitForTimeout(60); await axe(page, `${app} tab ${i}`); }
  });
}
test('meets automated WCAG 2.1 AA checks: career', async ({ page }) => {
  const g = new Game(page);
  await g.career('Kai Ito');
  await axe(page, 'career');
});

for (const [name, size] of [['phone', { width: 390, height: 844 }], ['small laptop', { width: 1024, height: 640 }]] as const) {
  test(`fits a ${name} screen at 125% text without sideways scrolling`, { tag: '@cross-browser' }, async ({ page }) => {
    await page.setViewportSize(size);
    const g = new Game(page);
    await g.incident(1);
    const s = await g.open('Settings');
    await s.getByLabel('125%').check();
    for (const app of ['Case File', 'Tickets', 'Chat', 'Directory', 'Settings']) {
      const w = await g.open(app);
      const over = await w.locator('.pane, .content').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className} ${e.scrollWidth}>${e.clientWidth}`));
      expect(over, app).toEqual([]);
      const b = (await w.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(size.width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  });
}

for (const [name, size] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]] as const) {
  test(`the network map shows every device with a margin on a ${name} screen`, { tag: '@cross-browser' }, async ({ page }) => {
    await page.setViewportSize(size);
    const g = new Game(page);
    await g.incident(1);
    await g.role('Network Admin');
    const n = await g.open('Network');
    await n.getByLabel('Trace a device').fill('PHN-SMITCHELL');
    await g.btn('Trace', n).click();
    await expect(n.locator('.react-flow__node').filter({ hasText: 'PHN-SMITCHELL' })).toBeVisible();
    const margin = () => n.locator('.flow').evaluate((box) => {
      const b = box.getBoundingClientRect();
      return Math.min(...[...box.querySelectorAll('.react-flow__node')].flatMap((e) => { const r = e.getBoundingClientRect(); return [r.left - b.left, b.right - r.right, r.top - b.top, b.bottom - r.bottom]; }));
    });
    await expect.poll(margin).toBeGreaterThan(4);
  });
}
