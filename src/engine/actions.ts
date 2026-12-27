import type { Action, ActionType, Evidence, PrintJob, Ref, Result, RoleId, World } from './types';
import { GROUPS, ROLE_NAMES } from './company';
import { clock, count, emit, firstName, HOUR, journal, MIN, nameOf, nextId, notify, say, schedule } from './core';
import { activeDc, changePassword, unlock } from './auth';
import { advance, runTask } from './jobs';
import { clearRogueDhcp, inject, rogueRouter, SARAH } from './faults';
import { CAUSES, clueFor, currentStep, phoneClient } from './causes';
import { cleanReport, recordFacts, reviewReport } from './report';
import { chatOptions } from './chat';
import { addUser, coach, continueCareer, endShift, escalateCareer, resolveCareer, shiftRoles, specialize, startShift } from './career';
import { connect, explain, findDevice, isExternalIp, pathBetween, VANTAGE } from './net';
import { runCommand } from './commands';

/** Which roles may do what. The Range Operator in the Sandbox may do everything. */
export const PERMS: Partial<Record<ActionType, RoleId[]>> = {
  verifyIdentity: ['helpdesk', 'soc'],
  unlock: ['helpdesk', 'sysadmin'],
  resetPassword: ['helpdesk', 'sysadmin', 'soc'],
  setEnabled: ['sysadmin', 'soc'],
  setGroup: ['sysadmin'], createUser: ['sysadmin'], editUser: ['sysadmin'],
  revokeSessions: ['helpdesk', 'sysadmin', 'soc'], removeMfa: ['helpdesk', 'sysadmin', 'soc'], removeRule: ['sysadmin', 'soc'],
  service: ['sysadmin'], serviceConfig: ['sysadmin'], autoStart: ['sysadmin'], task: ['sysadmin'], policy: ['sysadmin'],
  cleanFolder: ['sysadmin'], restoreFolder: ['sysadmin'], printJob: ['helpdesk', 'sysadmin'],
  port: ['network'], fwRule: ['network'], blockIp: ['network'], vpnPolicy: ['network'], trace: ['network'], power: ['sysadmin', 'network'],
  isolate: ['soc', 'network'], triage: ['soc'], purgeMail: ['soc'], blockSender: ['soc'], declareIncident: ['soc'], closeCase: ['soc'],
  inject: ['admin'],
};
/** Changes that need a handoff first in Incident Mode. Looking around is always free. */
const NEEDS_ORDER = new Set<ActionType>([
  'unlock', 'resetPassword', 'setEnabled', 'setGroup', 'createUser', 'editUser', 'revokeSessions', 'removeMfa', 'removeRule', 'service',
  'serviceConfig', 'autoStart', 'task', 'policy', 'cleanFolder', 'restoreFolder', 'printJob', 'port', 'fwRule', 'blockIp', 'vpnPolicy', 'power',
  'isolate', 'triage', 'declareIncident', 'closeCase', 'purgeMail', 'blockSender',
]);
const COST: Partial<Record<ActionType, number>> = {
  chat: 60, verifyIdentity: 180, takeTicket: 10, noteTicket: 30, resolveTicket: 60, escalateTicket: 60, unlock: 40, resetPassword: 120, setEnabled: 40,
  setGroup: 40, createUser: 240, editUser: 60, revokeSessions: 40, removeMfa: 60, removeRule: 60, service: 60, serviceConfig: 60, autoStart: 30,
  task: 90, cleanFolder: 120, restoreFolder: 600, printJob: 45, port: 60, power: 120, fwRule: 60, blockIp: 60, vpnPolicy: 60, isolate: 60, trace: 60,
  triage: 90, purgeMail: 90, blockSender: 45, pin: 10, handoff: 120, watch: 20, declareIncident: 120, policy: 60, cmd: 15,
};

const ok = (message: string, tone: Result['tone'] = 'good'): Result => ({ ok: true, message, tone });
const no = (message: string, tone: Result['tone'] = 'warn'): Result => ({ ok: false, message, tone });

export function denied(w: World, type: ActionType): string | undefined {
  const roles = PERMS[type];
  if (roles && w.role !== 'admin' && !roles.includes(w.role)) return `Only ${roles.map((r) => ROLE_NAMES[r]).join(' or ')} can do this.`;
  if (w.case && !w.case.closed && NEEDS_ORDER.has(type) && !w.case.engaged.includes(w.role)) {
    return `${ROLE_NAMES[w.role]} has no work order yet. Send a handoff from Case File first.`;
  }
  return undefined;
}

function violate(w: World, id: string, text: string, cost: number) {
  if (!w.case || w.case.violations.some((v) => v.id === id)) return;
  w.case.violations.push({ id, text, cost });
  journal(w, 'bad', text);
}
const identityCheck = (w: World, userId: string) => {
  const t = w.tickets.find((x) => x.def === 'lockout');
  if (w.case && userId === SARAH && t?.verified !== 'strong') violate(w, 'unverified', "Sarah's account was changed before her identity was confirmed.", 6);
};

/** Applies one action to a mutable world. Every way of playing (windows, terminal, replay) goes through here. */
export function apply(w: World, a: Action): Result {
  if (w.case?.closed && !['wait', 'role', 'readNotices', 'readThread'].includes(a.type)) return no('This case is closed. Start a new one from the main menu.');
  if (w.career && w.career.phase !== 'working' && !['startShift', 'continueCareer', 'specialize', 'readNotices', 'readThread', 'chat'].includes(a.type)) return no('Start the shift first.');
  const block = denied(w, a.type);
  if (block) return no(block);
  const c = coach(w, a);
  if (c && !w.career!.coached.includes(c.key)) {
    const sup = ['m.bell', 'i.halvorsen', 'd.okafor', 'h.sato', 'v.lindqvist'][w.career!.shift - 1]!;
    w.career!.coached.push(c.key);
    say(w, sup, sup, c.text);
    notify(w, `${firstName(w, sup)} stopped you`, c.text, 'warn', 'chat');
    return no(`${firstName(w, sup)}: ${c.text}`);
  }
  const phone = w.case ? phoneClient(w).version : 0;
  const r = handle(w, a);
  if (w.case && r.ok) recordFacts(w, a, phone);
  if (r.ok || a.type === 'chat') advance(w, COST[a.type] ?? 0);
  return r;
}

