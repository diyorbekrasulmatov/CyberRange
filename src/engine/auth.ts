import type { CredClient, User, Via, World } from './types';
import { emit, journal, MIN, notify, say, schedule } from './core';
import { connect, linkFault, reach } from './net';
import { correlate } from './siem';

export type AuthResult = 'ok' | 'bad' | 'locked' | 'disabled' | 'unreachable' | 'unavailable' | 'blocked';
export interface Attempt { userId: string; via: Via; deviceId: string; version: number; ip?: string; hostile?: boolean }

const VIA_NAME: Record<Via, string> = {
  desktop: 'Kerberos', wifi: 'RADIUS (802.1X)', sso: 'Single sign-on', task: 'Batch', vpn: 'RADIUS (VPN)',
};
export const activeDc = (w: World) =>
  ['DC01', 'DC02'].find((id) => w.devices[id]!.up && !w.devices[id]!.isolated && w.services[`dir-${id}`]!.running && !linkFault(w, w.devices[id]!));

/**
 * The single authentication path for the whole company. Laptops, phones, scheduled tasks,
 * SSO and VPN all end here, so each log tells the same story from its own angle.
 */
export function attempt(w: World, a: Attempt): AuthResult {
  const user = w.users[a.userId];
  const dev = w.devices[a.deviceId];
  if (!user || !dev) return 'unreachable';
  const front = a.via === 'wifi' || a.via === 'vpn' ? 'NPS01' : a.via === 'sso' ? 'SSO01' : (activeDc(w) ?? 'DC01');

  if (a.via === 'vpn') {
    const ip = a.ip ?? '-';
    const base = { 'Source IP': ip, User: a.userId, Client: a.hostile ? 'Unmanaged device' : 'Managed laptop' };
    if (!w.devices['FW01']!.up) return 'unreachable';
    if (w.fw.blocked.includes(ip)) {
      emit(w, { log: 'firewall', host: 'FW01', level: 'info', text: `Dropped traffic from blocked address ${ip}`, fields: { 'Source IP': ip, Action: 'drop' } });
      return 'blocked';
    }
    if (w.fw.managedOnly && a.hostile) {
      emit(w, { log: 'vpn', host: 'FW01', level: 'info', text: `VPN connection refused before sign-in: device is not managed`, fields: { ...base, Reason: 'Device policy' }, userId: a.userId });
      return 'blocked';
    }
    if (!connect(w, 'FW01', front).ok) {
      emit(w, { log: 'vpn', host: 'FW01', level: 'warning', text: `VPN sign-in not processed for ${a.userId}: no reply from ${front}`, fields: { ...base, Reason: `No reply from ${front}` }, userId: a.userId });
      return 'unreachable';
    }
  } else {
    const r = reach(w, a.deviceId, front);
    if (!r.ok) {
      emit(w, { log: 'system', host: a.deviceId, level: 'warning', text: `Cannot reach ${front}: ${r.symptom ?? r.reason}`, fields: { Target: front, Reason: r.symptom ?? r.reason }, userId: a.userId });
      return 'unreachable';
    }
  }

  const svcId = front === 'NPS01' ? 'radius' : front === 'SSO01' ? 'sso' : undefined;
  const svc = svcId ? w.services[svcId]! : undefined;
  if (svc && !svc.running) {
    emit(w, { log: 'system', host: front, code: 7036, level: 'error', text: `${svc.name} is stopped. Sign-in from ${a.deviceId} was not processed`, fields: { Service: svc.name, Client: a.deviceId }, userId: a.userId });
    return 'unavailable';
  }

  let version = a.version;
  if (svc?.kind === 'sso') {
    const ttl = Number(svc.active['cacheTtlMin'] ?? 15) * MIN;
    const hit = svc.cache[a.userId];
    if (hit && w.now - hit.at < ttl && hit.version !== a.version) {
      const ageH = Math.round((w.now - hit.at) / 3600);
      version = hit.version;
      emit(w, {
        log: 'sso', host: 'SSO01', code: 3110, level: 'warning', clue: 'sso-cache', userId: a.userId,
        text: `Used cached credential for ${a.userId} instead of the one just supplied`,
        fields: { User: a.userId, 'Cache age': `${ageH} hours`, 'Cache lifetime': `${ttl / MIN} minutes`, Client: a.deviceId },
      });
    }
  }

  const dc = activeDc(w);
  if (!dc) {
    emit(w, { log: 'system', host: front, code: 5719, level: 'error', text: 'No domain controller is available to process the sign-in', fields: { User: a.userId }, userId: a.userId });
    return 'unavailable';
  }

  const caller = a.via === 'wifi' || a.via === 'vpn' ? 'NPS01' : a.via === 'sso' ? 'SSO01' : a.deviceId;
  if (user.lastBadPwd !== undefined && w.now - user.lastBadPwd > w.policy.windowMin * MIN) user.badPwd = 0;

  let result: AuthResult = 'ok';
  let reason = '';
  if (!user.enabled) [result, reason] = ['disabled', 'Account disabled (0xC0000072)'];
  else if (user.locked) [result, reason] = ['locked', 'Account locked out (0xC0000234)'];
  else if (version !== user.pwdVersion) [result, reason] = ['bad', 'Wrong password (0xC000006A)'];

  const fields: Record<string, string> = { Account: a.userId, 'Caller computer': caller, Protocol: VIA_NAME[a.via] };
  if (result === 'ok') {
    user.badPwd = 0;
    user.lastLogon = w.now;
    if (svc?.kind === 'sso') svc.cache[a.userId] = { version, at: w.now };
    emit(w, { log: 'security', host: dc, code: 4624, text: `${a.userId} signed in from ${caller}`, fields, userId: a.userId });
  } else {
    emit(w, {
      log: 'security', host: dc, code: caller === 'NPS01' ? 4776 : 4771, level: 'warning', userId: a.userId,
      text: `Sign-in failed for ${a.userId} from ${caller}`, fields: { ...fields, Reason: reason },
    });
  }
  edgeLogs(w, a, dev.mac, result, reason);
  if (result !== 'ok' && a.userId === 's.mitchell') failWatch(w, `Failed sign-in for s.mitchell from ${caller}. ${reason.split(' (')[0]}.`);

  if (result === 'bad') {
    user.badPwd++;
    user.lastBadPwd = w.now;
    if (w.policy.threshold > 0 && user.badPwd >= w.policy.threshold) lock(w, user, caller, dc);
  }
  return result;
}

