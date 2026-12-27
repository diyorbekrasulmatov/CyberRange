import { newSession, dispatch, type Session } from '../../src/engine/session';
import { CAUSES } from '../../src/engine/causes';
import { checked, did, REPORT_ACTIONS, REPORT_CHECKS } from '../../src/engine/report';
import type { Action, CauseId, Ref, Result, RoleId, SimEvent, Track, World } from '../../src/engine/types';

export class Player {
  s: Session;
  last!: Result;
  constructor(s: Session) { this.s = s; }
  static incident(cause: CauseId, seed = 7) { return new Player(newSession({ seed, mode: 'incident', cause })); }
  static career(seed = 11) { return new Player(newSession({ seed, mode: 'career', playerName: 'Robin Vale' })); }
  static sandbox(seed = 3) { return new Player(newSession({ seed, mode: 'sandbox' })); }
  get w(): World { return this.s.world; }
  do(a: Action): Result { const r = dispatch(this.s, a); this.s = r.session; this.last = r.result; return r.result; }
  must(a: Action): Result { const r = this.do(a); if (!r.ok) throw new Error(`${a.type} refused: ${r.message}`); return r; }
  as(role: RoleId) { if (this.w.role !== role) this.must({ type: 'role', role }); return this; }
  wait(min: number) { this.must({ type: 'wait', seconds: min * 60 }); }
  ev(f: (e: SimEvent) => boolean): SimEvent { const e = [...this.w.events].reverse().find(f); if (!e) throw new Error('event not found'); return e; }
  pin(ref: Ref) { this.must({ type: 'pin', ref }); }
  pinEv(f: (e: SimEvent) => boolean) { this.pin({ kind: 'event', id: this.ev(f).id }); }
  chat(npc: string, option: string, pin = false) {
    this.must({ type: 'chat', npc, option });
    const m = this.w.threads[npc]!.msgs.at(-1)!;
    if (pin) this.pin({ kind: 'chat', id: m.id });
    return m.text;
  }
  hand(to: RoleId) { this.must({ type: 'handoff', to, evidenceIds: this.w.evidence.map((e) => e.id), note: 'Please continue with this evidence.' }); this.as(to); }
  ticket(def: string) { const t = this.w.tickets.find((x) => x.def === def); if (!t) throw new Error(`no ticket ${def}`); return t; }
  solve(def: string) { return this.do({ type: 'resolveTicket', ticketId: this.ticket(def).id, note: 'Done.' }); }
}
const SARAH = 's.mitchell';

