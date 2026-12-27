import type { World } from './types';
import { userDevice } from './company';
import { firstName, nameOf } from './core';
import { attempt, clientsOf, updatePhone } from './auth';
import { SARAH } from './faults';
import { careerChat, careerContacts } from './career';

export interface ChatOption { id: string; label: string; group: 'Ask' | 'Instruct'; run: (w: World) => { text: string; clue?: string } }
export interface Contact { id: string; role: string }

/** What a person would say if you asked how things are, read straight from the simulated state. */
export function personStatus(w: World, userId: string): string {
  const ws = userDevice(w.devices, userId, 'workstation');
  const c = clientsOf(w, userId).find((x) => x.via === 'desktop');
  if (!ws || !c) return 'I do not have a laptop here yet.';
  const r = attempt(w, { userId, via: 'desktop', deviceId: ws.id, version: c.version });
  const sso = clientsOf(w, userId).find((x) => x.via === 'sso');
  const s = r === 'ok' && sso ? attempt(w, { userId, via: 'sso', deviceId: ws.id, version: sso.version }) : r;
  if (r === 'locked') return 'No luck. It says my account is locked.';
  if (r === 'disabled') return 'It says my account has been disabled. Is that right?';
  if (r === 'bad') return 'It says my password is wrong, and I am sure it is not.';
  if (r === 'unreachable') return "Nothing loads. It looks like I'm not on the network at all.";
  if (r === 'unavailable') return 'It just hangs at the sign-in screen.';
  if (s !== 'ok') return 'My laptop lets me in, but webmail and the portal turn me away.';
  const ph = clientsOf(w, userId).find((x) => x.via === 'wifi');
  if (ph) {
    const p = attempt(w, { userId, via: 'wifi', deviceId: ph.deviceId, version: ph.version });
    if (p !== 'ok') return "Laptop and webmail work. My phone won't join the office Wi-Fi, though.";
  }
  return "I'm in. Laptop, webmail, everything looks normal.";
}

function sarahOptions(w: World): ChatOption[] {
  const cause = w.config.cause!;
  const q = (id: string, label: string, text: string, clue?: string): ChatOption => ({ id, label, group: 'Ask', run: () => ({ text, ...(clue ? { clue } : {}) }) });
  return [
    q('when', 'When did this start?', 'About ten minutes after I changed my password, so roughly 08:40. Before that I had no trouble for months.'),
    q('changed', 'Where did you change your password?', cause === 'wifi'
      ? "On my laptop, at the sign-in screen, when it told me it was about to expire. Only there. Is there somewhere else I should have done it?"
      : 'On my laptop when it told me it was about to expire. Then I typed the new one into my phone for the Wi-Fi, and that connected fine.', cause === 'wifi' ? 'chat-phone' : undefined),
    q('prompts', 'Where do you see password prompts?', cause === 'sso'
      ? 'Funny you ask. The laptop itself is fine for a moment. Webmail and the staff portal are what keep asking, even though I type the new password carefully. Daniel in Sales said the same at the coffee machine.'
      : cause === 'wifi' ? 'On the laptop it just says the account is locked. My phone has a little "check password" note under Wi-Fi, but it always does something odd.'
        : 'Nowhere, really. The laptop just says the account is locked.', cause === 'sso' ? 'chat-webmail' : cause === 'wifi' ? 'chat-phone' : undefined),
    q('other', 'Does anything else sign in with your account?', cause === 'task'
      ? 'Not that I use. Though last autumn Kyle from IT set up some ledger export for us, and he asked me to type my password into a window on his screen. He left on Friday, I think.'
      : 'I don\'t think so. Laptop, webmail, phone. That is all I have.', cause === 'task' ? 'chat-export' : undefined),
    q('odd', 'Have you noticed anything unusual lately?', cause === 'intrusion'
      ? "Well, on Friday night my phone asked me to approve a sign-in. I was making dinner and tapped yes, I assumed it was the VPN catching up. And a supplier says they never got a reply from me, which is strange because I never saw their email."
      : 'No odd emails, no strange prompts. Just this lockout business.', cause === 'intrusion' ? 'chat-approve' : undefined),
    { id: 'status', label: 'Can you try signing in now?', group: 'Instruct', run: (x) => {
      const text = personStatus(x, SARAH);
      if (text.startsWith("I'm in") && x.case) x.case.confirmedSignIn = x.now;
      return { text };
    } },
    { id: 'phone', label: 'Please update the saved Wi-Fi password on your phone', group: 'Instruct', run: (x) => {
      const { had, result } = updatePhone(x, SARAH);
      const first = had ? 'I checked, and it already has the new password.' : 'Oh! It still had the old one saved. I have typed in the new password.';
      const then = result === 'ok' ? (had ? 'It says connected.' : 'It connected straight away.')
        : result === 'locked' ? 'It has stopped asking, but it will not connect yet. My account still says locked.'
          : result === 'disabled' ? 'It will not connect. It says my account is disabled.'
            : 'It will not connect, though. The office Wi-Fi does not let the phone on at all right now.';
      return { text: `${first} ${then}`, ...(!had && cause === 'wifi' ? { clue: 'chat-phone' } : {}) };
    } },
    { id: 'restart', label: 'Please restart your laptop', group: 'Instruct', run: () => ({ text: 'Done, that took a few minutes. It looks exactly the same as before.' }) },
  ];
}

