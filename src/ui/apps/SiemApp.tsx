import { useMemo, useState } from 'react';
import type { Alert } from '../../engine/types';
import { clock, count, nameOf, stamp } from '../../engine/core';
import { isForwarded, searchEvents } from '../../engine/siem';
import { act, openApp, useWorld } from '../../store';
import { Act, Badge, Empty, Field, PinButton, Tabs, WorkOrder } from '../kit';
import { EventTable } from './EventsApp';

type Tab = 'alerts' | 'search' | 'account' | 'mail' | 'devices';
export function SiemApp() {
  const w = useWorld();
  const [tab, setTab] = useState<Tab>('alerts');
  const [q, setQ] = useState('');
  const [who, setWho] = useState(w.case ? 's.mitchell' : '');
  const find = (s: string) => { setQ(s); setTab('search'); };
  const open = w.alerts.filter((a) => !a.verdict).length;
  return (
    <div className="stack">
      <Tabs<Tab> label="SIEM sections" value={tab} onChange={setTab} tabs={[{ id: 'alerts', label: 'Alerts', count: open }, { id: 'search', label: 'Search' }, { id: 'account', label: 'Account timeline' }, { id: 'mail', label: 'Mail trace' }, { id: 'devices', label: 'Devices' }]} />
      {tab === 'alerts' && <div className="pane"><WorkOrder /><Alerts find={find} look={(u) => { setWho(u); setTab('account'); }} /></div>}
      {tab === 'search' && <Search q={q} setQ={setQ} />}
      {tab === 'account' && <Account who={who} setWho={setWho} />}
      {tab === 'mail' && <div className="pane"><Mail /></div>}
      {tab === 'devices' && <div className="pane"><WorkOrder /><Devices find={find} /></div>}
    </div>
  );
}

