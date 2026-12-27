import { expect, Game, test } from './helpers';

const WATCH = 'The 15-minute watch passed';
const SIGNIN = 'Sarah confirmed that she can sign in';
const ALERTS = 'Every alert about Sarah has a verdict';
const ID = "Confirmed Sarah's identity with a strong check";
const UNLOCK = "Unlocked Sarah's account";
const RIGHT = { single: 'One account, no wider effect', several: 'Several accounts affected', compromise: 'Confirmed account compromise', none: 'No sign of data exposure', read: 'Mailbox data was read by an outsider' };

async function debrief(g: Game, headline: string) {
  const d = g.win('Debrief');
  await expect(d.getByRole('heading', { name: headline })).toBeVisible();
  const score = Number(await d.locator('.score strong').innerText());
  await g.snap(`debrief-${headline.split(' ')[0]}`);
  return { d, score };
}
async function triageAll(g: Game) {
  const s = await g.open('SIEM');
  for (const [title, verdict] of [['Service account active outside hours', 'false'], ['Internal port sweep', 'false'], ['Repeated account lockout', 'true']] as const) {
    await s.getByRole('button', { name: `Mark ${verdict} positive: ${title}` }).click();
  }
  await s.getByRole('button', { name: 'Pin as evidence: Repeated account lockout' }).click();
  return s;
}

test('stale phone password: all four roles, solved cleanly', async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  await g.verify();
  await g.ask('Sarah Mitchell', 'Where did you change your password?', true);
  await g.handoff('Systems Admin');
  const lock = await g.pinEvent('DC01', 'id:4740 user:s.mitchell');
  expect(await g.field(lock, 'Caller computer')).toBe('NPS01');
  const radius = await g.pinEvent('NPS01', 'id:6273 user:s.mitchell');
  const mac = await g.field(radius, 'Calling station');
  await g.handoff('Network Admin');
  const n = await g.open('Network');
  await n.getByLabel('Trace a device').fill(mac);
  await g.btn('Trace', n).click();
  await expect(n.locator('.trace')).toContainText('AP-2F-EAST');
  await expect(n.locator('.react-flow__node[data-id="PHN-SMITCHELL"]')).toBeVisible();
  await n.getByRole('button', { name: /Pin as evidence: trace/ }).click();
  await g.ask('Sarah Mitchell', 'Please update the saved Wi-Fi password on your phone');
  await g.role('Help Desk');
  await g.unlock('Sarah Mitchell');
  await g.watch('Passed');
  await expect(await g.ask('Sarah Mitchell', 'Can you try signing in now?')).toContainText('everything looks normal');
  await g.handoff('SOC Analyst');
  await triageAll(g);
  await g.close('A personal device still using the old password', RIGHT.single, RIGHT.none, { actions: [ID, UNLOCK, "Had the saved Wi-Fi password on Sarah's phone updated"], checks: [WATCH, SIGNIN, ALERTS], summary: 'Her phone still had the old Wi-Fi password and kept failing at NPS01. She updated it, we unlocked the account, and the watch passed without another failure.' });
  const { d, score } = await debrief(g, 'Her phone never got the memo');
  expect(score).toBe(100);
  await g.tab(d, 'Timeline');
  await expect(d.locator('.timeline')).toContainText('Sarah changed her password on her laptop');
  await g.tab(d, /Clues/);
  await expect(d.getByText('Missed', { exact: true })).toHaveCount(0);
  await g.tab(d, 'Replay');
  await d.getByLabel(/^Step/).fill('0');
  await expect(d.getByText('The case opens')).toBeVisible();
  await expect(d.getByText('Still active')).toBeVisible();
});

