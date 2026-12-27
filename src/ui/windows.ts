import type { WinState } from '../storage/db';
import { appDef } from './registry';

/** Pure window geometry. Every result lies completely inside the work area, so no window can get lost. */
export interface Size { w: number; h: number }
export type Snap = 'left' | 'right' | 'max';
export const MIN: Size = { w: 340, h: 240 };
/** Below this width every window fills the work area and geometry is left alone. */
export const NARROW = 860;

type Rect = Pick<WinState, 'x' | 'y' | 'w' | 'h'>;
export function clampRect(r: Rect, a: Size): Rect {
  const w = Math.min(Math.max(MIN.w, r.w), a.w);
  const h = Math.min(Math.max(MIN.h, r.h), a.h);
  return { w, h, x: Math.max(0, Math.min(r.x, a.w - w)), y: Math.max(0, Math.min(r.y, a.h - h)) };
}
export const half = (side: 'left' | 'right', a: Size): Rect => {
  const w = Math.max(Math.min(MIN.w, a.w), Math.floor(a.w / 2));
  return { x: side === 'left' ? 0 : a.w - w, y: 0, w, h: a.h };
};
const plain = (x: WinState): Rect => ({ x: x.x, y: x.y, w: x.w, h: x.h });

export function snapTo(x: WinState, to: Snap, a: Size): WinState {
  const prev = x.snap ? x.prev : plain(x);
  const keep = prev ? { prev } : {};
  if (to === 'max') return { ...x, max: true, ...(x.snap ? {} : keep) };
  return { ...x, ...half(to, a), max: false, snap: to, ...keep };
}
/** Back to the size and place from before snapping or maximizing. */
export function unsnap(x: WinState, a: Size): WinState {
  const { snap: _s, prev, ...rest } = x;
  if (x.max && x.snap) return { ...x, max: false, ...half(x.snap, a) };
  return { ...rest, ...clampRect(prev ?? plain(x), a), max: false };
}
export const refit = (list: WinState[], a: Size): WinState[] => (a.w <= NARROW ? list : list.map((x) => ({ ...x, ...(x.snap ? half(x.snap, a) : clampRect(x, a)) })));

/** Finds the spot that covers the least of what is already open, next to other windows where that is possible. */
export function place(app: string, open: WinState[], a: Size, left: number): WinState {
  const d = appDef(app);
  const others = open.filter((o) => !o.min && !o.max);
  const h = Math.min(d.h, a.h - 20);
  const room = a.w - left - 10;
  const full = Math.max(Math.min(MIN.w, a.w), Math.min(d.w, room));
  const at = (x: number, y: number, w: number): Rect => clampRect({ x, y, w, h }, a);
  const list: Rect[] = [at(left, 10, full)];
  const corners = [at(a.w - full - 10, 10, full), at(left, a.h - h - 10, full), at(a.w - full - 10, a.h - h - 10, full)];
  for (const o of others) {
    const right = a.w - (o.x + o.w) - 18;
    if (right >= 460) list.push(at(o.x + o.w + 8, 10, Math.min(full, right)));
    const before = o.x - left - 8;
    if (before >= 460) list.push(at(o.x - Math.min(full, before) - 8, 10, Math.min(full, before)));
    list.push(at(o.x + 34, o.y + 38, full), at(o.x - 34, o.y + 38, full));
  }
  list.push(...corners);
  const cover = (r: Rect) => others.reduce((n, o) => {
    const ow = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x);
    const oh = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y);
    if (ow <= 0 || oh <= 0) return n;
    // A hidden title bar costs extra: it is what the player needs to get the window back.
    const title = r.y < o.y + 34 && r.y + r.h > o.y ? Math.min(ow, o.w) * 260 : 0;
    return n + ow * oh + title;
  }, 0);
  const best = list.map((r, i) => ({ r, cost: cover(r) + i })).sort((p, q) => p.cost - q.cost)[0]!.r;
  return { app, ...best, z: 1, min: false, max: false };
}