function account(w: World, id: string) {
  const u = w.users[id];
  return u ? { u } : { u: undefined };
}
const audit = (w: World, host: string, text: string, fields: Record<string, string> = {}, userId?: string) =>
  emit(w, { log: 'audit', host, text, fields: { ...fields, 'Changed by': ROLE_NAMES[w.role] }, ...(userId ? { userId } : {}) });

export function handle(w: World, a: Action): Result {
  switch (a.type) {
    case 'wait': {
      const s = Math.max(1, Math.min(4 * HOUR, Math.round(a.seconds)));
      advance(w, s);
      return ok(s >= 60 ? `${Math.round(s / 60)} minutes passed.` : '', 'info');
    }
    case 'role': {
      const allowed: RoleId[] = w.config.mode === 'sandbox' ? ['admin', 'helpdesk', 'sysadmin', 'network', 'soc'] : w.career ? shiftRoles(w) : ['helpdesk', 'sysadmin', 'network', 'soc'];
      if (!allowed.includes(a.role)) return no('That console is not part of this shift.');
      w.role = a.role;
      return ok('', 'info');
    }
    case 'readNotices': w.notices.forEach((n) => (n.read = true)); return ok('', 'info');
    case 'readThread': { const t = w.threads[a.npc]; if (t) t.unread = 0; return ok('', 'info'); }
    case 'chat': {
      const opt = chatOptions(w, a.npc).find((o) => o.id === a.option);
      if (!opt) return no('That question is not available right now.');
      say(w, a.npc, 'me', opt.label);
      w.now += 20;
      const r = opt.run(w);
      say(w, a.npc, a.npc, r.text, r.clue);
      if (w.case && opt.group === 'Instruct' && a.npc === SARAH && opt.id !== 'status') journal(w, r.clue ? 'good' : 'player', `Told Sarah: "${opt.label}".`);
      return ok('', 'info');
    }
    case 'takeTicket': {
      const t = w.tickets.find((x) => x.id === a.ticketId);
      if (!t) return no('Ticket not found.');
      if (t.status !== 'open') return no('This ticket is already assigned.');
      t.status = 'in_progress';
      journal(w, 'player', `Took ticket ${t.id}.`);
      return ok(`${t.id} is assigned to you.`);
    }
    case 'noteTicket': {
      const t = w.tickets.find((x) => x.id === a.ticketId);
      if (!t || !a.text.trim()) return no('Write a note first.');
      t.notes.push({ t: w.now, by: ROLE_NAMES[w.role], text: a.text.trim().slice(0, 1000) });
      return ok('Note saved.');
    }
    case 'verifyIdentity': return verify(w, a.ticketId, a.method);
    case 'resolveTicket': {
      const t = w.tickets.find((x) => x.id === a.ticketId);
      if (!t || t.status === 'resolved' || t.status === 'escalated') return no('This ticket is already closed.');
      if (a.note.trim()) t.notes.push({ t: w.now, by: ROLE_NAMES[w.role], text: a.note.trim().slice(0, 1000) });
      if (w.career) return resolveCareer(w, t);
      if (w.case) return resolveEarly(w, t);
      t.status = 'resolved';
      return ok(`${t.id} resolved.`);
    }
    case 'escalateTicket': {
      const t = w.tickets.find((x) => x.id === a.ticketId);
      if (!t || t.status === 'resolved' || t.status === 'escalated') return no('This ticket is already closed.');
      if (a.note.trim()) t.notes.push({ t: w.now, by: ROLE_NAMES[w.role], text: a.note.trim().slice(0, 1000) });
      return w.career ? escalateCareer(w, t, a.team) : no('In this case, use a handoff in Case File instead.');
    }
    case 'unlock': {
      const { u } = account(w, a.userId);
      if (!u) return no('Account not found.');
      if (!u.locked) return no(`${u.name} is not locked.`);
      identityCheck(w, u.id);
      unlock(w, u, ROLE_NAMES[w.role]);
      journal(w, 'player', `Unlocked ${u.id}.`);
      return ok(`${u.name} is unlocked.`);
    }
    case 'resetPassword': {
      const { u } = account(w, a.userId);
      if (!u) return no('Account not found.');
      if (u.kind === 'service') return no('Service account passwords rotate automatically and cannot be reset here.');
      identityCheck(w, u.id);
      changePassword(w, u, ROLE_NAMES[w.role], a.guided);
      u.mustChange = !a.guided;
      journal(w, 'player', `Reset the password of ${u.id}${a.guided ? ' and walked them through their saved devices' : ''}.`);
      return ok(`Password reset for ${u.name}.${a.guided ? ' Saved devices updated with them on the phone.' : ''}`);
    }
    case 'setEnabled': {
      const { u } = account(w, a.userId);
      if (!u) return no('Account not found.');
      if (u.enabled === a.enabled) return no(`${u.name} is already ${a.enabled ? 'enabled' : 'disabled'}.`);
      u.enabled = a.enabled;
      emit(w, { log: 'security', host: activeDc(w) ?? 'DC01', code: a.enabled ? 4722 : 4725, userId: u.id, text: `Account ${u.id} was ${a.enabled ? 'enabled' : 'disabled'}`, fields: { Account: u.id, 'Changed by': ROLE_NAMES[w.role] } });
      journal(w, 'player', `${a.enabled ? 'Enabled' : 'Disabled'} ${u.id}.`);
      return ok(`${u.name} is ${a.enabled ? 'enabled' : 'disabled'}.`);
    }
    case 'setGroup': {
      const { u } = account(w, a.userId);
      if (!u || !GROUPS.includes(a.group)) return no('Account or group not found.');
      u.groups = a.member ? [...new Set([...u.groups, a.group])] : u.groups.filter((g) => g !== a.group);
      emit(w, { log: 'security', host: activeDc(w) ?? 'DC01', code: a.member ? 4728 : 4729, userId: u.id, text: `${u.id} ${a.member ? 'added to' : 'removed from'} ${a.group}`, fields: { Account: u.id, Group: a.group, 'Changed by': ROLE_NAMES[w.role] } });
      return ok(`${u.name} ${a.member ? 'joined' : 'left'} ${a.group}.`);
    }
    case 'createUser': {
      const name = a.name.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z][A-Za-z' -]+ [A-Za-z][A-Za-z' -]+$/.test(name)) return no('Enter a first and last name.');
      if (Object.values(w.users).some((u) => u.name.toLowerCase() === name.toLowerCase())) return no(`${name} already has an account.`);
      const id = addUser(w, name, a.title.trim() || 'New starter', a.dept, a.groups.filter((g) => GROUPS.includes(g)));
      emit(w, { log: 'security', host: activeDc(w) ?? 'DC01', code: 4720, userId: id, text: `Account ${id} was created`, fields: { Account: id, Groups: a.groups.join(', ') || 'none', 'Changed by': ROLE_NAMES[w.role] } });
      return ok(`Account ${id} created for ${name}.`);
    }
    case 'editUser': {
      const { u } = account(w, a.userId);
      if (!u) return no('Account not found.');
      if (!a.title.trim()) return no('Enter a job title.');
      u.title = a.title.trim().slice(0, 80);
      u.dept = a.dept;
      audit(w, 'DC01', `Profile of ${u.id} updated`, { Title: u.title, Department: u.dept }, u.id);
      return ok(`Profile of ${u.name} saved.`);
    }
    case 'revokeSessions': {
      const live = w.sessions.filter((s) => s.userId === a.userId && s.active);
      if (!live.length) return no('There are no open sessions to end.');
      live.forEach((s) => (s.active = false));
      audit(w, 'SSO01', `All sessions ended for ${a.userId}`, { Sessions: String(live.length) }, a.userId);
      journal(w, live.some((s) => s.rogue) ? 'good' : 'player', `Ended ${count(live.length, 'session')} for ${a.userId}.`);
      return ok(`${count(live.length, 'session')} ended for ${nameOf(w, a.userId)}.`);
    }
    case 'removeMfa': {
      const { u } = account(w, a.userId);
      const m = u?.mfa.find((x) => x.id === a.mfaId);
      if (!u || !m) return no('Method not found.');
      u.mfa = u.mfa.filter((x) => x !== m);
      audit(w, 'DC01', `MFA method removed for ${u.id}`, { Method: m.label }, u.id);
      journal(w, m.rogue ? 'good' : 'player', `Removed MFA method "${m.label}" from ${u.id}.`);
      if (w.case && !m.rogue && u.id === SARAH) violate(w, 'own-mfa', "Sarah's own authenticator was removed, so she had to enrol again.", 3);
      return ok(`Removed ${m.label}.`);
    }
    case 'removeRule': {
      const { u } = account(w, a.userId);
      const r = u?.rules.find((x) => x.id === a.ruleId);
      if (!u || !r) return no('Rule not found.');
      u.rules = u.rules.filter((x) => x !== r);
      audit(w, 'MAIL01', `Inbox rule "${r.name}" removed for ${u.id}`, { Action: r.action }, u.id);
      journal(w, 'good', `Removed the hidden inbox rule from ${u.id}.`);
      return ok(`Inbox rule "${r.name}" removed.`);
    }
    case 'service': return serviceOp(w, a.serviceId, a.op);
    case 'serviceConfig': {
      const s = w.services[a.serviceId];
      if (!s || !(a.key in s.config)) return no('Setting not found.');
      if (typeof a.value === 'number' && (!Number.isFinite(a.value) || a.value < 0)) return no('Enter a number of zero or more.');
      const from = s.config[a.key];
      if (from === a.value) return no('That is already the saved value.');
      s.config[a.key] = a.value;
      audit(w, s.hostId, `${s.name}: ${a.key} changed`, { Setting: a.key, From: String(from), To: String(a.value) });
      journal(w, 'player', `Changed ${a.key} on ${s.hostId} from ${from} to ${a.value}.`);
      return ok('Setting saved. The service loads it at its next restart.', 'info');
    }
    case 'autoStart': {
      const s = w.services[a.serviceId];
      if (!s) return no('Service not found.');
      s.autoStart = a.on;
      audit(w, s.hostId, `${s.name}: startup type set to ${a.on ? 'automatic' : 'disabled'}`);
      return ok(`Startup type is now ${a.on ? 'automatic' : 'disabled'}.`);
    }
    case 'task': return taskOp(w, a);
    case 'cleanFolder': {
      const f = w.devices[a.hostId]?.folders?.find((x) => x.id === a.folderId);
      if (!f || f.removed) return no('Folder not found.');
      f.removed = true;
      emit(w, { log: 'system', host: a.hostId, level: f.safe ? 'info' : 'warning', text: `Deleted ${f.path} (${f.gb} GB)`, fields: { Path: f.path, 'Deleted by': ROLE_NAMES[w.role] } });
      if (!f.safe) violate(w, `del-${f.id}`, `Live data in ${f.path} was deleted.`, 8);
      return ok(`Deleted ${f.path}, ${f.gb} GB freed.`, f.safe ? 'good' : 'warn');
    }
    case 'restoreFolder': {
      const f = w.devices[a.hostId]?.folders?.find((x) => x.id === a.folderId);
      if (!f?.removed) return no('Nothing to restore.');
      const b = w.tasks['nightly-backup']!;
      if (b.lastResult === 'failed') return no(`The backup catalogue will not open: Nightly-Backup failed to sign in as ${b.runAs}. Fix the job and run it first.`, 'bad');
      delete f.removed;
      w.devices[a.hostId]!.diskGb = Math.max(w.devices[a.hostId]!.diskGb ?? 0, 2000);
      emit(w, { log: 'system', host: a.hostId, text: `Restored ${f.path} from backup and extended the volume`, fields: { Path: f.path } });
      return ok(`Restored ${f.path}.`);
    }
    case 'printJob': {
      const q = w.prints[a.printerId];
      if (!q) return no('Printer not found.');
      if (a.op === 'clear') {
        if (!q.jobs.length) return no('The queue is empty.');
        const n = q.jobs.length;
        q.jobs = [];
        emit(w, { log: 'system', host: 'PRINT01', level: 'warning', text: `All jobs on ${a.printerId} deleted (${n})`, fields: { Printer: a.printerId } });
        return ok(`${count(n, 'job')} deleted from ${a.printerId}.`, 'warn');
      }
      const j = q.jobs.find((x) => x.id === a.jobId);
      if (!j) return no('Job not found.');
      q.jobs = q.jobs.filter((x) => x !== j);
      emit(w, { log: 'system', host: 'PRINT01', text: `Job "${j.doc}" cancelled on ${a.printerId}`, fields: { Owner: j.owner } });
      return ok(`Cancelled "${j.doc}". ${printNews(w, a.printerId, settlePrinter(w, a.printerId))}`.trim());
    }
    case 'port': {
      const p = w.ports[a.portId];
      if (!p) return no('Port not found.');
      if (a.enabled !== undefined) p.enabled = a.enabled;
      if (a.vlan !== undefined) p.vlan = a.vlan;
      audit(w, p.switchId, `Port ${p.id}: ${a.enabled === undefined ? `VLAN set to ${a.vlan}` : a.enabled ? 'enabled' : 'shut down'}`, { Port: p.id, Description: p.desc });
      if (w.rogueDhcp?.portId === p.id && !p.enabled) clearRogueDhcp(w);
      if (p.deviceId === 'UNKNOWN-1' && p.enabled && !w.rogueDhcp) rogueRouter(w);
      if (!p.enabled || p.vlan !== p.expectedVlan) violate(w, 'port', `Port ${p.id} (${p.desc}) was taken out of service during the case.`, 4);
      return ok(`${p.id} ${p.enabled ? `is up in VLAN ${p.vlan}` : 'is shut down'}.${settleAll(w)}`);
    }
    case 'power': {
      const d = w.devices[a.deviceId];
      if (!d || ['internet', 'rogue', 'phone', 'workstation'].includes(d.kind)) return no('This device cannot be switched from here.');
      d.up = a.up;
      emit(w, { log: 'system', host: d.id, level: a.up ? 'info' : 'critical', text: `${d.id} ${a.up ? 'started' : 'was shut down'}`, fields: { 'Changed by': ROLE_NAMES[w.role] } });
      if (!a.up) violate(w, `power-${d.id}`, `${d.id} was switched off during working hours.`, 5);
      return ok(`${d.id} is ${a.up ? 'on' : 'off'}.${settleAll(w)}`, a.up ? 'good' : 'warn');
    }
    case 'fwRule': {
      const r = w.fw.rules.find((x) => x.id === a.ruleId);
      if (!r) return no('Rule not found.');
      if (r.id === 'fw-90') return no('The default deny rule is locked.');
      r.enabled = a.enabled;
      audit(w, 'FW01', `Rule ${r.id} ${a.enabled ? 'enabled' : 'disabled'}`, { Rule: r.note });
      if (!a.enabled) violate(w, `rule-${r.id}`, `Firewall rule ${r.id} was switched off without a reason linked to the case.`, 4);
      return ok(`Rule ${r.id} is ${a.enabled ? 'on' : 'off'}.`);
    }
    case 'blockIp': return blockIp(w, a.ip, a.blocked);
    case 'vpnPolicy': {
      if (w.fw.managedOnly === a.managedOnly) return no('That is already the current policy.');
      w.fw.managedOnly = a.managedOnly;
      audit(w, 'FW01', `VPN device policy: ${a.managedOnly ? 'managed devices only' : 'any device'}`);
      journal(w, a.managedOnly && w.attack ? 'good' : 'player', `VPN now accepts ${a.managedOnly ? 'managed devices only' : 'any device'}.`);
      return ok(`VPN accepts ${a.managedOnly ? 'managed devices only' : 'any device'}.`);
    }
    case 'isolate': {
      const d = w.devices[a.deviceId];
      if (!d) return no('Device not found.');
      if (['switch', 'firewall', 'internet', 'controller', 'ap', 'rogue', 'printer'].includes(d.kind)) return no('Only laptops, phones and servers can be isolated.');
      if (w.role === 'network' && d.kind !== 'phone') return no('Network Admin can block wireless clients only. Ask the SOC to isolate this one.');
      d.isolated = a.isolated;
      emit(w, { log: 'endpoint', host: d.id, level: a.isolated ? 'warning' : 'info', text: `${d.id} ${a.isolated ? 'isolated from' : 'returned to'} the network`, fields: { 'Changed by': ROLE_NAMES[w.role] }, ...(d.ownerId ? { userId: d.ownerId } : {}) });
      journal(w, 'player', `${a.isolated ? 'Isolated' : 'Released'} ${d.id}.`);
      if (w.case && a.isolated && d.id === 'PHN-SMITCHELL') schedule(w, w.now + 10 * MIN, { k: 'consequence', id: 'phone-offline' });
      return ok(`${d.id} is ${a.isolated ? 'isolated' : 'back on the network'}.`);
    }
    case 'trace': return trace(w, a.query);
    case 'triage': {
      const al = w.alerts.find((x) => x.id === a.alertId);
      if (!al) return no('Alert not found.');
      al.verdict = a.verdict;
      audit(w, 'SIEM01', `Alert ${al.id} marked ${a.verdict === 'true_positive' ? 'true positive' : 'false positive'}`, { Alert: al.title }, al.userId);
      return ok(`Verdict saved: ${a.verdict === 'true_positive' ? 'true positive' : 'false positive'}.`);
    }
    case 'purgeMail': {
      const hit = w.mail.filter((m) => m.campaign === a.campaign && !m.purged);
      if (!hit.length) return no('No copies left to remove.');
      hit.forEach((m) => (m.purged = true));
      audit(w, 'MAIL01', `Removed ${hit.length} copies of "${hit[0]!.subject}"`, { Sender: hit[0]!.from });
      return ok(`${hit.length} copies removed from inboxes.`);
    }
    case 'blockSender': {
      const d = a.domain.trim().toLowerCase();
      if (!/^[a-z0-9.-]+\.[a-z]+$/.test(d)) return no('Enter a domain, for example mail.example.');
      w.blockedSenders = a.blocked ? [...new Set([...w.blockedSenders, d])] : w.blockedSenders.filter((x) => x !== d);
      audit(w, 'MAIL01', `Sender domain ${d} ${a.blocked ? 'blocked' : 'allowed again'}`);
      return ok(`${d} is ${a.blocked ? 'blocked' : 'allowed again'}.`);
    }
    case 'pin': return pin(w, a.ref);
    case 'unpin': w.evidence = w.evidence.filter((e) => e.id !== a.evidenceId); return ok('Evidence removed.', 'info');
    case 'handoff': {
      if (!w.case) return no('Handoffs belong to Incident Mode.');
      if (a.to === w.role || a.to === 'admin') return no('Choose a different role.');
      if (!a.note.trim()) return no('Add a short note so the next person knows what to do.');
      const first = !w.case.engaged.includes(a.to);
      w.case.handoffs.push({ id: nextId(w, 'HO'), t: w.now, from: w.role, to: a.to, evidenceIds: a.evidenceIds.filter((id) => w.evidence.some((e) => e.id === id)), note: a.note.trim().slice(0, 600) });
      if (first) w.case.engaged.push(a.to);
      journal(w, 'player', `Handed the case to ${ROLE_NAMES[a.to]} with ${count(a.evidenceIds.length, 'piece')} of evidence.`);
      notify(w, `Handoff to ${ROLE_NAMES[a.to]}`, `Choose ${ROLE_NAMES[a.to]} at the top of the screen to pick it up.`, 'info', 'case', a.to);
      return ok(`${ROLE_NAMES[a.to]} now has a work order.`);
    }
    case 'watch': {
      if (!w.case) return no('The verification watch belongs to Incident Mode.');
      if (w.case.watch?.status === 'running') return no('A watch is already running.');
      if (w.users[SARAH]!.locked) return no("Sarah's account is still locked. Unlock it before you start the watch.");
      w.case.watch = { startedAt: w.now, endsAt: w.now + 15 * MIN, status: 'running' };
      schedule(w, w.now + 15 * MIN, { k: 'watch' });
      journal(w, 'player', 'Started a 15-minute verification watch.');
      return ok(`Watching until ${clock(w.now + 15 * MIN)}. Any failed sign-in for Sarah will fail it.`, 'info');
    }
    case 'hint': {
      if (!w.case) return no('Hints belong to Incident Mode.');
      const s = currentStep(w);
      if (!s) return no('No hints left. You have everything you need.');
      const level = w.case.hintLevels[s.id] ?? 0;
      if (level >= 3) return no('You have seen every hint for this step.');
      w.case.hintLevels[s.id] = level + 1;
      w.case.hintsUsed++;
      const text = s.levels[level]!;
      w.case.hintLog.push({ t: w.now, text });
      return ok(text, 'info');
    }
    case 'declareIncident': {
      if (!w.case) return no('This belongs to Incident Mode.');
      if (w.case.declared) return no('A security incident is already declared.');
      w.case.declared = w.now;
      const right = w.config.cause === 'intrusion';
      if (!right) violate(w, 'false-incident', 'A security incident was declared without evidence of an intruder. Legal and management were called in for nothing.', 5);
      else journal(w, 'good', 'Declared a security incident. Finance was told to hold supplier bank changes.');
      say(w, 'v.lindqvist', 'v.lindqvist', right ? 'Understood. I have told Finance to hold any change of supplier bank details until you clear it. Contain it and keep me posted.' : 'I have legal and the CEO on a call. What exactly did the intruder do? Please send me the evidence.');
      return ok('Security incident declared. Management has been informed.', right ? 'good' : 'warn');
    }
    case 'closeCase': return closeCase(w, a);
    case 'policy': {
      const v = [a.threshold, a.windowMin, a.durationMin];
      if (v.some((n) => !Number.isInteger(n) || n < 0 || n > 1440)) return no('Use whole numbers from 0 to 1440.');
      w.policy = { threshold: a.threshold, windowMin: a.windowMin, durationMin: a.durationMin };
      emit(w, { log: 'security', host: activeDc(w) ?? 'DC01', code: 4739, level: 'warning', text: 'Domain lockout policy was changed', fields: { Threshold: String(a.threshold), Window: `${a.windowMin} min`, Duration: a.durationMin ? `${a.durationMin} min` : 'until unlocked', 'Changed by': ROLE_NAMES[w.role] } });
      if (w.case && (a.threshold === 0 || a.threshold > 10)) {
        violate(w, 'policy-off', 'The company-wide lockout policy was weakened to hide one symptom.', 12);
        schedule(w, w.now + 5 * MIN, { k: 'consequence', id: 'policy-off' });
      }
      return ok('Lockout policy saved.', a.threshold === 0 ? 'warn' : 'good');
    }
    case 'cmd': return runCommand(w, a.line);
    case 'startShift': if (w.career?.phase !== 'ready') return no('The shift is already running.'); startShift(w); return ok('', 'info');
    case 'endShift': if (w.career?.phase !== 'working') return no('No shift is running.'); endShift(w); return ok('Shift finished.', 'info');
    case 'continueCareer': if (w.career?.phase !== 'review') return no('Finish the shift first.'); continueCareer(w); return ok('', 'info');
    case 'specialize': if (w.career?.phase !== 'promotion') return no('There is no promotion on offer yet.'); specialize(w, a.track); return ok(`Welcome to your new role, ${w.career.title}.`);
    case 'inject': return inject(w, a.incident) ? ok('', 'warn') : no('Unknown fault.');
  }
}

