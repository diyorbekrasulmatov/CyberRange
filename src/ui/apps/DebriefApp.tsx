import { useMemo, useState } from 'react';
import { buildDebrief, type Debrief } from '../../engine/debrief';
import { CAUSES } from '../../engine/causes';
import { clock, count, day } from '../../engine/core';
import { ROLE_NAMES } from '../../engine/company';
import { replay } from '../../engine/session';
import type { Action } from '../../engine/types';
import { exitToMenu, useApp, useWorld } from '../../store';
import { Badge, Empty, Tabs } from '../kit';

type Tab = 'score' | 'report' | 'timeline' | 'clues' | 'replay';
export function DebriefApp() {
  const w = useWorld();
  const [tab, setTab] = useState<Tab>('score');
  const d = useMemo(() => (w.case?.closed ? buildDebrief(w) : undefined), [w]);
  if (!d) return <div className="pane"><Empty>The debrief opens once the case is closed.</Empty></div>;
  const cause = CAUSES[w.config.cause!];
  return (
    <div className="stack">
      <header className="verdict">
        <div className="score"><strong>{d.score}</strong><span>of 100</span></div>
        <div><p className="muted">{d.grade}. Case number {w.config.seed}</p><h3>{cause.headline}</h3><p>{cause.truth}</p></div>
      </header>
      <Tabs<Tab> label="Debrief sections" value={tab} onChange={setTab} tabs={[{ id: 'score', label: 'Score' }, { id: 'report', label: 'Report' }, { id: 'timeline', label: 'Timeline' }, { id: 'clues', label: 'Clues', count: d.clues.filter((c) => !c.found).length }, { id: 'replay', label: 'Replay' }]} />
      <div className="pane">
        {tab === 'score' && <>
          <p className="lesson">{cause.lesson}</p>
          {d.areas.map((a) => <section key={a.name} className="area-score"><div className="row between"><h4>{a.name}</h4><b>{Math.round(a.points)} / {Math.round(a.max)}</b></div>
            <Lines list={a.lines} /></section>)}
          {d.penalties.length > 0 && <section className="area-score"><h4>Deductions</h4><ul className="lines">{d.penalties.map((p) => <li key={p.text} className="bad"><span aria-hidden>–</span><div>{p.text}</div><small>-{p.cost}</small></li>)}</ul></section>}
          <button type="button" className="btn primary" onClick={() => void exitToMenu()}>Back to menu for another case</button>
        </>}
        {tab === 'report' && <Report d={d} />}
        {tab === 'timeline' && <ol className="timeline">{w.journal.map((j, i) => <li key={i} className={j.kind}><time>{day(j.t)} {clock(j.t)}</time><div>{j.text}{j.role && j.kind !== 'world' && <small>{ROLE_NAMES[j.role]}</small>}</div></li>)}</ol>}
        {tab === 'clues' && <ul className="cards">{d.clues.map((c) => <li key={c.def.id} className={`card ${c.found ? '' : 'missed'}`}><div className="card-head"><strong>{c.def.title}</strong><Badge tone={c.found ? 'good' : 'bad'}>{c.found ? 'Pinned' : 'Missed'}</Badge></div><p>{c.def.why}</p><small>{c.roleName}: {c.def.where}</small></li>)}</ul>}
        {tab === 'replay' && <Replay />}
      </div>
    </div>
  );
}
/** What the player submitted, next to what the record shows and why it earned its points. */
function Report({ d }: { d: Debrief }) {
  const w = useWorld();
  const c = w.case!.closed!;
  const r = d.report;
  return (
    <>
      <p className="muted">Submitted at {clock(c.t)}{w.case!.review ? `, after it had been returned ${count(w.case!.review.returns, 'time')}` : ''}.</p>
      <div className="table-wrap"><table><thead><tr><th scope="col">Question</th><th scope="col">You wrote</th><th scope="col">Right answer</th></tr></thead><tbody>{d.answers.map((a) => <tr key={a.label}><th scope="row">{a.label}</th><td>{a.given} {a.ok ? <Badge tone="good">Right</Badge> : <Badge tone="bad">Wrong</Badge>}</td><td>{a.right}</td></tr>)}</tbody></table></div>
      <section><h4>Summary</h4><blockquote>{c.summary}</blockquote></section>
      {!r && <p className="order">This case was closed in version 1.0. Reports had no evidence, action or verification fields then, so it keeps its original scoring.</p>}
      {r && <>
        <section><h4>Why the report scored {fmt(r.lines.reduce((n, l) => n + l.points, 0))} of {r.lines.reduce((n, l) => n + l.max, 0)}</h4><Lines list={r.lines} /></section>
        <section><h4>Linked evidence</h4>{r.evidence.length ? <ul className="cards">{r.evidence.map((e, i) => <li key={i} className={`card ${e.relevant ? '' : 'missed'}`}><div className="card-head"><strong>{e.title}</strong><Badge tone={e.relevant ? 'good' : 'warn'}>{e.relevant ? 'Relevant' : 'Not relevant'}</Badge></div><p>{e.why}</p></li>)}</ul> : <Empty>None.</Empty>}</section>
        <section><h4>Actions reported</h4><ul className="rows">{r.actions.map((a) => <li key={a.label}><div>{a.label}</div><small>On record at {a.when}</small></li>)}{r.omitted.map((a) => <li key={a}><div>{a}</div><Badge tone="warn">Done, but not reported</Badge></li>)}</ul></section>
        <section><h4>Verification reported</h4><ul className="rows">{r.checks.map((a) => <li key={a}><div>{a}</div><Badge tone="good">On record</Badge></li>)}</ul></section>
      </>}
    </>
  );
}
const Lines = ({ list }: { list: { good: boolean; points: number; max: number; text: string }[] }) => (
  <ul className="lines">{list.map((l) => <li key={l.text} className={l.good ? 'good' : 'bad'}><span aria-hidden>{l.good ? '✓' : '–'}</span><div>{l.text}</div><small>{fmt(l.points)} / {fmt(l.max)}</small></li>)}</ul>
);
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function describe(a: Action): string {
  const m: Partial<Record<Action['type'], (x: never) => string>> = {
    wait: (x: Extract<Action, { type: 'wait' }>) => `Waited ${Math.round(x.seconds / 60)} min`,
    role: (x: Extract<Action, { type: 'role' }>) => `Switched to ${ROLE_NAMES[x.role]}`,
    chat: (x: Extract<Action, { type: 'chat' }>) => `Spoke to ${x.npc}`,
    cmd: (x: Extract<Action, { type: 'cmd' }>) => `Ran "${x.line}"`,
    trace: (x: Extract<Action, { type: 'trace' }>) => `Traced ${x.query}`,
    handoff: (x: Extract<Action, { type: 'handoff' }>) => `Handed over to ${ROLE_NAMES[x.to]}`,
    unlock: (x: Extract<Action, { type: 'unlock' }>) => `Unlocked ${x.userId}`,
  };
  const names: Partial<Record<Action['type'], string>> = {
    verifyIdentity: 'Checked identity', takeTicket: 'Took the ticket', noteTicket: 'Added a ticket note', resolveTicket: 'Marked the ticket resolved', resetPassword: 'Reset a password',
    setEnabled: 'Changed account status', setGroup: 'Changed groups', revokeSessions: 'Ended sessions', removeMfa: 'Removed an approval device', removeRule: 'Removed an inbox rule', service: 'Changed a service',
    serviceConfig: 'Changed a service setting', autoStart: 'Changed startup type', task: 'Changed a scheduled task', port: 'Changed a switch port', power: 'Switched a device', fwRule: 'Changed a firewall rule',
    blockIp: 'Changed the block list', vpnPolicy: 'Changed VPN policy', isolate: 'Isolated or released a device', triage: 'Judged an alert', pin: 'Pinned evidence', unpin: 'Removed evidence', watch: 'Started a watch',
    hint: 'Took a hint', declareIncident: 'Declared an incident', closeCase: 'Submitted the closing report', policy: 'Changed lockout policy',
  };
  const f = m[a.type] as ((x: Action) => string) | undefined;
  return f ? f(a) : (names[a.type] ?? a.type);
}