function Alerts({ find, look }: { find: (q: string) => void; look: (u: string) => void }) {
  const w = useWorld();
  const list = [...w.alerts].sort((a, b) => Number(!!a.verdict) - Number(!!b.verdict) || b.t - a.t);
  if (!list.length) return <Empty>No alerts.</Empty>;
  return <ul className="cards">{list.map((a) => <AlertCard key={a.id} a={a} find={find} look={look} />)}</ul>;
}
function AlertCard({ a, find, look }: { a: Alert; find: (q: string) => void; look: (u: string) => void }) {
  const w = useWorld();
  const [open, setOpen] = useState(false);
  const evs = w.events.filter((e) => a.eventIds.includes(e.id));
  const ip = evs.map((e) => e.fields['Source IP'] ?? e.fields['Client IP']).find((x) => x);
  return (
    <li className="card" data-alert={a.id}>
      <div className="card-head"><strong>{a.title}</strong><span className="row"><Badge tone={a.severity === 'high' ? 'bad' : a.severity === 'medium' ? 'warn' : 'plain'}>{a.severity}</Badge>{a.verdict && <Badge tone={a.verdict === 'true_positive' ? 'bad' : 'good'}>{a.verdict === 'true_positive' ? 'True positive' : 'False positive'}</Badge>}</span></div>
      <p>{a.detail}</p><small>{a.id}, {stamp(a.t)}</small>
      <div className="row">
        <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} {count(evs.length, 'event')}</button>
        {a.userId && <button type="button" className="btn" onClick={() => look(a.userId!)}>Account timeline</button>}
        {ip && <button type="button" className="btn" onClick={() => find(`ip:${ip}`)}>Search {ip}</button>}
        <Act action={{ type: 'triage', alertId: a.id, verdict: 'true_positive' }} disabled={a.verdict === 'true_positive'} label={`Mark true positive: ${a.title}`}>True positive</Act>
        <Act action={{ type: 'triage', alertId: a.id, verdict: 'false_positive' }} disabled={a.verdict === 'false_positive'} label={`Mark false positive: ${a.title}`}>False positive</Act>
        <PinButton to={{ kind: 'alert', id: a.id }} name={a.title} />
      </div>
      {open && (evs.length ? <ul className="rows">{evs.map((e) => <li key={e.id}><div>{e.text}<small>{stamp(e.t)}, {e.host}. {Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`).join('. ')}</small></div><PinButton to={{ kind: 'event', id: e.id }} name={`${e.text} at ${clock(e.t)}`} /></li>)}</ul> : <Empty>The source events have rolled out of the log.</Empty>)}
    </li>
  );
}

function Search({ q, setQ }: { q: string; setQ: (s: string) => void }) {
  const w = useWorld();
  const list = useMemo(() => searchEvents(w.events.filter(isForwarded), q).slice().reverse(), [w.events, q]);
  return (
    <>
      <div className="filters"><input type="search" aria-label="Search all forwarded logs" placeholder="user:s.mitchell id:4740 ip:203.0.113.77" value={q} onChange={(e) => setQ(e.target.value)} /><span className="muted" role="status">{list.length} events</span></div>
      <p className="hint pad">Domain, VPN, firewall, mail, audit and endpoint logs are collected here. RADIUS, wireless, SSO and FIN-APP01 logs stay on their servers, so ask Systems or Network for those.</p>
      <EventTable events={list} />
    </>
  );
}

function Account({ who, setWho }: { who: string; setWho: (s: string) => void }) {
  const w = useWorld();
  const mine = w.events.filter((e) => isForwarded(e) && e.userId === who);
  const groups = new Map<string, { fail: number; lock: number; ok: number; first: number; last: number }>();
  for (const e of mine) {
    const src = e.fields['Source IP'] ?? e.fields['Client IP'] ?? e.fields['Caller computer'];
    if (!src) continue;
    const g = groups.get(src) ?? { fail: 0, lock: 0, ok: 0, first: e.t, last: e.t };
    if (e.code === 4740) g.lock++;
    else if (e.level === 'warning') g.fail++;
    else g.ok++;
    g.last = e.t;
    groups.set(src, g);
  }
  return (
    <>
      <div className="filters"><Field label="Account">{(id) => <select id={id} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose an account</option>{Object.values(w.users).sort((a, b) => a.name.localeCompare(b.name)).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.id})</option>)}</select>}</Field>{who && <button type="button" className="btn" onClick={() => openApp('directory', who)}>Open in Directory</button>}</div>
      {who && <><div className="table-wrap short"><table><caption>Where {nameOf(w, who)}'s activity comes from</caption><thead><tr><th scope="col">Source</th><th scope="col">Failed</th><th scope="col">Lockouts</th><th scope="col">Other</th><th scope="col">First seen</th><th scope="col">Last seen</th></tr></thead>
        <tbody>{[...groups].sort((a, b) => b[1].fail + b[1].lock - a[1].fail - a[1].lock).map(([s, g]) => <tr key={s}><th scope="row" className="mono">{s}</th><td>{g.fail}</td><td>{g.lock}</td><td>{g.ok}</td><td className="mono">{stamp(g.first)}</td><td className="mono">{stamp(g.last)}</td></tr>)}</tbody></table></div>
        <EventTable events={[...mine].reverse()} /></>}
    </>
  );
}

function Mail() {
  const w = useWorld();
  const [domain, setDomain] = useState('');
  const groups = [...new Set(w.mail.map((m) => m.campaign!))];
  return (
    <>
      <h3>Reported and unusual mail</h3>
      {!groups.length && <Empty>No suspicious messages right now.</Empty>}
      {groups.map((g) => {
        const l = w.mail.filter((m) => m.campaign === g);
        const left = l.filter((m) => !m.purged).length;
        const from = l[0]!.from.split('@')[1]!;
        return (
          <section key={g} className="box"><h4>{l[0]!.subject}</h4><p>From <span className="mono">{l[0]!.from}</span>, {l.length} recipients, {left} copies still delivered.</p>
            <div className="table-wrap short"><table><thead><tr><th scope="col">Recipient</th><th scope="col">Clicked</th><th scope="col">Typed a password</th><th scope="col">Copy</th></tr></thead><tbody>{l.map((m) => <tr key={m.id}><th scope="row">{nameOf(w, m.to)}</th><td>{m.clicked ? 'Yes' : 'No'}</td><td>{m.submitted ? <Badge tone="bad">Yes</Badge> : 'No'}</td><td>{m.purged ? 'Removed' : 'In inbox'}</td></tr>)}</tbody></table></div>
            <div className="row"><Act action={{ type: 'purgeMail', campaign: g }} kind="primary" disabled={!left}>Remove from all inboxes</Act><Act action={{ type: 'blockSender', domain: from, blocked: true }} disabled={w.blockedSenders.includes(from)}>{w.blockedSenders.includes(from) ? 'Sender blocked' : `Block ${from}`}</Act></div></section>
        );
      })}
      <section className="box"><h4>Blocked sender domains</h4>{w.blockedSenders.length ? <ul className="chips">{w.blockedSenders.map((d) => <li key={d}>{d}<button type="button" aria-label={`Allow ${d}`} onClick={() => act({ type: 'blockSender', domain: d, blocked: false })}>×</button></li>)}</ul> : <p className="muted">None.</p>}
        <div className="row"><input aria-label="Domain to block" placeholder="mail.example" value={domain} onChange={(e) => setDomain(e.target.value)} /><Act action={{ type: 'blockSender', domain, blocked: true }} disabled={!domain.trim()} onDone={() => setDomain('')}>Block domain</Act></div></section>
    </>
  );
}

function Devices({ find }: { find: (q: string) => void }) {
  const w = useWorld();
  const [q, setQ] = useState('');
  const seen = new Set(w.events.filter((e) => e.log === 'endpoint' && e.level !== 'info').map((e) => e.host));
  const list = Object.values(w.devices).filter((d) => ['workstation', 'server', 'phone'].includes(d.kind) && `${d.id} ${d.label} ${d.ip}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.isolated) - Number(a.isolated) || Number(seen.has(b.id)) - Number(seen.has(a.id)) || a.id.localeCompare(b.id));
  return (
    <>
      <input type="search" aria-label="Search devices" placeholder="Hostname, person or address" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="rows">{list.slice(0, 40).map((d) => <li key={d.id}><div><span className="mono">{d.id}</span> {d.isolated && <Badge tone="bad">Isolated</Badge>} {seen.has(d.id) && <Badge tone="warn">Endpoint events</Badge>}<small>{d.label}, {d.ip}</small></div><button type="button" className="btn" aria-label={`Events from ${d.id}`} onClick={() => find(`host:${d.id}`)}>Events</button><Act action={{ type: 'isolate', deviceId: d.id, isolated: !d.isolated }} kind={d.isolated ? '' : 'danger'} label={`${d.isolated ? 'Release' : 'Isolate'} ${d.id}`}>{d.isolated ? 'Release' : 'Isolate'}</Act></li>)}</ul>
      {list.length > 40 && <p className="hint">Showing 40 of {list.length}. Search to narrow it down.</p>}
    </>
  );
}
