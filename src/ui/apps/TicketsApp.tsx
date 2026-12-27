import { useState } from 'react';
import type { Ticket } from '../../engine/types';
import { clock, day, nameOf } from '../../engine/core';
import { act, openApp, useWorld } from '../../store';
import { Act, Badge, Empty, Field, useFocusArg, type Tone } from '../kit';

const STATUS: Record<Ticket['status'], [string, Tone]> = { open: ['Open', 'warn'], in_progress: ['In progress', 'info'], resolved: ['Resolved', 'good'], escalated: ['Handed over', 'plain'] };
const VERIFIED: Record<NonNullable<Ticket['verified']>, [string, Tone]> = { strong: ['Identity confirmed', 'good'], weak: ['Weak check only', 'warn'], failed: ['Identity check failed', 'bad'] };

export function TicketsApp() {
  const w = useWorld();
  const wanted = useFocusArg('tickets');
  const [picked, setPicked] = useState<string>();
  const list = [...w.tickets].sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || a.priority.localeCompare(b.priority));
  const t = list.find((x) => x.id === (picked ?? wanted)) ?? list[0];
  if (!t) return <div className="pane"><Empty>No tickets yet. Start the shift in My Shift.</Empty></div>;
  return (
    <div className="split">
      <ul className="list" aria-label="Tickets">{list.map((x) => (
        <li key={x.id}><button type="button" aria-current={x.id === t.id} onClick={() => setPicked(x.id)}>
          <span className="row between"><small>{x.id}</small><Badge tone={STATUS[x.status][1]}>{STATUS[x.status][0]}</Badge></span>
          <strong>{x.title}</strong><small>{x.priority}, due {clock(x.due)}</small></button></li>
      ))}</ul>
      <Detail key={t.id} t={t} />
    </div>
  );
}
const isDone = (t: Ticket) => t.status === 'resolved' || t.status === 'escalated';

function Detail({ t }: { t: Ticket }) {
  const w = useWorld();
  const [note, setNote] = useState('');
  const [team, setTeam] = useState<'security' | 'systems' | 'network'>('security');
  const u = w.users[t.requester]!;
  const closed = isDone(t);
  const late = !closed && w.now > t.due;
  const frozen = closed || !!w.case?.closed || (!!w.career && w.career.phase !== 'working');
  return (
    <article className="pane detail">
      <header><small>{t.id}, opened {day(t.openedAt)} {clock(t.openedAt)}</small><h3>{t.title}</h3>
        <div className="row"><Badge tone={t.priority === 'P1' ? 'bad' : 'plain'}>{t.priority}</Badge><Badge tone={STATUS[t.status][1]}>{STATUS[t.status][0]}</Badge>{t.verified && <Badge tone={VERIFIED[t.verified][1]}>{VERIFIED[t.verified][0]}</Badge>}<span className={late ? 'late' : 'muted'}>{late ? 'Overdue since' : 'Due'} {clock(t.due)}</span></div></header>
      <blockquote>{t.body}</blockquote>
      <p className="muted">Requester: {nameOf(w, t.requester)}, {u.title}. <button type="button" className="link" onClick={() => openApp('chat', t.requester)}>Open chat</button></p>
      {!frozen && (w.role === 'helpdesk' || w.role === 'soc') && (
        <section className="box"><h4>Identity check</h4><p>Policy: use a strong check before you change an account. A strong check is one the caller cannot control.</p>
          <div className="row">
            <Act action={{ type: 'verifyIdentity', ticketId: t.id, method: 'callback' }}>Call back on the directory number</Act>
            <Act action={{ type: 'verifyIdentity', ticketId: t.id, method: 'manager' }}>Ask their manager</Act>
            <Act action={{ type: 'verifyIdentity', ticketId: t.id, method: 'employeeNo' }}>Ask for employee number</Act>
            <Act action={{ type: 'verifyIdentity', ticketId: t.id, method: 'callerId' }}>Check caller ID</Act>
          </div></section>
      )}
      {t.notes.length > 0 && <section><h4>Notes</h4><ul className="notes">{t.notes.map((n, i) => <li key={i}><small>{clock(n.t)}, {n.by}</small><p>{n.text}</p></li>)}</ul></section>}
      {!frozen && (
        <section className="form">
          <Field label="Note">{(id) => <textarea id={id} rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />}</Field>
          <div className="row">
            {t.status === 'open' && <Act action={{ type: 'takeTicket', ticketId: t.id }}>Take ticket</Act>}
            <Act action={{ type: 'noteTicket', ticketId: t.id, text: note }} disabled={!note.trim()} onDone={() => setNote('')}>Add note</Act>
            <Act action={{ type: 'resolveTicket', ticketId: t.id, note }} kind="primary">Mark as resolved</Act>
          </div>
          {w.career && <div className="row"><label htmlFor="esc">Or pass it to</label><select id="esc" value={team} onChange={(e) => setTeam(e.target.value as typeof team)}><option value="security">Security</option><option value="systems">Systems</option><option value="network">Network</option></select>
            <button type="button" className="btn" onClick={() => act({ type: 'escalateTicket', ticketId: t.id, team, note })}>Escalate</button></div>}
          {w.case && <p className="hint">If the problem is still there, a resolved ticket comes straight back. To involve another role, use Handoffs in Case File.</p>}
        </section>
      )}
    </article>
  );
}