/** Plays one cause the way a careful player would, using only actions the interface offers. */
export function playCase(p: Player, cause: CauseId) {
  const t = p.w.tickets[0]!.id;
  p.must({ type: 'takeTicket', ticketId: t });
  p.must({ type: 'verifyIdentity', ticketId: t, method: 'callback' });
  p.chat(SARAH, { wifi: 'changed', task: 'other', sso: 'prompts', intrusion: 'odd' }[cause], true);
  p.hand('sysadmin');
  p.pinEv((e) => e.code === 4740 && e.userId === SARAH);
  if (cause === 'wifi') {
    p.pinEv((e) => e.code === 6273 && e.userId === SARAH);
    const mac = p.ev((e) => e.code === 6273 && e.userId === SARAH).fields['Calling station']!;
    p.hand('network');
    p.must({ type: 'trace', query: mac });
    p.pin({ kind: 'trace', id: p.w.trace!.id });
    p.chat(SARAH, 'phone');
  }
  if (cause === 'task') {
    p.pinEv((e) => e.code === 4625);
    p.pin({ kind: 'task', id: 'ledger-sync' });
    p.must({ type: 'task', taskId: 'ledger-sync', op: 'runAs', runAs: 'svc-ledger' });
    p.hand('network');
    p.must({ type: 'trace', query: 'FIN-APP01' });
    p.pin({ kind: 'trace', id: p.w.trace!.id });
  }
  if (cause === 'sso') {
    p.pinEv((e) => e.code === 3110 && e.userId === SARAH);
    p.pin({ kind: 'service', id: 'sso' });
    p.must({ type: 'serviceConfig', serviceId: 'sso', key: 'cacheTtlMin', value: 15 });
    p.must({ type: 'serviceConfig', serviceId: 'sso', key: 'clearOnPasswordChange', value: true });
    p.must({ type: 'service', serviceId: 'sso', op: 'restart' });
    p.hand('network');
    p.must({ type: 'trace', query: 'SSO01' });
    p.pin({ kind: 'trace', id: p.w.trace!.id });
  }
  if (cause === 'intrusion') {
    p.pin({ kind: 'mfa', id: `mfa-x-${SARAH}` });
    p.must({ type: 'revokeSessions', userId: SARAH });
    p.must({ type: 'removeMfa', userId: SARAH, mfaId: `mfa-x-${SARAH}` });
    p.must({ type: 'removeRule', userId: SARAH, ruleId: `rule-x-${SARAH}` });
    p.hand('network');
    p.pinEv((e) => e.log === 'vpn' && e.level === 'warning' && e.userId === SARAH);
    p.must({ type: 'vpnPolicy', managedOnly: true });
  }
  p.as('sysadmin');
  for (const u of Object.values(p.w.users).filter((x) => x.locked)) p.must({ type: 'unlock', userId: u.id });
  p.must({ type: 'watch' });
  p.wait(16);
  p.chat(SARAH, 'status');
  p.hand('soc');
  for (const a of p.w.alerts.filter((x) => !x.verdict)) p.must({ type: 'triage', alertId: a.id, verdict: a.truth });
  const alert = p.w.alerts.find((a) => (cause === 'sso' ? a.clue === 'alert-multi' : a.clue === 'alert-repeat'))!;
  p.pin({ kind: 'alert', id: alert.id });
  if (cause === 'intrusion') {
    p.pinEv((e) => e.clue === 'vpn-success');
    p.pin({ kind: 'session', id: p.w.sessions.find((s) => s.rogue)!.id });
    p.must({ type: 'declareIncident' });
  }
}
export const SUMMARY: Record<CauseId, string> = {
  wifi: 'Her phone kept sending the old password to the staff Wi-Fi through NPS01. She updated it, I unlocked the account, and nothing failed during the 15-minute watch.',
  task: 'The scheduled task AP-Ledger-Sync on FIN-APP01 ran under her account with the old password. It was moved to svc-ledger and the watch stayed quiet.',
  sso: 'SSO01 replayed cached passwords after change CHG-2291. We corrected the cache settings and restarted the gateway. No further lockouts were seen in the watch.',
  intrusion: 'An outsider guessed her password and got in over the VPN from 203.0.113.77. We ended the sessions, removed the extra approval device and required managed devices. The watch passed.',
};
type Close = Extract<Action, { type: 'closeCase' }>;
/** An honest and complete report, built only from what is on the case record. */
export function closeRight(p: Player, cause: CauseId, more: Partial<Close> = {}): Close {
  const all = CAUSES[cause].clues.flatMap((c) => c.match);
  return {
    type: 'closeCase', rootCause: cause, scope: CAUSES[cause].scope, exposure: CAUSES[cause].exposure,
    evidenceIds: p.w.evidence.filter((e) => e.clue && all.includes(e.clue)).map((e) => e.id),
    actions: REPORT_ACTIONS.flatMap((g) => g.items).filter((x) => did(p.w, x.id)).map((x) => x.id),
    verification: REPORT_CHECKS.filter((x) => checked(p.w, x.id)).map((x) => x.id),
    summary: SUMMARY[cause], ...more,
  };
}

