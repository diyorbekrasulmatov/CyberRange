import type { CauseId, CredClient, Service, World, WorldConfig } from './types';
import { buildEstate, buildUsers, baseRules, userDevice } from './company';
import { DAY, emit, EPOCH, HOUR, journal, MIN, nextId, notify, rand, randInt, say, schedule } from './core';
import { attempt, changePassword, unlock } from './auth';
import { advance } from './jobs';
import { nudgeClients, plantIntrusion, plantSso, plantTask, SARAH, startGuessing } from './faults';

export const CAUSE_IDS: CauseId[] = ['wifi', 'task', 'sso', 'intrusion'];

/** The case number alone decides the hidden cause, before the first event is generated. */
export function causeForSeed(seed: number): CauseId {
  const t = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return CAUSE_IDS[(t >>> 13) % 4]!;
}

const service = (id: string, name: string, kind: Service['kind'], hostId: string, config: Service['config'] = {}): Service =>
  ({ id, name, kind, hostId, running: true, autoStart: true, config: { ...config }, active: { ...config }, cache: {} });

function baseWorld(config: WorldConfig): World {
  const start = EPOCH - 3 * DAY + 17 * HOUR; // Friday 17:00
  const users = buildUsers(start - 30 * DAY);
  const { devices, ports } = buildEstate(users);
  const services: Record<string, Service> = {};
  for (const s of [
    service('dir-DC01', 'Directory service (DC01)', 'directory', 'DC01'),
    service('dir-DC02', 'Directory service (DC02)', 'directory', 'DC02'),
    service('radius', 'Network Policy Server', 'radius', 'NPS01'),
    service('sso', 'Single sign-on gateway', 'sso', 'SSO01', { cacheTtlMin: 15, clearOnPasswordChange: true }),
    service('spooler', 'Print Spooler', 'spooler', 'PRINT01'),
    service('mail', 'Mail transport', 'mail', 'MAIL01'),
    service('backup', 'Backup engine', 'backup', 'BKP01'),
    service('ledger', 'Ledger application', 'app', 'FIN-APP01'),
  ]) services[s.id] = s;

  const w: World = {
    schema: 2, config, rng: config.seed | 0, seq: 1000, now: start,
    role: config.mode === 'sandbox' ? 'admin' : 'helpdesk',
    users, devices, ports, services,
    fw: { rules: baseRules(), blocked: [], managedOnly: false },
    policy: { threshold: 5, windowMin: 30, durationMin: 0 },
    clients: {}, sessions: [], mail: [], blockedSenders: [], events: [], alerts: [], tickets: [], threads: {}, notices: [],
    evidence: [], journal: [], queue: [], terminal: [], injected: [],
    tasks: {
      'ledger-sync': { id: 'ledger-sync', name: 'AP-Ledger-Sync', hostId: 'FIN-APP01', runAs: 'svc-ledger', version: 1, everySec: 5 * MIN, retries: 2, enabled: true, lastResult: 'success', purpose: 'Copies approved supplier invoices into the ledger', author: 'i.halvorsen' },
      'nightly-backup': { id: 'nightly-backup', name: 'Nightly-Backup', hostId: 'BKP01', runAs: 'svc-backup', version: 1, everySec: 12 * HOUR, retries: 0, enabled: true, lastResult: 'success', purpose: 'Backs up FS01 and FIN-APP01', author: 'k.brandt' },
      'log-rotate': { id: 'log-rotate', name: 'Log-Rotation', hostId: 'SIEM01', runAs: 'svc-scanner', version: 1, everySec: 6 * HOUR, retries: 0, enabled: true, lastResult: 'success', purpose: 'Compresses logs older than 30 days', author: 'h.sato' },
    },
    prints: { 'PRN-1F': { deviceId: 'PRN-1F', jobs: [] }, 'PRN-2F': { deviceId: 'PRN-2F', jobs: [] }, 'PRN-3F': { deviceId: 'PRN-3F', jobs: [] } },
  };
  return w;
}

