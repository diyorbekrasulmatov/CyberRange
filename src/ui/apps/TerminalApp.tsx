import { useEffect, useRef, useState } from 'react';
import { available } from '../../engine/commands';
import { ROLE_NAMES } from '../../engine/company';
import { act, useWorld } from '../../store';

export function TerminalApp() {
  const w = useWorld();
  const [line, setLine] = useState('');
  const [at, setAt] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const history = w.terminal.filter((l) => l.kind === 'in').map((l) => l.text).reverse();
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [w.terminal.length]);
  const off = !!w.case?.closed || (!!w.career && w.career.phase !== 'working');
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const i = Math.max(-1, Math.min(history.length - 1, at + (e.key === 'ArrowUp' ? 1 : -1)));
      setAt(i);
      setLine(i < 0 ? '' : history[i]!);
    }
    if (e.key === 'Tab' && line && !e.shiftKey) {
      const m = available(w).filter((c) => c.name.startsWith(line.toLowerCase()));
      if (m.length === 1 && m[0]!.name !== line.toLowerCase()) { e.preventDefault(); setLine(`${m[0]!.name} `); }
    }
  };
  return (
    <div className="term">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div ref={box} className="term-out" role="log" aria-label="Terminal output" tabIndex={0}>
        <pre className="dim">Northbridge admin console, {ROLE_NAMES[w.role]}. Simulated systems only. Type help to begin.</pre>
        {w.terminal.map((l, i) => <pre key={i} className={l.kind}>{l.kind === 'in' ? `> ${l.text}` : l.text}</pre>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (line.trim()) act({ type: 'cmd', line }); setLine(''); setAt(-1); }}>
        <label htmlFor="cmd" className="mono">&gt;<span className="sr">Command</span></label>
        <input id="cmd" className="mono" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={300} value={line} disabled={off} placeholder={off ? 'The console is closed right now' : ''} onChange={(e) => setLine(e.target.value)} onKeyDown={keys} />
      </form>
    </div>
  );
}
