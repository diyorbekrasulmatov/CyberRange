import type { Action, Result, World, WorldConfig } from './types';
import { apply } from './actions';
import { createWorld } from './world';

/**
 * A session is a starting point plus the list of actions taken since. The current world is
 * a cache: replaying the list from the start must always give the same world.
 */
export interface Session {
  version: 1 | 2; config: WorldConfig; base?: World; actions: Action[]; world: World;
  /** Actions of a version 1.0 save, kept so that the shift in progress can still be retried. */
  legacy?: { base?: World; actions: Action[] };
}

/** Actions that only mark things as read are applied but never logged. */
const QUIET = new Set(['readNotices', 'readThread']);

export const newSession = (config: WorldConfig): Session => {
  const world = createWorld(config);
  return { version: 2, config: world.config, actions: [], world };
};
export const cloneWorld = (w: World): World => ({ ...structuredClone({ ...w, events: [] }), events: w.events.slice() });

export function dispatch(s: Session, action: Action): { session: Session; result: Result } {
  const world = cloneWorld(s.world);
  const result = apply(world, action);
  if (QUIET.has(action.type)) return { session: { ...s, world }, result };
  const last = s.actions[s.actions.length - 1];
  const actions = action.type === 'wait' && last?.type === 'wait' && last.seconds + action.seconds <= 4 * 3600
    ? [...s.actions.slice(0, -1), { type: 'wait' as const, seconds: last.seconds + action.seconds }]
    : [...s.actions, action];
  return { session: { ...s, actions, world }, result };
}

export const startOf = (s: Pick<Session, 'config' | 'base'>): World => (s.base ? structuredClone(s.base) : createWorld(s.config));

/** Rebuilds the world after the first `count` actions. */
export function replay(s: Pick<Session, 'config' | 'base' | 'actions'>, count = s.actions.length): World {
  const w = startOf(s);
  for (const a of s.actions.slice(0, count)) apply(w, a);
  return w;
}

/** Order-independent fingerprint of everything that matters. Read markers are left out on purpose. */
export function fingerprint(w: World): string {
  const strip = {
    ...w,
    notices: w.notices.map(({ read: _read, ...n }) => n),
    threads: Object.fromEntries(Object.entries(w.threads).map(([k, t]) => [k, t.msgs])),
  };
  const canon = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${canon(x)}`).join(',')}}`;
    return JSON.stringify(v) ?? 'null';
  };
  const text = canon(strip);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).toUpperCase();
}

/** Index of the action that began the current career shift, used to retry a shift. */
export const shiftStartIndex = (s: Pick<Session, 'actions'>) => s.actions.map((a) => a.type).lastIndexOf('startShift');
/** Whether "restart this shift" has a start to go back to. */
export const canRetry = (s: Session) => shiftStartIndex(s) >= 0 || (!!s.legacy && shiftStartIndex(s.legacy) >= 0);
/** The session as it was before the current shift began. Undefined when there is nothing to go back to. */
export function shiftStart(s: Session): Session | undefined {
  const i = shiftStartIndex(s);
  if (i >= 0) return rewind(s, i);
  const old = s.legacy && shiftStartIndex(s.legacy);
  if (!s.legacy || old === undefined || old < 0) return undefined;
  const world = replay({ config: s.config, ...s.legacy }, old);
  world.schema = 2;
  // The record so far stays what the player earned, whatever newer rules would make of the old actions.
  const now = s.world.career!;
  world.career = { ...world.career!, shift: now.shift, rep: now.repStart, repStart: now.repStart, grades: now.grades, reviews: now.reviews };
  return { version: 2, config: s.config, base: world, actions: [], world: structuredClone(world), legacy: s.legacy };
}
export function rewind(s: Session, count: number): Session {
  const actions = s.actions.slice(0, count);
  return { ...s, actions, world: replay({ ...s, actions }) };
}
