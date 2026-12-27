import { useState } from 'react';
import { ArrowRightLeft, X } from 'lucide-react';
import type { RoleId } from '../../engine/types';
import { clock, count } from '../../engine/core';
import { ROLE_NAMES } from '../../engine/company';
import { EXPOSURES, ROOT_CAUSES, SCOPES, currentStep } from '../../engine/causes';
import { REPORT_ACTIONS, REPORT_CHECKS } from '../../engine/report';
import { act, askConfirm, openApp, setDraft, useApp, useWorld } from '../../store';
import { Act, Badge, Empty, Field, Tabs, WorkOrder } from '../kit';

type Tab = 'overview' | 'evidence' | 'handoffs' | 'verify' | 'close' | 'hints';

export function CaseApp() {
  const w = useWorld();
  const c = w.case!;
  // Links such as "Hand the case over" open the right section.
  const focus = useApp((s) => s.focus);
  const wanted = focus.app === 'case' ? (focus.arg as Tab | undefined) : undefined;
  const [tab, setTab] = useState<Tab>(wanted ?? 'overview');
  const [seen, setSeen] = useState(focus.n);
  if (seen !== focus.n) { setSeen(focus.n); if (wanted) setTab(wanted); }
  return (
    <div className="stack">
      <Tabs<Tab> label="Case file sections" value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'evidence', label: 'Evidence', count: w.evidence.length }, { id: 'handoffs', label: 'Handoffs', count: c.handoffs.length },
        { id: 'verify', label: 'Verify' }, { id: 'close', label: 'Close case' }, { id: 'hints', label: 'Hints' },
      ]} />
      <div className="pane">
        {tab === 'overview' && <Overview go={setTab} />}
        {tab === 'evidence' && <EvidenceList />}
        {tab === 'handoffs' && <Handoffs />}
        {tab === 'verify' && <Verify />}
        {tab === 'close' && <Close />}
        {tab === 'hints' && <Hints />}
      </div>
    </div>
  );
}

function SwitchTo({ to: role }: { to: RoleId }) {
  const w = useWorld();
  if (w.role === role) return null;
  return <button type="button" className="btn primary" onClick={() => act({ type: 'role', role })}><ArrowRightLeft size={14} aria-hidden /> Switch to {ROLE_NAMES[role]}</button>;
}

function Overview({ go }: { go: (t: Tab) => void }) {
  const w = useWorld();
  const c = w.case!;
  const t = w.tickets.find((x) => x.def === 'lockout')!;
  const steps: [boolean, string, string, () => void][] = [
    [t.verified === 'strong', 'Confirm the caller\'s identity', 'Tickets', () => openApp('tickets')],
    [w.evidence.some((e) => e.ref.kind === 'chat'), 'Take a statement and pin it', 'Chat', () => openApp('chat', 's.mitchell')],
    [c.engaged.length > 1, 'Hand the case to the next role', 'Handoffs', () => go('handoffs')],
    [w.evidence.some((e) => e.ref.kind !== 'chat'), 'Find and pin technical evidence', 'Evidence', () => go('evidence')],
    [c.watch?.status === 'passed', 'Fix the cause and prove it holds', 'Verify', () => go('verify')],
    [!!c.closed, 'SOC writes up the case and closes it', 'Close case', () => go('close')],
  ];
  return (
    <>
      <h3>INC-2041: Sarah Mitchell keeps getting locked out</h3>
      <p>Find out what locks the account, stop it at the source, prove that the fix holds, and document it. Unlocking her is easy. Keeping her unlocked is the job.</p>
      <ol className="checks">{steps.map(([done, text, where, run]) => (
        <li key={text} className={done ? 'done' : ''}><span aria-hidden>{done ? '✓' : ''}</span><div>{text}<span className="sr">{done ? ', done' : ', to do'}</span></div><button type="button" className="link" onClick={run}>{where}</button></li>
      ))}</ol>
      {c.closed && <button type="button" className="btn primary" onClick={() => openApp('debrief')}>Open debrief</button>}
    </>
  );
}

function EvidenceList() {
  const w = useWorld();
  if (!w.evidence.length) return <Empty>No evidence yet. Choose Pin next to a log entry, a chat message, a task or a trace to add it here.</Empty>;
  return (
    <ul className="cards">{w.evidence.map((e) => (
      <li key={e.id} className="card" data-role={e.role}>
        <div className="card-head"><strong>{e.title}</strong>{!w.case!.closed && <button type="button" className="wbtn" aria-label={`Remove evidence: ${e.title}`} onClick={() => act({ type: 'unpin', evidenceId: e.id })}><X size={14} aria-hidden /></button>}</div>
        <p>{e.detail}</p>
        <small>{clock(e.t)}, pinned by {ROLE_NAMES[e.role]}</small>
      </li>
    ))}</ul>
  );
}

