import { clock, count, firstName, nameOf } from '../../engine/core';
import { PROMOTION_REP, SHIFTS, shiftDef, shiftTickets, supervised, TRACKS } from '../../engine/career';
import { act, askConfirm, exitToMenu, openApp, retryShift, useWorld } from '../../store';
import { Avatar } from '../Avatar';
import { Badge } from '../kit';

export function CareerApp() {
  const w = useWorld();
  const c = w.career!;
  const s = shiftDef(c.shift);
  return (
    <div className="pane">
      <header className="badge-card"><Avatar n={c.player.avatar} size={64} /><div><h3>{c.player.name}</h3><p>{c.title}</p></div>
        <div className="rep"><span>Reputation <b>{c.rep}</b></span><span className="meter" role="meter" aria-label="Reputation" aria-valuenow={c.rep} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${c.rep}%` }} /></span><small>{c.promotedAt ? 'Promoted' : `Promotion at ${PROMOTION_REP}, from the end of shift 4`}</small></div></header>
      <ol className="shifts" aria-label="Shifts">{SHIFTS.map((x) => { const done = c.reviews.some((r) => r.shift === x.n); return <li key={x.n} className={done ? 'done' : x.n === c.shift ? 'now' : ''}><b>{x.n}</b><span>{x.title}</span></li>; })}</ol>
      {c.phase === 'ready' && <>
        <h3>Shift {s.n}: {s.title}</h3><p className="muted">{s.place}, {s.focus.toLowerCase()}</p>
        <blockquote>{s.brief}<footer>{nameOf(w, s.supervisor)}</footer></blockquote>
        <p>{supervised(w) ? `${firstName(w, s.supervisor)} supervises this shift and will stop a risky action once.` : 'You work alone today. Nobody will stop a risky action.'}</p>
        <button type="button" className="btn primary" onClick={() => { if (act({ type: 'startShift' }).ok) openApp('tickets'); }}>Start shift {s.n}</button>
      </>}
      {c.phase === 'working' && <Working />}
      {c.phase === 'review' && <Review />}
      {c.phase === 'promotion' && <>
        <h3>You earned a permanent role</h3><p>Choose your specialization. It decides your title{c.shift < 5 ? ', the console you start with and the hardest ticket of your last shift' : ''}.</p>
        <ul className="tracks">{TRACKS.map((t) => <li key={t.id} className="card" data-role={t.role}><strong>{t.title}</strong><p>{t.blurb}</p><button type="button" className="btn primary" onClick={() => act({ type: 'specialize', track: t.id })}>Become a {t.title}</button></li>)}</ul>
      </>}
      {c.phase === 'finished' && <Finished />}
    </div>
  );
}

function Working() {
  const w = useWorld();
  const c = w.career!;
  const s = shiftDef(c.shift);
  const list = shiftTickets(w);
  const open = list.filter((t) => t.status === 'open' || t.status === 'in_progress');
  const end = () => act({ type: 'endShift' });
  return (
    <>
      <h3>Shift {s.n}: {s.title}</h3>
      <p>{open.length ? `${open.length} of ${list.length} tickets still open.` : 'All tickets are closed. You can finish the shift.'} Stuck? <button type="button" className="link" onClick={() => openApp('chat', s.supervisor)}>Ask {firstName(w, s.supervisor)}</button></p>
      <ul className="rows">{list.map((t) => { const g = c.grades.find((x) => x.ticketId === t.id); return <li key={t.id}><div>{t.title}<small>{t.id}, {t.priority}, due {clock(t.due)}</small></div>{g ? <Badge tone={g.rep >= 0 ? 'good' : 'bad'}>{g.rep >= 0 ? '+' : ''}{g.rep}</Badge> : <button type="button" className="btn" onClick={() => openApp('tickets', t.id)} aria-label={`Open ticket ${t.id}`}>Open</button>}</li>; })}</ul>
      <button type="button" className={`btn ${open.length ? '' : 'primary'}`} onClick={() => (open.length ? askConfirm({ title: 'Finish with open tickets?', text: `Still open: ${count(open.length, 'ticket')}. That costs reputation, and some problems will come back later.`, confirm: 'Finish shift', run: end }) : end())}>Finish shift</button>
    </>
  );
}

function Lines({ i }: { i: number }) {
  const r = useWorld().career!.reviews[i]!;
  return <>{r.grades.map((g) => <section key={g.ticketId} className="area-score"><div className="row between"><h4>{g.title}</h4><b className={g.rep < 0 ? 'neg' : ''}>{g.rep >= 0 ? '+' : ''}{g.rep}</b></div><ul className="lines">{g.lines.map((l) => <li key={l.text} className={l.good ? 'good' : 'bad'}><span aria-hidden>{l.good ? '✓' : '–'}</span><div>{l.text}</div></li>)}</ul></section>)}</>;
}

function Review() {
  const w = useWorld();
  const c = w.career!;
  const r = c.reviews[c.reviews.length - 1]!;
  const next = c.shift >= 4 && !c.promotedAt;
  return (
    <>
      <h3>Shift {r.shift} review</h3>
      <p>Reputation went from {r.repBefore} to <b>{r.repAfter}</b>.</p>
      <blockquote>{r.quote}<footer>{nameOf(w, shiftDef(r.shift).supervisor)}</footer></blockquote>
      <Lines i={c.reviews.length - 1} />
      {next && c.rep < PROMOTION_REP && <p className="order">The team leads want to see {PROMOTION_REP} reputation before they offer you a role. {c.shift < 5 ? 'You will work the last shift as an intern and can still earn it there, or you can retry this shift.' : 'You can retry this shift to earn it.'}</p>}
      <div className="row"><button type="button" className="btn primary" onClick={() => act({ type: 'continueCareer' })}>{c.shift >= 5 ? 'See how it ends' : 'Continue'}</button>
        <button type="button" className="btn" onClick={() => askConfirm({ title: `Retry shift ${r.shift}?`, text: 'Everything goes back to the start of this shift, including your reputation.', confirm: 'Retry shift', run: retryShift })}>Retry this shift</button></div>
    </>
  );
}

function Finished() {
  const w = useWorld();
  const c = w.career!;
  const t = TRACKS.find((x) => x.id === c.track);
  const first = c.player.name.split(' ')[0];
  return (
    <>
      <h3>{t ? `${t.title}, permanent contract` : 'The internship ends here'}</h3>
      <blockquote>{t ? (c.rep >= 85 ? `${first}, people ask for you by name now. Your badge says ${t.title}, and nobody in this building doubts it.` : `${first}, you earned this. There is plenty left to learn, and you know how to find it out. Welcome to the team.`) : `${first}, thank you for five days of hard work. We cannot offer a role yet. Go through your notes, come back, and show us what changed.`}<footer>{nameOf(w, 'v.lindqvist')}</footer></blockquote>
      <p>Final reputation: <b>{c.rep}</b></p>
      {c.reviews.map((r, i) => <details key={r.shift}><summary>Shift {r.shift}, {SHIFTS[r.shift - 1]!.title}: {r.repBefore} to {r.repAfter}</summary><Lines i={i} /></details>)}
      <div className="row"><button type="button" className="btn primary" onClick={() => void exitToMenu()}>Back to menu</button><button type="button" className="btn" onClick={() => askConfirm({ title: 'Retry shift 5?', text: 'Everything goes back to the start of the last shift.', confirm: 'Retry shift', run: retryShift })}>Retry shift 5</button></div>
    </>
  );
}
