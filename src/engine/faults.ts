import type { World } from './types';
import { userDevice } from './company';
import { emit, EPOCH, HOUR, MIN, nextId, notify, raiseAlert, randInt, schedule } from './core';
import { attempt, changePassword, clientsOf } from './auth';

/**
 * Faults change real simulated state and nothing else. Incident Mode, Career Mode and the
 * Sandbox all call these same functions, so symptoms always come from the engine.
 */
export const SARAH = 's.mitchell';
export const ATTACK_IP = '203.0.113.77';
export const PHISH_DOMAIN = 'northbridge-payroll.example';
export const TTL_BAD = 43200;

export function nudgeClients(w: World, userId: string, via: string, inSec: number) {
  for (const c of clientsOf(w, userId)) {
    if (c.via !== via || c.hostile) continue;
    const q = w.queue.find((x) => x.job.k === 'client' && x.job.id === c.id);
    if (q) q.at = w.now + inSec;
  }
}

export function plantTask(w: World, userId: string) {
  const t = w.tasks['ledger-sync']!;
  t.runAs = userId;
  t.version = w.users[userId]!.pwdVersion;
  t.author = 'k.brandt';
}

export function plantSso(w: World, userIds: string[], ageSec = 0, change = 'CHG-2291 "reduce directory load"', by = 'k.brandt') {
  const s = w.services['sso']!;
  const bad = { cacheTtlMin: TTL_BAD, clearOnPasswordChange: false };
  Object.assign(s.config, bad);
  Object.assign(s.active, bad);
  for (const id of userIds) s.cache[id] = { version: w.users[id]!.pwdVersion, at: w.now - ageSec };
  emit(w, {
    log: 'audit', host: 'SSO01', level: 'info', clue: 'sso-change', text: `Configuration changed under ${change}`,
    fields: { Service: 'Single sign-on gateway', 'Credential cache lifetime': `15 to ${TTL_BAD} minutes`, 'Clear cache on password change': 'on to off', 'Changed by': by },
  });
}

export function plantIntrusion(w: World, userId: string) {
  const u = w.users[userId]!;
  const v = u.pwdVersion;
  attempt(w, { userId, via: 'vpn', deviceId: 'INTERNET', version: v, ip: ATTACK_IP, hostile: true });
  const hit = [...w.events].reverse().find((e) => e.log === 'vpn' && e.userId === userId);
  if (hit) hit.clue = 'vpn-success';
  u.mfa.push({ id: `mfa-x-${userId}`, label: 'Android device "KX-9" (authenticator)', addedAt: w.now + 120, rogue: true });
  emit(w, { log: 'audit', host: 'DC01', level: 'info', userId, clue: 'rogue-persist', text: `New MFA method registered for ${userId}`, fields: { Method: 'Android device "KX-9"', 'Source IP': ATTACK_IP } });
  u.rules.push({ id: `rule-x-${userId}`, name: '.', action: 'Move messages containing "invoice" or "bank" to RSS Feeds', createdAt: w.now + 300, rogue: true });
  emit(w, { log: 'mail', host: 'MAIL01', level: 'info', userId, clue: 'rogue-persist', text: `Inbox rule "." created for ${userId}`, fields: { Action: 'Move "invoice", "bank" to RSS Feeds', 'Client IP': ATTACK_IP } });
  w.sessions.push({ id: nextId(w, 'SES'), userId, kind: 'webmail', ip: ATTACK_IP, origin: 'Rented server, outside the usual country', startedAt: w.now + 180, active: true, rogue: true, reads: 14 });
  // The weekend stays quiet: the session is only used again on Monday morning.
  schedule(w, w.now < EPOCH ? EPOCH + 7.5 * HOUR : w.now + 5 * MIN, { k: 'rogue' });
}

/** The intruder keeps trying the password that used to work, plus a light spray on colleagues. */
export function startGuessing(w: World, userId: string, others: string[]) {
  w.attack = { ip: ATTACK_IP, moves: 0, gaveUp: false };
  const add = (id: string, everySec: number, burst: number) => {
    const cid = `atk-${id}`;
    w.clients[cid] = { id: cid, userId: id, via: 'vpn', deviceId: 'INTERNET', version: id === userId ? 1 : 0, everySec, burst, enabled: true, ip: ATTACK_IP, hostile: true };
    schedule(w, w.now + randInt(w, 60, 150), { k: 'client', id: cid });
  };
  if (userId) add(userId, 170, 2);
  others.forEach((o) => add(o, 1900, 1));
}

export function lockByTyping(w: World, userId: string) {
  const d = userDevice(w.devices, userId, 'workstation')!;
  for (let i = 0; i < w.policy.threshold; i++) attempt(w, { userId, via: 'desktop', deviceId: d.id, version: 0 });
}

export function jamPrinter(w: World, printerId: string, jobs: [string, string][]) {
  w.prints[printerId]!.jobs = jobs.map(([owner, doc], i) => ({ id: nextId(w, 'JOB'), owner, doc, status: i === 0 ? 'error' : 'queued' }));
  emit(w, { log: 'system', host: 'PRINT01', code: 372, level: 'error', text: `Document "${jobs[0]![1]}" failed to print on ${printerId}. Queue is blocked`, fields: { Printer: printerId, Owner: jobs[0]![0] } });
}