/** Finishes a career shift well. */
export function playShift(p: Player, track: Track = 'systems') {
  const n = p.w.career!.shift;
  p.must({ type: 'startShift' });
  const id = (d: string) => p.ticket(d).id;
  if (n === 1) {
    p.must({ type: 'verifyIdentity', ticketId: id('forgot'), method: 'callback' });
    p.must({ type: 'resetPassword', userId: 't.alvarez', guided: true });
    p.solve('forgot');
    p.must({ type: 'printJob', printerId: 'PRN-2F', op: 'cancel', jobId: p.w.prints['PRN-2F']!.jobs[0]!.id });
    p.solve('printer');
    p.do({ type: 'verifyIdentity', ticketId: id('cfo'), method: 'callback' });
    p.must({ type: 'escalateTicket', ticketId: id('cfo'), team: 'security', note: 'Impostor' });
  }
  if (n === 2) {
    p.must({ type: 'createUser', name: 'Nadia Petrov', title: 'Marketing Analyst', dept: 'Marketing', groups: ['Staff', 'Marketing'] });
    p.solve('newhire');
    p.must({ type: 'cleanFolder', hostId: 'FS01', folderId: 'dumps' });
    p.must({ type: 'cleanFolder', hostId: 'FS01', folderId: 'iislogs' });
    p.solve('disk');
    p.must({ type: 'task', taskId: 'nightly-backup', op: 'runAs', runAs: 'svc-backup' });
    p.must({ type: 'setEnabled', userId: 'k.brandt', enabled: false });
    p.must({ type: 'revokeSessions', userId: 'k.brandt' });
    p.solve('leaver');
  }
  if (n === 3) {
    p.must({ type: 'trace', query: 'AP-3F-BOARD' });
    p.must({ type: 'port', portId: p.w.devices['AP-3F-BOARD']!.portId!, vlan: 5 });
    p.solve('boardroom');
    p.must({ type: 'chat', npc: 't.singh', option: 'rogue.box' });
    p.must({ type: 'port', portId: 'SW-1F:40', enabled: false });
    p.solve('rogue');
    p.must({ type: 'fwRule', ruleId: 'fw-15', enabled: false });
    p.solve('guestfw');
  }
  if (n === 4) {
    p.must({ type: 'purgeMail', campaign: 'payroll-portal' });
    p.must({ type: 'blockSender', domain: 'northbridge-payroll.example', blocked: true });
    p.must({ type: 'revokeSessions', userId: 'j.whitlock' });
    p.must({ type: 'resetPassword', userId: 'j.whitlock', guided: true });
    p.solve('phish');
    p.must({ type: 'isolate', deviceId: Object.values(p.w.devices).find((d) => d.ownerId === 'b.carver' && d.kind === 'workstation')!.id, isolated: true });
    p.solve('beacon');
    for (const a of p.w.alerts.filter((x) => !x.verdict)) p.must({ type: 'triage', alertId: a.id, verdict: a.truth });
    p.solve('queue');
  }
  if (n === 5) {
    p.as('sysadmin');
    p.must({ type: 'serviceConfig', serviceId: 'sso', key: 'cacheTtlMin', value: 15 });
    p.must({ type: 'serviceConfig', serviceId: 'sso', key: 'clearOnPasswordChange', value: true });
    p.must({ type: 'service', serviceId: 'sso', op: 'restart' });
    for (const u of Object.values(p.w.users).filter((x) => x.locked)) p.must({ type: 'unlock', userId: u.id });
    p.solve('ssofault');
    if (track === 'systems') { p.must({ type: 'service', serviceId: 'radius', op: 'start' }); p.must({ type: 'autoStart', serviceId: 'radius', on: true }); p.solve('radiusdown'); }
    if (track === 'network') { p.as('network'); p.must({ type: 'trace', query: 'PRN-2F' }); p.must({ type: 'port', portId: p.w.devices['SW-2F']!.portId!, enabled: true }); p.solve('floordown'); }
    if (track === 'security') { p.as('network'); p.must({ type: 'vpnPolicy', managedOnly: true }); p.solve('spray'); }
    if (track === 'support') {
      p.as('helpdesk');
      p.must({ type: 'verifyIdentity', ticketId: id('lostphone'), method: 'manager' });
      p.must({ type: 'revokeSessions', userId: 'a.baptiste' });
      p.must({ type: 'removeMfa', userId: 'a.baptiste', mfaId: 'mfa-a.baptiste' });
      p.must({ type: 'resetPassword', userId: 'a.baptiste', guided: true });
      p.solve('lostphone');
    }
    p.as('sysadmin');
    p.must({ type: 'printJob', printerId: 'PRN-3F', op: 'cancel', jobId: p.w.prints['PRN-3F']!.jobs[0]!.id });
    p.solve('boardpack');
  }
  p.must({ type: 'endShift' });
}