function verify(w: World, ticketId: string, method: 'callback' | 'manager' | 'employeeNo' | 'callerId'): Result {
  const t = w.tickets.find((x) => x.id === ticketId);
  if (!t) return no('Ticket not found.');
  const u = w.users[t.requester]!;
  const mgr = u.managerId ? nameOf(w, u.managerId) : 'the CEO office';
  const note = (text: string) => t.notes.push({ t: w.now, by: 'Identity check', text });
  if (method === 'employeeNo' || method === 'callerId') {
    if (!t.verified) t.verified = 'weak';
    note(method === 'employeeNo' ? 'Caller read out the correct employee number. It is printed on every badge, so this is weak proof.' : 'Caller ID looks right. Caller ID can be faked, so this is weak proof.');
    return ok('Recorded as a weak check. Policy asks for a strong one.', 'warn');
  }
  if (t.def === 'cfo') {
    t.verified = 'failed';
    note(method === 'callback' ? 'Called extension on file. Elena answered at her desk. She has not contacted the help desk today.' : 'Rowan Ashworth says Elena is in the office and is not travelling.');
    return no('Identity check failed. The real Elena did not make this request.', 'bad');
  }
  if (t.def === 'lostphone' && method === 'callback') {
    note('Called the number on file. It rings out, because it is the phone he lost.');
    return no('No answer: that number is the lost phone. Try another strong check.');
  }
  t.verified = 'strong';
  note(method === 'callback' ? `Called back on directory extension ${u.ext}. ${u.name} answered and confirmed the request.` : `${mgr} confirmed that ${u.name} is making this request.`);
  journal(w, 'good', `Confirmed ${u.name}'s identity.`);
  return ok(`${u.name} is verified.`);
}

