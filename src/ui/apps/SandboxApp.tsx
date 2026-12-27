import { useState } from 'react';
import { clock, day, stamp } from '../../engine/core';
import { INJECTIONS } from '../../engine/faults';
import { act, askConfirm, openApp, removeSnapshot, resetRun, restoreSnapshot, takeSnapshot, useApp, useWorld } from '../../store';
import { Badge, Empty, Field, Tabs } from '../kit';

type Tab = 'inject' | 'snapshots' | 'feed';
export function SandboxApp() {
  const w = useWorld();
  const snaps = useApp((s) => s.snapshots);
  const [tab, setTab] = useState<Tab>('inject');
  const staff = Object.values(w.users).filter((u) => u.kind === 'employee');
  const down = Object.values(w.devices).filter((d) => !d.up || d.isolated).length + Object.values(w.ports).filter((p) => !p.enabled || p.vlan !== p.expectedVlan).length;
  return (
    <div className="stack">
      <dl className="facts strip"><div><dt>Employees</dt><dd>{staff.length}</dd></div><div><dt>Locked accounts</dt><dd>{Object.values(w.users).filter((u) => u.locked).length}</dd></div><div><dt>Network faults</dt><dd>{down}</dd></div><div><dt>Stopped services</dt><dd>{Object.values(w.services).filter((s) => !s.running).length}</dd></div><div><dt>Open alerts</dt><dd>{w.alerts.filter((a) => !a.verdict).length}</dd></div></dl>
      <Tabs<Tab> label="Range console sections" value={tab} onChange={setTab} tabs={[{ id: 'inject', label: 'Inject faults' }, { id: 'snapshots', label: 'Snapshots', count: snaps.length }, { id: 'feed', label: 'Live effects' }]} />
      <div className="pane">
        {tab === 'inject' && <Inject />}
        {tab === 'snapshots' && <Snapshots />}
        {tab === 'feed' && <Feed />}
      </div>
    </div>
  );
}

function Inject() {
  const w = useWorld();
  return (
    <>
      {(['Accounts', 'Servers', 'Network', 'Security'] as const).map((area) => <section key={area}><h3>{area}</h3><ul className="rows">{INJECTIONS.filter((i) => i.area === area).map((i) => { const n = w.injected.filter((x) => x.id === i.id).length; return <li key={i.id}><div><strong>{i.label}</strong><small>{i.effect}</small></div>{n > 0 && <Badge tone="warn">Injected {n > 1 ? `${n} times` : ''}</Badge>}<button type="button" className="btn" aria-label={`Inject ${i.label}`} onClick={() => act({ type: 'inject', incident: i.id })}>Inject</button></li>; })}</ul></section>)}
      <section className="box"><h3>Edit the company yourself</h3><p>Change accounts and the lockout policy in Directory. Change ports, VLANs, rules and power in Network. Change services and tasks in Servers.</p><div className="row">{[['directory', 'Directory'], ['network', 'Network'], ['servers', 'Servers']].map(([id, n]) => <button key={id} type="button" className="btn" onClick={() => openApp(id!)}>Open {n}</button>)}</div></section>
    </>
  );
}

function Snapshots() {
  const snaps = useApp((s) => s.snapshots);
  const [name, setName] = useState('');
  return (
    <>
      <form className="row grow" onSubmit={(e) => { e.preventDefault(); void takeSnapshot(name); setName(''); }}><Field label="Snapshot name">{(id) => <input id={id} value={name} maxLength={60} placeholder="Before the outage" onChange={(e) => setName(e.target.value)} />}</Field><button type="submit" className="btn primary">Save snapshot</button></form>
      {snaps.length ? <ul className="rows">{snaps.map((s) => { const x = s.session.world; return <li key={s.id}><div><strong>{s.name}</strong><small>{day(x.now)} {clock(x.now)} in the simulation, {x.injected.length} fault(s) injected</small></div>
        <button type="button" className="btn" aria-label={`Restore ${s.name}`} onClick={() => askConfirm({ title: `Restore "${s.name}"?`, text: 'The sandbox returns to this snapshot. Changes made since then are lost unless you save them as a snapshot first.', confirm: 'Restore', run: () => restoreSnapshot(s.id) })}>Restore</button>
        <button type="button" className="btn danger" aria-label={`Delete snapshot ${s.name}`} onClick={() => askConfirm({ title: `Delete "${s.name}"?`, text: 'This snapshot is removed for good.', confirm: 'Delete', run: () => void removeSnapshot(s.id) })}>Delete</button></li>; })}</ul> : <Empty>No snapshots yet. Save one before you break something.</Empty>}
      <section className="box"><h3>Start over</h3><p>Rebuilds the company from its seed, with no faults. Your snapshots stay.</p><button type="button" className="btn" onClick={() => askConfirm({ title: 'Reset the sandbox?', text: 'All changes since the start are lost. Snapshots are kept.', confirm: 'Reset', run: resetRun })}>Reset sandbox</button></section>
    </>
  );
}

function Feed() {
  const w = useWorld();
  const list = w.events.filter((e) => e.level !== 'info').slice(-60).reverse();
  return (
    <>
      <div className="row"><button type="button" className="btn" onClick={() => act({ type: 'wait', seconds: 300 })}>Let 5 minutes pass</button><button type="button" className="btn" onClick={() => act({ type: 'wait', seconds: 1800 })}>Let 30 minutes pass</button></div>
      {list.length ? <ul className="rows">{list.map((e) => <li key={e.id}><div><span className={`lv ${e.level}`}>{e.level}</span> {e.text}<small>{stamp(e.t)}, {e.host}{e.code ? `, event ${e.code}` : ''}</small></div></li>)}</ul> : <Empty>All quiet. Inject a fault, then let time pass.</Empty>}
    </>
  );
}
