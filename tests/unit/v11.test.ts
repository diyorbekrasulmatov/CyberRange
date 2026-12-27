import { describe, expect, it } from 'vitest';
import { buildDebrief } from '../../src/engine/debrief';
import { CAUSES } from '../../src/engine/causes';
import { CAUSE_IDS } from '../../src/engine/world';
import { answersPing, connect, deviceHealth, traceRoute } from '../../src/engine/net';
import { fingerprint, replay } from '../../src/engine/session';
import type { CauseId } from '../../src/engine/types';
import { closeRight, playCase, Player, SUMMARY } from './helpers';

const S = 's.mitchell';
const PHONE = 'PHN-SMITCHELL';
const run = (p: Player, line: string) => { const n = p.w.terminal.length; p.do({ type: 'cmd', line }); return p.w.terminal.slice(n).map((l) => l.text).join('\n'); };
const verify = (p: Player) => p.must({ type: 'verifyIdentity', ticketId: 'INC-2041', method: 'callback' });

describe('one connectivity model', () => {
  it('a dead floor 2 uplink cuts PRN-2F, leaves PRN-1F alone, and a restored snapshot recovers', () => {
    const p = Player.sandbox();
    const clean = structuredClone(p.w);
    p.must({ type: 'inject', incident: 'floor' });
    expect(run(p, 'ping PRN-2F')).toContain('received 0');
    expect(run(p, 'ping PRN-1F')).toContain('received 2');
    expect(run(p, 'tracert PRN-1F')).toContain('Trace complete.');
    expect(deviceHealth(p.w, 'PRN-2F')).toMatchObject({ powered: true, reachable: false });
    expect(deviceHealth(p.w, 'PRN-2F').ownFault).toBeUndefined();
    expect(deviceHealth(p.w, 'SW-2F')).toMatchObject({ powered: true, reachable: false, ownFault: { kind: 'port' } });
    const q = new Player({ ...p.s, base: clean, actions: [], world: structuredClone(clean) });
    expect(run(q, 'ping PRN-2F')).toContain('received 2');
    expect(run(q, 'tracert PRN-2F')).toContain('Trace complete.');
    expect(deviceHealth(q.w, 'PRN-2F').reachable).toBe(true);
  });
  it('ping, tracert, the map and connect agree for every device under every kind of break', () => {
    const breaks: ((p: Player) => void)[] = [
      () => undefined,
      (p) => p.must({ type: 'inject', incident: 'floor' }),
      (p) => p.must({ type: 'power', deviceId: 'SRV-SW', up: false }),
      (p) => p.must({ type: 'power', deviceId: 'FW01', up: false }),
      (p) => p.must({ type: 'power', deviceId: 'WLC01', up: false }),
      (p) => p.must({ type: 'port', portId: p.w.devices['PRN-2F']!.portId!, vlan: 60 }),
      (p) => p.must({ type: 'isolate', deviceId: PHONE, isolated: true }),
    ];
    for (const brk of breaks) {
      const p = Player.sandbox();
      brk(p);
      for (const d of Object.values(p.w.devices)) {
        const c = connect(p.w, 'CORE-SW', d.id);
        const r = traceRoute(p.w, d.id);
        expect(deviceHealth(p.w, d.id).reachable, d.id).toBe(c.ok);
        expect(answersPing(p.w, d.id), d.id).toBe(c.ok && !d.silent);
        expect(r.ok, d.id).toBe(c.ok);
        // Nothing answers from behind the break.
        const stop = c.reached.length;
        for (const h of r.hops) if (c.path.indexOf(h.id) >= stop) expect(h.answered, `${d.id} via ${h.id}`).toBe(false);
      }
    }
  });
  it('lists only routed hops in tracert and every device in a physical path', () => {
    const p = Player.sandbox();
    expect(traceRoute(p.w, 'PRN-2F').hops.map((h) => h.id)).toEqual(['CORE-SW', 'PRN-2F']);
    expect(connect(p.w, 'CORE-SW', 'PRN-2F').path).toEqual(['CORE-SW', 'SW-2F', 'PRN-2F']);
    expect(run(p, 'tracert PRN-2F')).not.toContain('SW-2F');
  });
  it('does not call a silent hop an outage', () => {
    const p = Player.sandbox();
    const r = traceRoute(p.w, 'INTERNET');
    expect(r).toMatchObject({ ok: true, silent: ['FW01'], lastAnswer: 'INTERNET' });
    expect(run(p, 'tracert INTERNET')).toMatch(/Request timed out[\s\S]*It forwards traffic and ignores probes\.\nTrace complete\./);
    p.must({ type: 'power', deviceId: 'FW01', up: false });
    expect(traceRoute(p.w, 'INTERNET')).toMatchObject({ ok: false, silent: [], lastAnswer: 'CORE-SW' });
    expect(run(p, 'tracert INTERNET')).toContain('Trace incomplete');
  });
  it('stops a sign-in, a print job and a ping at the same break', () => {
    const p = Player.sandbox();
    const before = p.w.events.length;
    p.must({ type: 'inject', incident: 'floor' });
    p.wait(70);
    expect(p.w.events.slice(before).some((e) => e.text.includes('Cannot reach') && p.w.devices[e.host]?.portId?.startsWith('SW-2F'))).toBe(true);
    expect(p.w.events.slice(before).some((e) => e.text.includes('Cannot reach') && p.w.devices[e.host]?.portId?.startsWith('SW-1F'))).toBe(false);
  });
});

