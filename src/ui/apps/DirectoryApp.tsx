import { useState } from 'react';
import type { User } from '../../engine/types';
import { clock, nameOf, stamp } from '../../engine/core';
import { DEPTS, GROUPS } from '../../engine/company';
import { act, askConfirm, useWorld } from '../../store';
import { Act, Badge, Empty, Field, PinButton, Tabs, useFocusArg, WorkOrder } from '../kit';

type Tab = 'people' | 'new' | 'policy';
export function DirectoryApp() {
  const w = useWorld();
  const [tab, setTab] = useState<Tab>('people');
  const admin = w.role === 'sysadmin' || w.role === 'admin';
  const cur = admin ? tab : 'people';
  return (
    <div className="stack">
      {admin && <Tabs<Tab> label="Directory sections" value={cur} onChange={setTab} tabs={[{ id: 'people', label: 'Accounts' }, { id: 'new', label: 'New account' }, { id: 'policy', label: 'Lockout policy' }]} />}
      {cur === 'people' && <People />}
      {cur === 'new' && <div className="pane"><WorkOrder /><NewUser done={() => setTab('people')} /></div>}
      {cur === 'policy' && <div className="pane"><WorkOrder /><Policy /></div>}
    </div>
  );
}

function People() {
  const w = useWorld();
  const wanted = useFocusArg('directory');
  const [q, setQ] = useState('');
  const [only, setOnly] = useState('all');
  const [picked, setPicked] = useState(w.case ? 's.mitchell' : undefined);
  const list = Object.values(w.users).filter((u) => `${u.name} ${u.id} ${u.dept} ${u.title}`.toLowerCase().includes(q.toLowerCase())
    && (only === 'all' || (only === 'locked' && u.locked) || (only === 'disabled' && !u.enabled) || (only === 'service' && u.kind === 'service'))).sort((a, b) => a.name.localeCompare(b.name));
  const u = w.users[picked ?? wanted ?? ''];
  return (
    <div className="split">
      <div className="list-col">
        <div className="filters">
          <input type="search" aria-label="Search accounts" placeholder="Name, account or team" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value)}><option value="all">All accounts</option><option value="locked">Locked</option><option value="disabled">Disabled</option><option value="service">Service accounts</option></select>
        </div>
        <ul className="list" aria-label={`Accounts, ${list.length} shown`}>{list.map((x) => (
          <li key={x.id}><button type="button" aria-current={x.id === u?.id} onClick={() => setPicked(x.id)}><span className="row between"><strong>{x.name}</strong>{x.locked ? <Badge tone="bad">Locked</Badge> : !x.enabled ? <Badge>Disabled</Badge> : null}</span><small>{x.id}, {x.dept}</small></button></li>
        ))}{!list.length && <li><Empty>No account matches.</Empty></li>}</ul>
      </div>
      {u ? <Person key={u.id} u={u} /> : <div className="pane"><Empty>Choose an account to see its details.</Empty></div>}
    </div>
  );
}