function Handoffs() {
  const w = useWorld();
  const c = w.case!;
  const targets = (['helpdesk', 'sysadmin', 'network', 'soc'] as RoleId[]).filter((r) => r !== w.role);
  const [to, setTo] = useState<RoleId>('sysadmin');
  const [skip, setSkip] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const target = targets.includes(to) ? to : targets[0]!;
  const ids = w.evidence.filter((e) => !skip.includes(e.id)).map((e) => e.id);
  const last = c.handoffs[c.handoffs.length - 1];
  return (
    <>
      {last && last.to !== w.role && !c.closed && <section className="box handed" role="status"><p><strong>{ROLE_NAMES[last.to]} has the case.</strong> Continue there with {count(last.evidenceIds.length, 'piece')} of evidence. You can also switch at the top of the screen.</p><SwitchTo to={last.to} /></section>}
      {!c.closed && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (act({ type: 'handoff', to: target, evidenceIds: ids, note }).ok) setNote(''); }}>
          <h3>New handoff from {ROLE_NAMES[w.role]}</h3>
          <Field label="Hand to">{(id) => <select id={id} value={target} onChange={(e) => setTo(e.target.value as RoleId)}>{targets.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}{c.engaged.includes(r) ? ' (has a work order)' : ''}</option>)}</select>}</Field>
          {w.evidence.length > 0 && <fieldset><legend>Evidence to include</legend>{w.evidence.map((e) => <label key={e.id} className="check"><input type="checkbox" checked={!skip.includes(e.id)} onChange={() => setSkip(skip.includes(e.id) ? skip.filter((x) => x !== e.id) : [...skip, e.id])} /> {e.title}</label>)}</fieldset>}
          <Field label="Note" hint="What do you know, and what should they check?">{(id) => <textarea id={id} rows={3} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} />}</Field>
          <button type="submit" className="btn primary" disabled={!note.trim()}>Send handoff</button>
        </form>
      )}
      <h3>Sent so far</h3>
      {c.handoffs.length === 0 ? <Empty>No handoffs yet. Help Desk owns this case.</Empty> : (
        <ul className="cards">{[...c.handoffs].reverse().map((h) => (
          <li key={h.id} className="card" data-role={h.to}><strong>{ROLE_NAMES[h.from]} to {ROLE_NAMES[h.to]}</strong><p>{h.note}</p>
            {h.evidenceIds.length > 0 && <ul className="mini">{h.evidenceIds.map((id) => w.evidence.find((e) => e.id === id)).filter((e) => !!e).map((e) => <li key={e.id}>{e.title}</li>)}</ul>}
            <small>{clock(h.t)}, {count(h.evidenceIds.length, 'piece')} of evidence</small></li>
        ))}</ul>
      )}
    </>
  );
}

function Verify() {
  const w = useWorld();
  const c = w.case!;
  const s = w.users['s.mitchell']!;
  const watch = c.watch;
  return (
    <>
      <h3>Verification watch</h3>
      <p>Watches Sarah's account for 15 simulated minutes. A single failed sign-in from anywhere fails it. The case cannot be closed until a watch has passed.</p>
      <dl className="facts">
        <div><dt>Account</dt><dd>{s.locked ? <Badge tone="bad">Locked</Badge> : <Badge tone="good">Not locked</Badge>}</dd></div>
        <div><dt>Watch</dt><dd>{!watch ? 'Not started' : watch.status === 'running' ? <Badge tone="info">Running until {clock(watch.endsAt)}</Badge> : watch.status === 'passed' ? <Badge tone="good">Passed at {clock(watch.endsAt)}</Badge> : <Badge tone="bad">Failed</Badge>}</dd></div>
        <div><dt>User check</dt><dd>{c.confirmedSignIn ? <Badge tone="good">Sarah signed in at {clock(c.confirmedSignIn)}</Badge> : 'Ask Sarah in Chat to try signing in'}</dd></div>
      </dl>
      {watch?.status === 'failed' && <p className="order" role="note"><strong>Why it failed.</strong> {watch.reason} Find out what sent that sign-in before you start again.</p>}
      <div className="row">
        <Act action={{ type: 'watch' }} kind="primary" disabled={watch?.status === 'running' || !!c.closed}>{watch && watch.status !== 'running' ? 'Start a new watch' : 'Start watch'}</Act>
        {watch?.status === 'running' && <button type="button" className="btn" onClick={() => act({ type: 'wait', seconds: Math.max(60, watch.endsAt - w.now) })}>Wait until {clock(watch.endsAt)}</button>}
      </div>
    </>
  );
}

