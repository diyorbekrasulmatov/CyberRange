import type { CauseId, Ref, RoleId, World } from './types';
import { TTL_BAD, SARAH } from './faults';
import { clientsOf } from './auth';

export interface ClueDef { id: string; title: string; match: string[]; role: RoleId; where: string; why: string }
export interface FixState { state: 'active' | 'partial' | 'fixed'; notes: string[] }
export interface HintStep { id: string; done: (w: World) => boolean; levels: [string, string, string] }
export interface CauseDef {
  id: CauseId; label: string; headline: string; truth: string; scope: string; exposure: string;
  clues: ClueDef[]; fix: (w: World) => FixState; steps: HintStep[]; lesson: string;
}

export const ROOT_CAUSES: { id: string; label: string }[] = [
  { id: 'wifi', label: 'A personal device still using the old password' },
  { id: 'task', label: 'A scheduled task running with an old password' },
  { id: 'sso', label: 'A misconfigured authentication service' },
  { id: 'intrusion', label: 'Someone else using or guessing the account' },
  { id: 'typo', label: 'The user mistyping her new password' },
  { id: 'policy', label: 'A lockout policy that is too strict' },
];
export const SCOPES = [
  { id: 'single', label: 'One account, no wider effect' },
  { id: 'several', label: 'Several accounts affected' },
  { id: 'compromise', label: 'Confirmed account compromise' },
];
export const EXPOSURES = [
  { id: 'none', label: 'No sign of data exposure' },
  { id: 'possible', label: 'Exposure possible, not confirmed' },
  { id: 'confirmed', label: 'Mailbox data was read by an outsider' },
];

const has = (w: World, ...clues: string[]) => w.evidence.some((e) => e.clue && clues.includes(e.clue));
const engaged = (w: World, r: RoleId) => w.case?.engaged.includes(r) ?? false;
const ticket = (w: World) => w.tickets.find((t) => t.def === 'lockout');

const lockout = (why: string): ClueDef => ({
  id: 'lockout', title: 'The lockout event names a caller computer', match: ['lockout'], role: 'sysadmin',
  where: 'Event Viewer, DC01, event 4740', why,
});

const opening: HintStep[] = [
  {
    id: 'verify', done: (w) => ticket(w)?.verified === 'strong',
    levels: ['Before touching any account, be sure who you are helping.', 'Open the ticket and look at the identity checks. Two of the four are strong.', 'In Tickets, open the case and choose "Call back on the directory number".'],
  },
  {
    id: 'ask', done: (w) => w.evidence.some((e) => e.ref.kind === 'chat'),
    levels: ['Sarah knows more than she put in the ticket.', 'Ask her what changed, and where she sees password prompts. Statements can be pinned as evidence.', 'In Chat, ask Sarah every question under "Ask", then pin the answer that stands out.'],
  },
  {
    id: 'to-sys', done: (w) => engaged(w, 'sysadmin'),
    levels: ['The lockout is recorded on a server that Help Desk cannot read.', 'Hand the case to Systems Admin with what you know so far.', 'Open Case File, Handoffs, choose Systems Admin, add a short note and send.'],
  },
  {
    id: 'caller', done: (w) => has(w, 'lockout'),
    levels: ['Something specific triggered the lockout. The domain controller wrote it down.', 'Look for event 4740 in the Security log on DC01.', 'As Systems Admin, open Event Viewer, pick DC01, search "id:4740 user:s.mitchell" and pin the result.'],
  },
];
const closing: HintStep[] = [
  {
    id: 'unlock', done: (w) => !w.users[SARAH]!.locked,
    levels: ['Sarah still cannot work.', 'With the source dealt with, her account can be unlocked safely.', 'Open Directory, find Sarah Mitchell and choose Unlock.'],
  },
  {
    id: 'watch', done: (w) => w.case?.watch?.status === 'passed',
    levels: ['A fix is a theory until you test it.', 'Start the verification watch and let 15 minutes pass.', 'In Case File, Verify, start the watch, then use the clock menu to wait 15 minutes.'],
  },
  {
    id: 'to-soc', done: (w) => engaged(w, 'soc'),
    levels: ['Someone has to judge whether this was an attack and sign the case off.', 'Hand the case to the SOC with your best evidence.', 'In Case File, Handoffs, send your pinned evidence to SOC Analyst.'],
  },
  {
    id: 'triage', done: (w) => w.alerts.filter((a) => a.userId === SARAH).every((a) => a.verdict) && w.alerts.some((a) => a.userId === SARAH),
    levels: ['Alerts about Sarah are still waiting for a verdict.', 'Open the SIEM and read the events behind each alert.', 'As SOC Analyst, open SIEM, Alerts, and mark each alert about Sarah as true or false positive.'],
  },
  {
    id: 'close', done: (w) => !!w.case?.closed,
    levels: ['Everything is in place to close the case.', 'As SOC Analyst, write up the cause, the scope and the exposure.', 'Open Case File, Close case, and fill in the form from your evidence.'],
  },
];
const steps = (...mid: HintStep[]) => [...opening, ...mid, ...closing];

