import { describe, expect, it } from 'vitest';
import { buildDebrief } from '../../src/engine/debrief';
import { CAUSE_IDS } from '../../src/engine/world';
import { CAUSES } from '../../src/engine/causes';
import { isForwarded } from '../../src/engine/siem';
import { closeRight, playCase, Player } from './helpers';

const S = 's.mitchell';
const verified = (p: Player) => p.must({ type: 'verifyIdentity', ticketId: 'INC-2041', method: 'callback' });

describe.each(CAUSE_IDS)('cause: %s', (cause) => {
  it('opens with the same ticket and a locked account', () => {
    const p = Player.incident(cause);
    expect(p.w.tickets[0]).toMatchObject({ id: 'INC-2041', title: 'Locked out again after password change' });
    expect(p.w.users[S]!.locked).toBe(true);
  });
  it('locks Sarah again when she is only unlocked', () => {
    const p = Player.incident(cause);
    verified(p);
    p.must({ type: 'unlock', userId: S });
    p.wait(20);
    expect(p.w.users[S]!.locked).toBe(true);
    expect(p.w.case!.relocks).toBe(1);
  });
  it('is not solved by a plain password reset', () => {
    const p = Player.incident(cause);
    verified(p);
    p.must({ type: 'resetPassword', userId: S, guided: false });
    p.wait(20);
    expect(p.w.users[S]!.locked).toBe(true);
  });
  it('can be solved perfectly, using all four roles', () => {
    const p = Player.incident(cause);
    playCase(p, cause);
    p.must(closeRight(p, cause));
    expect(p.w.case!.review).toBeUndefined();
    const d = buildDebrief(p.w);
    expect(d.clues.filter((c) => !c.found).map((c) => c.def.id)).toEqual([]);
    expect(d.fixState).toBe('fixed');
    expect(p.w.case!.engaged.sort()).toEqual(['helpdesk', 'network', 'soc', 'sysadmin']);
    expect(d.score).toBe(100);
  });
  it('gives three hints for each step, ending with an instruction', () => {
    const p = Player.incident(cause);
    const texts = [1, 2, 3].map(() => p.must({ type: 'hint' }).message);
    expect(texts).toEqual(CAUSES[cause].steps[0]!.levels);
    expect(p.do({ type: 'hint' }).ok).toBe(false);
  });
});

it('gives each cause its own caller, clues and story', () => {
  const caller = (c: (typeof CAUSE_IDS)[number]) => Player.incident(c).ev((e) => e.code === 4740 && e.userId === S).fields['Caller computer'];
  expect(CAUSE_IDS.map(caller)).toEqual(['NPS01', 'FIN-APP01', 'SSO01', 'NPS01']);
  expect(new Set(CAUSE_IDS.map((c) => CAUSES[c].truth)).size).toBe(4);
  const station = (c: 'wifi' | 'intrusion') => Player.incident(c).ev((e) => e.code === 6273 && e.userId === S).fields;
  expect(station('wifi')['NAS identifier']).toBe('WLC01');
  expect(station('intrusion')).toMatchObject({ 'NAS identifier': 'FW01', 'Calling station': '203.0.113.77' });
});