function Replay() {
  const s = useApp((x) => x.session!);
  const [n, setN] = useState(s.actions.length);
  const w = useMemo(() => replay(s, n), [s, n]);
  const sarah = w.users['s.mitchell']!;
  const last = n > 0 ? s.actions[n - 1]! : undefined;
  return (
    <>
      {s.legacy && <p className="order">This case began in version 1.0. The replay starts at the moment it was brought into this version.</p>}
      <p>Step through your case. Each position is rebuilt from the case number and your actions.</p>
      <label htmlFor="scrub">Step {n} of {s.actions.length}</label>
      <input id="scrub" type="range" min={0} max={s.actions.length} value={n} onChange={(e) => setN(Number(e.target.value))} />
      <div className="row"><button type="button" className="btn" disabled={n === 0} onClick={() => setN(n - 1)}>Previous</button><button type="button" className="btn" disabled={n === s.actions.length} onClick={() => setN(n + 1)}>Next</button></div>
      <div aria-live="polite"><h4>{last ? describe(last) : s.legacy ? 'The case as it was carried over' : 'The case opens'}</h4>
        <dl className="facts"><div><dt>Time</dt><dd>{clock(w.now)}</dd></div><div><dt>Role</dt><dd>{ROLE_NAMES[w.role]}</dd></div><div><dt>Sarah's account</dt><dd>{sarah.locked ? <Badge tone="bad">Locked</Badge> : <Badge tone="good">Not locked</Badge>}</dd></div><div><dt>Lockouts so far</dt><dd>{w.events.filter((e) => e.code === 4740 && e.userId === sarah.id).length}</dd></div><div><dt>Evidence pinned</dt><dd>{w.evidence.length}</dd></div><div><dt>Root cause</dt><dd>{CAUSES[w.config.cause!].fix(w).state === 'active' ? 'Still active' : CAUSES[w.config.cause!].fix(w).state === 'partial' ? 'Partly fixed' : 'Fixed'}</dd></div></dl></div>
    </>
  );
}