export const phoneClient = (w: World) => clientsOf(w, SARAH).find((c) => c.via === 'wifi')!;
export const staleCache = (w: World) => {
  const s = w.services['sso']!;
  const ttl = Number(s.active['cacheTtlMin']) * 60;
  return Object.entries(s.cache).filter(([id, c]) => w.users[id] && c.version !== w.users[id]!.pwdVersion && w.now - c.at < ttl).map(([id]) => id);
};

export const CAUSES: Record<CauseId, CauseDef> = {
  wifi: {
    id: 'wifi', label: 'Saved Wi-Fi password on a phone', headline: 'Her phone never got the memo',
    truth: "Sarah changed her password on her laptop. Her phone kept offering the old one to the staff Wi-Fi every two minutes, and five wrong passwords lock an account.",
    scope: 'single', exposure: 'none',
    lesson: 'Unlocking treats the symptom. The lockout stops when the device with the stale password is found and updated.',
    clues: [
      lockout('It points to NPS01, the RADIUS server. That narrows the source to Wi-Fi or VPN, not her laptop.'),
      { id: 'radius', title: 'RADIUS denials carry the phone\'s hardware address', match: ['radius-wifi'], role: 'sysadmin', where: 'Event Viewer, NPS01, event 6273', why: 'The "Calling station" field is the only place the domain side sees the real device.' },
      { id: 'client', title: 'The address belongs to Sarah\'s phone on AP-2F-EAST', match: ['wlan-client', 'trace-phone'], role: 'network', where: 'Network, trace or wireless log', why: 'It turns an anonymous address into a device somebody can fix.' },
      { id: 'statement', title: 'Sarah only changed the password on her laptop', match: ['chat-phone'], role: 'helpdesk', where: 'Chat with Sarah', why: 'The user\'s own account of events confirms the theory.' },
      { id: 'alert', title: 'The SIEM shows an internal source only', match: ['alert-repeat'], role: 'soc', where: 'SIEM, repeated lockout alert', why: 'It supports ruling out an attack.' },
    ],
    fix: (w) => {
      const c = phoneClient(w);
      if (c.version === w.users[SARAH]!.pwdVersion) return { state: 'fixed', notes: ['The phone now holds the current Wi-Fi password.'] };
      const phone = w.devices[c.deviceId]!;
      if (phone.isolated || !phone.up) return { state: 'partial', notes: ['The phone was cut off, which stops the lockouts but leaves Sarah without Wi-Fi.'] };
      return { state: 'active', notes: ['The phone is still sending the old password.'] };
    },
    steps: steps(
      { id: 'radius', done: (w) => has(w, 'radius-wifi', 'wlan-client', 'trace-phone'), levels: ['NPS01 is a middleman. It passes on sign-ins for something else.', 'Read the RADIUS log on NPS01 and look at the calling station.', 'In Event Viewer, pick NPS01, open a 6273 event for Sarah and pin it.'] },
      { id: 'trace', done: (w) => has(w, 'wlan-client', 'trace-phone'), levels: ['A hardware address on Wi-Fi can be located.', 'Hand the case to Network Admin and trace the calling station address.', 'As Network Admin, open Network, paste the address from the 6273 event into Trace, then pin the result.'] },
      { id: 'fix', done: (w) => CAUSES.wifi.fix(w).state !== 'active', levels: ['The device needs to learn the new password.', 'Sarah can do this herself if someone tells her what to change.', 'In Chat, tell Sarah to update the saved Wi-Fi password on her phone.'] },
    ),
  },
  task: {
    id: 'task', label: 'Scheduled task with stale credentials', headline: 'The export that ran as Sarah',
    truth: "A former analyst set up AP-Ledger-Sync on FIN-APP01 under Sarah's personal account. When she changed her password the task kept using the old one, three tries every five minutes.",
    scope: 'single', exposure: 'none',
    lesson: 'Unattended jobs belong on service accounts. A personal account turns every password change into an outage.',
    clues: [
      lockout('It points to FIN-APP01, a server Sarah never signs in to by hand.'),
      { id: 'batch', title: 'FIN-APP01 records batch logon failures', match: ['batch-logon', 'task-fail'], role: 'sysadmin', where: 'Event Viewer, FIN-APP01, events 4625 and 104', why: 'Logon type 4 means a scheduled job, not a person.' },
      { id: 'record', title: 'AP-Ledger-Sync runs as s.mitchell', match: ['task-record'], role: 'sysadmin', where: 'Servers, Scheduled tasks', why: 'It names the exact job and account to change.' },
      { id: 'statement', title: 'Kyle set up an export with Sarah\'s sign-in', match: ['chat-export'], role: 'helpdesk', where: 'Chat with Sarah', why: 'It explains how a personal account ended up on a server.' },
      { id: 'trace', title: 'The caller is a wired server, not a wireless device', match: ['trace-caller'], role: 'network', where: 'Network, trace FIN-APP01', why: 'It rules out phones and outside connections.' },
      { id: 'alert', title: 'The SIEM shows an internal source only', match: ['alert-repeat'], role: 'soc', where: 'SIEM, repeated lockout alert', why: 'It supports ruling out an attack.' },
    ],
    fix: (w) => {
      const t = w.tasks['ledger-sync']!;
      if (t.runAs !== SARAH) return { state: t.enabled ? 'fixed' : 'partial', notes: [t.enabled ? `The task now runs as ${t.runAs}.` : 'The task has a service account but is switched off.'] };
      if (!t.enabled) return { state: 'partial', notes: ['The task is switched off, so the finance ledger no longer updates.'] };
      if (t.version === w.users[SARAH]!.pwdVersion) return { state: 'partial', notes: ["The task has Sarah's new password. It will break again at her next change."] };
      return { state: 'active', notes: ["The task still runs with Sarah's old password."] };
    },
    steps: steps(
      { id: 'batch', done: (w) => has(w, 'batch-logon', 'task-fail', 'task-record'), levels: ['Why would a finance server sign in as Sarah?', 'Read the logs on the caller computer itself.', 'In Event Viewer, pick FIN-APP01 and look at logon type in event 4625. Pin it.'] },
      { id: 'record', done: (w) => has(w, 'task-record'), levels: ['Logon type 4 means the system started this, not a person.', 'Look at the scheduled tasks on FIN-APP01 and who they run as.', 'Open Servers, Scheduled tasks, find AP-Ledger-Sync and pin it.'] },
      { id: 'fix', done: (w) => CAUSES.task.fix(w).state !== 'active', levels: ['The job has a purpose. Fix how it signs in, not only that it fails.', 'There is a service account made for the ledger.', 'In Servers, Scheduled tasks, change AP-Ledger-Sync to run as svc-ledger.'] },
    ),
  },
  sso: {
    id: 'sso', label: 'Misconfigured SSO gateway', headline: 'The gateway with a long memory',
    truth: 'Change CHG-2291 stretched the credential cache on SSO01 from 15 minutes to 30 days and stopped it clearing after password changes. The gateway kept replaying old passwords for anyone who had just changed theirs.',
    scope: 'several', exposure: 'none',
    lesson: 'When several people report the same fault, look for what they share. Then check what changed there last.',
    clues: [
      lockout('It points to SSO01, a gateway that everybody shares.'),
      { id: 'cache', title: 'SSO01 replaced her new password with a cached one', match: ['sso-cache'], role: 'sysadmin', where: 'Event Viewer, SSO01, event 3110', why: 'It proves Sarah typed the right password.' },
      { id: 'config', title: 'Cache settings changed under CHG-2291', match: ['sso-config', 'sso-change'], role: 'sysadmin', where: 'Servers, Services, or the SSO01 audit log', why: 'It links the fault to a change that can be reversed.' },
      { id: 'multi', title: 'Other people are locked through the same gateway', match: ['alert-multi'], role: 'soc', where: 'SIEM, multi-account alert', why: 'The scope is wider than one user, which changes the priority.' },
      { id: 'statement', title: 'Only webmail and the portal ask her again', match: ['chat-webmail'], role: 'helpdesk', where: 'Chat with Sarah', why: 'Both sit behind single sign-on.' },
      { id: 'trace', title: 'The caller is a wired server, not a wireless device', match: ['trace-caller'], role: 'network', where: 'Network, trace SSO01', why: 'It rules out phones and outside connections.' },
    ],
    fix: (w) => {
      const a = w.services['sso']!.active;
      const good = Number(a['cacheTtlMin']) <= 60 && a['clearOnPasswordChange'] === true;
      const stale = staleCache(w);
      if (stale.length) return { state: 'active', notes: [`SSO01 still holds old passwords for ${stale.join(', ')}.`] };
      if (good) return { state: 'fixed', notes: ['Cache lifetime and clearing are back to standard.'] };
      return { state: 'partial', notes: [`The cache is empty for now, but the ${Number(a['cacheTtlMin']) >= TTL_BAD ? '30-day lifetime' : 'faulty setting'} remains. The next password change will break again.`] };
    },
    steps: steps(
      { id: 'cache', done: (w) => has(w, 'sso-cache', 'sso-config', 'sso-change'), levels: ['SSO01 handles sign-ins for many people. Is Sarah the only one?', 'Read the log on SSO01 and compare what Sarah typed with what was sent on.', 'In Event Viewer, pick SSO01, open event 3110 and pin it.'] },
      { id: 'config', done: (w) => has(w, 'sso-config', 'sso-change'), levels: ['Gateways do not start doing this on their own.', 'Check the service settings and what changed on Friday.', 'Open Servers, Services, Single sign-on gateway, and pin its settings.'] },
      { id: 'fix', done: (w) => CAUSES.sso.fix(w).state === 'fixed', levels: ['Restarting alone will not help, because the cache is kept on disk.', 'Put both cache settings back, then make the service load them.', 'Set the lifetime to 15, turn clearing on, restart the service, and unlock everyone affected.'] },
    ),
  },
  intrusion: {
    id: 'intrusion', label: 'Unauthorised account activity', headline: 'Somebody else had the old password',
    truth: 'Late on Friday an outsider signed in to the VPN as Sarah after she approved a prompt she did not expect. They added their own MFA device, a hidden inbox rule and a webmail session. Her Monday password change cut off the VPN, and their retries caused the lockouts.',
    scope: 'compromise', exposure: 'confirmed',
    lesson: 'A lockout can be the visible edge of an intrusion. Changing a password does not end sessions or remove what an intruder left behind.',
    clues: [
      lockout('It points to NPS01, the RADIUS server. That narrows the source to Wi-Fi or VPN.'),
      { id: 'vpn', title: 'The failures arrive over VPN from an outside address', match: ['radius-vpn', 'vpn-fail', 'alert-vpn', 'trace-external'], role: 'network', where: 'Event Viewer NPS01, Network VPN log, or the SIEM', why: 'The calling station is an internet address, not a phone.' },
      { id: 'success', title: 'The same address signed in successfully on Friday night', match: ['vpn-success'], role: 'soc', where: 'SIEM, search the outside address', why: 'It turns "somebody is guessing" into "somebody got in".' },
      { id: 'persist', title: 'An unknown MFA device and a hidden inbox rule', match: ['rogue-persist'], role: 'sysadmin', where: 'Directory, Sarah, Sign-in and mailbox', why: 'Both survive a password change.' },
      { id: 'session', title: 'A webmail session is still open from outside', match: ['rogue-session', 'mail-access'], role: 'soc', where: 'SIEM or Directory sessions', why: 'The intruder is still reading mail right now.' },
      { id: 'statement', title: 'Sarah approved a prompt she did not expect', match: ['chat-approve'], role: 'helpdesk', where: 'Chat with Sarah', why: 'It shows how the intruder got past MFA.' },
    ],
    fix: (w) => {
      const u = w.users[SARAH]!;
      const left: string[] = [];
      const contained = w.fw.managedOnly || !!w.attack?.gaveUp || (!!w.attack && w.fw.blocked.includes(w.attack.ip));
      const open = w.sessions.some((s) => s.rogue && s.active && s.userId === SARAH);
      if (!contained) left.push('Outside sign-in attempts are still reaching the VPN.');
      if (open) left.push("The intruder's webmail session is still open.");
      if (u.mfa.some((m) => m.rogue)) left.push("The intruder's MFA device is still registered.");
      if (u.rules.some((r) => r.rogue)) left.push('The hidden inbox rule is still active.');
      if (!left.length) return { state: 'fixed', notes: ['Source blocked, session ended, MFA device and inbox rule removed.'] };
      return { state: !contained || open ? 'active' : 'partial', notes: left };
    },
    steps: steps(
      { id: 'vpn', done: (w) => has(w, 'radius-vpn', 'vpn-fail', 'alert-vpn', 'trace-external'), levels: ['NPS01 also handles sign-ins from outside the building.', 'Read the calling station on the RADIUS denials. Is that a phone?', 'In Event Viewer, pick NPS01, open a 6273 event for Sarah and pin it.'] },
      { id: 'success', done: (w) => has(w, 'vpn-success'), levels: ['Failed attempts are only half the question.', 'Hand the case to the SOC and search every event from that address.', 'In SIEM, Search, enter "ip:203.0.113.77" and pin the successful sign-in from Friday.'] },
      { id: 'declare', done: (w) => !!w.case?.declared, levels: ['This is no longer an ordinary ticket.', 'The security team has a formal step for a confirmed compromise.', 'As SOC Analyst, open Case File, Close case, and declare a security incident.'] },
      { id: 'contain', done: (w) => { const s = CAUSES.intrusion.fix(w).state; return s !== 'active'; }, levels: ['Two doors are open: the VPN and a live session.', 'End her sessions, and stop unmanaged devices from reaching VPN sign-in.', 'In Directory, end all sessions. As Network Admin, open Network, Firewall and VPN, and require managed devices.'] },
      { id: 'clean', done: (w) => CAUSES.intrusion.fix(w).state === 'fixed', levels: ['An intruder rarely leaves without a way back.', "Check Sarah's MFA methods and inbox rules.", 'In Directory, open Sarah and remove the "KX-9" device and the rule named ".".'] },
    ),
  },
};