describe('rules of the case', () => {
  it('needs a handoff before another role can change anything', () => {
    const p = Player.incident('wifi');
    p.as('sysadmin');
    expect(p.do({ type: 'unlock', userId: S }).message).toContain('no work order');
  });
  it('keeps role permissions apart', () => {
    const p = Player.incident('task');
    expect(p.do({ type: 'task', taskId: 'ledger-sync', op: 'disable' }).ok).toBe(false);
    expect(p.do({ type: 'blockIp', ip: '203.0.113.77', blocked: true }).ok).toBe(false);
    p.do({ type: 'cmd', line: 'get-winevent DC01 4740' });
    expect(p.w.terminal.at(-1)!.text).toContain('Access denied');
  });
  it('requires a passed verification watch before closing', () => {
    const p = Player.incident('wifi');
    verified(p);
    p.chat(S, 'phone');
    p.must({ type: 'unlock', userId: S });
    p.hand('soc');
    expect(p.do(closeRight(p, 'wifi')).message).toContain('Verification is required');
  });
  it('fails the watch while the cause is active, then lets the player recover', () => {
    const p = Player.incident('wifi');
    verified(p);
    p.must({ type: 'unlock', userId: S });
    p.must({ type: 'watch' });
    p.wait(16);
    expect(p.w.case!.watch).toMatchObject({ status: 'failed' });
    p.chat(S, 'phone');
    p.must({ type: 'unlock', userId: S });
    p.must({ type: 'watch' });
    p.wait(16);
    expect(p.w.case!.watch).toMatchObject({ status: 'passed' });
    p.hand('soc');
    p.pinEv((e) => e.code === 6273);
    p.must(closeRight(p, 'wifi'));
    expect(buildDebrief(p.w).score).toBeLessThan(70);
  });
  it('sends an early closed ticket back', () => {
    const p = Player.incident('wifi');
    verified(p);
    p.must({ type: 'unlock', userId: S });
    expect(p.solve('lockout').ok).toBe(false);
    expect(p.ticket('lockout')).toMatchObject({ status: 'in_progress', reopened: 1 });
  });
  it('records a violation for skipping identity and for weakening the policy', () => {
    const p = Player.incident('wifi');
    p.must({ type: 'unlock', userId: S });
    p.hand('sysadmin');
    p.must({ type: 'policy', threshold: 0, windowMin: 30, durationMin: 0 });
    p.wait(6);
    expect(p.w.case!.violations.map((v) => v.id)).toEqual(['unverified', 'policy-off']);
    expect(p.w.threads['v.lindqvist']!.msgs.at(-1)!.text).toContain('auditor');
  });
});

