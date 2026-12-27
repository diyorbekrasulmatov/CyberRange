import { useMemo, useState } from 'react';
import type { SimEvent } from '../../engine/types';
import { stamp } from '../../engine/core';
import { searchEvents } from '../../engine/siem';
import { useWorld } from '../../store';
import { Empty, PinButton, useFocusArg } from '../kit';

const LIMIT = 200;
export function EventTable({ events, showHost = true }: { events: SimEvent[]; showHost?: boolean }) {
  const [open, setOpen] = useState<string>();
  const cur = events.find((e) => e.id === open);
  if (!events.length) return <Empty>No events match. Try fewer words.</Empty>;
  return (
    <div className="events">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Event list">
        <table><thead><tr><th scope="col">Time</th>{showHost && <th scope="col">Host</th>}<th scope="col">ID</th><th scope="col">Event</th></tr></thead>
          <tbody>{events.slice(0, LIMIT).map((e) => (
            <tr key={e.id} className={`${e.level} ${e.id === open ? 'sel' : ''}`} onClick={() => setOpen(e.id)}>
              <td className="mono">{stamp(e.t)}</td>{showHost && <td className="mono">{e.host}</td>}<td className="mono">{e.code ?? '-'}</td>
              <td><button type="button" className="rowbtn" aria-expanded={e.id === open} onClick={(x) => { x.stopPropagation(); setOpen(e.id); }}><span className={`lv ${e.level}`}>{e.level}</span> {e.text}</button></td>
            </tr>))}</tbody></table>
        {events.length > LIMIT && <p className="hint">Showing the newest {LIMIT} of {events.length}. Add a search term to narrow it down.</p>}
      </div>
      {cur ? (
        <aside className="event-detail" aria-label="Event details"><div className="row between"><strong>{cur.text}</strong><PinButton to={{ kind: 'event', id: cur.id }} name={cur.text} /></div>
          <dl className="facts"><div><dt>Host</dt><dd className="mono">{cur.host}</dd></div><div><dt>Log</dt><dd>{cur.log}{cur.code ? `, event ${cur.code}` : ''}</dd></div>{Object.entries(cur.fields).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>)}</dl></aside>
      ) : <p className="event-detail muted">Select an event to read its fields.</p>}
    </div>
  );
}

const HOSTS = ['DC01', 'DC02', 'NPS01', 'SSO01', 'FIN-APP01', 'FS01', 'PRINT01', 'MAIL01', 'BKP01', 'SIEM01'];
export function EventsApp() {
  const w = useWorld();
  const wanted = useFocusArg('events');
  const [host, setHost] = useState<string>(wanted ?? 'DC01');
  const [level, setLevel] = useState('all');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const own = w.events.filter((e) => e.host === host && (level === 'all' || e.level !== 'info'));
    return searchEvents(own, q).slice().reverse();
  }, [w.events, host, level, q]);
  return (
    <div className="stack">
      <div className="filters">
        <select aria-label="Server" value={host} onChange={(e) => setHost(e.target.value)}>{HOSTS.map((h) => <option key={h} value={h}>{h}, {w.devices[h]!.label}</option>)}</select>
        <select aria-label="Severity" value={level} onChange={(e) => setLevel(e.target.value)}><option value="all">All events</option><option value="bad">Warnings and errors</option></select>
        <input type="search" aria-label="Search events" placeholder="id:4740 user:s.mitchell" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted" role="status">{list.length} events</span>
      </div>
      <EventTable events={list} showHost={false} />
    </div>
  );
}
