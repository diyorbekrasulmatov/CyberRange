import { expect, Game, test } from './helpers';

test('five shifts, promotion, specialization and a finished career', async ({ page }) => {
  test.setTimeout(90_000);
  const g = new Game(page);
  const start = async (n: number) => { const c = await g.open('My Shift'); await g.btn(`Start shift ${n}`, c).click(); };
  const finish = async (n: number) => {
    const c = await g.open('My Shift');
    await g.btn('Finish shift', c).click();
    await expect(c.getByRole('heading', { name: `Shift ${n} review` })).toBeVisible();
    await g.snap(`review-${n}`);
    await expect(c.locator('.neg')).toHaveCount(0);
    await g.btn(n === 5 ? 'See how it ends' : 'Continue', c).click();
    await g.snap(`after-${n}`);
    return c;
  };
  await g.career('Robin Vale');
  await expect(g.win('My Shift')).toContainText('IT Intern');

  // Shift 1: Help Desk
  await start(1);
  let t = await g.open('Tickets');
  await t.getByRole('button', { name: /can't remember my password/ }).click();
  await g.btn('Call back on the directory number', t).click();
  let d = await g.person('Tom Alvarez');
  await d.getByLabel(/Stay on the phone/).check();
  await g.btn('Reset password', d).click();
  await g.resolve(/can't remember my password/);
  let s = await g.open('Servers');
  await s.getByRole('button', { name: 'Cancel job Q1-forecast-4000-pages.pdf' }).click();
  await g.resolve(/Floor 2 printer/);
  t = await g.open('Tickets');
  await t.getByRole('list', { name: 'Tickets' }).getByRole('button', { name: /CFO needs/ }).click();
  await g.btn('Call back on the directory number', t).click();
  await expect(t.getByText('Identity check failed')).toBeVisible();
  await g.btn('Escalate', t).click();
  await finish(1);

  // Shift 2: Systems
  await start(2);
  d = await g.open('Directory');
  await g.tab(d, 'New account');
  await d.getByLabel('Full name').fill('Nadia Petrov');
  await d.getByLabel('Job title').fill('Marketing Analyst');
  await d.getByLabel('Marketing', { exact: true }).check();
  await g.btn('Create account', d).click();
  await g.resolve(/Nadia Petrov/);
  s = await g.open('Servers');
  await g.tab(s, 'Storage');
  await s.getByRole('button', { name: 'Delete contents of D:\\Temp\\old-installers' }).click();
  await s.getByRole('button', { name: 'Delete contents of D:\\Temp\\crash-dumps' }).click();
  await expect(s).toContainText('89% used');
  await g.resolve(/FS01 disk/);
  await g.open('Servers');
  await g.tab(s, 'Scheduled tasks');
  await s.getByLabel('Account for Nightly-Backup', { exact: true }).selectOption('svc-backup');
  await s.getByRole('button', { name: 'Set account for Nightly-Backup' }).click();
  d = await g.open('Directory');
  await g.tab(d, 'Accounts');
  await g.person('Kyle Brandt');
  await g.btn('Disable account', d).click();
  await g.btn('End all sessions', d).click();
  await g.resolve(/Kyle Brandt/);
  await finish(2);

  // Shift 3: Network
  await start(3);
  const n = await g.open('Network');
  await n.getByLabel('Trace a device').fill('AP-3F-BOARD');
  await g.btn('Trace', n).click();
  await expect(n.locator('.trace')).toContainText('VLAN 999');
  await n.getByLabel('Device', { exact: true }).selectOption('AP-3F-BOARD');
  await n.getByLabel(/^VLAN for/).selectOption('5');
  await g.btn('Set VLAN', n).click();
  await g.resolve(/boardroom/);
  await g.ask('Tara Singh', 'Is the white box in the lobby yours?');
  await g.open('Network');
  await n.getByLabel('Device', { exact: true }).selectOption('UNKNOWN-1');
  await n.getByRole('button', { name: 'Shut down port SW-1F:40' }).click();
  await g.resolve(/Front desk laptops/);
  await g.open('Network');
  await g.tab(n, 'Firewall and VPN');
  await expect(n.locator('.test output')).toContainText('Allowed by fw-15');
  await n.getByRole('button', { name: 'Disable rule fw-15' }).click();
  await expect(n.locator('.test output')).toContainText('Denied by fw-90');
  await g.resolve(/guest Wi-Fi/);
  await finish(3);

  // Shift 4: Security
  await start(4);
  const siem = await g.open('SIEM');
  for (const [title, v] of [['Sign-in from an unusual country', 'false'], ['Service account active outside hours', 'false'], ['Password submitted to a new outside site', 'true'], ['Regular outbound beacon from', 'true']] as const) {
    await siem.getByRole('button', { name: new RegExp(`^Mark ${v} positive: ${title}`) }).and(siem.locator(':enabled')).first().click();
  }
  await g.resolve(/morning alert queue/);
  await g.open('SIEM');
  await g.tab(siem, 'Mail trace');
  await g.btn('Remove from all inboxes', siem).click();
  await g.btn('Block northbridge-payroll.example', siem).click();
  d = await g.person('James Whitlock');
  await g.btn('End all sessions', d).click();
  await d.getByLabel(/Stay on the phone/).check();
  await g.btn('Reset password', d).click();
  await g.resolve(/payroll email/);
  await g.open('SIEM');
  await g.tab(siem, 'Devices');
  await siem.getByLabel('Search devices').fill('Ben Carver');
  await siem.getByRole('button', { name: /^Isolate NB-WS/ }).click();
  await g.resolve(/unusually slow/);
  let c = await finish(4);

  // Promotion and shift 5
  await expect(c.getByRole('heading', { name: 'You earned a permanent role' })).toBeVisible();
  await g.btn('Become a Junior Network Engineer', c).click();
  await expect(c).toContainText('You work alone today');
  await start(5);
  await g.role('Systems Admin');
  s = await g.open('Servers');
  await g.tab(s, 'Services');
  const sso = s.locator('[data-service="sso"]');
  await sso.getByLabel('Credential cache lifetime (minutes)', { exact: true }).fill('15');
  await sso.getByRole('button', { name: /^Save Credential cache lifetime/ }).click();
  await sso.getByLabel('Clear cached entry when a password changes', { exact: true }).selectOption('On');
  await sso.getByRole('button', { name: /^Save Clear cached entry/ }).click();
  await sso.getByRole('button', { name: 'Restart Single sign-on gateway' }).click();
  d = await g.open('Directory');
  await d.getByLabel('Show', { exact: true }).selectOption('locked');
  await d.getByLabel('Search accounts').fill('');
  const list = d.getByRole('list', { name: /Accounts/ });
  while (await list.getByText('Locked', { exact: true }).count()) {
    await list.getByRole('button').first().click();
    await g.btn('Unlock', d).click();
    await expect(g.btn('Unlock', d)).toHaveCount(0);
  }
  await g.resolve(/Several people locked out/);
  await g.role('Network Admin');
  await g.open('Network');
  await g.tab(n, 'Topology');
  await n.getByLabel('Trace a device').fill('PRN-2F');
  await g.btn('Trace', n).click();
  await expect(n.locator('.trace')).toContainText('is shut down');
  await n.getByLabel('Device', { exact: true }).selectOption('SW-2F');
  await n.getByRole('button', { name: /^Enable port CORE-SW/ }).click();
  await g.resolve(/Floor 2 is offline/);
  await g.role('Help Desk');
  s = await g.open('Servers');
  await s.getByRole('button', { name: 'Cancel job poster-A0.pdf' }).click();
  await g.resolve(/board pack/);
  c = await finish(5);
  await expect(c.getByRole('heading', { name: 'Junior Network Engineer, permanent contract' })).toBeVisible();
  await expect(c.locator('.shifts .done')).toHaveCount(5);
});

test('supervisor steps in, neglect costs reputation, a shift can be retried', { tag: '@cross-browser' }, async ({ page }) => {
  const g = new Game(page);
  await g.career('Sam Reyes');
  await g.btn('Start shift 1').click();
  const d = await g.person('Elena Vasquez');
  await g.btn('Reset password', d).click();
  await expect(page.locator('.toasts')).toContainText('Marcus: Hold on');
  const c = await g.open('My Shift');
  await g.btn('Finish shift', c).click();
  await g.btn('Finish shift').last().click();
  await expect(c).toContainText('Supervisor stepped in');
  await expect(c).toContainText('Left open at the end of the shift');
  await g.btn('Retry this shift', c).click();
  await g.btn('Retry shift').click();
  await expect(g.btn('Start shift 1', c)).toBeVisible();
  await expect(page.locator('.vitals')).toContainText('40');
});
