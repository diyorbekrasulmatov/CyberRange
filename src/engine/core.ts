import type { Alert, Job, JournalEntry, LogName, Level, Notice, SimEvent, World } from './types';

export const MIN = 60;
export const HOUR = 3600;
export const DAY = 86400;
/** Monday 9 March 2026, 00:00. The simulation has its own calendar and never reads the real clock. */
export const EPOCH = Date.UTC(2026, 2, 9) / 1000;

const MAX_EVENTS = 2600;

/** mulberry32, with its state kept in the world so that replays draw identical numbers. */
export function rand(w: World): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (w: World, lo: number, hi: number) => lo + Math.floor(rand(w) * (hi - lo + 1));
export const nextId = (w: World, prefix: string) => `${prefix}-${++w.seq}`;

const two = (n: number) => String(n).padStart(2, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function clock(t: number, seconds = false): string {
  const d = new Date(t * 1000);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}${seconds ? `:${two(d.getUTCSeconds())}` : ''}`;
}
export function day(t: number): string {
  const d = new Date(t * 1000);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
export const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`;
export const stamp = (t: number) => `${day(t)} ${clock(t, true)}`;

export function schedule(w: World, at: number, job: Job) {
  w.queue.push({ at, seq: ++w.seq, job });
}

export interface EmitInput {
  log: LogName; host: string; text: string; code?: number; level?: Level;
  fields?: Record<string, string>; userId?: string; clue?: string; t?: number;
}
export function emit(w: World, e: EmitInput): SimEvent {
  const ev: SimEvent = {
    id: nextId(w, 'EV'), t: e.t ?? w.now, log: e.log, host: e.host, level: e.level ?? 'info',
    text: e.text, fields: e.fields ?? {},
  };
  if (e.code !== undefined) ev.code = e.code;
  if (e.userId) ev.userId = e.userId;
  if (e.clue) ev.clue = e.clue;
  w.events.push(ev);
  if (w.events.length > MAX_EVENTS) w.events.splice(0, w.events.length - MAX_EVENTS);
  return ev;
}

export function notify(w: World, title: string, text: string, tone: Notice['tone'] = 'info', app?: string, role?: Notice['role']) {
  w.notices.push({ id: nextId(w, 'NT'), t: w.now, title, text, tone, read: false, ...(app ? { app } : {}), ...(role ? { role } : {}) });
  if (w.notices.length > 60) w.notices.splice(0, w.notices.length - 60);
}

export function journal(w: World, kind: JournalEntry['kind'], text: string) {
  w.journal.push({ t: w.now, kind, text, ...(kind === 'world' ? {} : { role: w.role }) });
}

export function say(w: World, npc: string, from: string, text: string, clue?: string) {
  const th = (w.threads[npc] ??= { id: npc, unread: 0, msgs: [] });
  th.msgs.push({ id: nextId(w, 'MSG'), t: w.now, from, text, ...(clue ? { clue } : {}) });
  if (from !== 'me') th.unread++;
}

export function raiseAlert(w: World, a: Omit<Alert, 'id' | 't'>): Alert {
  const alert: Alert = { id: nextId(w, 'AL'), t: w.now, ...a };
  w.alerts.push(alert);
  notify(w, `Alert: ${a.title}`, a.detail, a.severity === 'high' ? 'bad' : 'warn', 'siem');
  return alert;
}

export const nameOf = (w: World, id: string) => w.users[id]?.name ?? id;
export const firstName = (w: World, id: string) => nameOf(w, id).split(' ')[0] ?? id;