describe('the terminal keeps the cause to itself', () => {
  it.each(['floor', 'printer', 'radius'])('%s: ping, tracert and trace name no port and no cause', (incident) => {
    const p = Player.sandbox();
    p.must({ type: 'inject', incident });
    const out = ['ping PRN-2F', 'tracert PRN-2F', 'ping SW-2F', 'tracert SW-2F', 'ping NPS01', 'trace PRN-2F'].map((l) => run(p, l)).join('\n');
    expect(out).not.toMatch(/SW-\d?F?:\d+|CORE-SW:\d+|shut ?down|powered off|disabled|VLAN/i);
  });
  it('keeps a wrong VLAN or a closed port on the device itself out of the terminal too', () => {
    const p = Player.sandbox();
    const port = p.w.devices['PRN-2F']!.portId!;
    for (const change of [{ vlan: 60 }, { enabled: false }]) {
      p.must({ type: 'port', portId: port, ...change });
      const out = ['ping PRN-2F', 'tracert PRN-2F', 'trace PRN-2F'].map((l) => run(p, l)).join('\n');
      expect(out).toContain('received 0');
      expect(out).not.toContain(port);
      expect(out).not.toMatch(/shut ?down|VLAN|disabled/i);
    }
  });
  it('still lets the consoles show the failed port', () => {
    const p = Player.sandbox();
    p.must({ type: 'inject', incident: 'floor' });
    p.must({ type: 'trace', query: 'PRN-2F' });
    const port = p.w.devices['SW-2F']!.portId!;
    expect(p.w.ports[port]!.enabled).toBe(false);
    expect(p.w.trace!.detail).toContain(port);
  });
  it('gives affected computers a symptom, never the port', () => {
    const p = Player.sandbox();
    const before = p.w.events.length;
    p.must({ type: 'inject', incident: 'floor' });
    p.wait(60);
    const local = p.w.events.slice(before).filter((e) => e.text.startsWith('Cannot reach'));
    expect(local.length).toBeGreaterThan(0);
    for (const e of local) expect(`${e.text} ${Object.values(e.fields).join(' ')}`).not.toMatch(/Switch port|powered|:\d+/);
  });
});

