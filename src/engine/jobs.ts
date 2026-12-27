import type { Job, World } from './types';
import { count, emit, firstName, journal, MIN, nameOf, notify, randInt, say, schedule } from './core';
import { attempt, unlock } from './auth';
import { reach } from './net';

/** Runs the queue in time order. advance(a) then advance(b) always equals advance(a + b). */
export function advance(w: World, seconds: number) {
  const target = w.now + Math.max(0, Math.round(seconds));
  for (;;) {
    let best = -1;
    for (let i = 0; i < w.queue.length; i++) {
      const q = w.queue[i]!;
      if (q.at > target) continue;
      const b = best < 0 ? undefined : w.queue[best]!;
      if (!b || q.at < b.at || (q.at === b.at && q.seq < b.seq)) best = i;
    }
    if (best < 0) break;
    const [item] = w.queue.splice(best, 1);
    w.now = Math.max(w.now, item!.at);
    run(w, item!.job);
  }
  w.now = target;
}

/** Jumps to a later day without simulating the nights between: periodic work resumes shortly after arrival. */
export function skipTo(w: World, t: number) {
  if (t <= w.now) return;
  for (const q of w.queue) if (q.at < t) q.at = t + ((q.at + q.seq * 37) % (25 * MIN));
  w.now = t;
  for (const u of Object.values(w.users)) u.badPwd = 0;
}

function run(w: World, job: Job) {
  switch (job.k) {
    case 'client': {
      const c = w.clients[job.id];
      if (!c) return;
      let failing = false;
      if (c.enabled) {
        const r = attempt(w, { userId: c.userId, via: c.via, deviceId: c.deviceId, version: c.version, ...(c.ip ? { ip: c.ip } : {}), ...(c.hostile ? { hostile: true } : {}) });
        // A phone or laptop with the correct password waits for its normal turn while the account is locked.
        // Browser sign-ins keep being retried, because the gateway decides which password is sent on.
        const waits = r === 'locked' && c.via !== 'sso' && c.version === w.users[c.userId]!.pwdVersion;
        failing = r === 'bad' || (r === 'locked' && !waits);
        const left = job.left ?? c.burst;
        if (r === 'bad' && left > 1) {
          schedule(w, w.now + 3, { k: 'client', id: c.id, left: left - 1 });
          return;
        }
      }
      const wait = failing && !c.hostile ? 2 * MIN : c.everySec;
      schedule(w, w.now + wait + randInt(w, 0, 20), { k: 'client', id: c.id });
      return;
    }
    case 'task':
      runTask(w, job.id);
      if (w.tasks[job.id]) schedule(w, w.now + w.tasks[job.id]!.everySec, job);
      return;
    case 'rogue': {
      const live = w.sessions.filter((s) => s.rogue && s.active);
      if (!live.length) return;
      for (const s of live) {
        const n = randInt(w, 3, 9);
        s.reads += n;
        emit(w, {
          log: 'mail', host: 'MAIL01', level: 'info', userId: s.userId, clue: 'mail-access',
          text: `${n} messages read in ${s.userId}'s mailbox through webmail`,
          fields: { User: s.userId, 'Client IP': s.ip, Folder: 'Supplier payments', Session: s.id },
        });
        if (w.case && !w.case.closed) {
          w.case.exposure++;
          if (w.case.exposure === 12 && !w.case.fraudSent) {
            w.case.fraudSent = true;
            journal(w, 'bad', "The intruder used Sarah's mailbox to ask a supplier contact for new bank details.");
            say(w, 'g.lindholm', 'g.lindholm', 'A supplier just called to query an email from Sarah about changed bank details. Sarah says she never wrote it. What is going on?');
            notify(w, 'Fraudulent email sent from Sarah\'s mailbox', 'The open session was used to contact a supplier.', 'bad', 'chat');
          }
        }
      }
      schedule(w, w.now + 7 * MIN, job);
      return;
    }
    case 'attackerMove': {
      const atk = w.attack;
      if (!atk || atk.gaveUp || !w.fw.blocked.includes(atk.ip)) return;
      const hostile = Object.values(w.clients).filter((c) => c.hostile);
      if (atk.moves === 0) {
        atk.moves = 1;
        atk.ip = '198.51.100.24';
        hostile.forEach((c) => (c.ip = atk.ip));
        journal(w, 'world', 'The attacker moved to a new address, 198.51.100.24, after the first one was blocked.');
      } else {
        atk.gaveUp = true;
        hostile.forEach((c) => (c.enabled = false));
        journal(w, 'world', 'With both addresses blocked, the attacker stopped trying.');
      }
      return;
    }
    case 'watch': {
      const c = w.case;
      if (!c?.watch || c.watch.status !== 'running' || w.now < c.watch.endsAt) return;
      const verdict = watchVerdict(w, c.watch.startedAt);
      c.watch.status = verdict ? 'failed' : 'passed';
      if (verdict) c.watch.reason = verdict;
      journal(w, verdict ? 'bad' : 'good', verdict ? `Verification watch failed: ${verdict}` : 'Verification watch passed: 15 minutes without a failed sign-in.');
      notify(w, verdict ? 'Verification failed' : 'Verification passed', verdict ?? 'No failed sign-ins for 15 minutes. The fix is holding.', verdict ? 'bad' : 'good', 'case');
      return;
    }
    case 'unlock': {
      const u = w.users[job.userId];
      if (u?.locked && u.lockedAt === job.lockedAt) unlock(w, u, 'Lockout timer');
      return;
    }
    case 'notice':
      notify(w, job.title, job.text, job.tone);
      return;
    case 'consequence':
      consequence(w, job.id);
      return;
  }
}