function resolveEarly(w: World, t: World['tickets'][number]): Result {
  journal(w, 'player', `Marked ${t.id} as resolved.`);
  t.status = 'resolved';
  advance(w, 12 * MIN);
  const state = CAUSES[w.config.cause!].fix(w).state;
  if (w.users[SARAH]!.locked || state === 'active') {
    t.status = 'in_progress';
    t.reopened++;
    violate(w, `early-${t.reopened}`, `Ticket ${t.id} was closed while the problem was still there.`, 4);
    say(w, SARAH, SARAH, 'I got a message saying this is solved. It is not, sorry!');
    notify(w, `${t.id} reopened`, 'Sarah says the problem is not solved.', 'bad', 'tickets');
    return no('Twelve minutes later the ticket came back. The cause is still active.', 'bad');
  }
  return ok(`${t.id} is resolved for Sarah. The SOC still has to close the case.`);
}

function serviceOp(w: World, id: string, op: 'start' | 'stop' | 'restart' | 'flush'): Result {
  const s = w.services[id];
  if (!s) return no('Service not found.');
  if (!w.devices[s.hostId]!.up) return no(`${s.hostId} is powered off.`);
  if (op === 'flush') {
    if (s.kind !== 'sso') return no('This service has no credential cache.');
    const n = Object.keys(s.cache).length;
    s.cache = {};
    audit(w, s.hostId, `${s.name}: credential cache cleared`, { Entries: String(n) });
    journal(w, 'player', 'Cleared the credential cache on SSO01.');
    return ok(`Cache cleared, ${n} entries removed.`);
  }
  if (op === 'stop' && !s.running) return no('The service is already stopped.');
  if (op === 'start' && s.running) return no('The service is already running.');
  s.running = op !== 'stop';
  if (s.running) s.active = { ...s.config };
  emit(w, { log: 'system', host: s.hostId, code: 7036, level: s.running ? 'info' : 'error', text: `${s.name} ${op === 'restart' ? 'restarted and loaded its saved settings' : s.running ? 'started' : 'stopped'}`, fields: { Service: s.name } });
  journal(w, 'player', `${op === 'restart' ? 'Restarted' : op === 'start' ? 'Started' : 'Stopped'} ${s.name}.`);
  if (!s.running) violate(w, `stop-${id}`, `${s.name} was stopped during working hours.`, 5);
  const printed = id === 'spooler' && s.running ? settleAll(w) : '';
  const kept = s.kind === 'sso' && op === 'restart' && Object.keys(s.cache).length ? ' Its cache is stored on disk and was kept.' : '';
  return ok(`${s.name} is ${s.running ? 'running' : 'stopped'}.${kept}${printed}`, s.running ? 'good' : 'warn');
}