test('scheduled task: wrong turn, consequence, recovery', async ({ page }) => {
  const g = new Game(page);
  await g.incident(3);
  await g.verify();
  await g.ask('Sarah Mitchell', 'Does anything else sign in with your account?', true);
  await g.handoff('Systems Admin');
  expect(await g.field(await g.pinEvent('DC01', 'id:4740 user:s.mitchell'), 'Caller computer')).toBe('FIN-APP01');
  expect(await g.field(await g.pinEvent('FIN-APP01', 'id:4625'), 'Logon type')).toContain('4 (Batch)');
  let s = await g.open('Servers');
  await g.tab(s, 'Scheduled tasks');
  await s.getByRole('button', { name: 'Pin as evidence: AP-Ledger-Sync' }).click();
  await s.getByRole('button', { name: 'Disable AP-Ledger-Sync' }).click();
  await g.wait(15);
  await g.open('Chat');
  await g.win('Chat').getByRole('button', { name: /Grace Lindholm/ }).click();
  await expect(g.win('Chat').locator('.log')).toContainText('ledger on the finance server stopped updating');
  s = await g.open('Servers');
  await s.getByLabel('Account for AP-Ledger-Sync', { exact: true }).selectOption('svc-ledger');
  await s.getByRole('button', { name: 'Set account for AP-Ledger-Sync' }).click();
  await s.getByRole('button', { name: 'Enable AP-Ledger-Sync' }).click();
  await s.getByRole('button', { name: 'Run now: AP-Ledger-Sync' }).click();
  await expect(s.locator('[data-task="ledger-sync"]')).toContainText('Ready');
  await g.unlock('Sarah Mitchell');
  await g.watch('Passed');
  await g.handoff('SOC Analyst');
  await triageAll(g);
  await g.close('A scheduled task running with an old password', RIGHT.single, RIGHT.none, { actions: [UNLOCK, 'Moved the ledger task to a service account', 'Disabled the ledger task'], checks: [WATCH], summary: 'AP-Ledger-Sync on FIN-APP01 ran as Sarah with her previous password. The scheduled task now runs as svc-ledger, and no sign-in failed during the watch.' });
  const { d, score } = await debrief(g, 'The export that ran as Sarah');
  expect(score).toBeGreaterThan(75);
  await g.tab(d, 'Timeline');
  await expect(d.locator('.timeline')).toContainText('left Finance with a stale ledger');
});

test('misconfigured SSO gateway: several people affected', async ({ page }) => {
  const g = new Game(page);
  await g.incident(7);
  await g.verify();
  await g.ask('Sarah Mitchell', 'Where do you see password prompts?', true);
  await g.handoff('Systems Admin');
  expect(await g.field(await g.pinEvent('DC01', 'id:4740 user:s.mitchell'), 'Caller computer')).toBe('SSO01');
  expect(await g.field(await g.pinEvent('SSO01', 'id:3110 user:s.mitchell'), 'Cache lifetime')).toBe('43200 minutes');
  const s = await g.open('Servers');
  const sso = s.locator('[data-service="sso"]');
  await sso.getByRole('button', { name: 'Restart Single sign-on gateway' }).click();
  await expect(page.locator('.toasts')).toContainText('cache is stored on disk and was kept');
  await sso.getByRole('button', { name: /Pin as evidence/ }).click();
  await sso.getByLabel('Credential cache lifetime (minutes)', { exact: true }).fill('15');
  await sso.getByRole('button', { name: /^Save Credential cache lifetime/ }).click();
  await sso.getByLabel('Clear cached entry when a password changes', { exact: true }).selectOption('On');
  await sso.getByRole('button', { name: /^Save Clear cached entry/ }).click();
  await expect(sso).toContainText('Restart the service to load them');
  await sso.getByRole('button', { name: 'Restart Single sign-on gateway' }).click();
  for (const p of ['Sarah Mitchell', 'Daniel Osei', 'Hannah Boyd']) await g.unlock(p);
  await g.watch('Passed');
  await g.handoff('SOC Analyst');
  const siem = await g.open('SIEM');
  await expect(siem).toContainText('Several accounts locked through SSO01');
  await siem.getByRole('button', { name: 'Pin as evidence: Several accounts locked through SSO01' }).click();
  await g.close('A misconfigured authentication service', RIGHT.several, RIGHT.none, { actions: [UNLOCK, 'Unlocked other affected accounts', "Corrected the SSO gateway's settings and restarted it"], checks: [WATCH], summary: 'The SSO gateway kept replaying cached passwords after a change. We restored its cache settings and restarted it. The watch passed for Sarah.' });
  expect((await debrief(g, 'The gateway with a long memory')).score).toBeGreaterThan(75);
});

