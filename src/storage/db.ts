import type { Mode, ReportFields } from '../engine/types';
import type { Session } from '../engine/session';
import { migrateSession } from './migrate';

/** One object store per mode, so a save can never be read or overwritten by another mode. */
const DB = 'cyberrange';
const VERSION = 1;
const STORES = ['incident', 'career', 'sandbox', 'snapshots', 'meta'] as const;
type StoreName = (typeof STORES)[number];

export interface WinState { app: string; x: number; y: number; w: number; h: number; z: number; min: boolean; max: boolean; snap?: 'left' | 'right'; prev?: { x: number; y: number; w: number; h: number } }
export interface SaveFile { session: Session; windows: WinState[]; savedAt: number; draft?: Partial<ReportFields> }
export interface Snapshot { id: string; name: string; savedAt: number; session: Session }
export type Theme = 'auto' | 'light' | 'dark';
export interface Settings { textSize: 100 | 112 | 125; theme: Theme; reduceMotion: boolean; tourSeen: Record<Mode, boolean> }
export interface CaseRecord { seed: number; cause: string; score: number; at: number }

let opening: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); opening = undefined; };
      resolve(r.result);
    };
    r.onerror = () => { opening = undefined; reject(r.error); };
  });
  return opening;
}
async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const saveGame = (mode: Mode, file: SaveFile) => run(mode, 'readwrite', (s) => s.put(file, 'current'));
/** Older saves are upgraded here. The original is kept under `original-<mode>`, also when it cannot be read. */
export async function loadGame(mode: Mode): Promise<SaveFile | undefined> {
  const f = (await run(mode, 'readonly', (s) => s.get('current'))) as SaveFile | undefined;
  if (!f || (f.session?.version === 2 && f.session.config.mode === mode)) return f;
  await run('meta', 'readwrite', (s) => s.put(f, `original-${mode}`));
  if (f.session?.config?.mode !== mode) throw new Error(`The saved ${mode} game belongs to another mode.`);
  try { return { ...f, session: migrateSession(f.session) }; } catch (e) { throw new Error(`The saved ${mode} game could not be read.`, { cause: e }); }
}
export const deleteGame = (mode: Mode) => run(mode, 'readwrite', (s) => s.delete('current'));

export const saveSnapshot = (snap: Snapshot) => run('snapshots', 'readwrite', (s) => s.put(snap, snap.id));
export const deleteSnapshot = (id: string) => run('snapshots', 'readwrite', (s) => s.delete(id));
export async function listSnapshots(): Promise<Snapshot[]> {
  const all = (await run('snapshots', 'readonly', (s) => s.getAll())) as Snapshot[];
  return all.flatMap((s) => { try { return [{ ...s, session: migrateSession(s.session) }]; } catch { return []; } }).sort((a, b) => b.savedAt - a.savedAt);
}

export const DEFAULT_SETTINGS: Settings = { textSize: 100, theme: 'auto', reduceMotion: false, tourSeen: { incident: false, career: false, sandbox: false } };
export async function loadSettings(): Promise<Settings> {
  const s = (await run('meta', 'readonly', (x) => x.get('settings'))) as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...s, tourSeen: { ...DEFAULT_SETTINGS.tourSeen, ...s?.tourSeen } };
}
export const saveSettings = (v: Settings) => run('meta', 'readwrite', (s) => s.put(v, 'settings'));

export const loadRecords = async () => ((await run('meta', 'readonly', (s) => s.get('cases'))) as CaseRecord[] | undefined) ?? [];
export const saveRecords = (v: CaseRecord[]) => run('meta', 'readwrite', (s) => s.put(v, 'cases'));