export function watchVerdict(w: World, since: number): string | undefined {
  const sarah = w.users['s.mitchell']!;
  const bad = w.events.filter((e) => e.t >= since && e.userId === sarah.id && [4771, 4776, 4740].includes(e.code ?? 0));
  if (!sarah.enabled) return "Sarah's account is disabled, so she cannot work.";
  if (sarah.locked) return "Sarah's account is locked.";
  if (bad.length) return `${count(bad.length, 'failed sign-in')} for s.mitchell, latest from ${bad[bad.length - 1]!.fields['Caller computer']}.`;
  return undefined;
}

export function runTask(w: World, id: string): boolean {
  const t = w.tasks[id];
  if (!t?.enabled) return false;
  let ok = false;
  for (let i = 0; i <= t.retries && !ok; i++) {
    const r = attempt(w, { userId: t.runAs, via: 'task', deviceId: t.hostId, version: t.version });
    ok = r === 'ok';
    if (r === 'unreachable' || r === 'unavailable') break;
  }
  t.lastRun = w.now;
  t.lastResult = ok ? 'success' : 'failed';
  emit(w, {
    log: 'task', host: t.hostId, code: ok ? 201 : 104, level: ok ? 'info' : 'error', userId: t.runAs,
    text: ok ? `Task "${t.name}" completed` : `Task "${t.name}" failed to log on as ${t.runAs}`,
    fields: { Task: t.name, 'Run as': t.runAs, Result: ok ? '0x0' : '0x8007052E (user name or password is incorrect)' },
    ...(ok ? {} : { clue: 'task-fail' }),
  });
  return ok;
}

function consequence(w: World, id: string) {
  if (id === 'ledger-stale') {
    const t = w.tasks['ledger-sync'];
    if (t && !t.enabled && w.case && !w.case.closed) {
      say(w, 'g.lindholm', 'g.lindholm', 'The ledger on the finance server stopped updating. We cannot close supplier payments until that sync runs again.');
      notify(w, 'Finance reports stale ledger', 'AP-Ledger-Sync has not run since it was disabled.', 'warn', 'chat');
      journal(w, 'bad', 'Disabling AP-Ledger-Sync stopped the lockouts but left Finance with a stale ledger.');
    }
  }
  if (id === 'more-lockouts') {
    const others = Object.values(w.users).filter((u) => u.locked && u.id !== 's.mitchell');
    if (others.length) say(w, 'j.reed', 'j.reed', `More lockout calls at the desk: ${others.map((u) => u.name).join(', ')}. Same story as Sarah, they changed their password recently.`);
  }
  if (id === 'phone-offline') {
    const phone = w.devices['PHN-SMITCHELL'];
    if (phone && !reach(w, phone.id, 'NPS01').ok && w.case && !w.case.closed) {
      say(w, 's.mitchell', 's.mitchell', 'My laptop is fine now, but my phone has dropped off the office Wi-Fi entirely. I need it for payment approvals.');
      journal(w, 'bad', `${firstName(w, 's.mitchell')}'s phone was cut off instead of fixed.`);
    }
  }
  if (id === 'policy-off' && w.policy.threshold === 0) {
    say(w, 'v.lindqvist', 'v.lindqvist', 'Our auditor just flagged that account lockout is switched off for the whole company. Who approved that?');
    notify(w, 'Lockout policy is off company-wide', `${nameOf(w, 'v.lindqvist')} wants an explanation.`, 'bad', 'chat');
  }
}
