import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { INJECTIONS } from '../../src/engine/faults';
import { fingerprint, replay } from '../../src/engine/session';
import { searchEvents } from '../../src/engine/siem';
import { deleteGame, listSnapshots, loadGame, saveGame, saveSnapshot } from '../../src/storage/db';
import { Player } from './helpers';

describe('sandbox', () => {
  it.each(INJECTIONS.map((i) => i.id))('injects %s with a visible, replayable effect', (incident) => {
    const p = Player.sandbox();
    const before = p.w.events.length;
    p.must({ type: 'inject', incident });
    p.wait(25);
    const fresh = p.w.events.slice(before);
    expect(fresh.some((e) => e.level !== 'info')).toBe(true);
    expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
  });
  it('reacts to account and network edits', () => {
    const p = Player.sandbox();
    const status = () => p.chat('s.mitchell', 'status');
    expect(status()).toContain('everything looks normal');
    p.must({ type: 'setEnabled', userId: 's.mitchell', enabled: false });
    expect(status()).toContain('disabled');
    p.must({ type: 'setEnabled', userId: 's.mitchell', enabled: true });
    p.must({ type: 'power', deviceId: 'AP-2F-EAST', up: false });
    expect(status()).toContain("phone won't join");
    p.must({ type: 'port', portId: p.w.devices['SW-2F']!.portId!, enabled: false });
    expect(status()).toContain('not on the network');
  });
  it('replays from a restored snapshot', () => {
    const p = Player.sandbox();
    p.must({ type: 'inject', incident: 'floor' });
    const base = structuredClone(p.w);
    const q = new Player({ version: 1, config: p.s.config, base, actions: [], world: structuredClone(base) });
    q.wait(30);
    expect(fingerprint(replay(q.s))).toBe(fingerprint(q.w));
  });
});

describe('saves', () => {
  it('isolates saves by mode and restores them exactly', async () => {
    const a = Player.incident('wifi');
    const b = Player.sandbox();
    a.wait(5);
    b.must({ type: 'inject', incident: 'beacon' });
    await saveGame('incident', { session: a.s, windows: [], savedAt: 1 });
    await saveGame('sandbox', { session: b.s, windows: [], savedAt: 2 });
    expect(fingerprint((await loadGame('incident'))!.session.world)).toBe(fingerprint(a.w));
    expect(fingerprint((await loadGame('sandbox'))!.session.world)).toBe(fingerprint(b.w));
    expect(await loadGame('career')).toBeUndefined();
    await deleteGame('sandbox');
    expect(await loadGame('sandbox')).toBeUndefined();
    expect(await loadGame('incident')).toBeDefined();
  });
  it('stores several snapshots, newest first', async () => {
    const p = Player.sandbox();
    await saveSnapshot({ id: 'a', name: 'Clean', savedAt: 1, session: p.s });
    await saveSnapshot({ id: 'b', name: 'Broken', savedAt: 2, session: p.s });
    expect((await listSnapshots()).map((s) => s.name)).toEqual(['Broken', 'Clean']);
  });
});

describe('console and search', () => {
  it('answers from simulated state and runs changes through the same rules', () => {
    const p = Player.sandbox();
    const run = (line: string) => { p.do({ type: 'cmd', line }); return p.w.terminal.map((l) => l.text).join('\n'); };
    p.must({ type: 'power', deviceId: 'PRINT01', up: false });
    const ping = run('ping PRINT01');
    expect(ping).toContain('Request timed out');
    expect(ping).toContain('received 0, lost 2');
    expect(ping).not.toMatch(/powered|SW-|port/i);
    expect(run('net user s.mitchell')).toMatch(/Full name +Sarah Mitchell[\s\S]*Account locked +No[\s\S]*\d+ Jan/);
    expect(run('rm -rf /')).toContain("'rm' is not recognised");
    run('block 203.0.113.9');
    expect(p.w.fw.blocked).toContain('203.0.113.9');
    run('clear');
    expect(p.w.terminal).toHaveLength(0);
  });
  it('filters events by field and free text', () => {
    const p = Player.incident('wifi');
    const hits = searchEvents(p.w.events, 'id:4740 user:s.mitchell');
    expect(hits.length).toBeGreaterThan(1);
    expect(hits.every((e) => e.code === 4740)).toBe(true);
    expect(searchEvents(p.w.events, 'nothing-matches-this')).toHaveLength(0);
  });
});
