import type { CaseFact, World } from '../engine/types';
import { apply } from '../engine/actions';
import { startOf, type Session } from '../engine/session';

/**
 * Brings a version 1.0 session up to date. The saved world is kept exactly as the player left it and
 * becomes the new starting point, because replaying old actions through newer rules could change the past.
 * The old action list stays with it until the next shift starts, so "retry shift" keeps working.
 */
export function migrateSession(s: Session): Session {
  if (s.version === 2) return s;
  if ((s.version as number) !== 1 || !s.world?.devices || !Array.isArray(s.actions)) throw new Error('unknown save format');
  const world = structuredClone(s.world);
  world.schema = 2;
  world.devices['FW01']!.silent = true;
  if (world.case && !world.case.facts) world.case.facts = pastFacts(s, world);
  return { version: 2, config: s.config, base: world, actions: [], world: structuredClone(world), legacy: { ...(s.base ? { base: s.base } : {}), actions: s.actions } };
}

/** What the player had already done, read by running the old actions once on the side. */
function pastFacts(s: Session, world: World): CaseFact[] {
  const w = startOf(s);
  if (!w.case) return [];
  w.case.facts ??= [];
  for (const a of s.actions) apply(w, a);
  return w.case.facts.map((f) => ({ ...f, t: Math.min(f.t, world.now) }));
}