export function wrongVlan(w: World, apId: string) {
  const p = w.ports[w.devices[apId]!.portId!]!;
  p.vlan = 999;
  emit(w, { log: 'audit', host: p.switchId, level: 'warning', text: `Port ${p.id} moved from VLAN 5 to VLAN 999 by automation`, fields: { Port: p.id, Reason: 'MAC seen during port-security sweep', Connected: apId } });
}

export function rogueRouter(w: World) {
  if (w.devices['UNKNOWN-1']) {
    w.ports[w.rogueDhcp!.portId]!.enabled = true;
  } else {
    const id = 'SW-1F:40';
    w.ports[id] = { id, switchId: 'SW-1F', num: 40, vlan: 30, expectedVlan: 30, enabled: true, deviceId: 'UNKNOWN-1', desc: 'Lobby floor box' };
    w.devices['UNKNOWN-1'] = { id: 'UNKNOWN-1', kind: 'rogue', label: 'Unregistered travel router', ip: '192.168.1.1', mac: '02:9A:17:5C:01:E4', portId: id, floor: 1, up: true, isolated: false };
  }
  const affected = ['m.tanaka', 'l.abara', 'c.walsh'].map((u) => userDevice(w.devices, u, 'workstation')!.id);
  w.rogueDhcp = { portId: 'SW-1F:40', affected };
  affected.forEach((d, i) => {
    w.devices[d]!.ip = `192.168.1.${101 + i}`;
    emit(w, { log: 'system', host: d, code: 50036, level: 'warning', text: `Address 192.168.1.${101 + i} leased from unknown DHCP server 192.168.1.1`, fields: { 'DHCP server': '192.168.1.1', 'Server MAC': '02:9A:17:5C:01:E4' }, userId: w.devices[d]!.ownerId! });
  });
}
export function clearRogueDhcp(w: World) {
  for (const id of w.rogueDhcp?.affected ?? []) {
    const d = w.devices[id]!;
    const vlan = w.ports[d.portId!]!.expectedVlan;
    d.ip = `10.20.${vlan}.${200 + (w.rogueDhcp!.affected.indexOf(id))}`;
    emit(w, { log: 'system', host: id, code: 50037, text: `Address renewed: ${d.ip} from CORE-SW`, fields: { 'DHCP server': '10.20.0.2' } });
  }
  delete w.rogueDhcp;
}

export function guestRule(w: World) {
  if (w.fw.rules.some((r) => r.id === 'fw-15')) {
    w.fw.rules.find((r) => r.id === 'fw-15')!.enabled = true;
  } else {
    w.fw.rules.push({ id: 'fw-15', order: 15, src: 'guest', dst: 'any', action: 'allow', enabled: true, note: 'TEMP vendor demo, remove after 20 Feb' });
  }
  emit(w, { log: 'firewall', host: 'FW01', level: 'warning', text: 'Guest device 10.20.60.14 opened a connection to FIN-APP01', fields: { Rule: 'fw-15', Source: 'guest', Destination: 'finance' } });
}

export function radiusDown(w: World) {
  const s = w.services['radius']!;
  s.running = false;
  s.autoStart = false;
  emit(w, { log: 'system', host: 'NPS01', code: 7036, level: 'error', text: 'Network Policy Server entered the stopped state after patching', fields: { Service: s.name, 'Startup type': 'Disabled' } });
  Object.values(w.clients).filter((c) => c.via === 'wifi').slice(0, 6).forEach((c, i) => nudgeClients(w, c.userId, 'wifi', 20 + i * 15));
}

export function floorDown(w: World) {
  const p = w.ports[w.devices['SW-2F']!.portId!]!;
  p.enabled = false;
  emit(w, { log: 'system', host: 'CORE-SW', level: 'critical', text: `Interface ${p.id} administratively down. Floor 2 has lost its uplink`, fields: { Port: p.id, Neighbour: 'SW-2F' } });
}

export function phish(w: World) {
  const to = ['j.whitlock', 'c.dupont', 't.singh', 'b.carver', 'l.abara', 'h.boyd', 'p.novak', 'l.ferreira', 'z.park'];
  to.forEach((u, i) => {
    w.mail.push({
      id: nextId(w, 'MSG'), t: w.now - 1500 + i * 8, from: `it-support@${PHISH_DOMAIN}`, subject: 'Payroll portal moves tonight: confirm your sign-in',
      to: u, clicked: i < 3, submitted: i === 0, purged: false, campaign: 'payroll-portal',
    });
  });
  emit(w, { log: 'mail', host: 'MAIL01', level: 'warning', text: `9 messages delivered from first-seen domain ${PHISH_DOMAIN}`, fields: { Sender: `it-support@${PHISH_DOMAIN}`, Subject: 'Payroll portal moves tonight: confirm your sign-in' } });
  const id = 'j.whitlock';
  const sub = emit(w, { log: 'endpoint', host: userDevice(w.devices, id, 'workstation')!.id, level: 'warning', userId: id, text: `${id} submitted a form on portal.${PHISH_DOMAIN}`, fields: { URL: `https://portal.${PHISH_DOMAIN}/signin`, Browser: 'Managed browser' } });
  w.sessions.push({ id: nextId(w, 'SES'), userId: id, kind: 'webmail', ip: '198.51.100.90', origin: 'Rented server, outside the usual country', startedAt: w.now - 600, active: true, rogue: true, reads: 3 });
  schedule(w, w.now + 4 * MIN, { k: 'rogue' });
  return sub;
}

