import { useState, type ReactNode } from 'react';
import { Boxes, BriefcaseBusiness, FolderSearch, type LucideIcon } from 'lucide-react';
import type { Mode } from '../engine/types';
import { clock, day } from '../engine/core';
import { SHIFTS } from '../engine/career';
import { askConfirm, eraseSave, freshSeed, resume, startGame, useApp } from '../store';
import type { SaveFile } from '../storage/db';
import { Avatar } from './Avatar';
import { Field } from './kit';
import { guide } from './guide';
import { Mark, ThemeButton } from './Theme';
import { Wallpaper } from './Wallpaper';

const ago = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** One mode. The three cards share one layout, so progress and buttons sit at the same height in each. */
function ModeCard({ mode, title, icon: Icon, text, save, status, note, empty, children, actions }: {
  mode: Mode; title: string; icon: LucideIcon; text: string; save: SaveFile | undefined; status?: ReactNode; note?: string; empty: string; children: ReactNode; actions: ReactNode;
}) {
  return (
    <section aria-labelledby={`m-${mode}`} className="mode">
      <header><Icon size={26} strokeWidth={1.6} aria-hidden /><h2 id={`m-${mode}`}>{title}</h2></header>
      <p className="what">{text}</p>
      <div className={`saved ${save ? '' : 'none'}`}>
        {save ? <><strong>{status}</strong><span>{guide(save.session.world).step}</span><small>Saved {ago(save.savedAt)}</small></> : <span>{empty}</span>}
        {note && <small>{note}</small>}
      </div>
      <div className="extra">{children}</div>
      <div className="acts">{actions}
        {save && <button type="button" className="btn quiet" onClick={() => askConfirm({ title: 'Delete this save?', text: 'The saved game for this mode is removed from this browser. This cannot be undone.', confirm: 'Delete save', run: () => void eraseSave(mode) })}>Delete save</button>}
      </div>
    </section>
  );
}

export function Home() {
  const saves = useApp((s) => s.saves);
  const records = useApp((s) => s.records);
  const error = useApp((s) => s.storageError);
  const [seed, setSeed] = useState('');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(0);
  const solved = new Set(records.map((r) => r.cause)).size;
  const best = records.reduce((n, r) => Math.max(n, r.score), 0);
  const guard = (mode: Mode, run: () => void) => (saves[mode]
    ? askConfirm({ title: 'Replace your saved game?', text: 'Starting again overwrites the current save for this mode. Your other modes are not affected.', confirm: 'Start again', run })
    : run());
  const badSeed = seed !== '' && !/^\d{1,4}$/.test(seed);
  const at = (m: Mode) => { const w = saves[m]?.session.world; return w ? `${day(w.now)}, ${clock(w.now)}` : ''; };
  const career = saves.career?.session.world.career;
  const newCareer = (
    <form id="new-career" onSubmit={(e) => { e.preventDefault(); guard('career', () => startGame({ mode: 'career', seed: 1 + Math.floor(Math.random() * 9998), playerName: name, avatar })); }}>
      <Field label="Your name" hint="Leave empty to play as Alex Morgan.">{(id) => <input id={id} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field>
      <fieldset className="avatars"><legend>Badge photo</legend>{[0, 1, 2, 3].map((n) => <label key={n}><input type="radio" name="avatar" checked={avatar === n} onChange={() => setAvatar(n)} /><Avatar n={n} size={36} /><span className="sr">Photo {n + 1}</span></label>)}</fieldset>
    </form>
  );
  return (
    <div className="home">
      <Wallpaper />
      <div className="home-bar"><Mark size={30} /><strong>Northbridge Technologies</strong><span>IT operations</span><ThemeButton /></div>
      <main>
        <header>
          <h1>CyberRange</h1>
          <p className="lead">A company of 48 people, one of them locked out, and four desks that each see part of the reason. Sit down at any of them.</p>
        </header>
        {error && <p className="order" role="alert">{error}</p>}
        <div className="modes">
          <ModeCard mode="incident" title="Incident" icon={FolderSearch} save={saves.incident} empty="No open case."
            text="Sarah changed her password this morning and has been locked out twice since. The cause differs from case to case. Finding it is your job."
            status={saves.incident && <>Case {saves.incident.session.config.seed}, {at('incident')}</>} {...(records.length ? { note: `${solved} of 4 causes solved. Best score ${best}.` } : {})}
            actions={<>
              {saves.incident && <button type="button" className="btn primary" onClick={() => resume('incident')}>Continue case</button>}
              <button type="button" className={`btn ${saves.incident ? '' : 'primary'}`} disabled={badSeed} onClick={() => guard('incident', () => startGame({ mode: 'incident', seed: seed ? Number(seed) : freshSeed() }))}>New case</button>
            </>}>
            <details><summary>Play a specific case number</summary>
              <Field label="Case number" hint={badSeed ? 'Use up to four digits.' : 'The same number always gives the same case. Leave it empty for a random one.'}>{(id) => <input id={id} inputMode="numeric" maxLength={4} value={seed} aria-invalid={badSeed} onChange={(e) => setSeed(e.target.value.trim())} />}</Field>
            </details>
          </ModeCard>
          <ModeCard mode="career" title="Career" icon={BriefcaseBusiness} save={saves.career} empty="No career yet."
            text="Five shifts, from intern to a job of your own. What you leave undone on Tuesday finds you on Thursday."
            status={career && <><Avatar n={career.player.avatar} size={40} /><span>{career.player.name}, {career.title}. {career.phase === 'finished' ? 'Career complete' : `Shift ${career.shift} of 5, ${SHIFTS[career.shift - 1]!.title}`}</span></>}
            actions={<>
              {career && <button type="button" className="btn primary" onClick={() => resume('career')}>Continue career</button>}
              <button type="submit" form="new-career" className={`btn ${career ? '' : 'primary'}`}>New career</button>
            </>}>
            {career ? <details><summary>Name and photo for a new career</summary>{newCareer}</details> : newCareer}
          </ModeCard>
          <ModeCard mode="sandbox" title="Sandbox" icon={Boxes} save={saves.sandbox} empty="No sandbox yet."
            text="Every console, every account, twelve faults to inject. Take a snapshot, break something, watch who calls."
            status={saves.sandbox && <>World {saves.sandbox.session.config.seed}, {at('sandbox')}</>}
            actions={<>
              {saves.sandbox && <button type="button" className="btn primary" onClick={() => resume('sandbox')}>Continue sandbox</button>}
              <button type="button" className={`btn ${saves.sandbox ? '' : 'primary'}`} onClick={() => guard('sandbox', () => startGame({ mode: 'sandbox', seed: 1 + Math.floor(Math.random() * 9998) }))}>New sandbox</button>
            </>}>
            <p className="hint">Snapshots stay in this browser and bring back every account, device and log.</p>
          </ModeCard>
        </div>
        <footer>Everyone and everything here is fictional. The simulation runs in this browser tab, stores saves locally and never contacts a real system.</footer>
      </main>
    </div>
  );
}