describe('wrong turns and recovery', () => {
  it('wifi: blocking the phone is only a partial fix', () => {
    const p = Player.incident('wifi');
    verified(p);
    p.hand('network');
    p.must({ type: 'isolate', deviceId: 'PHN-SMITCHELL', isolated: true });
    p.wait(12);
    expect(CAUSES.wifi.fix(p.w).state).toBe('partial');
    expect(p.w.threads[S]!.msgs.at(-1)!.text).toContain('phone has dropped off');
    p.must({ type: 'isolate', deviceId: 'PHN-SMITCHELL', isolated: false });
    p.chat(S, 'phone');
    expect(CAUSES.wifi.fix(p.w).state).toBe('fixed');
  });
  it('task: disabling the job upsets Finance until it runs under a service account', () => {
    const p = Player.incident('task');
    verified(p);
    p.hand('sysadmin');
    p.must({ type: 'task', taskId: 'ledger-sync', op: 'disable' });
    p.wait(14);
    expect(CAUSES.task.fix(p.w).state).toBe('partial');
    expect(p.w.threads['g.lindholm']!.msgs.at(-1)!.text).toContain('ledger');
    p.must({ type: 'task', taskId: 'ledger-sync', op: 'runAs', runAs: 'svc-ledger' });
    p.must({ type: 'task', taskId: 'ledger-sync', op: 'enable' });
    p.must({ type: 'task', taskId: 'ledger-sync', op: 'run' });
    expect(CAUSES.task.fix(p.w).state).toBe('fixed');
  });
  it('sso: a restart alone changes nothing, clearing the cache is partial, settings fix it', () => {
    const p = Player.incident('sso');
    verified(p);
    p.hand('sysadmin');
    p.must({ type: 'service', serviceId: 'sso', op: 'restart' });
    expect(CAUSES.sso.fix(p.w).state).toBe('active');
    p.must({ type: 'service', serviceId: 'sso', op: 'flush' });
    expect(CAUSES.sso.fix(p.w).state).toBe('partial');
    p.must({ type: 'serviceConfig', serviceId: 'sso', key: 'cacheTtlMin', value: 15 });
    p.must({ type: 'serviceConfig', serviceId: 'sso', key: 'clearOnPasswordChange', value: true });
    expect(CAUSES.sso.fix(p.w).state).toBe('partial');
    p.must({ type: 'service', serviceId: 'sso', op: 'restart' });
    expect(CAUSES.sso.fix(p.w).state).toBe('fixed');
  });
  it('intrusion: blocking one address only moves the attacker', () => {
    const p = Player.incident('intrusion');
    p.hand('network');
    p.must({ type: 'blockIp', ip: '203.0.113.77', blocked: true });
    p.wait(15);
    expect(p.w.attack!.ip).toBe('198.51.100.24');
    expect(CAUSES.intrusion.fix(p.w).state).toBe('active');
    p.must({ type: 'blockIp', ip: '198.51.100.24', blocked: true });
    p.wait(10);
    expect(p.w.attack!.gaveUp).toBe(true);
  });
  it('intrusion: closing with a session open reopens the case and can lead to fraud', () => {
    const p = Player.incident('intrusion');
    verified(p);
    p.hand('network');
    p.must({ type: 'vpnPolicy', managedOnly: true });
    p.hand('sysadmin');
    p.must({ type: 'unlock', userId: S });
    p.must({ type: 'watch' });
    p.wait(16);
    p.hand('soc');
    p.must({ type: 'pin', ref: { kind: 'session', id: p.w.sessions.find((x) => x.rogue)!.id } });
    const r = p.do(closeRight(p, 'intrusion', { accept: true }));
    expect(r.ok).toBe(false);
    expect(r.message).toContain('reopened');
    expect(p.w.case!.closed).toBeUndefined();
    p.wait(40);
    expect(p.w.case!.fraudSent).toBe(true);
    p.must({ type: 'revokeSessions', userId: S });
    p.must({ type: 'removeMfa', userId: S, mfaId: `mfa-x-${S}` });
    p.must({ type: 'removeRule', userId: S, ruleId: `rule-x-${S}` });
    p.must({ type: 'watch' });
    p.wait(16);
    p.must(closeRight(p, 'intrusion', { accept: true }));
    const d = buildDebrief(p.w);
    expect(d.penalties.length).toBeGreaterThan(1);
    expect(d.score).toBeLessThan(60);
  });
  it('explains a wrong diagnosis in the debrief', () => {
    const p = Player.incident('task');
    playCase(p, 'task');
    const wrong = closeRight(p, 'task', { rootCause: 'typo', summary: 'Sarah probably mistyped her new password at the FIN-APP01 server a few times.' });
    const r = p.do(wrong);
    expect(r.ok).toBe(false);
    expect(r.message + p.w.case!.review!.warnings.join()).not.toMatch(/scheduled task/i);
    p.must({ ...wrong, accept: true });
    expect(buildDebrief(p.w).answers[0]).toMatchObject({ ok: false, right: 'A scheduled task running with an old password' });
  });
});

it('keeps the roles\' views of the same lockout consistent', () => {
  const p = Player.incident('wifi');
  const lock = p.ev((e) => e.code === 4740 && e.userId === S);
  const alert = p.w.alerts.find((a) => a.rule === 'R-101')!;
  expect(alert.eventIds).toContain(lock.id);
  expect(isForwarded(lock)).toBe(true);
  const radius = p.ev((e) => e.code === 6273 && e.userId === S);
  expect(isForwarded(radius)).toBe(false);
  p.as('network').must({ type: 'trace', query: radius.fields['Calling station']! });
  expect(p.w.trace).toMatchObject({ deviceId: 'PHN-SMITCHELL' });
  expect(p.w.trace!.path).toEqual(['PHN-SMITCHELL', 'AP-2F-EAST', 'SW-2F', 'CORE-SW', 'SRV-SW', 'DC01']);
});