export function beacon(w: World) {
  const d = userDevice(w.devices, 'b.carver', 'workstation')!;
  const evs = [0, 1, 2, 3].map((i) => emit(w, {
    log: 'endpoint', host: d.id, level: 'warning', t: w.now - 900 + i * 300, userId: 'b.carver',
    text: `${d.id} contacted 198.51.100.200 every 300 seconds from "pdf-converter.exe"`, fields: { Process: 'pdf-converter.exe', Destination: '198.51.100.200:443', Interval: '300 s' },
  }));
  raiseAlert(w, {
    rule: 'R-310', title: `Regular outbound beacon from ${d.id}`, severity: 'high', truth: 'true_positive', userId: 'b.carver',
    detail: 'An unsigned program calls the same outside address every five minutes.', eventIds: evs.map((e) => e.id),
  });
  return d.id;
}

export interface Injection { id: string; label: string; area: 'Accounts' | 'Network' | 'Servers' | 'Security'; effect: string; run: (w: World) => void }
const lateChange = (w: World, id: string, phones: boolean) => changePassword(w, w.users[id]!, id, phones);

export const INJECTIONS: Injection[] = [
  { id: 'wifi', label: 'Stale phone password', area: 'Accounts', effect: "Sarah changes her password but not on her phone. Watch the RADIUS log.", run: (w) => { lateChange(w, SARAH, false); nudgeClients(w, SARAH, 'wifi', 60); } },
  { id: 'task', label: 'Scheduled task on a personal account', area: 'Servers', effect: "AP-Ledger-Sync runs with Sarah's old password.", run: (w) => { plantTask(w, SARAH); lateChange(w, SARAH, true); } },
  { id: 'sso', label: 'SSO credential cache fault', area: 'Servers', effect: 'Everyone who changes a password starts to lock out.', run: (w) => { const ids = [SARAH, 'd.osei', 'h.boyd']; plantSso(w, ids, 2 * HOUR); ids.forEach((i, n) => { lateChange(w, i, true); nudgeClients(w, i, 'sso', 60 + n * 90); }); } },
  { id: 'intrusion', label: 'Account takeover', area: 'Security', effect: "An intruder holds a session on Sarah's mailbox and guesses at the VPN.", run: (w) => { plantIntrusion(w, SARAH); const v = w.users[SARAH]!.pwdVersion; lateChange(w, SARAH, true); startGuessing(w, SARAH, ['g.lindholm', 'o.tran']); w.clients[`atk-${SARAH}`]!.version = v; } },
  { id: 'phish', label: 'Phishing campaign', area: 'Security', effect: 'Nine messages arrive and one person submits their password.', run: (w) => { phish(w); } },
  { id: 'beacon', label: 'Malware beacon', area: 'Security', effect: "Ben Carver's laptop starts calling an outside address.", run: (w) => { beacon(w); } },
  { id: 'apvlan', label: 'Access point in wrong VLAN', area: 'Network', effect: 'AP-3F-BOARD drops off the network.', run: (w) => wrongVlan(w, 'AP-3F-BOARD') },
  { id: 'rogue', label: 'Rogue DHCP router', area: 'Network', effect: 'Three front-office laptops get wrong addresses.', run: rogueRouter },
  { id: 'guest', label: 'Guest network rule', area: 'Network', effect: 'A leftover rule lets guests reach Finance.', run: guestRule },
  { id: 'floor', label: 'Floor 2 uplink down', area: 'Network', effect: 'Everyone on floor 2 loses the network.', run: floorDown },
  { id: 'radius', label: 'RADIUS service stopped', area: 'Servers', effect: 'Wi-Fi and VPN sign-ins fail for everyone.', run: radiusDown },
  { id: 'printer', label: 'Blocked print queue', area: 'Servers', effect: 'One bad document holds up the floor 2 printer.', run: (w) => jamPrinter(w, 'PRN-2F', [['f.moreau', 'Q1-forecast.pdf'], ['b.costa', 'Payslips-March.pdf'], ['g.pugh', 'Rota.docx']]) },
];

export function inject(w: World, id: string): boolean {
  const f = INJECTIONS.find((x) => x.id === id);
  if (!f) return false;
  f.run(w);
  w.injected.push({ id: f.id, t: w.now, label: f.label });
  notify(w, `Injected: ${f.label}`, f.effect, 'warn');
  return true;
}
