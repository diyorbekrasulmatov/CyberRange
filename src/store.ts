import { useSyncExternalStore } from 'react';
import type { Action, Mode, ReportFields, Result, RoleId, World, WorldConfig } from './engine/types';
import { buildDebrief } from './engine/debrief';
import { causeForSeed } from './engine/world';
import { dispatch, newSession, shiftStart, type Session } from './engine/session';
import {
  DEFAULT_SETTINGS, deleteGame, deleteSnapshot, listSnapshots, loadGame, loadRecords, loadSettings, saveGame, saveRecords, saveSettings,
  saveSnapshot, type CaseRecord, type SaveFile, type Settings, type Snapshot, type WinState,
} from './storage/db';
import { NARROW, place, refit, snapTo, unsnap, type Size, type Snap } from './ui/windows';
import { appsFor } from './ui/registry';

export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'warn' | 'bad'; role?: RoleId }
export interface ConfirmBox { title: string; text: string; confirm: string; run: () => void }
export interface AppState {
  ready: boolean;
  storageError?: string;
  session?: Session;
  windows: WinState[];
  /** The unfinished closing report. It is part of the save, so a half-written report survives a reload. */
  draft: Partial<ReportFields>;
  toasts: Toast[];
  settings: Settings;
  saves: Partial<Record<Mode, SaveFile>>;
  snapshots: Snapshot[];
  records: CaseRecord[];
  live: boolean;
  tour: boolean;
  confirm?: ConfirmBox;
  focus: { app: string; arg?: string; n: number };
}