function Person({ u }: { u: User }) {
  const w = useWorld();
  const [guided, setGuided] = useState(false);
  const [group, setGroup] = useState('');
  const [title, setTitle] = useState(u.title);
  const [dept, setDept] = useState(u.dept);
  const sessions = w.sessions.filter((s) => s.userId === u.id);
  const admin = w.role === 'sysadmin' || w.role === 'admin';
  const free = GROUPS.filter((g) => !u.groups.includes(g));
  return (
    <article className="pane detail">
      <WorkOrder />
      <header><h3>{u.name}</h3><p className="muted">{u.title}{u.managerId ? `, reports to ${nameOf(w, u.managerId)}` : ''}</p></header>
      <dl className="facts">
        <div><dt>Account</dt><dd className="mono">{u.id}</dd></div>
        <div><dt>Status</dt><dd>{u.enabled ? <Badge tone="good">Enabled</Badge> : <Badge tone="bad">Disabled</Badge>} {u.locked && <Badge tone="bad">Locked at {clock(u.lockedAt!)}</Badge>}</dd></div>
        <div><dt>Wrong passwords</dt><dd>{u.badPwd} of {w.policy.threshold || 'no limit'}</dd></div>
        <div><dt>Password set</dt><dd>{stamp(u.pwdSetAt)}</dd></div>
        <div><dt>Last sign-in</dt><dd>{u.lastLogon ? stamp(u.lastLogon) : 'Not today'}</dd></div>
        <div><dt>Contact</dt><dd>Floor {u.floor}, ext {u.ext}, {u.employeeNo}</dd></div>
      </dl>
      <div className="row">
        {u.locked && <Act action={{ type: 'unlock', userId: u.id }} kind="primary">Unlock</Act>}
        <Act action={{ type: 'setEnabled', userId: u.id, enabled: !u.enabled }} kind={u.enabled ? 'danger' : ''}>{u.enabled ? 'Disable account' : 'Enable account'}</Act>
        <PinButton to={{ kind: 'account', id: u.id }} name={`status of ${u.name}`} />
      </div>
      {u.kind !== 'service' && (
        <section className="box"><h4>Password reset</h4>
          <label className="check"><input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} /> Stay on the phone while they update every device that stores the password</label>
          <Act action={{ type: 'resetPassword', userId: u.id, guided }}>Reset password</Act></section>
      )}
      <section><h4>Groups</h4>
        <ul className="chips">{u.groups.map((g) => <li key={g}>{g}{admin && <button type="button" aria-label={`Remove from ${g}`} onClick={() => act({ type: 'setGroup', userId: u.id, group: g, member: false })}>×</button>}</li>)}</ul>
        {admin && <div className="row"><select aria-label="Group to add" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">Add to group…</option>{free.map((g) => <option key={g}>{g}</option>)}</select><Act action={{ type: 'setGroup', userId: u.id, group, member: true }} disabled={!group} onDone={() => setGroup('')}>Add</Act></div>}
      </section>
      <section><h4>Sign-in approval devices</h4>
        {u.mfa.length ? <ul className="rows">{u.mfa.map((m) => <li key={m.id}><div>{m.label}<small>Added {stamp(m.addedAt)}</small></div><PinButton to={{ kind: 'mfa', id: m.id }} name={m.label} /><Act action={{ type: 'removeMfa', userId: u.id, mfaId: m.id }} kind="danger" label={`Remove ${m.label}`}>Remove</Act></li>)}</ul> : <p className="muted">None registered.</p>}
      </section>
      {w.role !== 'helpdesk' && <section><h4>Inbox rules</h4>
        {u.rules.length ? <ul className="rows">{u.rules.map((r) => <li key={r.id}><div>Rule "{r.name}"<small>{r.action}. Created {stamp(r.createdAt)}</small></div><PinButton to={{ kind: 'rule', id: r.id }} name={`inbox rule ${r.name}`} /><Act action={{ type: 'removeRule', userId: u.id, ruleId: r.id }} kind="danger" label={`Remove inbox rule ${r.name}`}>Remove</Act></li>)}</ul> : <p className="muted">No inbox rules.</p>}
      </section>}
      <section><h4>Sessions</h4>
        {sessions.length ? <ul className="rows">{sessions.map((s) => <li key={s.id}><div>{s.kind === 'vpn' ? 'VPN' : 'Webmail'} from <span className="mono">{s.ip}</span><small>{s.origin}. Since {stamp(s.startedAt)}. {s.active ? 'Open' : 'Ended'}</small></div>{s.active && <Badge tone="warn">Open</Badge>}<PinButton to={{ kind: 'session', id: s.id }} name={`session from ${s.ip}`} /></li>)}</ul> : <p className="muted">No remote or webmail sessions on record.</p>}
        {sessions.some((s) => s.active) && <Act action={{ type: 'revokeSessions', userId: u.id }} kind="danger">End all sessions</Act>}
      </section>
      {w.role === 'admin' && u.kind !== 'service' && (
        <section className="box form"><h4>Edit profile</h4>
          <Field label="Job title">{(id) => <input id={id} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="Department">{(id) => <select id={id} value={dept} onChange={(e) => setDept(e.target.value)}>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select>}</Field>
          <Act action={{ type: 'editUser', userId: u.id, title, dept }} disabled={title === u.title && dept === u.dept}>Save profile</Act></section>
      )}
    </article>
  );
}

function NewUser({ done }: { done: () => void }) {
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [dept, setDept] = useState('Marketing');
  const [groups, setGroups] = useState<string[]>(['Staff']);
  return (
    <div className="form">
      <h3>Create an account</h3>
      <Field label="Full name">{(id) => <input id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Job title">{(id) => <input id={id} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Department">{(id) => <select id={id} value={dept} onChange={(e) => setDept(e.target.value)}>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select>}</Field>
      <fieldset><legend>Groups</legend><div className="grid-checks">{GROUPS.map((g) => <label key={g} className="check"><input type="checkbox" checked={groups.includes(g)} onChange={() => setGroups(groups.includes(g) ? groups.filter((x) => x !== g) : [...groups, g])} /> {g}</label>)}</div></fieldset>
      <Act action={{ type: 'createUser', name, title, dept, groups }} kind="primary" disabled={!name.trim() || !title.trim()} onDone={done}>Create account</Act>
    </div>
  );
}

function Policy() {
  const w = useWorld();
  const [v, setV] = useState({ threshold: String(w.policy.threshold), windowMin: String(w.policy.windowMin), durationMin: String(w.policy.durationMin) });
  const nums = { threshold: Number(v.threshold), windowMin: Number(v.windowMin), durationMin: Number(v.durationMin) };
  const bad = Object.values(v).some((x) => !/^\d{1,4}$/.test(x));
  const save = () => act({ type: 'policy', ...nums });
  const row = (k: keyof typeof v, label: string, hint: string) => <Field label={label} hint={hint}>{(id) => <input id={id} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</Field>;
  return (
    <div className="form">
      <h3>Lockout policy</h3><p>Applies to every account in the company.</p>
      {row('threshold', 'Wrong passwords before lockout', '0 switches lockout off for everyone.')}
      {row('windowMin', 'Counting window in minutes', 'Wrong passwords older than this no longer count.')}
      {row('durationMin', 'Automatic unlock after minutes', '0 keeps an account locked until someone unlocks it.')}
      <button type="button" className="btn primary" disabled={bad || (!!w.case && !w.case.engaged.includes(w.role))} onClick={() => (nums.threshold === 0 ? askConfirm({ title: 'Switch lockout off?', text: 'Anyone could then guess passwords without limit, on all accounts.', confirm: 'Switch it off', run: save }) : save())}>Save policy</button>
    </div>
  );
}
