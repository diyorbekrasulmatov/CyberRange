import { useId, type ReactNode } from 'react';
import { Pin } from 'lucide-react';
import type { Action, Ref } from '../engine/types';
import { denied, PERMS } from '../engine/actions';
import { act, useApp, useWorld } from '../store';

export type Tone = 'info' | 'good' | 'warn' | 'bad' | 'plain';
export const Badge = ({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>;
}

/** A button bound to an engine action. Hidden when the role never may, disabled while a work order is missing. */
export function Act({ action, children, kind = '', disabled, onDone, label }: {
  action: Action; children: ReactNode; kind?: 'primary' | 'danger' | 'quiet' | ''; disabled?: boolean; onDone?: () => void; label?: string;
}) {
  const w = useWorld();
  const roles = PERMS[action.type];
  if (roles && w.role !== 'admin' && !roles.includes(w.role)) return null;
  const why = denied(w, action.type);
  return (
    <button type="button" className={`btn ${kind}`} disabled={!!why || disabled} title={why} aria-label={label}
      onClick={() => { if (act(action).ok) onDone?.(); }}>{children}</button>
  );
}

/** Explains read-only consoles, so that a disabled button always has a visible reason. */
export function WorkOrder() {
  const w = useWorld();
  if (!w.case || w.case.closed || w.role === 'admin' || w.case.engaged.includes(w.role)) return null;
  return <p className="order" role="note"><strong>Read only.</strong> You can look around, but this role needs a handoff before it can change anything. Send one from Case File.</p>;
}

export function PinButton({ to, name }: { to: Ref; name: string }) {
  const w = useWorld();
  if (!w.case || w.case.closed) return null;
  const pinned = w.evidence.some((e) => e.ref.kind === to.kind && e.ref.id === to.id);
  return (
    <button type="button" className={`btn pin ${pinned ? 'on' : ''}`} disabled={pinned} aria-label={pinned ? `Pinned: ${name}` : `Pin as evidence: ${name}`} onClick={() => act({ type: 'pin', ref: to })}>
      <Pin size={14} aria-hidden /> {pinned ? 'Pinned' : 'Pin'}
    </button>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} onClick={() => onChange(t.id)} onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
          onChange(tabs[next]!.id);
          (e.currentTarget.parentElement!.children[next] as HTMLElement).focus();
        }}>
          {t.label}{t.count ? <span className="count">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
/** Lets other apps deep-link into this one, for example "show this user". Changes identity on every request. */
export const useFocusArg = (app: string) => useApp((s) => (s.focus.app === app ? s.focus.arg : undefined));