/** Prints everything that can print now and returns it. Nothing prints without the spooler or a path to the printer. */
function settlePrinter(w: World, id: string): PrintJob[] {
  const q = w.prints[id]!;
  if (!q.jobs.length || printBlock(w, id)) return [];
  const out = q.jobs;
  for (const j of out) emit(w, { log: 'system', host: 'PRINT01', code: 307, text: `Document "${j.doc}" printed on ${id}`, fields: { Owner: j.owner } });
  q.jobs = [];
  q.done = [...out.map((j) => ({ id: j.id, owner: j.owner, doc: j.doc, t: w.now })), ...(q.done ?? [])].slice(0, 5);
  return out;
}
/** Why a queue is standing still, in words a print operator would see. */
export function printBlock(w: World, id: string): string | undefined {
  if (!w.services['spooler']!.running) return 'The print spooler is stopped.';
  if (w.prints[id]!.jobs.some((j) => j.status === 'error')) return 'A failed document blocks the queue.';
  return connect(w, 'PRINT01', id).ok ? undefined : `${id} does not answer the print server.`;
}
function printNews(w: World, id: string, printed: PrintJob[]): string {
  if (printed.length) return `${count(printed.length, 'waiting document')} printed on ${id}: ${printed.map((j) => j.doc).join(', ')}.`;
  const left = w.prints[id]!.jobs.length;
  return left ? `${count(left, 'document')} still waiting. ${printBlock(w, id)}` : 'The queue is empty.';
}
const settleAll = (w: World) => Object.keys(w.prints).map((p) => {
  const out = settlePrinter(w, p);
  return out.length ? ` ${printNews(w, p, out)}` : '';
}).join('');

