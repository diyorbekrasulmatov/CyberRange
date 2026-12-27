import { StrictMode, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/instrument-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import './ui/styles.css';
import { boot, closeConfirm, useApp } from './store';
import { Desktop, Toasts } from './ui/Desktop';
import { Home } from './ui/Home';
import { useApplyTheme } from './ui/Theme';

function Confirm() {
  const box = useApp((s) => s.confirm);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (box && !ref.current?.open) ref.current?.showModal(); }, [box]);
  if (!box) return null;
  return (
    <dialog ref={ref} className="modal" aria-labelledby="confirm-title" onClose={closeConfirm}>
      <h2 id="confirm-title">{box.title}</h2>
      <p>{box.text}</p>
      <div className="row end">
        <button type="button" className="btn" onClick={closeConfirm}>Cancel</button>
        <button type="button" className="btn primary" onClick={() => { closeConfirm(); box.run(); }}>{box.confirm}</button>
      </div>
    </dialog>
  );
}

function Root() {
  const ready = useApp((s) => s.ready);
  const playing = useApp((s) => !!s.session);
  const settings = useApp((s) => s.settings);
  const error = useApp((s) => s.storageError);
  useApplyTheme();
  useEffect(() => { void boot(); }, []);
  useEffect(() => {
    document.documentElement.style.fontSize = `${settings.textSize}%`;
    document.documentElement.dataset['motion'] = settings.reduceMotion ? 'reduce' : 'auto';
  }, [settings]);
  if (!ready) return <p className="booting">Loading your saves…</p>;
  return <>{playing ? <Desktop /> : <Home />}{playing && error && <p className="save-error" role="alert">{error}</p>}<Toasts /><Confirm /></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
