import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { ArrowRightLeft, Bell, ChevronUp, Clock, LogOut, Maximize2, MessageCircle, Minimize2, Minus, PanelLeft, PanelRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { RoleId } from '../engine/types';
import { clock, day } from '../engine/core';
import { ROLE_NAMES } from '../engine/company';
import { shiftRoles } from '../engine/career';
import { act, closeApp, cycleWin, dismissToast, exitToMenu, focusWin, minimizeApp, openApp, resetWin, restoreWin, setArea, setLive, snapWin, updateWin, useApp, useWorld, workArea } from '../store';
import { guide } from './guide';
import { clampRect, half, type Snap } from './windows';
import { Mark, ThemeButton } from './Theme';
import { appDef, appsFor } from './registry';
import type { WinState } from '../storage/db';
import { Wallpaper } from './Wallpaper';
import { CaseApp } from './apps/CaseApp';
import { CareerApp } from './apps/CareerApp';
import { SandboxApp } from './apps/SandboxApp';
import { TicketsApp } from './apps/TicketsApp';
import { ChatApp } from './apps/ChatApp';
import { DirectoryApp } from './apps/DirectoryApp';
import { EventsApp } from './apps/EventsApp';
import { ServersApp } from './apps/ServersApp';
import { SiemApp } from './apps/SiemApp';
import { TerminalApp } from './apps/TerminalApp';
import { HandbookApp } from './apps/HandbookApp';
import { DebriefApp } from './apps/DebriefApp';
import { SettingsApp } from './apps/SettingsApp';
import { Tour } from './Tour';

const NetworkApp = lazy(() => import('./apps/NetworkApp'));
const VIEWS: Record<string, ComponentType> = {
  case: CaseApp, career: CareerApp, sandbox: SandboxApp, tickets: TicketsApp, chat: ChatApp, directory: DirectoryApp, events: EventsApp, servers: ServersApp,
  network: NetworkApp, siem: SiemApp, terminal: TerminalApp, handbook: HandbookApp, debrief: DebriefApp, settings: SettingsApp,
};

type Drop = Snap | undefined;
const EDGE = 14;

function Window({ win, active, preview }: { win: WinState; active: boolean; preview: (d: Drop) => void }) {
  const def = appDef(win.app);
  const View = VIEWS[win.app]!;
  const ref = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const box = useDismiss(menu, () => setMenu(false));
  const focusN = useApp((s) => (s.focus.app === win.app ? s.focus.n : 0));
  useEffect(() => { if (focusN) ref.current?.focus({ preventScroll: true }); }, [focusN]);

  const drag = (e: React.PointerEvent, kind: 'move' | 'size') => {
    if (win.max || e.button !== 0 || (kind === 'move' && (e.target as HTMLElement).closest('button, .menu'))) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const area = ref.current!.parentElement!.getBoundingClientRect();
    const px = e.clientX;
    const py = e.clientY;
    let start = win;
    let drop: Drop;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - px;
      const dy = m.clientY - py;
      if (kind === 'size') { updateWin(win.app, { ...clampRect({ x: start.x, y: start.y, w: Math.min(start.w + dx, area.width - start.x), h: Math.min(start.h + dy, area.height - start.y) }, workArea()), snap: undefined, prev: undefined }); return; }
      if (start.snap && Math.hypot(dx, dy) > 6) {
        // Pulling a snapped window loose gives it its old size back, under the pointer.
        const w = Math.min(start.prev?.w ?? start.w, area.width);
        const h = Math.min(start.prev?.h ?? start.h, area.height);
        start = { ...start, w, h, x: px - area.left - w * ((px - area.left - start.x) / start.w), snap: undefined, prev: undefined };
      }
      drop = m.clientX - area.left < EDGE ? 'left' : area.right - m.clientX < EDGE ? 'right' : m.clientY - area.top < 3 ? 'max' : undefined;
      preview(drop);
      if (!start.snap) updateWin(win.app, { ...clampRect({ x: start.x + dx, y: start.y + dy, w: start.w, h: start.h }, workArea()), snap: undefined, prev: undefined });
    };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      preview(undefined);
      if (drop) snapWin(win.app, drop); else updateWin(win.app, {}, true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const loose = { snap: undefined, prev: undefined };
  const keys = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
    if (!d || e.target !== e.currentTarget) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'ArrowDown') { if (win.max || win.snap) restoreWin(win.app); else minimizeApp(win.app); } else snapWin(win.app, e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : 'max');
      return;
    }
    if (win.max) return;
    const r = e.shiftKey ? { x: win.x, y: win.y, w: win.w + d[0]!, h: win.h + d[1]! } : { x: win.x + d[0]!, y: win.y + d[1]!, w: win.w, h: win.h };
    updateWin(win.app, { ...clampRect(r, workArea()), ...loose }, true);
  };
  const pick = (run: () => void) => () => { setMenu(false); run(); };
  return (
    <section ref={ref} tabIndex={-1} hidden={win.min} aria-label={def.title} data-app={win.app} className={`window ${active ? 'active' : ''} ${win.max ? 'max' : ''} ${win.snap ? 'snapped' : ''}`}
      style={win.max ? { zIndex: win.z } : { left: win.x, top: win.y, width: win.w, height: win.h, zIndex: win.z }} onPointerDownCapture={() => focusWin(win.app)} onFocusCapture={() => focusWin(win.app)}>
      <header className="titlebar" onPointerDown={(e) => drag(e, 'move')} onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button, .menu')) { if (win.max) restoreWin(win.app); else snapWin(win.app, 'max'); } }}>
        <div className="gripbox" ref={box}>
          <button type="button" className="grip" onKeyDown={keys} onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={`Window options for ${def.title}. Arrow keys move, Shift and arrow keys resize, Ctrl and arrow keys snap`} title="Window options. Arrow keys move, Shift resizes, Ctrl snaps">
            <def.icon size={16} aria-hidden />
          </button>
          {menu && (
            <ul className="menu win-menu">
              <li><button type="button" onClick={pick(() => snapWin(win.app, 'left'))}><PanelLeft size={16} aria-hidden /> Left half</button></li>
              <li><button type="button" onClick={pick(() => snapWin(win.app, 'right'))}><PanelRight size={16} aria-hidden /> Right half</button></li>
              <li><button type="button" onClick={pick(() => (win.max || win.snap ? restoreWin(win.app) : snapWin(win.app, 'max')))}>{win.max || win.snap ? <><Minimize2 size={16} aria-hidden /> Previous size</> : <><Maximize2 size={16} aria-hidden /> Full size</>}</button></li>
              <li><button type="button" onClick={pick(() => resetWin(win.app))}><RotateCcw size={16} aria-hidden /> Reset size and place</button></li>
            </ul>
          )}
        </div>
        <h2>{def.title}</h2>
        <button type="button" className="wbtn" aria-label={`Minimize ${def.title}`} onClick={() => minimizeApp(win.app)}><Minus size={16} aria-hidden /></button>
        <button type="button" className="wbtn max-btn" aria-label={win.max ? `Restore ${def.title}` : `Maximize ${def.title}`} onClick={() => (win.max ? restoreWin(win.app) : snapWin(win.app, 'max'))}>{win.max ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}</button>
        <button type="button" className="wbtn close" aria-label={`Close ${def.title}`} onClick={() => closeApp(win.app)}><X size={16} aria-hidden /></button>
      </header>
      <div className="content"><Suspense fallback={<p className="empty">Opening…</p>}><View /></Suspense></div>
      {!win.max && <div className="sizer" onPointerDown={(e) => drag(e, 'size')} aria-hidden />}
    </section>
  );
}