let state: AppState = {
  ready: false, windows: [], draft: {}, toasts: [], settings: DEFAULT_SETTINGS, saves: {}, snapshots: [], records: [], live: false, tour: false,
  focus: { app: '', n: 0 },
};
const listeners = new Set<() => void>();
const set = (patch: Partial<AppState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getState = () => state;
export function useApp<T>(pick: (s: AppState) => T): T { return useSyncExternalStore(subscribe, () => pick(state)); }
export const useWorld = (): World => useApp((s) => s.session!.world);

// Saving: the newest state always wins, and only one write runs at a time.
let saving: Promise<void> | undefined;
let dirty = false;
/** Resolves once everything up to this moment is written, also when another write was already running. */
function flush(): Promise<void> {
  dirty = true;
  saving ??= writeAll().finally(() => { saving = undefined; });
  return saving;
}
async function writeAll() {
  while (dirty) {
    dirty = false;
    const s = state.session;
    if (!s) break;
    const file: SaveFile = { session: s, windows: state.windows, savedAt: Date.now(), draft: state.draft };
    try {
      await saveGame(s.config.mode, file);
      state.saves = { ...state.saves, [s.config.mode]: file };
      if (state.storageError) { const { storageError: _gone, ...rest } = state; state = rest; listeners.forEach((l) => l()); }
    } catch (e) {
      set({ storageError: `Progress could not be saved: ${e instanceof Error ? e.message : 'storage unavailable'}` });
    }
  }
}
const touch = () => { void flush(); };

export async function boot() {
  try {
    // One damaged save must not hide the others.
    const problems: string[] = [];
    const load = (m: Mode) => loadGame(m).catch((e: unknown) => { if (!(e instanceof Error && e.message.startsWith('The saved'))) throw e; problems.push(e.message); return undefined; });
    const [settings, records, snapshots, incident, career, sandbox] = await Promise.all([
      loadSettings(), loadRecords(), listSnapshots(), load('incident'), load('career'), load('sandbox'),
    ]);
    set({ ready: true, settings, records, snapshots, ...(problems.length ? { storageError: `${problems.join(' ')} A copy of it was kept, and your other saves are fine.` } : {}), saves: { ...(incident && { incident }), ...(career && { career }), ...(sandbox && { sandbox }) } });
    const mode = location.hash.slice(1) as Mode;
    if (state.saves[mode]) resume(mode);
  } catch {
    set({ ready: true, storageError: 'This browser is blocking local storage, so progress will not be saved.' });
  }
}

let toastId = 0;
export function toast(text: string, tone: Toast['tone'] = 'info', role?: RoleId) {
  if (!text) return;
  const id = ++toastId;
  set({ toasts: [...state.toasts.slice(-2), { id, text, tone, ...(role ? { role } : {}) }] });
  setTimeout(() => dismissToast(id), 7000);
}
export const dismissToast = (id: number) => set({ toasts: state.toasts.filter((t) => t.id !== id) });

export function act(action: Action): Result {
  if (!state.session) return { ok: false, message: '' };
  const before = state.session.world.seq;
  const { session, result } = dispatch(state.session, action);
  set({ session });
  touch();
  const fresh = session.world.notices.filter((n) => Number(n.id.split('-')[1]) > before);
  // A handoff notice already says what the result says, and it carries the switch button.
  if (result.message && !fresh.some((n) => n.role)) toast(result.message, result.tone ?? (result.ok ? 'good' : 'warn'));
  for (const n of fresh.slice(-2)) toast(`${n.title}. ${n.text}`, n.tone, n.role);
  if (action.type === 'closeCase' && result.ok) finishCase(session);
  return result;
}

function finishCase(s: Session) {
  const rec: CaseRecord = { seed: s.config.seed, cause: s.config.cause!, score: buildDebrief(s.world).score, at: Date.now() };
  const records = [...state.records, rec].slice(-50);
  set({ records });
  void saveRecords(records).catch(() => undefined);
  openApp('debrief');
}

const HOME_APPS: Record<Mode, string[]> = { incident: ['case', 'tickets'], career: ['career'], sandbox: ['sandbox'] };
function begin(session: Session, windows: WinState[] = [], draft: Partial<ReportFields> = {}) {
  const mode = session.config.mode;
  set({ session, windows, draft, live: false, toasts: [], tour: !state.settings.tourSeen[mode] });
  // The desktop is not on screen yet, so its size is estimated once. It reports the exact one right after.
  area = { w: window.innerWidth, h: window.innerHeight - 145, left: window.innerWidth > 1000 ? 112 : 12 };
  if (!windows.length) HOME_APPS[mode].forEach((a) => openApp(a));
  history.replaceState(null, '', `#${mode}`);
  touch();
}
export const startGame = (config: WorldConfig) => begin(newSession(config));
export function resume(mode: Mode) {
  const f = state.saves[mode];
  if (f) begin(f.session, f.windows, f.draft);
}
export async function exitToMenu() {
  await flush();
  const { session: _s, ...rest } = state;
  state = { ...rest, windows: [], draft: {}, live: false, toasts: [] };
  listeners.forEach((l) => l());
  history.replaceState(null, '', location.pathname);
}
export async function eraseSave(mode: Mode) {
  await deleteGame(mode).catch(() => undefined);
  const saves = { ...state.saves };
  delete saves[mode];
  set({ saves });
}
export function resetRun() {
  const c = state.session?.config;
  if (c) { begin(newSession(c)); toast('Started again from the beginning.', 'info'); }
}
export function retryShift() {
  const s = state.session;
  if (!s) return;
  const back = shiftStart(s);
  if (!back) return;
  set({ session: back });
  touch();
  toast('The shift is back at its start.', 'info');
}
/** Prefers a cause the player has not solved yet, without revealing which one it is. */
export function freshSeed(): number {
  const solved = new Set(state.records.map((r) => r.cause));
  for (let i = 0; i < 200; i++) {
    const seed = 1 + Math.floor(Math.random() * 9998);
    if (solved.size >= 4 || !solved.has(causeForSeed(seed))) return seed;
  }
  return 1;
}

export async function takeSnapshot(name: string) {
  const s = state.session;
  if (!s) return;
  const snap: Snapshot = { id: crypto.randomUUID(), name: name.trim() || 'Snapshot', savedAt: Date.now(), session: s };
  try { await saveSnapshot(snap); set({ snapshots: [snap, ...state.snapshots] }); toast(`Snapshot "${snap.name}" saved.`, 'good'); } catch { toast('The snapshot could not be saved.', 'bad'); }
}
export function restoreSnapshot(id: string) {
  const snap = state.snapshots.find((x) => x.id === id);
  if (!snap) return;
  const base = structuredClone(snap.session.world);
  set({ session: { version: 2, config: snap.session.config, base, actions: [], world: structuredClone(base) } });
  touch();
  toast(`Restored "${snap.name}".`, 'good');
}
export async function removeSnapshot(id: string) {
  await deleteSnapshot(id).catch(() => undefined);
  set({ snapshots: state.snapshots.filter((x) => x.id !== id) });
}

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  set({ settings });
  void saveSettings(settings).catch(() => undefined);
}
export function closeTour() {
  const mode = state.session?.config.mode;
  set({ tour: false });
  if (mode) updateSettings({ tourSeen: { ...state.settings.tourSeen, [mode]: true } });
}
export const showTour = () => set({ tour: true });
export const setLive = (live: boolean) => set({ live });
export const askConfirm = (confirm: ConfirmBox) => set({ confirm });
export function closeConfirm() { const { confirm: _c, ...rest } = state; state = rest; listeners.forEach((l) => l()); }