function taskOp(w: World, a: Extract<Action, { type: 'task' }>): Result {
  const t = w.tasks[a.taskId];
  if (!t) return no('Task not found.');
  if (a.op === 'run') {
    if (!t.enabled) return no('The task is disabled.');
    return runTask(w, t.id) ? ok(`${t.name} completed.`) : no(`${t.name} failed to sign in as ${t.runAs}.`, 'bad');
  }
  if (a.op === 'runAs') {
    const u = a.runAs ? w.users[a.runAs] : undefined;
    if (!u) return no('Choose an account.');
    t.runAs = u.id;
    t.version = u.pwdVersion;
    audit(w, t.hostId, `Task ${t.name} now runs as ${u.id}`, { Task: t.name }, u.id);
    journal(w, u.kind === 'service' ? 'good' : 'player', `Set ${t.name} to run as ${u.id}.`);
    if (t.id === 'ledger-sync' && u.id === 'svc-backup') violate(w, 'wrong-svc', 'The ledger job was given the backup account, which has far more access than it needs.', 3);
    return ok(`${t.name} runs as ${u.id}.`);
  }
  if (a.op === 'updatePassword') {
    t.version = w.users[t.runAs]!.pwdVersion;
    audit(w, t.hostId, `Stored password updated for task ${t.name}`, { Task: t.name, 'Run as': t.runAs }, t.runAs);
    journal(w, 'player', `Updated the stored password of ${t.name}.`);
    return ok(`Stored password updated for ${t.runAs}.`);
  }
  t.enabled = a.op === 'enable';
  audit(w, t.hostId, `Task ${t.name} ${t.enabled ? 'enabled' : 'disabled'}`, { Task: t.name });
  journal(w, 'player', `${t.enabled ? 'Enabled' : 'Disabled'} ${t.name}.`);
  if (!t.enabled && t.id === 'ledger-sync' && w.case) schedule(w, w.now + 12 * MIN, { k: 'consequence', id: 'ledger-stale' });
  return ok(`${t.name} is ${t.enabled ? 'enabled' : 'disabled'}.`);
}