/** The front-end's own record of the attempt. These logs are the only ones that show the true origin. */
function edgeLogs(w: World, a: Attempt, mac: string, result: AuthResult, reason: string) {
  const ok = result === 'ok';
  const user = a.userId;
  if (a.via === 'wifi') {
    const ap = w.devices[a.deviceId]!.apId ?? '-';
    emit(w, {
      log: 'radius', host: 'NPS01', code: ok ? 6272 : 6273, level: ok ? 'info' : 'warning', userId: user,
      text: ok ? `Granted wireless access to ${user}` : `Denied wireless access to ${user}`,
      fields: { User: user, 'Calling station': mac, 'NAS identifier': 'WLC01', 'Port type': 'Wireless 802.11', ...(ok ? {} : { Reason: reason }) },
      ...(ok ? {} : { clue: 'radius-wifi' }),
    });
    emit(w, {
      log: 'wlan', host: 'WLC01', level: ok ? 'info' : 'warning', userId: user,
      text: ok ? `Client ${mac} joined NB-Staff on ${ap}` : `Client ${mac} failed 802.1X on ${ap}`,
      fields: { Client: mac, 'Access point': ap, SSID: 'NB-Staff', Result: ok ? 'Associated' : 'Authentication failed' },
      ...(ok ? {} : { clue: 'wlan-client' }),
    });
  }
  if (a.via === 'vpn') {
    const ip = a.ip ?? '-';
    emit(w, {
      log: 'radius', host: 'NPS01', code: ok ? 6272 : 6273, level: ok ? 'info' : 'warning', userId: user,
      text: `${ok ? 'Granted' : 'Denied'} VPN access to ${user}`,
      fields: { User: user, 'Calling station': ip, 'NAS identifier': 'FW01', 'Port type': 'Virtual (VPN)', ...(ok ? {} : { Reason: reason }) },
      ...(!ok && a.hostile ? { clue: 'radius-vpn' } : {}),
    });
    const vpnEvent = emit(w, {
      log: 'vpn', host: 'FW01', level: ok ? 'info' : 'warning', userId: user,
      text: `VPN sign-in ${ok ? 'succeeded' : 'failed'} for ${user} from ${ip}`,
      fields: { 'Source IP': ip, User: user, Client: a.hostile ? 'Unmanaged device' : 'Managed laptop', ...(ok ? {} : { Reason: reason }) },
      ...(!ok && a.hostile ? { clue: 'vpn-fail' } : {}),
    });
    correlate(w, vpnEvent);
  }
  if (a.via === 'sso' && !ok) {
    emit(w, {
      log: 'sso', host: 'SSO01', code: 3104, level: 'warning', userId: user, text: `Directory rejected sign-in for ${user}`,
      fields: { User: user, Client: a.deviceId, Reason: reason },
    });
  }
  if (a.via === 'task' && !ok) {
    emit(w, {
      log: 'security', host: a.deviceId, code: 4625, level: 'warning', userId: user, clue: 'batch-logon',
      text: `Batch logon failed for ${user}`, fields: { Account: user, 'Logon type': '4 (Batch)', Process: 'svchost.exe (Schedule)', Reason: reason },
    });
  }
}