export const setDraft = (patch: Partial<ReportFields>) => { set({ draft: { ...state.draft, ...patch } }); touch(); };

// Windows. The work area reports its size here, and every window is kept inside it.
let area: Size & { left: number } = { w: 1200, h: 700, left: 124 };
export const workArea = (): Size => area;
export function setArea(next: Size & { left: number }) {
  const changed = next.w !== area.w || next.h !== area.h;
  area = next;
  if (changed || state.windows.some((w) => w.x + w.w > next.w || w.y + w.h > next.h)) set({ windows: refit(state.windows, area) });
}
const topZ = () => state.windows.reduce((n, w) => Math.max(n, w.z), 0);
const swap = (app: string, f: (w: WinState) => WinState) => set({ windows: state.windows.map((w) => (w.app === app ? f(w) : w)) });
const front = (app: string, arg?: string) => set({ focus: { app, n: state.focus.n + 1, ...(arg ? { arg } : {}) } });

export function openApp(app: string, arg?: string) {
  const z = topZ() + 1;
  if (state.windows.some((w) => w.app === app)) swap(app, (w) => ({ ...w, min: false, z }));
  else {
    const now = state.session ? new Set(appsFor(state.session.world).map((a) => a.id)) : undefined;
    const shown = state.windows.filter((w) => !now || now.has(w.app));
    set({ windows: [...state.windows, { ...place(app, area.w > NARROW ? shown : [], area, area.left), z }] });
  }
  front(app, arg);
  touch();
}
/** Moves keyboard focus to the window that is now on top, or to the Apps button when none is left. */
function settle() {
  const now = state.session ? new Set(appsFor(state.session.world).map((a) => a.id)) : new Set<string>();
  const next = state.windows.filter((w) => !w.min && now.has(w.app)).sort((a, b) => b.z - a.z)[0];
  front(next?.app ?? '');
}
export const closeApp = (app: string) => { set({ windows: state.windows.filter((w) => w.app !== app) }); settle(); touch(); };
export const minimizeApp = (app: string) => { swap(app, (w) => ({ ...w, min: true })); settle(); touch(); };
export const focusWin = (app: string) => { if (state.windows.find((w) => w.app === app)?.z !== topZ()) swap(app, (w) => ({ ...w, z: topZ() + 1 })); };
export const updateWin = (app: string, p: Partial<WinState>, done = false) => { swap(app, (w) => ({ ...w, ...p })); if (done) touch(); };
export const snapWin = (app: string, to: Snap) => { swap(app, (w) => snapTo(w, to, area)); touch(); };
export const restoreWin = (app: string) => { swap(app, (w) => unsnap(w, area)); touch(); };
/** Puts one window back to its first size and place. */
export const resetWin = (app: string) => { swap(app, (w) => ({ ...place(app, [], area, area.left), z: w.z })); touch(); };
/** F6 walks through the open windows in the order of the taskbar. */
export function cycleWin(step: 1 | -1, visible: string[]) {
  const open = state.windows.filter((w) => visible.includes(w.app));
  if (!open.length) return;
  const cur = open.reduce((n, w, i) => (!w.min && (n < 0 || w.z > open[n]!.z) ? i : n), -1);
  openApp(open[(cur + step + open.length) % open.length]!.app);
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') touch(); });