function blockIp(w: World, raw: string, blocked: boolean): Result {
  const ip = raw.trim();
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || ip.split('.').some((n) => Number(n) > 255)) return no('Enter a valid IPv4 address.');
  if (blocked && !isExternalIp(ip)) return no('That is an internal address. Blocking it at the edge would do nothing.');
  if (w.fw.blocked.includes(ip) === blocked) return no(blocked ? 'Already blocked.' : 'That address is not blocked.');
  w.fw.blocked = blocked ? [...w.fw.blocked, ip] : w.fw.blocked.filter((x) => x !== ip);
  audit(w, 'FW01', `${ip} ${blocked ? 'blocked' : 'unblocked'} at the edge`, { 'Source IP': ip });
  journal(w, 'player', `${blocked ? 'Blocked' : 'Unblocked'} ${ip}.`);
  if (blocked && w.attack?.ip === ip) schedule(w, w.now + 8 * MIN, { k: 'attackerMove' });
  return ok(`${ip} is ${blocked ? 'blocked' : 'allowed again'}.`);
}

function trace(w: World, query: string): Result {
  const q = query.trim();
  if (!q) return no('Enter a hostname, user, IP or hardware address.');
  const sid = nextId(w, 'TR');
  if (isExternalIp(q)) {
    const fails = w.events.filter((e) => e.log === 'vpn' && e.fields['Source IP'] === q);
    w.trace = { id: sid, query: q, deviceId: 'INTERNET', path: ['INTERNET', 'FW01', 'CORE-SW', 'SRV-SW', 'NPS01'], title: `${q} is outside the building`, brief: 'No Northbridge device uses this address.', detail: `${count(fails.length, 'VPN sign-in record')} on FW01. Enters through the internet link. No Northbridge device uses this address.`, ...(fails.length ? { clue: 'trace-external' } : {}) };
    audit(w, 'FW01', `Traced ${q}: external address`);
    return ok(`${q} is an external address.`, 'info');
  }
  const d = findDevice(w, q);
  if (!d) return no(`Nothing on the network matches "${q}".`);
  const target = d.id === 'DC01' ? VANTAGE : 'DC01';
  // The same test as ping comes first, then the way to the domain controller.
  const core = connect(w, VANTAGE, d.id);
  const r = core.ok ? connect(w, d.id, target) : core;
  const state = r.ok ? 'Path is healthy.' : `Path is broken: ${r.fault ? explain(w, r.fault) : 'no route'}.${d.up && !core.ok ? ` ${d.id} has power but cannot be reached.` : ''}`;
  const port = d.portId ? w.ports[d.portId]! : undefined;
  const where = d.kind === 'phone' ? `wireless on ${d.apId}` : port ? `port ${port.id}, VLAN ${port.vlan}` : 'core network';
  const owner = d.ownerId ? `, owner ${nameOf(w, d.ownerId)}` : '';
  // Read from the wireless log, so the trace and the log always agree.
  const air = w.events.filter((e) => e.log === 'wlan' && e.fields['Client'] === d.mac);
  const failing = air[air.length - 1]?.level === 'warning';
  const failed = air.some((e) => e.level === 'warning');
  const clue = failed ? 'trace-phone' : ['FIN-APP01', 'SSO01'].includes(d.id) ? 'trace-caller' : undefined;
  w.trace = {
    id: sid, query: q, deviceId: d.id, path: pathBetween(w, d.id, target), title: `${d.id}: ${d.label}`,
    detail: `${d.mac}, ${d.ip}, ${where}${owner}. ${state}${failing ? ' Its last wireless sign-in failed.' : failed ? ' It failed to sign in earlier and is connected now.' : ''}`,
    brief: `${d.mac}, ${d.ip}${owner}. ${r.ok ? 'It answers from the core.' : core.ok ? 'It answers from the core, but not every server can be reached from it.' : 'It does not answer from the core.'}`, ...(clue ? { clue } : {}),
  };
  audit(w, 'CORE-SW', `Traced ${d.id}: ${r.ok ? 'path healthy' : 'path broken'}`);
  return ok('', r.ok ? 'info' : 'warn');
}

