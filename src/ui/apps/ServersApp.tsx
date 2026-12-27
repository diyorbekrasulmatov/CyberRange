import { useState } from 'react';
import { printBlock } from '../../engine/actions';
import type { ScheduledTask, Service } from '../../engine/types';
import { clock, nameOf, stamp } from '../../engine/core';
import { askConfirm, act, useWorld } from '../../store';
import { Act, Badge, Empty, Field, PinButton, Tabs, WorkOrder } from '../kit';

type Tab = 'services' | 'tasks' | 'storage' | 'print';
export function ServersApp() {
  const w = useWorld();
  const help = w.role === 'helpdesk';
  const [tab, setTab] = useState<Tab>('services');
  const cur = help ? 'print' : tab;
  return (
    <div className="stack">
      {!help && <Tabs<Tab> label="Server sections" value={cur} onChange={setTab} tabs={[{ id: 'services', label: 'Services' }, { id: 'tasks', label: 'Scheduled tasks' }, { id: 'storage', label: 'Storage' }, { id: 'print', label: 'Print queues' }]} />}
      <div className="pane">
        <WorkOrder />
        {cur === 'services' && <ul className="cards">{Object.values(w.services).map((s) => <ServiceCard key={s.id} s={s} />)}</ul>}
        {cur === 'tasks' && <ul className="cards">{Object.values(w.tasks).map((t) => <TaskCard key={t.id} t={t} />)}</ul>}
        {cur === 'storage' && <Storage />}
        {cur === 'print' && <Printing />}
      </div>
    </div>
  );
}

const LABELS: Record<string, string> = { cacheTtlMin: 'Credential cache lifetime (minutes)', clearOnPasswordChange: 'Clear cached entry when a password changes' };
function ServiceCard({ s }: { s: Service }) {
  const w = useWorld();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const pending = Object.keys(s.config).some((k) => s.config[k] !== s.active[k]);
  const stop = () => askConfirm({ title: `Stop ${s.name}?`, text: 'Everyone who depends on this service loses it until you start it again.', confirm: 'Stop service', run: () => act({ type: 'service', serviceId: s.id, op: 'stop' }) });
  return (
    <li className="card" data-service={s.id}>
      <div className="card-head"><strong>{s.name}</strong><Badge tone={s.running ? 'good' : 'bad'}>{s.running ? 'Running' : 'Stopped'}</Badge></div>
      <p className="muted">On {s.hostId}. Startup: {s.autoStart ? 'automatic' : 'disabled'}.{s.kind === 'sso' ? ` ${Object.keys(s.cache).length} cached credentials.` : ''}</p>
      {Object.entries(s.config).map(([k, v]) => {
        const text = draft[k] ?? String(v);
        const value = typeof v === 'number' ? Number(text) : text === 'true';
        return <div key={k} className="setting"><Field label={LABELS[k] ?? k}>{(id) => (typeof v === 'boolean'
          ? <select id={id} value={text} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}><option value="true">On</option><option value="false">Off</option></select>
          : <input id={id} inputMode="numeric" value={text} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />)}</Field>
        <Act action={{ type: 'serviceConfig', serviceId: s.id, key: k, value }} disabled={value === v || (typeof v === 'number' && !/^\d+$/.test(text))} label={`Save ${LABELS[k] ?? k}`}>Save</Act></div>;
      })}
      {pending && <p className="order">Saved settings differ from the ones in use. Restart the service to load them.</p>}
      <div className="row">
        {s.running ? <><Act action={{ type: 'service', serviceId: s.id, op: 'restart' }} label={`Restart ${s.name}`}>Restart</Act>{(w.role === 'admin' || w.role === 'sysadmin') && <button type="button" className="btn danger" disabled={!!w.case && !w.case.engaged.includes(w.role)} aria-label={`Stop ${s.name}`} onClick={stop}>Stop</button>}</> : <Act action={{ type: 'service', serviceId: s.id, op: 'start' }} kind="primary" label={`Start ${s.name}`}>Start</Act>}
        {s.kind === 'sso' && <Act action={{ type: 'service', serviceId: s.id, op: 'flush' }}>Clear credential cache</Act>}
        <Act action={{ type: 'autoStart', serviceId: s.id, on: !s.autoStart }} label={`${s.autoStart ? 'Disable' : 'Enable'} automatic startup of ${s.name}`}>{s.autoStart ? 'Disable automatic startup' : 'Enable automatic startup'}</Act>
        <PinButton to={{ kind: 'service', id: s.id }} name={s.name} />
      </div>
    </li>
  );
}