const statusOption: ChatOption = { id: 'status', label: 'Is everything working for you?', group: 'Ask', run: () => ({ text: '' }) };

export function contacts(w: World): Contact[] {
  const c = (id: string): Contact => ({ id, role: w.users[id]?.title ?? '' });
  if (w.config.mode === 'incident') return [SARAH, 'g.lindholm', 'j.reed', 'd.osei', 'v.lindqvist'].map(c);
  if (w.config.mode === 'career') return careerContacts(w).map(c);
  return [SARAH, 'd.osei', 'h.boyd', 'm.tanaka', 'e.vasquez', 'n.feld', 'g.pugh', 'b.carver'].map(c);
}

export function chatOptions(w: World, npc: string): ChatOption[] {
  const status: ChatOption = { ...statusOption, run: (x) => ({ text: personStatus(x, npc) }) };
  if (w.config.mode === 'career') return [...careerChat(w, npc), status];
  if (w.config.mode === 'sandbox') return [status];
  if (npc === SARAH) return sarahOptions(w);
  const ask = (id: string, label: string, text: string): ChatOption => ({ id, label, group: 'Ask', run: () => ({ text }) });
  if (npc === 'g.lindholm') {
    return [
      ask('impact', 'How urgent is this for Accounting?', 'The supplier run closes at noon. Without Sarah nobody can release it, so I would call it urgent but not a crisis yet.'),
      ask('confirm', 'Can you confirm Sarah is at work?', 'Yes, she is sitting right across from me, looking at a locked screen.'),
      ask('ledger', 'What does the ledger sync do for you?', 'It copies approved invoices into the ledger all day. If it stops, our numbers go stale and we cannot pay anyone. IT made an account for it called svc-ledger, if that helps.'),
    ];
  }
  if (npc === 'j.reed') {
    return [
      ask('before', 'What did you do before I took over?', 'Checked it was her, unlocked the account, and she got in. A few minutes later she was locked again. I did not look at any logs.'),
      ask('others', 'Has anyone else called about lockouts?', w.config.cause === 'sso'
        ? 'Daniel Osei mentioned it too, now that you say it. He changed his password this morning as well.' : 'No, just Sarah.'),
    ];
  }
  if (npc === 'd.osei') return [status];
  return [
    ask('changes', 'Were there any recent changes I should know about?', w.config.cause === 'sso'
      ? 'Kyle pushed a couple of changes on Friday before he left. The change numbers will be in the audit log.' : 'Nothing major. Kyle Brandt left on Friday, so some of his work is changing hands.'),
    ask('expect', 'What do you expect from this case?', 'Find the cause, prove the fix holds, and write it up so the next person can follow it. I would rather wait twenty minutes than see it reopened.'),
  ];
}

export const greeting = (w: World, npc: string) => `${firstName(w, npc)}, ${w.users[npc]?.title ?? ''}`;
export const contactName = nameOf;