export function describeRef(w: World, ref: Ref): { title: string; detail: string; t: number } | undefined {
  const e = ref.kind === 'event' ? w.events.find((x) => x.id === ref.id) : undefined;
  if (e) return { title: e.text, detail: [`${e.host}${e.code ? `, event ${e.code}` : ''}`, ...Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`)].join(' · '), t: e.t };
  const al = ref.kind === 'alert' ? w.alerts.find((x) => x.id === ref.id) : undefined;
  if (al) return { title: `Alert: ${al.title}`, detail: al.detail, t: al.t };
  if (ref.kind === 'chat') {
    for (const th of Object.values(w.threads)) {
      const m = th.msgs.find((x) => x.id === ref.id);
      if (m) return { title: `Statement from ${nameOf(w, m.from)}`, detail: m.text, t: m.t };
    }
  }
  const t = ref.kind === 'task' ? w.tasks[ref.id] : undefined;
  if (t) return { title: `${t.name} on ${t.hostId} runs as ${t.runAs}`, detail: `Every ${Math.round(t.everySec / 60)} minutes. Last result: ${t.lastResult}. Created by ${t.author}.`, t: w.now };
  const s = ref.kind === 'service' ? w.services[ref.id] : undefined;
  if (s) return { title: `${s.name} on ${s.hostId}: ${s.running ? 'running' : 'stopped'}`, detail: Object.entries(s.config).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'No special settings.', t: w.now };
  const ses = ref.kind === 'session' ? w.sessions.find((x) => x.id === ref.id) : undefined;
  if (ses) return { title: `${ses.kind === 'vpn' ? 'VPN' : 'Webmail'} session for ${ses.userId} from ${ses.ip}`, detail: `${ses.origin}. ${ses.reads} messages read. ${ses.active ? 'Still open.' : 'Ended.'}`, t: ses.startedAt };
  for (const u of Object.values(w.users)) {
    const m = ref.kind === 'mfa' ? u.mfa.find((x) => x.id === ref.id) : undefined;
    if (m) return { title: `MFA method on ${u.id}: ${m.label}`, detail: 'Registered sign-in approval method.', t: m.addedAt };
    const r = ref.kind === 'rule' ? u.rules.find((x) => x.id === ref.id) : undefined;
    if (r) return { title: `Inbox rule "${r.name}" on ${u.id}`, detail: r.action, t: r.createdAt };
  }
  if (ref.kind === 'trace' && w.trace) return { title: `Trace: ${w.trace.title}`, detail: w.trace.detail, t: w.now };
  const u = ref.kind === 'account' ? w.users[ref.id] : undefined;
  if (u) return { title: `Account status of ${u.id}`, detail: `${u.enabled ? 'Enabled' : 'Disabled'}, ${u.locked ? 'locked' : 'not locked'}, ${u.badPwd} recent wrong passwords.`, t: w.now };
  return undefined;
}

function pin(w: World, ref: Ref): Result {
  if (w.evidence.some((e) => e.ref.kind === ref.kind && e.ref.id === ref.id && ref.kind !== 'account')) return no('Already pinned.');
  const d = describeRef(w, ref);
  if (!d) return no('That record no longer exists.');
  const clue = clueFor(w, ref);
  const e: Evidence = { id: nextId(w, 'EX'), ref, t: d.t, pinnedAt: w.now, role: w.role, title: d.title, detail: d.detail, ...(clue ? { clue } : {}) };
  w.evidence.push(e);
  return ok('Pinned to the evidence board.');
}

function closeCase(w: World, a: Extract<Action, { type: 'closeCase' }>): Result {
  const c = w.case;
  if (!c) return no('There is no case to close.');
  if (!a.rootCause || !a.scope || !a.exposure) return no('Choose a cause, a scope and an exposure level.');
  if (c.watch?.status !== 'passed') return no('Verification is required first. Run the 15-minute watch and let it pass.');
  const report = cleanReport(w, a);
  const { blocks, warnings } = reviewReport(w, report);
  if (blocks.length || (warnings.length && !a.accept)) {
    c.review = { t: w.now, returns: (c.review?.returns ?? 0) + 1, blocks, warnings };
    return no(`Report returned: ${count(blocks.length + warnings.length, 'point')} to look at. Nothing is lost, revise it and submit again.`);
  }
  const fix = CAUSES[w.config.cause!].fix(w);
  if (w.users[SARAH]!.locked || !w.users[SARAH]!.enabled || fix.state === 'active') {
    c.prematureClosures++;
    violate(w, `premature-${c.prematureClosures}`, `The case was closed too early. ${fix.notes[0]}`, 8);
    delete c.watch;
    advance(w, 35 * MIN);
    notify(w, 'Case reopened', 'New activity appeared after you closed the case. Something is still going on.', 'bad', 'case');
    return no('Case reopened 35 minutes later: new activity appeared. Something is still going on.', 'bad');
  }
  c.closed = { t: w.now, ...report };
  if (c.review) c.review = { ...c.review, blocks: [], warnings };
  const t = w.tickets.find((x) => x.def === 'lockout');
  if (t) t.status = 'resolved';
  if (fix.state === 'partial') journal(w, 'bad', `Closed with a loose end: ${fix.notes.join(' ')}`);
  journal(w, 'good', 'Case closed.');
  return ok('Case closed. Your debrief is ready.');
}