/** The report is a draft until the case closes. It lives in the save, so it survives a reload or a change of role. */
function Close() {
  const w = useWorld();
  const c = w.case!;
  const d = useApp((s) => s.draft);
  if (c.closed) return <><p>Closed at {clock(c.closed.t)}.</p><blockquote>{c.closed.summary}</blockquote><button type="button" className="btn primary" onClick={() => openApp('debrief')}>Open debrief</button></>;
  if (w.role !== 'soc') {
    return c.engaged.includes('soc') ? <><p>The SOC Analyst assesses the impact and closes the case.</p><SwitchTo to="soc" /></>
      : <Empty>The SOC Analyst assesses the impact and closes the case. Send a handoff to the SOC first.</Empty>;
  }
  const pick = (label: string, key: 'rootCause' | 'scope' | 'exposure', list: { id: string; label: string }[]) => (
    <Field label={label}>{(id) => <select id={id} value={d[key] ?? ''} onChange={(e) => setDraft({ [key]: e.target.value })}><option value="">Choose…</option>{list.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}</Field>
  );
  const checks = (key: 'evidenceIds' | 'actions' | 'verification', items: { id: string; label: string; more?: string }[]) => items.map((x) => {
    const on = d[key] ?? [];
    return <label key={x.id} className="check"><input type="checkbox" checked={on.includes(x.id)} onChange={() => setDraft({ [key]: on.includes(x.id) ? on.filter((y) => y !== x.id) : [...on, x.id] })} /> <span>{x.label}{x.more && <small>{x.more}</small>}</span></label>;
  });
  const passed = c.watch?.status === 'passed';
  const send = (accept: boolean) => act({ type: 'closeCase', rootCause: d.rootCause ?? '', scope: d.scope ?? '', exposure: d.exposure ?? '', summary: d.summary ?? '', evidenceIds: d.evidenceIds ?? [], actions: d.actions ?? [], verification: d.verification ?? [], ...(accept ? { accept } : {}) });
  const review = c.review;
  return (
    <>
      <WorkOrder />
      <section className="box">
        <h3>Security incident</h3>
        {c.declared ? <p>Declared at {clock(c.declared)}. Management and Finance are informed.</p> : <><p>Declare one only if the evidence shows that an outsider got in. It brings in management and pauses supplier payments.</p>
          <button type="button" className="btn danger" disabled={!c.engaged.includes('soc')} onClick={() => askConfirm({ title: 'Declare a security incident?', text: 'Management will be called in and Finance will hold supplier changes. Do this only if you have evidence of an intruder.', confirm: 'Declare incident', run: () => act({ type: 'declareIncident' }) })}>Declare security incident</button></>}
      </section>
      <form className="form report" onSubmit={(e) => { e.preventDefault(); send(false); }}>
        <h3>Closing report</h3>
        <p>Every field is compared with the case record. If something is missing or does not fit, the report comes back with the reasons.</p>
        {pick('Root cause', 'rootCause', ROOT_CAUSES)}
        {pick('Scope', 'scope', SCOPES)}
        {pick('Data exposure', 'exposure', EXPOSURES)}
        <fieldset><legend>Evidence that supports this</legend>{w.evidence.length ? checks('evidenceIds', w.evidence.map((e) => ({ id: e.id, label: e.title, more: `${clock(e.t)}, pinned by ${ROLE_NAMES[e.role]}` }))) : <p className="hint">Nothing is pinned yet. Pin records in the other apps first.</p>}</fieldset>
        <fieldset><legend>Actions taken</legend><div className="groups">{REPORT_ACTIONS.map((g) => <div key={g.area} role="group" aria-label={g.area}><h4>{g.area}</h4>{checks('actions', g.items)}</div>)}</div></fieldset>
        <fieldset><legend>How you verified it</legend>{checks('verification', REPORT_CHECKS)}</fieldset>
        <Field label="Summary" hint="In your own words: what caused it, what you changed, how you know it holds.">{(id) => <textarea id={id} rows={5} value={d.summary ?? ''} maxLength={2000} onChange={(e) => setDraft({ summary: e.target.value })} />}</Field>
        {review && (review.blocks.length > 0 || review.warnings.length > 0) && (
          <section className="review" aria-label="Review of your report" role="alert">
            <h4>Returned at {clock(review.t)}</h4>
            {review.blocks.length > 0 && <><p>Complete or correct this first:</p><ul>{review.blocks.map((x) => <li key={x} className="must">{x}</li>)}</ul></>}
            {review.warnings.length > 0 && <><p>Reconsider this:</p><ul>{review.warnings.map((x) => <li key={x}>{x}</li>)}</ul></>}
            {review.blocks.length === 0 && <><p>If you stand by your report, you can file it as it is. The debrief will judge it.</p><button type="button" className="btn" onClick={() => send(true)}>Submit as it is</button></>}
          </section>
        )}
        {!passed && <p className="hint">A verification watch has to pass before you can close the case.</p>}
        <button type="submit" className="btn primary" disabled={!passed || !c.engaged.includes('soc')}>Close case</button>
      </form>
    </>
  );
}

function Hints() {
  const w = useWorld();
  const c = w.case!;
  const step = currentStep(w);
  const level = step ? (c.hintLevels[step.id] ?? 0) : 3;
  return (
    <>
      <p>Hints follow your progress. Each step has three, from a nudge to an exact instruction. Every hint costs 2 points, 10 at most.</p>
      <button type="button" className="btn primary" disabled={!step || level >= 3 || !!c.closed} onClick={() => act({ type: 'hint' })}>{level === 0 ? 'Give me a hint' : `More detail (${level} of 3 shown)`}</button>
      {level >= 3 && step && !c.closed && <p className="hint">That was the last hint for this step. Finish it to unlock the next ones.</p>}
      <ul className="cards">{[...c.hintLog].reverse().map((h, i) => <li key={`${h.t}-${i}`} className="card"><p>{h.text}</p><small>{clock(h.t)}</small></li>)}</ul>
    </>
  );
}