describe('case 1: account and phone tell one story', () => {
  const phoneFails = (p: Player, since: number) => p.w.events.filter((e) => e.t > since && e.code === 6273 && e.userId === S);
  it('unlock alone relocks and fails the watch at once', () => {
    const p = Player.incident('wifi');
    verify(p);
    p.must({ type: 'unlock', userId: S });
    p.must({ type: 'watch' });
    const planned = p.w.case!.watch!.endsAt;
    p.wait(14);
    expect(p.w.users[S]!.locked).toBe(true);
    expect(p.w.now).toBeLessThan(planned);
    expect(p.w.case!.watch!.status).toBe('failed');
    expect(p.chat(S, 'status')).not.toMatch(/I'm in|signed in|works/i);
    expect(p.w.case!.confirmedSignIn).toBeFalsy();
  });
  it('phone first: stale retries stop, no connection is claimed, access comes with the unlock', () => {
    const p = Player.incident('wifi');
    verify(p);
    const said = p.chat(S, 'phone');
    expect(said).toContain('will not connect yet');
    expect(said).not.toMatch(/connected/i);
    expect(p.w.users[S]!.locked).toBe(true);
    expect(p.w.case!.confirmedSignIn).toBeFalsy();
    const t = p.w.now;
    p.wait(10);
    expect(phoneFails(p, t).length).toBeLessThanOrEqual(1);
    expect(p.w.events.some((e) => e.t >= t && e.code === 6272 && e.userId === S)).toBe(false);
    p.must({ type: 'unlock', userId: S });
    expect(p.w.case!.confirmedSignIn).toBeFalsy();
    p.must({ type: 'watch' });
    p.wait(16);
    expect(p.w.case!.watch!.status).toBe('passed');
    expect(p.w.events.some((e) => e.t >= t && e.code === 6272 && e.userId === S)).toBe(true);
    p.chat(S, 'status');
    expect(p.w.case!.confirmedSignIn).toBeTruthy();
    expect(p.w.users[S]!.locked).toBe(false);
  });
  it('unlock first: the phone connects with a real sign-in and the watch passes', () => {
    const p = Player.incident('wifi');
    verify(p);
    p.must({ type: 'unlock', userId: S });
    const t = p.w.now;
    expect(p.chat(S, 'phone')).toContain('connected straight away');
    expect(p.w.events.some((e) => e.t >= t && e.code === 6272 && e.userId === S)).toBe(true);
    p.must({ type: 'watch' });
    p.wait(16);
    expect(p.w.case!.watch!.status).toBe('passed');
    const alerts = p.w.alerts.filter((a) => a.userId === S && a.t > t);
    expect(alerts).toEqual([]);
  });
});

describe.each(CAUSE_IDS)('closing report: %s', (cause) => {
  const ready = () => { const p = Player.incident(cause); playCase(p, cause); return p; };
  it('returns filler, says what is missing, and keeps the case open for a revision', () => {
    const p = ready();
    const r = p.do(closeRight(p, cause, { summary: 'The problem is now resolved and everything is working fine again for the user.', accept: true }));
    expect(r.ok).toBe(false);
    expect(p.w.case!.closed).toBeUndefined();
    expect(p.w.case!.review!.blocks.join()).toContain('would fit any ticket');
    p.must(closeRight(p, cause));
    expect(p.w.case!.closed).toBeDefined();
    expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
  });
  it('returns a report without evidence, actions or verification', () => {
    const p = ready();
    p.do(closeRight(p, cause, { evidenceIds: [], actions: [], verification: [], accept: true }));
    const text = p.w.case!.review!.blocks.join('\n');
    expect(text).toMatch(/Evidence:[\s\S]*Actions:[\s\S]*Verification:/);
    expect(text).not.toContain(CAUSES[cause].label);
  });
  it('refuses actions that never happened', () => {
    const p = ready();
    p.do(closeRight(p, cause, { actions: ['policy-changed', 'password-reset'], accept: true }));
    expect(p.w.case!.review!.blocks).toHaveLength(2);
  });
  it('flags a story that contradicts the selected cause without giving the answer away', () => {
    const p = ready();
    const other: CauseId = cause === 'wifi' ? 'task' : 'wifi';
    const r = p.do(closeRight(p, cause, { summary: SUMMARY[other] }));
    expect(r.ok).toBe(false);
    expect(p.w.case!.review!.warnings.join()).toContain('Summary: it describes');
    const q = ready();
    q.do(closeRight(q, cause, { rootCause: other }));
    expect(q.w.case!.review!.warnings.join('\n')).toMatch(/Evidence: nothing you linked shows directly/);
    expect(q.w.case!.review!.warnings.join('\n')).not.toContain(CAUSES[cause].label);
  });
  it('scores a weak report below a strong one and explains the difference', () => {
    const strong = ready();
    strong.must(closeRight(strong, cause));
    const weak = ready();
    const alert = weak.w.evidence.find((e) => e.ref.kind === 'alert')!.id;
    weak.must(closeRight(weak, cause, { evidenceIds: [alert], actions: ['unlocked'], verification: ['alerts'], summary: 'Sarah Mitchell had trouble with NPS01 or SSO01 or FIN-APP01 this morning, maybe her phone.', accept: true }));
    const [s, k] = [buildDebrief(strong.w), buildDebrief(weak.w)];
    const pts = (d: typeof s) => d.areas.find((a) => a.name === 'Closing report')!;
    expect(pts(s)).toMatchObject({ points: 20, max: 20 });
    expect(pts(k).points).toBeLessThan(9);
    expect(k.score).toBeLessThan(s.score - 10);
    expect(k.report!.lines.filter((l) => !l.good).length).toBeGreaterThan(3);
    expect(k.report!.omitted.length).toBeGreaterThan(0);
  });
});

it.each<[CauseId, string]>([
  ['wifi', 'Root cause: mobile still had her previous credentials stored for wireless. Replaced them there. Account released afterwards; quiet for a quarter of an hour since.'],
  ['wifi', 'Turned out to be the handset. I asked her to retype the wifi password and then unlocked her. She confirms that she can log in.'],
  ['task', 'A nightly-style batch job on the finance server used her personal login. We switched it to the service account, and saw no new failures while monitoring.'],
  ['task', 'AP-Ledger-Sync ran as Sarah with her previous password. The scheduled task now runs as svc-ledger, and no sign-in failed during the watch.'],
  ['sso', 'The gateway was holding on to outdated credentials after a configuration change. Settings were reverted, service restarted, and all three people sign in normally.'],
  ['intrusion', 'Her mailbox was accessed by an attacker using a guessed password. Sessions revoked, rogue authenticator deleted, remote access restricted. Monitoring shows no further failures.'],
])('accepts other wording: %s', (cause, summary) => {
  const p = Player.incident(cause);
  playCase(p, cause);
  const r = p.do(closeRight(p, cause, { summary }));
  expect(r.ok, p.w.case!.review?.warnings.join(' | ')).toBe(true);
  expect(buildDebrief(p.w).score).toBe(100);
});

describe('printing', () => {
  it('says at once what printed when the blocked job is cancelled', () => {
    const p = Player.sandbox();
    p.must({ type: 'inject', incident: 'printer' });
    const q = p.w.prints['PRN-2F']!;
    const r = p.must({ type: 'printJob', printerId: 'PRN-2F', op: 'cancel', jobId: q.jobs[0]!.id });
    expect(r.message).toMatch(/print/i);
    expect(p.w.prints['PRN-2F']!.jobs).toHaveLength(0);
    expect(p.w.prints['PRN-2F']!.done).toHaveLength(2);
  });
});