function TaskCard({ t }: { t: ScheduledTask }) {
  const w = useWorld();
  const [runAs, setRunAs] = useState('');
  const ids = Object.values(w.users).filter((u) => u.kind === 'service' || u.id === t.runAs || u.dept === 'IT').map((u) => u.id);
  return (
    <li className="card" data-task={t.id}>
      <div className="card-head"><strong>{t.name}</strong><Badge tone={!t.enabled ? 'plain' : t.lastResult === 'failed' ? 'bad' : 'good'}>{!t.enabled ? 'Disabled' : t.lastResult === 'failed' ? 'Last run failed' : 'Ready'}</Badge></div>
      <p>{t.purpose}.</p>
      <dl className="facts"><div><dt>Server</dt><dd className="mono">{t.hostId}</dd></div><div><dt>Runs as</dt><dd className="mono">{t.runAs}</dd></div><div><dt>Every</dt><dd>{t.everySec >= 3600 ? `${t.everySec / 3600} hours` : `${t.everySec / 60} minutes, up to ${t.retries + 1} tries`}</dd></div><div><dt>Last run</dt><dd>{t.lastRun ? stamp(t.lastRun) : 'Before today'}</dd></div><div><dt>Created by</dt><dd>{nameOf(w, t.author)}</dd></div></dl>
      <div className="row">
        <select aria-label={`Account for ${t.name}`} value={runAs} onChange={(e) => setRunAs(e.target.value)}><option value="">Change account…</option>{ids.filter((i) => i !== t.runAs).map((i) => <option key={i}>{i}</option>)}</select>
        <Act action={{ type: 'task', taskId: t.id, op: 'runAs', runAs }} disabled={!runAs} onDone={() => setRunAs('')} label={`Set account for ${t.name}`}>Set account</Act>
        <Act action={{ type: 'task', taskId: t.id, op: 'updatePassword' }} label={`Update stored password for ${t.name}`}>Update stored password</Act>
      </div>
      <div className="row">
        <Act action={{ type: 'task', taskId: t.id, op: 'run' }} disabled={!t.enabled} label={`Run now: ${t.name}`}>Run now</Act>
        <Act action={{ type: 'task', taskId: t.id, op: t.enabled ? 'disable' : 'enable' }} kind={t.enabled ? 'danger' : ''} label={`${t.enabled ? 'Disable' : 'Enable'} ${t.name}`}>{t.enabled ? 'Disable' : 'Enable'}</Act>
        <PinButton to={{ kind: 'task', id: t.id }} name={t.name} />
      </div>
    </li>
  );
}

function Storage() {
  const w = useWorld();
  const d = w.devices['FS01']!;
  const folders = d.folders ?? [];
  const used = folders.filter((f) => !f.removed).reduce((n, f) => n + f.gb, 0);
  const pct = Math.round((used / d.diskGb!) * 100);
  return (
    <>
      <h3>FS01, volume D:</h3>
      <div className="disk"><span className={`meter ${pct >= 90 ? 'bad' : ''}`} role="meter" aria-label="Disk used" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, pct)}%` }} /></span><strong>{pct}% used</strong><span className="muted">{used} of {d.diskGb} GB. Target: below 90%.</span></div>
      <ul className="rows">{folders.map((f) => (
        <li key={f.id}><div><span className="mono">{f.path}</span><small>{f.gb} GB. {f.note}.{f.removed ? ' Deleted.' : ''}</small></div>
          {f.removed ? <Act action={{ type: 'restoreFolder', hostId: 'FS01', folderId: f.id }} label={`Restore from backup: ${f.path}`}>Restore from backup</Act>
            : <Act action={{ type: 'cleanFolder', hostId: 'FS01', folderId: f.id }} kind="danger" label={`Delete contents of ${f.path}`}>Delete contents</Act>}</li>
      ))}</ul>
    </>
  );
}

function Printing() {
  const w = useWorld();
  return (
    <>
      {Object.values(w.prints).map((q) => (
        <section key={q.deviceId} className="box"><div className="row between"><h3>{q.deviceId}, {w.devices[q.deviceId]!.label.toLowerCase()}</h3>{printBlock(w, q.deviceId) ? <Badge tone="bad">Not printing</Badge> : <Badge tone="good">Ready</Badge>}</div>
          {printBlock(w, q.deviceId) && <p className="order">{printBlock(w, q.deviceId)}</p>}
          {q.jobs.length ? <><ul className="rows">{q.jobs.map((j) => <li key={j.id}><div>{j.doc}<small>{nameOf(w, j.owner)}, {j.status === 'error' ? 'error while printing' : 'waiting'}</small></div><Act action={{ type: 'printJob', printerId: q.deviceId, op: 'cancel', jobId: j.id }} label={`Cancel job ${j.doc}`}>Cancel job</Act></li>)}</ul>
            <Act action={{ type: 'printJob', printerId: q.deviceId, op: 'clear' }} kind="danger">Delete all jobs</Act></> : <Empty>No jobs waiting.</Empty>}
          {!!q.done?.length && <div className="printed" role="status"><h4>Recently printed</h4><ul className="rows">{q.done.slice(0, 6).map((j) => <li key={j.id}><div>{j.doc}<small>{nameOf(w, j.owner)}</small></div><Badge tone="good">Printed {clock(j.t)}</Badge></li>)}</ul></div>}</section>
      ))}
    </>
  );
}