export const currentStep = (w: World): HintStep | undefined =>
  w.config.cause ? CAUSES[w.config.cause].steps.find((s) => !s.done(w)) : undefined;

/** Works out what a pinned object proves. Used for the debrief only and never shown during play. */
export function clueFor(w: World, ref: Ref): string | undefined {
  switch (ref.kind) {
    case 'event': return w.events.find((e) => e.id === ref.id)?.clue;
    case 'alert': return w.alerts.find((a) => a.id === ref.id)?.clue;
    case 'chat': return Object.values(w.threads).flatMap((t) => t.msgs).find((m) => m.id === ref.id)?.clue;
    case 'task': return w.tasks[ref.id]?.runAs === SARAH ? 'task-record' : undefined;
    case 'service': return ref.id === 'sso' && Number(w.services['sso']!.config['cacheTtlMin']) > 60 ? 'sso-config' : undefined;
    case 'session': return w.sessions.find((s) => s.id === ref.id)?.rogue ? 'rogue-session' : undefined;
    case 'mfa': return Object.values(w.users).some((u) => u.mfa.some((m) => m.id === ref.id && m.rogue)) ? 'rogue-persist' : undefined;
    case 'rule': return Object.values(w.users).some((u) => u.rules.some((m) => m.id === ref.id && m.rogue)) ? 'rogue-persist' : undefined;
    case 'trace': return w.trace?.clue;
    default: return undefined;
  }
}