const switchTo = (role: RoleId) => { act({ type: 'role', role }); };
/** Long role names shorten on narrow screens. The accessible name stays complete. */
function RoleName({ role }: { role: RoleId }) {
  const [first, ...rest] = ROLE_NAMES[role].split(' ');
  return role === 'helpdesk' ? <span>Help Desk</span> : <span>{first}<span className="long"> {rest.join(' ')}</span></span>;
}

function RoleBar() {
  const w = useWorld();
  const roles: RoleId[] = w.config.mode === 'sandbox' ? ['admin', 'helpdesk', 'sysadmin', 'network', 'soc'] : w.career ? shiftRoles(w) : ['helpdesk', 'sysadmin', 'network', 'soc'];
  const sarah = w.users['s.mitchell']!;
  const c = w.career;
  return (
    <div className="topbar">
      <div className="where">
        <Mark />
        <strong>Northbridge</strong>
        <span>{w.case ? 'INC-2041' : c ? `Shift ${c.shift} of 5` : 'Sandbox'}</span>
      </div>
      <div className="roles" role="group" aria-label="Working as">
        {roles.map((r) => {
          const waiting = !!w.case && !w.case.engaged.includes(r);
          return (
            <button key={r} type="button" data-role={r} aria-pressed={w.role === r} title={waiting ? 'Read only until you send a handoff' : undefined} onClick={() => { if (w.role !== r) switchTo(r); }}>
              <RoleName role={r} />{' '}{waiting && <span className="locked">read only</span>}
            </button>
          );
        })}
      </div>
      <div className="vitals">
        {w.case && <span className={`vital ${sarah.locked ? 'bad' : 'good'}`}>Sarah: {!sarah.enabled ? 'disabled' : sarah.locked ? 'locked out' : 'not locked'}</span>}
        {c && <span className="vital"><span className="nm">{c.player.name}, {c.title}</span><span className="meter" role="meter" aria-label="Reputation" aria-valuenow={c.rep} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${c.rep}%` }} /></span>{c.rep}</span>}
        {w.config.mode === 'sandbox' && <span className="vital">{Object.values(w.users).filter((u) => u.locked).length} locked accounts</span>}
      </div>
      <ThemeButton />
    </div>
  );
}

/** Who you are, what the job is and what comes next, always in the same place. */
function Brief() {
  const w = useWorld();
  const g = guide(w);
  return (
    <section className="brief" aria-label="Current task">
      <p className="now"><span className="as">{ROLE_NAMES[w.role]}</span> <strong>{g.task}</strong></p>
      <p className="next"><span className="tag-next">Next</span> {g.step}</p>
      {g.role ? <button type="button" className="btn" onClick={() => switchTo(g.role!)}><ArrowRightLeft size={14} aria-hidden /> Switch to {ROLE_NAMES[g.role]}</button>
        : g.app && <button type="button" className="btn" onClick={() => openApp(g.app!, g.arg)}>Open {appDef(g.app).title}</button>}
    </section>
  );
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  });
  return ref;
}

function Taskbar() {
  const w = useWorld();
  const windows = useApp((s) => s.windows);
  const live = useApp((s) => s.live);
  const [menu, setMenu] = useState<'start' | 'clock' | 'bell' | null>(null);
  const ref = useDismiss(menu !== null, () => setMenu(null));
  const apps = appsFor(w);
  const visible = windows.filter((x) => apps.some((a) => a.id === x.app));
  const top = Math.max(0, ...visible.filter((x) => !x.min).map((x) => x.z));
  const unread = Object.values(w.threads).reduce((n, t) => n + t.unread, 0);
  const news = w.notices.filter((n) => !n.read).length;
  const toggle = (m: 'start' | 'clock' | 'bell') => setMenu(menu === m ? null : m);
  // When the last window closes, keyboard focus goes to the Apps button instead of getting lost.
  const orphan = useApp((s) => (s.focus.app === '' ? s.focus.n : 0));
  useEffect(() => { if (orphan) ref.current?.querySelector<HTMLElement>('.start')?.focus(); }, [orphan, ref]);
  const pass = (seconds: number) => { act({ type: 'wait', seconds }); };
  return (
    <div className="taskbar" ref={ref}>
      <button type="button" className="start" aria-expanded={menu === 'start'} onClick={() => toggle('start')}><ChevronUp size={16} aria-hidden /> Apps</button>
      {menu === 'start' && (
        <div className="menu start-menu">
          <ul>{apps.map((a) => <li key={a.id}><button type="button" onClick={() => { openApp(a.id); setMenu(null); }}><a.icon size={18} aria-hidden /> {a.title}</button></li>)}</ul>
          <button type="button" className="exit" onClick={() => void exitToMenu()}><LogOut size={16} aria-hidden /> Save and return to menu</button>
        </div>
      )}
      <nav className="open-apps" aria-label="Open windows">
        {visible.map((x) => {
          const d = appDef(x.app);
          const front = !x.min && x.z === top;
          return <button key={x.app} type="button" className={front ? 'front' : x.min ? 'min' : ''} aria-label={`${d.title}${x.min ? ', minimized' : ''}`} onClick={() => (front ? minimizeApp(x.app) : openApp(x.app))}><d.icon size={16} aria-hidden /> <span>{d.title}</span></button>;
        })}
      </nav>
      <button type="button" className="tray" aria-label={`Chat, ${unread} unread`} onClick={() => openApp('chat')}><MessageCircle size={18} aria-hidden />{unread > 0 && <span className="dot">{unread}</span>}</button>
      <button type="button" className="tray" aria-label={`Notifications, ${news} new`} aria-expanded={menu === 'bell'} onClick={() => { toggle('bell'); if (news) act({ type: 'readNotices' }); }}><Bell size={18} aria-hidden />{news > 0 && <span className="dot">{news}</span>}</button>
      {menu === 'bell' && (
        <div className="menu bell-menu">
          <h2>Notifications</h2>
          {w.notices.length === 0 && <p className="empty">Nothing yet.</p>}
          <ul>{[...w.notices].reverse().slice(0, 20).map((n) => (
            <li key={n.id} className={n.tone}><time>{clock(n.t)}</time><div><strong>{n.title}</strong><p>{n.text}</p>{n.role && n.role !== w.role && <button type="button" className="link" onClick={() => { switchTo(n.role!); setMenu(null); }}>Switch to {ROLE_NAMES[n.role]}</button>} {n.app && apps.some((a) => a.id === n.app) && <button type="button" className="link" onClick={() => { openApp(n.app!); setMenu(null); }}>Open {appDef(n.app).title}</button>}</div></li>
          ))}</ul>
        </div>
      )}
      <button type="button" className="clock" aria-expanded={menu === 'clock'} onClick={() => toggle('clock')} title="Clock menu: let time pass">
        {live ? <Play size={14} aria-hidden /> : <Clock size={14} aria-hidden />}<span className="sr">Simulated time </span><span><b>{clock(w.now)}</b> <small>{day(w.now)}</small></span>
      </button>
      {menu === 'clock' && (
        <div className="menu clock-menu">
          <h2>Let time pass</h2>
          <p>The clock moves when you act. You can also skip ahead.</p>
          <div className="row">{[1, 5, 15, 30].map((m) => <button key={m} type="button" className="btn" onClick={() => pass(m * 60)}>{m} min</button>)}</div>
          <button type="button" className="btn" aria-pressed={live} onClick={() => setLive(!live)}>{live ? <><Pause size={14} aria-hidden /> Pause running clock</> : <><Play size={14} aria-hidden /> Run the clock (10 s per second)</>}</button>
        </div>
      )}
    </div>
  );
}

const CONTROLS = '.area :is(button, input, select, textarea, summary, .react-flow__node), .home button';
/** Finds a place along the edge of the work area where a message covers no control, or as few as possible. */
function quietSpot(el: HTMLElement): { left: number; top: number } {
  const { width: w, height: h } = el.getBoundingClientRect();
  const a = document.querySelector('.area')?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
  const seen = [...document.querySelectorAll(CONTROLS)].map((c) => ({ c, r: c.getBoundingClientRect() })).filter(({ c, r }) => {
    if (!r.width) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !top || el.contains(top) || c.contains(top) || top.contains(c);
  }).map(({ c, r }) => ({ r, cost: c.matches('.react-flow__node') ? 1 : 20 }));
  const x0 = a.left + 12, x1 = Math.max(x0, a.right - w - 12), y0 = a.top + 12, y1 = Math.max(y0, a.bottom - h - 12);
  const steps = [1, 0.85, 0.7, 0.55, 0.4, 0.25, 0.1, 0];
  const spots = [...steps.map((f) => [x0 + (x1 - x0) * f, y1]), ...steps.map((f) => [x1, y0 + (y1 - y0) * f]), ...steps.map((f) => [x0, y0 + (y1 - y0) * f]), ...steps.map((f) => [x0 + (x1 - x0) * f, y0])];
  const hits = ([x, y]: number[]) => seen.reduce((n, { r, cost }) => n + (r.left < x! + w && r.right > x! && r.top < y! + h && r.bottom > y! ? cost : 0), 0);
  const best = spots.map((s) => ({ s, n: hits(s) })).reduce((m, q) => (q.n < m.n ? q : m)).s;
  return { left: Math.round(best[0]!), top: Math.round(best[1]!) };
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const role = useApp((s) => s.session?.world.role);
  const ref = useRef<HTMLDivElement>(null);
  const newest = toasts[toasts.length - 1]?.id;
  // Placed straight on the element for each message, and again after a click has changed what lies underneath.
  useLayoutEffect(() => {
    if (!newest) return;
    const put = () => { const el = ref.current; if (!el) return; const { left, top } = quietSpot(el); el.style.left = `${left}px`; el.style.top = `${top}px`; };
    const later = () => { setTimeout(put, 60); };
    put();
    document.addEventListener('click', later);
    return () => document.removeEventListener('click', later);
  }, [newest]);
  return (
    <div className="toasts" role="status" aria-live="polite" ref={ref}>
      {toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}><div>{t.text}{t.role && t.role !== role && <button type="button" className="btn" onClick={() => { switchTo(t.role!); dismissToast(t.id); }}>Switch to {ROLE_NAMES[t.role]}</button>}</div><button type="button" className="x" aria-label="Dismiss message" onClick={() => dismissToast(t.id)}><X size={14} aria-hidden /></button></div>)}
    </div>
  );
}

export function Desktop() {
  const w = useWorld();
  const windows = useApp((s) => s.windows);
  const live = useApp((s) => s.live);
  const tour = useApp((s) => s.tour);
  const area = useRef<HTMLElement>(null);
  const [drop, setDrop] = useState<Drop>();
  const apps = appsFor(w);
  const visible = windows.filter((x) => apps.some((a) => a.id === x.app));
  const top = Math.max(0, ...visible.filter((x) => !x.min).map((x) => x.z));
  const ids = visible.map((x) => x.app).join();
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') act({ type: 'wait', seconds: 10 }); }, 1000);
    return () => clearInterval(id);
  }, [live]);
  useLayoutEffect(() => {
    const el = area.current!;
    const measure = () => {
      const a = el.getBoundingClientRect();
      const icons = [...el.querySelectorAll('.icons li')].map((i) => i.getBoundingClientRect().right - a.left);
      setArea({ w: a.width, h: a.height, left: a.width > 1000 ? Math.max(0, ...icons) + 10 : 12 });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    measure();
    return () => watch.disconnect();
  }, [apps.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'F6') { e.preventDefault(); cycleWin(e.shiftKey ? -1 : 1, ids.split(',')); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ids]);
  const ghost = drop === 'max' ? { left: 0, top: 0, width: workArea().w, height: workArea().h } : drop ? (() => { const r = half(drop, workArea()); return { left: r.x, top: r.y, width: r.w, height: r.h }; })() : undefined;
  return (
    <div className="desktop" data-role={w.role}>
      <Wallpaper />
      <RoleBar />
      <Brief />
      <main className="area" aria-label="Desktop" ref={area}>
        <h1 className="sr">CyberRange desktop, working as {ROLE_NAMES[w.role]}</h1>
        <ul className="icons">
          {apps.map((a) => <li key={a.id}><button type="button" data-open={a.id} onClick={() => openApp(a.id)}><a.icon size={24} strokeWidth={1.6} aria-hidden /><span>{a.title}</span></button></li>)}
        </ul>
        {visible.map((x) => <Window key={x.app} win={x} active={x.z === top} preview={setDrop} />)}
        {ghost && <div className="ghost" style={{ ...ghost, zIndex: top + 1 }} aria-hidden />}
      </main>
      <Taskbar />
      {tour && <Tour />}
    </div>
  );
}
