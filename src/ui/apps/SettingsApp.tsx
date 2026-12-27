import { useState } from 'react';
import { canRetry, fingerprint, replay } from '../../engine/session';
import { askConfirm, exitToMenu, resetRun, retryShift, updateSettings, useApp } from '../../store';
import { Badge } from '../kit';

export function SettingsApp() {
  const settings = useApp((s) => s.settings);
  const session = useApp((s) => s.session!);
  const error = useApp((s) => s.storageError);
  const [check, setCheck] = useState<{ ok: boolean; print: string; steps: number }>();
  const c = session.world.career;
  const run = () => { const a = fingerprint(session.world); setCheck({ ok: a === fingerprint(replay(session)), print: a, steps: session.actions.length }); };
  return (
    <div className="pane form">
      <section><h3>Display</h3>
        <fieldset><legend>Theme</legend><div className="row">{([['auto', 'Same as my system'], ['light', 'Light'], ['dark', 'Dark']] as const).map(([v, n]) => <label key={v} className="check"><input type="radio" name="theme" checked={settings.theme === v} onChange={() => updateSettings({ theme: v })} /> {n}</label>)}</div></fieldset>
        <fieldset><legend>Text size</legend><div className="row">{([100, 112, 125] as const).map((n) => <label key={n} className="check"><input type="radio" name="size" checked={settings.textSize === n} onChange={() => updateSettings({ textSize: n })} /> {n}%</label>)}</div></fieldset>
        <label className="check"><input type="checkbox" checked={settings.reduceMotion} onChange={(e) => updateSettings({ reduceMotion: e.target.checked })} /> Reduce motion</label></section>
      <section><h3>This run</h3>
        <p>{error ?? 'Saved after every action, in this browser only.'}</p>
        {session.config.mode !== 'incident' && <p className="muted">World number {session.config.seed}</p>}
        <div className="row">
          {c && c.phase !== 'ready' && c.reviews.length < 5 && canRetry(session) && <button type="button" className="btn" onClick={() => askConfirm({ title: `Restart shift ${c.shift}?`, text: 'Everything goes back to the start of this shift.', confirm: 'Restart shift', run: retryShift })}>Restart this shift</button>}
          <button type="button" className="btn danger" onClick={() => askConfirm({ title: 'Start this run again?', text: 'Everything since the beginning is lost. The same world is rebuilt from its number.', confirm: 'Start again', run: resetRun })}>Reset to the beginning</button>
          <button type="button" className="btn" onClick={() => void exitToMenu()}>Save and return to menu</button></div></section>
      <section><h3>Replay check</h3><p>Rebuilds the whole run from its starting point and your actions, then compares the result with what you see now.</p>
        <div className="row"><button type="button" className="btn" onClick={run}>Check replay</button>{check && <span role="status">{check.ok ? <Badge tone="good">Identical</Badge> : <Badge tone="bad">Different</Badge>} {check.steps} actions, fingerprint <span className="mono">{check.print}</span></span>}</div></section>
    </div>
  );
}
