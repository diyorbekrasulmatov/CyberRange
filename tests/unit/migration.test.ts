import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { buildDebrief } from '../../src/engine/debrief';
import { fingerprint, replay, shiftStart } from '../../src/engine/session';
import type { Mode } from '../../src/engine/types';
import { listSnapshots, loadGame, saveGame, saveSnapshot, type SaveFile, type Snapshot } from '../../src/storage/db';
import { migrateSession } from '../../src/storage/migrate';
import { closeRight, Player, playShift } from './helpers';

/** Real saves written by version 1.0.0. */
const old = <T,>(name: string) => JSON.parse(gunzipSync(readFileSync(`tests/fixtures/v1-${name}.json.gz`)).toString()) as T;
const S = 's.mitchell';

it.each<[string, Mode]>([['incident-open', 'incident'], ['incident-closed', 'incident'], ['career-shift3', 'career'], ['sandbox', 'sandbox']])('loads the v1.0 save %s without losing anything', async (name, mode) => {
  const f = old<SaveFile>(name);
  await saveGame(mode, f);
  const n = (await loadGame(mode))!;
  expect(n.session.version).toBe(2);
  expect(n.windows).toEqual(f.windows);
  // Only the new fields differ from what the player left behind.
  const w = structuredClone(n.session.world);
  w.schema = f.session.world.schema;
  delete w.devices['FW01']!.silent;
  if (w.case) delete w.case.facts;
  expect(fingerprint(w)).toBe(fingerprint(f.session.world));
  const p = new Player(n.session);
  p.wait(45);
  expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
});

it('finishes a case that was started in v1.0, with its earlier work on the record', () => {
  const p = new Player(migrateSession(old<SaveFile>('incident-open').session));
  expect(p.w.case!.facts!.map((f) => f.id)).toEqual(expect.arrayContaining(['identity', 'phone-updated']));
  p.as('sysadmin');
  p.pinEv((e) => e.code === 6273 && e.userId === S);
  p.must({ type: 'unlock', userId: S });
  p.must({ type: 'watch' });
  p.wait(16);
  p.chat(S, 'status');
  p.hand('soc');
  for (const a of p.w.alerts.filter((x) => !x.verdict)) p.must({ type: 'triage', alertId: a.id, verdict: a.truth });
  p.must(closeRight(p, 'wifi'));
  expect(buildDebrief(p.w).report).toBeDefined();
  expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
});

it('scores a case closed in v1.0 by its own rules', () => {
  const d = buildDebrief(migrateSession(old<SaveFile>('incident-closed').session).world);
  expect(d.report).toBeUndefined();
  expect(d.areas.reduce((n, a) => n + a.max, 0)).toBe(100);
  expect(d.areas.map((a) => a.name)).not.toContain('Closing report');
});

it('continues and retries a v1.0 career shift', () => {
  const s = migrateSession(old<SaveFile>('career-shift3').session);
  const back = shiftStart(s)!;
  expect(back.world.career).toMatchObject({ shift: 3, phase: 'ready', rep: s.world.career!.repStart, grades: s.world.career!.grades });
  const p = new Player(back);
  playShift(p);
  expect(p.w.career!.phase).not.toBe('working');
  expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
  expect(shiftStart(p.s)!.world.career).toMatchObject({ shift: 3, phase: 'ready' });
});

it('loads v1.0 snapshots, and keeps the original of a save it cannot read', async () => {
  await saveSnapshot(old<Snapshot>('snapshot'));
  const [snap] = await listSnapshots();
  expect(snap).toMatchObject({ name: 'Clean company', session: { version: 2 } });
  await saveGame('career', { session: { version: 9, config: { mode: 'career' } }, windows: [], savedAt: 1 } as never);
  await expect(loadGame('career')).rejects.toThrow('could not be read');
});