test('account takeover: early closure backfires, full containment recovers', async ({ page }) => {
  const g = new Game(page);
  await g.incident(2);
  await g.verify();
  await g.ask('Sarah Mitchell', 'Have you noticed anything unusual lately?', true);
  await g.handoff('Systems Admin');
  const r = await g.pinEvent('NPS01', 'id:6273 user:s.mitchell');
  expect(await g.field(r, 'NAS identifier')).toBe('FW01');
  const ip = await g.field(r, 'Calling station');
  expect(ip).toBe('203.0.113.77');
  await g.handoff('Network Admin');
  const n = await g.open('Network');
  await g.tab(n, 'Firewall and VPN');
  await g.btn('Require managed devices', n).click();
  await g.role('Systems Admin');
  await g.unlock('Sarah Mitchell');
  await g.watch('Passed');
  await g.handoff('SOC Analyst');
  // Nothing links to a proven break-in yet, so the report comes back once. The player files it anyway.
  await g.close('Someone else using or guessing the account', RIGHT.compromise, RIGHT.read, { actions: [UNLOCK, 'Limited VPN sign-in to managed devices'], checks: [WATCH], summary: 'An attacker guessed passwords over the VPN from 203.0.113.77. We restricted the VPN to managed devices and unlocked her account. The watch passed.', accept: true });
  await expect(page.locator('.toasts')).toContainText('reopened');
  await expect(g.win('Debrief')).toHaveCount(0);

  const siem = await g.open('SIEM');
  await g.tab(siem, 'Search');
  await siem.getByLabel('Search all forwarded logs').fill(`ip:${ip} succeeded`);
  await siem.locator('tbody tr').first().click();
  await siem.getByLabel('Event details').getByRole('button', { name: /Pin/ }).click();
  const d = await g.person('Sarah Mitchell');
  await d.getByRole('button', { name: /Pin as evidence: session/ }).click();
  await g.btn('End all sessions', d).click();
  await d.getByRole('button', { name: /^Remove Android device/ }).click();
  await d.getByRole('button', { name: 'Remove inbox rule .' }).click();
  const c = await g.open('Case File');
  await g.tab(c, 'Close case');
  await g.btn('Declare security incident', c).click();
  await g.btn('Declare incident').click();
  await expect(c).toContainText('Management and Finance are informed');
  await g.watch('Passed');
  await g.close('Someone else using or guessing the account', RIGHT.compromise, RIGHT.read, { actions: ["Ended Sarah's open sessions", 'Removed an unknown sign-in approval device', 'Removed an inbox rule', 'Declared a security incident'], checks: [WATCH], summary: 'An attacker guessed her old password, came in over the VPN and read her mail. We ended the sessions, removed the extra device and the inbox rule, and limited the VPN. The second watch passed.' });
  const { d: deb, score } = await debrief(g, 'Somebody else had the old password');
  expect(score).toBeLessThan(90);
  await expect(deb).toContainText('The case was closed too early');
});

test('unlocking alone locks Sarah out again and fails the watch', async ({ page }) => {
  const g = new Game(page);
  await g.incident(1);
  await g.verify();
  await g.unlock('Sarah Mitchell');
  await expect(page.locator('.vitals')).toContainText('not locked');
  await g.watch('Failed');
  await expect(page.locator('.vitals')).toContainText('locked out');
  await expect(g.win('Case File')).toContainText('Why it failed');
  await g.ask('Sarah Mitchell', 'Please update the saved Wi-Fi password on your phone');
  await g.unlock('Sarah Mitchell');
  await g.watch('Passed');
});

test('roles are separated, hints get more specific, early resolve comes back', async ({ page }) => {
  const g = new Game(page);
  await g.incident(3);
  await g.role('Systems Admin');
  const d = await g.open('Directory');
  await expect(d.getByRole('note')).toContainText('Read only');
  await expect(g.btn('Unlock', d)).toBeDisabled();
  await g.role('Help Desk');
  const c = await g.open('Case File');
  await g.tab(c, 'Hints');
  await g.btn('Give me a hint', c).click();
  await g.btn(/^More detail/, c).click();
  await g.btn(/^More detail/, c).click();
  await expect(c.locator('.card')).toHaveCount(3);
  await expect(g.btn(/^More detail/, c)).toBeDisabled();
  await g.verify();
  await g.unlock('Sarah Mitchell');
  const t = await g.resolve(/INC-2041/);
  await expect(page.locator('.toasts')).toContainText('the ticket came back');
  await expect(t).toContainText('In progress');
});