function addClients(w: World) {
  const morning = EPOCH + 7 * HOUR + 20 * MIN;
  const add = (c: Omit<CredClient, 'id' | 'enabled' | 'burst'>, burst = 2) => {
    const id = `${c.via}-${c.userId}`;
    w.clients[id] = { id, enabled: true, burst, ...c };
    schedule(w, morning + randInt(w, 0, 80 * MIN), { k: 'client', id });
  };
  const people = Object.values(w.users).filter((u) => u.kind === 'employee');
  people.forEach((u, i) => {
    const ws = userDevice(w.devices, u.id, 'workstation')!;
    add({ userId: u.id, via: 'desktop', deviceId: ws.id, version: 1, everySec: randInt(w, 70, 130) * MIN });
    if (i % 3 === 0 || [SARAH, 'd.osei', 'h.boyd'].includes(u.id)) add({ userId: u.id, via: 'sso', deviceId: ws.id, version: 1, everySec: randInt(w, 45, 80) * MIN });
    const ph = userDevice(w.devices, u.id, 'phone');
    if (ph) add({ userId: u.id, via: 'wifi', deviceId: ph.id, version: 1, everySec: randInt(w, 35, 60) * MIN });
  });
  schedule(w, morning + 60, { k: 'task', id: 'ledger-sync' });
  schedule(w, EPOCH + 2 * HOUR, { k: 'task', id: 'nightly-backup' });
  schedule(w, EPOCH + 3 * HOUR, { k: 'task', id: 'log-rotate' });
}

/** Everyday events that look suspicious and are not. */
function backgroundAlerts(w: World) {
  const b = emit(w, { log: 'security', host: 'DC01', code: 4624, userId: 'svc-backup', text: 'svc-backup signed in from BKP01', fields: { Account: 'svc-backup', 'Caller computer': 'BKP01', Protocol: 'Batch' } });
  w.alerts.push({ id: nextId(w, 'AL'), t: w.now, rule: 'R-140', title: 'Service account active outside hours', detail: 'svc-backup signed in to BKP01 at 02:00.', severity: 'low', eventIds: [b.id], userId: 'svc-backup', truth: 'false_positive' });
  const s = emit(w, { log: 'firewall', host: 'FW01', level: 'warning', userId: 'svc-scanner', text: 'SIEM01 contacted 212 internal ports in 60 seconds', fields: { Source: '10.20.10.61', Account: 'svc-scanner', Schedule: 'Weekly authorised scan, Monday 03:00' } });
  w.alerts.push({ id: nextId(w, 'AL'), t: w.now, rule: 'R-220', title: 'Internal port sweep', detail: 'SIEM01 scanned the server network.', severity: 'medium', eventIds: [s.id], userId: 'svc-scanner', truth: 'false_positive' });
}

const typo = (w: World, id: string) => attempt(w, { userId: id, via: 'desktop', deviceId: userDevice(w.devices, id, 'workstation')!.id, version: 0 });
const goto = (w: World, t: number) => advance(w, t - w.now);
const at = (h: number, m: number) => EPOCH + h * HOUR + m * MIN;

export function createWorld(input: WorldConfig): World {
  const config: WorldConfig = { ...input };
  if (config.mode === 'incident' && !config.cause) config.cause = causeForSeed(config.seed);
  const w = baseWorld(config);
  addClients(w);
  if (config.mode === 'incident') return openIncident(w, config.cause!);

  goto(w, EPOCH + 3 * HOUR);
  backgroundAlerts(w);
  if (config.mode === 'career') {
    const kyle = w.users['k.brandt']!;
    kyle.enabled = true;
    w.tasks['nightly-backup']!.runAs = 'k.brandt';
    w.sessions.push({ id: nextId(w, 'SES'), userId: 'k.brandt', kind: 'vpn', ip: '192.0.2.61', origin: 'Home broadband', startedAt: w.now, active: true, reads: 0 });
    goto(w, at(8, 45));
    w.alerts.forEach((a) => (a.verdict = a.truth));
    w.notices = [];
    w.career = {
      player: { name: config.playerName?.trim() || 'Alex Morgan', avatar: config.avatar ?? 0 },
      shift: 1, phase: 'ready', title: 'IT Intern', rep: 40, repStart: 40, coached: [], flags: {}, grades: [], reviews: [],
    };
    return w;
  }
  goto(w, at(9, 0));
  w.notices = [];
  notify(w, 'Sandbox ready', 'Every console is open. Inject something from the Range Console.', 'info', 'sandbox');
  return w;
}

