import { describe, expect, it } from 'vitest';
import { HEADCOUNT } from '../../src/engine/company';
import { cloneWorld, fingerprint, newSession, replay } from '../../src/engine/session';
import { advance } from '../../src/engine/jobs';
import { CAUSE_IDS, causeForSeed, createWorld } from '../../src/engine/world';
import { reach } from '../../src/engine/net';
import { attempt } from '../../src/engine/auth';
import { Player, playCase } from './helpers';

describe('company', () => {
  it('has exactly 48 employees with unique accounts and a manager chain', () => {
    const w = createWorld({ seed: 1, mode: 'sandbox' });
    const staff = Object.values(w.users).filter((u) => u.kind === 'employee');
    expect(HEADCOUNT).toBe(48);
    expect(staff).toHaveLength(48);
    expect(staff.filter((u) => !u.managerId).map((u) => u.id)).toEqual(['r.ashworth']);
    staff.forEach((u) => u.managerId && expect(w.users[u.managerId], u.id).toBeDefined());
  });
  it('gives every device a unique hardware address and a route to the core', () => {
    const w = createWorld({ seed: 1, mode: 'sandbox' });
    const d = Object.values(w.devices);
    expect(new Set(d.map((x) => x.mac)).size).toBe(d.length);
    d.filter((x) => x.kind === 'workstation' || x.kind === 'phone').forEach((x) => expect(reach(w, x.id, 'DC01'), x.id).toEqual({ ok: true, reason: 'Reachable' }));
  });
});

describe('seeded clock and replay', () => {
  it('builds identical worlds from the same seed and different ones from another', () => {
    const c = { seed: 42, mode: 'incident' as const };
    expect(fingerprint(createWorld(c))).toBe(fingerprint(createWorld(c)));
    expect(fingerprint(createWorld(c))).not.toBe(fingerprint(createWorld({ ...c, seed: 43 })));
  });
  it('advances the same way in one step or many', () => {
    const a = createWorld({ seed: 5, mode: 'incident' });
    const b = cloneWorld(a);
    advance(a, 3600);
    for (let i = 0; i < 360; i++) advance(b, 10);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
  it.each(CAUSE_IDS)('replays a full %s case to the same world', (cause) => {
    const p = Player.incident(cause);
    playCase(p, cause);
    expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
  });
  it('survives a JSON round trip', () => {
    const p = Player.incident('wifi');
    playCase(p, 'wifi');
    const copy = JSON.parse(JSON.stringify(p.s));
    expect(fingerprint(replay(copy))).toBe(fingerprint(p.w));
  });
  it('picks the hidden cause from the seed and reaches all four', () => {
    const seen = new Set(Array.from({ length: 60 }, (_, i) => causeForSeed(i + 1)));
    expect([...seen].sort()).toEqual([...CAUSE_IDS].sort());
    expect(newSession({ seed: 9, mode: 'incident' }).config.cause).toBe(causeForSeed(9));
  });
});

describe('authentication', () => {
  const fresh = () => createWorld({ seed: 2, mode: 'sandbox' });
  const ws = (w: ReturnType<typeof fresh>, u: string) => Object.values(w.devices).find((d) => d.ownerId === u && d.kind === 'workstation')!.id;
  it('locks after the configured number of wrong passwords', () => {
    const w = fresh();
    w.policy.threshold = 3;
    const r = [0, 0, 0, 1].map((version) => attempt(w, { userId: 'y.mori', via: 'desktop', deviceId: ws(w, 'y.mori'), version }));
    expect(r).toEqual(['bad', 'bad', 'bad', 'locked']);
    expect(w.events.filter((e) => e.code === 4740 && e.userId === 'y.mori')).toHaveLength(1);
  });
  it('fails over to DC02 when DC01 is off and stops when both are', () => {
    const w = fresh();
    w.devices['DC01']!.up = false;
    const go = () => attempt(w, { userId: 'y.mori', via: 'desktop', deviceId: ws(w, 'y.mori'), version: 1 });
    expect(go()).toBe('ok');
    expect(w.events.at(-1)!.host).toBe('DC02');
    w.devices['DC02']!.up = false;
    expect(go()).not.toBe('ok');
  });
  it('unlocks by timer when the policy says so', () => {
    const w = fresh();
    w.policy.durationMin = 10;
    for (let i = 0; i < 5; i++) attempt(w, { userId: 'y.mori', via: 'desktop', deviceId: ws(w, 'y.mori'), version: 0 });
    expect(w.users['y.mori']!.locked).toBe(true);
    advance(w, 660);
    expect(w.users['y.mori']!.locked).toBe(false);
  });
  it('shows one failed Wi-Fi sign-in consistently on every host', () => {
    const w = fresh();
    const phone = Object.values(w.devices).find((d) => d.id === 'PHN-SMITCHELL')!;
    attempt(w, { userId: 's.mitchell', via: 'wifi', deviceId: phone.id, version: 0 });
    const mine = w.events.filter((e) => e.t === w.now && e.userId === 's.mitchell' && e.level === 'warning');
    const by = (host: string) => mine.find((e) => e.host === host)!;
    expect(by('DC01').code).toBe(4776);
    expect(by('DC01').fields['Caller computer']).toBe('NPS01');
    expect(by('NPS01').fields['Calling station']).toBe(phone.mac);
    expect(by('WLC01').fields).toMatchObject({ Client: phone.mac, 'Access point': phone.apId });
  });
});
