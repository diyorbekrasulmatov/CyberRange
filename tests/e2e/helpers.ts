import { expect, test as base, type Locator, type Page } from '@playwright/test';

/** Fails any test in which the app logs an error or throws. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await use();
    expect(errors, 'browser errors').toEqual([]);
  }, { auto: true }],
});
export { expect };

export type Role = 'Help Desk' | 'Systems Admin' | 'Network Admin' | 'SOC Analyst' | 'Range Operator';

export class Game {
  constructor(readonly page: Page) {}
  win(title: string): Locator { return this.page.getByRole('region', { name: title, exact: true }); }
  btn(name: string | RegExp, scope: Locator | Page = this.page) { return scope.getByRole('button', { name, exact: typeof name === 'string' }); }

  async incident(caseNo: number) {
    await this.page.goto('./');
    await this.page.getByText('Play a specific case number').click();
    await this.page.getByLabel('Case number', { exact: true }).fill(String(caseNo));
    await this.btn('New case').click();
    await this.skipTour();
  }
  async sandbox() { await this.page.goto('./'); await this.btn('New sandbox').click(); await this.skipTour(); }
  async career(name: string) { await this.page.goto('./'); await this.page.getByLabel('Your name').fill(name); await this.btn('New career').click(); await this.skipTour(); }
  /** Saves a picture for visual review when SHOTS names a folder. */
  async snap(name: string) { if (process.env.SHOTS) await this.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); }
  async skipTour() { await this.btn('Skip').click(); }

  async role(r: Role) { const b = this.page.getByRole('group', { name: 'Working as' }).getByRole('button', { name: new RegExp(`^${r}`) }); await b.click(); await expect(b).toHaveAttribute('aria-pressed', 'true'); }
  /** Opens an app from the Apps menu and maximizes it, so that nothing covers it. */
  async open(title: string) {
    await this.page.locator('.start').click();
    await this.page.locator('.start-menu').getByRole('button', { name: title, exact: true }).click();
    const w = this.win(title);
    const max = this.btn(`Maximize ${title}`, w);
    if (await max.isVisible()) await max.click();
    return w;
  }
  async tab(w: Locator, name: string | RegExp) { await w.getByRole('tab', { name }).click(); }
  async wait(min: 1 | 5 | 15 | 30) {
    await this.page.locator('.clock').click();
    await this.btn(`${min} min`, this.page.locator('.clock-menu')).click();
    await this.page.locator('.clock').click();
  }
  async handoff(to: Role) {
    const c = await this.open('Case File');
    await this.tab(c, /Handoffs/);
    await c.getByLabel('Hand to').selectOption({ label: to });
    await c.getByLabel('Note').fill('Please continue with the pinned evidence.');
    await this.btn('Send handoff', c).click();
    await this.role(to);
  }
  async ask(person: string, question: string, pin = false) {
    const c = await this.open('Chat');
    await c.getByRole('list', { name: 'People' }).getByRole('button', { name: new RegExp(person) }).click();
    const before = await c.locator('.msg').count();
    await this.btn(question, c).click();
    await expect(c.locator('.msg')).toHaveCount(before + 2);
    if (pin) await c.locator('.msg').last().getByRole('button', { name: /Pin as evidence/ }).click();
    return c.locator('.msg').last();
  }
  async event(server: string, query: string) {
    const e = await this.open('Event Viewer');
    await e.getByLabel('Server').selectOption(server);
    await e.getByLabel('Search events').fill(query);
    await e.locator('tbody tr').first().click();
    return e.getByLabel('Event details');
  }
  async pinEvent(server: string, query: string) { const d = await this.event(server, query); await d.getByRole('button', { name: /Pin/ }).click(); await expect(d.getByRole('button', { name: /Pinned/ })).toBeVisible(); return d; }
  async field(d: Locator, name: string) { return (await d.locator('div', { has: this.page.locator('dt', { hasText: name }) }).locator('dd').last().innerText()).trim(); }
  async person(name: string) {
    const d = await this.open('Directory');
    await d.getByLabel('Search accounts').fill(name);
    await d.getByRole('list', { name: /Accounts/ }).getByRole('button', { name: new RegExp(name) }).first().click();
    return d;
  }
  async unlock(name: string) { const d = await this.person(name); await this.btn('Unlock', d).click(); await expect(this.btn('Unlock', d)).toHaveCount(0); }
  async verify() { const t = await this.open('Tickets'); await this.btn('Call back on the directory number', t).click(); await expect(t.getByText('Identity confirmed')).toBeVisible(); }
  async watch(expected: 'Passed' | 'Failed') {
    const c = await this.open('Case File');
    await this.tab(c, 'Verify');
    await this.btn(/^Start (a new )?watch$/, c).click();
    await this.btn(/^Wait until/, c).click();
    await expect(c.getByText(new RegExp(`^${expected}`)).first()).toBeVisible();
  }
  /** Fills in the whole report. Everything pinned is linked unless `evidence` says otherwise. `accept` files it despite warnings. */
  async close(cause: string, scope: string, exposure: string, r: { actions: string[]; checks: string[]; summary: string; accept?: boolean }) {
    const c = await this.open('Case File');
    await this.tab(c, 'Close case');
    await c.getByLabel('Root cause').selectOption({ label: cause });
    await c.getByLabel('Scope').selectOption({ label: scope });
    await c.getByLabel('Data exposure').selectOption({ label: exposure });
    for (const box of await c.getByRole('group', { name: 'Evidence that supports this' }).getByRole('checkbox').all()) await box.check();
    for (const a of [...r.actions, ...r.checks]) await c.getByLabel(a, { exact: true }).check();
    await c.getByLabel('Summary').fill(r.summary);
    await this.btn('Close case', c).click();
    if (r.accept) await this.btn('Submit as it is', c).click();
  }
  async resolve(ticket: RegExp) {
    const t = await this.open('Tickets');
    await t.getByRole('list', { name: 'Tickets' }).getByRole('button', { name: ticket }).click();
    await this.btn('Mark as resolved', t).click();
    return t;
  }
}