function openIncident(w: World, cause: CauseId): World {
  const sarah = w.users[SARAH]!;
  goto(w, EPOCH - 3 * DAY + 17.4 * HOUR);
  if (cause === 'task') plantTask(w, SARAH);
  if (cause === 'sso') plantSso(w, [SARAH, 'd.osei', 'h.boyd']);
  goto(w, EPOCH - 3 * DAY + 21.7 * HOUR);
  if (cause === 'intrusion') {
    plantIntrusion(w, SARAH);
    journal(w, 'world', 'An outsider signed in to the VPN as Sarah from 203.0.113.77 and settled in.');
  }
  goto(w, EPOCH + 3 * HOUR);
  backgroundAlerts(w);
  goto(w, at(7, 55));
  typo(w, 'p.novak');
  goto(w, at(8, 15));
  if (cause === 'sso') changePassword(w, w.users['d.osei']!, 'd.osei', true);
  typo(w, 'y.mori');
  goto(w, at(8, 31));
  changePassword(w, sarah, SARAH, cause !== 'wifi');
  journal(w, 'world', 'Sarah changed her password on her laptop.');
  nudgeClients(w, SARAH, 'desktop', 25);
  nudgeClients(w, SARAH, 'wifi', 95);
  nudgeClients(w, SARAH, 'sso', 110);
  if (cause === 'sso') nudgeClients(w, 'd.osei', 'sso', 130);
  if (cause === 'intrusion') startGuessing(w, SARAH, ['g.lindholm', 'o.tran', 'b.costa']);
  goto(w, at(8, 32));
  typo(w, SARAH); // one honest slip, as a red herring
  goto(w, at(8, 46));
  unlock(w, sarah, 'j.reed');
  journal(w, 'world', 'Julian on the help desk unlocked her account without looking for a cause.');
  goto(w, at(8, 50));
  if (cause === 'sso') {
    changePassword(w, w.users['h.boyd']!, 'h.boyd', true);
    nudgeClients(w, 'h.boyd', 'sso', 9 * MIN);
  }
  goto(w, at(9, 5) + Math.floor(rand(w) * 60));

  w.notices = [];
  w.threads = {};
  w.tickets.push({
    id: 'INC-2041', def: 'lockout', title: 'Locked out again after password change', requester: SARAH, priority: 'P2',
    body: 'Hi, I changed my password first thing this morning like the reminder said. Since then I keep getting locked out. Julian unlocked me around quarter to nine and it worked for a few minutes, then locked again. I have a supplier payment run due today. Sarah, Accounting, ext 214',
    openedAt: w.now, due: w.now + 3 * HOUR, status: 'open', notes: [], reopened: 0,
  });
  w.case = { engaged: ['helpdesk'], handoffs: [], hintLevels: {}, hintsUsed: 0, hintLog: [], relocks: 0, prematureClosures: 0, violations: [], exposure: 0, facts: [] };
  journal(w, 'world', 'Ticket INC-2041 opened.');
  say(w, 'j.reed', 'j.reed', "Morning! Sarah's ticket is yours. I unlocked her at 08:46 and it came straight back, so there's more to it. I'm on the walk-up counter if you need me.");
  say(w, SARAH, SARAH, "Hi, it's Sarah from Accounting, on my desk phone because the laptop won't let me in. Can you help?");
  notify(w, 'New ticket: INC-2041', 'Sarah Mitchell is locked out again.', 'info', 'tickets');
  if (cause === 'sso') schedule(w, w.now + 18 * MIN, { k: 'consequence', id: 'more-lockouts' });
  return w;
}
