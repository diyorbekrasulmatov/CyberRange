// Visual review helper: node tests/e2e/shots.mjs <baseUrl> <outDir> [filter]
// Menu, busy desktop, network map and debrief, in both themes, at three sizes. Every picture gets its own browser context.
import { gunzipSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [url, out, filter = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const executablePath = process.env.CHROMIUM_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch(executablePath ? { executablePath } : undefined);
const errors = [];
const SIZES = { laptop: { width: 1366, height: 768 }, desktop: { width: 1920, height: 1080 }, phone: { width: 390, height: 844 } };
const fixture = (n) => JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/${n}.json.gz`, import.meta.url))).toString());

/** Writes real saves into the browser before the app opens them. */
const seed = (page, saves) => page.evaluate((all) => new Promise((done, fail) => {
  const r = indexedDB.open('cyberrange', 1);
  r.onsuccess = () => {
    const tx = r.result.transaction(Object.keys(all), 'readwrite');
    for (const [store, file] of Object.entries(all)) tx.objectStore(store).put(file, 'current');
    tx.oncomplete = () => { r.result.close(); done(); };
    tx.onerror = () => fail(tx.error);
  };
}), saves);

const SCREENS = {
  menu: async (g) => { await seed(g.p, { incident: fixture('v1-incident-open'), career: fixture('v1-career-shift3') }); await g.p.reload(); await g.btn('Continue career').waitFor(); },
  desktop: async (g) => {
    await g.newCase('1');
    await g.open('Tickets'); await g.btn('Call back on the directory number').click();
    await g.open('Chat'); await g.btn('Where did you change your password?').click();
    await g.p.getByRole('button', { name: /Pin as evidence/ }).last().click();
    await g.open('Case File'); await g.p.getByRole('tab', { name: /Handoffs/ }).click(); await g.p.getByRole('region', { name: 'Case File' }).getByLabel('Note').fill('Locked again after 08:46. She changed the password on her laptop only.'); await g.btn('Send handoff').click();
  },
  map: async (g) => {
    await g.btn('New sandbox').click(); await g.btn('Skip').click();
    await g.btn('Inject Floor 2 uplink down').click();
    await g.open('Network'); if (!g.phone) await g.btn('Maximize Network').click();
    await g.p.getByLabel('Trace a device').fill('PRN-2F'); await g.btn('Trace').click(); await g.p.waitForTimeout(700);
  },
  debrief: async (g) => { await seed(g.p, { incident: fixture('v1.1-debrief') }); await g.p.reload(); await g.p.getByRole('button', { name: /^Continue case/ }).click(); await g.btn('Skip').click().catch(() => undefined); await g.open('Debrief'); await g.p.getByRole('tab', { name: 'Report' }).click(); },
};
const jobs = Object.keys(SCREENS).flatMap((s) => Object.keys(SIZES).flatMap((z) => ['light', 'dark'].map((t) => [s, z, t]))).filter((j) => j.join('-').includes(filter));
async function work() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [screen, size, theme] = j;
    const name = j.join('-');
    const ctx = await browser.newContext({ viewport: SIZES[size], colorScheme: theme, deviceScaleFactor: Number(process.env.SCALE ?? 1) });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
    const btn = (n) => p.getByRole('button', { name: n, exact: true });
    const g = { p, btn, phone: size === 'phone',
      open: async (t) => { await p.locator('.start').click(); await p.locator('.start-menu').getByRole('button', { name: t, exact: true }).click(); await p.waitForTimeout(120); },
      newCase: async (n) => { await p.getByText('Play a specific case number').click(); await p.getByLabel('Case number', { exact: true }).fill(n); await btn('New case').click(); await btn('Skip').click(); } };
    try { await p.goto(url); await btn('New case').waitFor(); await SCREENS[screen](g); await p.waitForTimeout(250); } catch (e) { errors.push(`${name} FAILED: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); }
    await p.screenshot({ path: `${out}/${name}.png` });
    await ctx.close();
  }
}
await Promise.all([1, 2, 3, 4, 5, 6].map(work));
console.log('errors:', JSON.stringify(errors, null, 1));
await browser.close();