export function lock(w: World, user: User, caller: string, dc: string) {
  user.locked = true;
  user.lockedAt = w.now;
  const ev = emit(w, {
    log: 'security', host: dc, code: 4740, level: 'error', userId: user.id, clue: 'lockout',
    text: `Account ${user.id} was locked out`, fields: { Account: user.id, 'Caller computer': caller, Threshold: `${w.policy.threshold} bad passwords` },
  });
  correlate(w, ev);
  if (w.policy.durationMin > 0) schedule(w, w.now + w.policy.durationMin * MIN, { k: 'unlock', userId: user.id, lockedAt: w.now });
  journal(w, 'world', `${user.name}'s account locked. Caller computer: ${caller}.`);
  if (w.case && user.id === 's.mitchell' && w.case.engaged.length) {
    // An earlier "I'm in" or a passed watch no longer describes the account.
    delete w.case.confirmedSignIn;
    if (w.case.watch?.status === 'passed') w.case.watch = { ...w.case.watch, status: 'failed', reason: `Sarah was locked out again after the watch had passed. Caller computer: ${caller}.` };
    w.case.relocks++;
    const n = w.case.relocks;
    say(w, 's.mitchell', 's.mitchell', n === 1
      ? "It let me in for a few minutes and now I'm locked out again. Nothing I did, I was just reading an invoice."
      : 'Locked out again, I am afraid. Grace is asking when I can release the supplier run.');
    notify(w, 'Sarah is locked out again', 'Something is still sending a wrong password for her account.', 'bad', 'chat');
  } else if (w.case?.engaged.length && user.kind === 'employee') {
    say(w, 'j.reed', 'j.reed', `Heads up: ${user.name} just rang the desk. Locked out as well.`);
  }
}

export function unlock(w: World, user: User, by: string) {
  user.locked = false;
  delete user.lockedAt;
  user.badPwd = 0;
  emit(w, { log: 'security', host: activeDc(w) ?? 'DC01', code: 4767, userId: user.id, text: `Account ${user.id} was unlocked`, fields: { Account: user.id, 'Unlocked by': by } });
  retrySoon(w, user);
}
/** Devices that already hold the right password try again within seconds. Stale ones keep their own rhythm. */
function retrySoon(w: World, user: User) {
  for (const c of clientsOf(w, user.id)) {
    const q = w.queue.find((x) => x.job.k === 'client' && x.job.id === c.id);
    if (q && !c.hostile && c.enabled && (c.via === 'wifi' || c.via === 'desktop') && c.version === user.pwdVersion) q.at = Math.min(q.at, w.now + (c.via === 'wifi' ? 15 : 25));
  }
}

/** A watch ends at its first failed sign-in, so the case file never shows "running" beside a locked account. */
export function failWatch(w: World, reason: string) {
  const watch = w.case?.watch;
  if (watch?.status !== 'running') return;
  watch.status = 'failed';
  watch.reason = reason;
  watch.endsAt = w.now;
  journal(w, 'bad', `Verification watch failed: ${reason}`);
  notify(w, 'Verification failed', reason, 'bad', 'case');
}

/**
 * The owner types the current password into their phone. Saving it stops the wrong attempts at once.
 * Whether the phone gets online is decided by a real sign-in, which a locked account refuses.
 */
export function updatePhone(w: World, userId: string): { had: boolean; result: AuthResult } {
  const c = clientsOf(w, userId).find((x) => x.via === 'wifi')!;
  const had = c.version === w.users[userId]!.pwdVersion;
  c.version = w.users[userId]!.pwdVersion;
  const result = attempt(w, { userId, via: 'wifi', deviceId: c.deviceId, version: c.version });
  const q = w.queue.find((x) => x.job.k === 'client' && x.job.id === c.id);
  if (q) { q.at = w.now + c.everySec; q.job = { k: 'client', id: c.id }; }
  return { had, result };
}

/** The person learns the new password at once. A phone only learns it if somebody mentions the phone. */
export function changePassword(w: World, user: User, by: string, updatePhones: boolean) {
  user.pwdVersion++;
  user.pwdSetAt = w.now;
  user.badPwd = 0;
  user.locked = false;
  delete user.lockedAt;
  const self = by === user.id;
  emit(w, {
    log: 'security', host: activeDc(w) ?? 'DC01', code: self ? 4723 : 4724, userId: user.id,
    text: self ? `${user.id} changed their own password` : `Password reset for ${user.id}`, fields: { Account: user.id, 'Changed by': by },
  });
  const sso = w.services['sso']!;
  if (sso.active['clearOnPasswordChange'] === true) delete sso.cache[user.id];
  for (const c of clientsOf(w, user.id)) {
    if (c.hostile) continue;
    if (c.via === 'desktop' || c.via === 'sso' || (c.via === 'wifi' && updatePhones)) c.version = user.pwdVersion;
  }
  retrySoon(w, user);
}
export const clientsOf = (w: World, userId: string): CredClient[] => Object.values(w.clients).filter((c) => c.userId === userId);
