import { useEffect, useRef, useState } from 'react';
import { clock, nameOf } from '../../engine/core';
import { chatOptions, contacts } from '../../engine/chat';
import { act, useWorld } from '../../store';
import { PinButton, useFocusArg } from '../kit';

export function ChatApp() {
  const w = useWorld();
  const wanted = useFocusArg('chat');
  const [picked, setPicked] = useState<{ id: string; from?: string }>();
  const base = contacts(w);
  const extra = Object.keys(w.threads).filter((id) => !base.some((c) => c.id === id)).map((id) => ({ id, role: w.users[id]?.title ?? '' }));
  const all = [...base, ...extra].sort((a, b) => (w.threads[b.id]?.unread ?? 0) - (w.threads[a.id]?.unread ?? 0));
  // A fresh deep link wins over an older manual choice.
  const choice = picked && picked.from === wanted ? picked.id : (wanted ?? picked?.id);
  const cur = all.find((c) => c.id === choice)?.id ?? base[0]!.id;
  const thread = w.threads[cur];
  const unread = thread?.unread ?? 0;
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [cur, thread?.msgs.length]);
  useEffect(() => { if (unread) act({ type: 'readThread', npc: cur }); }, [cur, unread]);
  const options = chatOptions(w, cur);
  const off = !!w.case?.closed;
  return (
    <div className="split chat">
      <ul className="list" aria-label="People">{all.map((c) => (
        <li key={c.id}><button type="button" aria-current={c.id === cur} onClick={() => setPicked({ id: c.id, ...(wanted ? { from: wanted } : {}) })}>
          <span className="row between"><strong>{nameOf(w, c.id)}</strong>{(w.threads[c.id]?.unread ?? 0) > 0 && <span className="dot inline">{w.threads[c.id]!.unread}</span>}</span><small>{c.role}</small></button></li>
      ))}</ul>
      <div className="talk">
        {/* Scrollable logs need to be reachable by keyboard. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <div className="log" ref={log} role="log" aria-label={`Conversation with ${nameOf(w, cur)}`} tabIndex={0}>
          {(thread?.msgs ?? []).map((m) => (
            <div key={m.id} className={`msg ${m.from === 'me' ? 'me' : ''}`}>
              <small>{m.from === 'me' ? 'You' : nameOf(w, m.from)}, {clock(m.t)}</small><p>{m.text}</p>
              {m.from !== 'me' && <PinButton to={{ kind: 'chat', id: m.id }} name={`message from ${nameOf(w, m.from)}`} />}
            </div>
          ))}
          {!thread?.msgs.length && <p className="empty">No messages with {nameOf(w, cur)} yet.</p>}
        </div>
        {!off && <div className="ask">{(['Ask', 'Instruct'] as const).map((g) => {
          const list = options.filter((o) => o.group === g);
          return list.length > 0 && <div key={g} role="group" aria-label={g === 'Ask' ? 'Ask a question' : 'Ask them to do something'}><h4>{g === 'Ask' ? 'Ask' : 'Ask them to'}</h4><div className="row">{list.map((o) => <button key={o.id} type="button" className="btn say" onClick={() => act({ type: 'chat', npc: cur, option: o.id })}>{o.label}</button>)}</div></div>;
        })}</div>}
      </div>
    </div>
  );
}
