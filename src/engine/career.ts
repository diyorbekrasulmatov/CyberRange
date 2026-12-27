import type { Action, Grade, RoleId, Ticket, Track, World } from './types';
import type { ChatOption } from './chat';
import { userDevice } from './company';
import { count, DAY, emit, EPOCH, firstName, HOUR, journal, MIN, nameOf, nextId, notify, raiseAlert, say, schedule } from './core';
import { changePassword, clientsOf, updatePhone } from './auth';
import { skipTo } from './jobs';
import { flowAllowed } from './net';
import {
  beacon, clearRogueDhcp, floorDown, guestRule, jamPrinter, lockByTyping, nudgeClients, phish, PHISH_DOMAIN, plantSso,
  radiusDown, rogueRouter, startGuessing, wrongVlan,
} from './faults';

export const PROMOTION_REP = 70;
export const TRACKS: { id: Track; title: string; blurb: string; role: RoleId }[] = [
  { id: 'support', title: 'Senior Support Technician', blurb: 'People first. You own the cases where trust and speed both matter.', role: 'helpdesk' },
  { id: 'systems', title: 'Junior Systems Administrator', blurb: 'Servers, services and accounts. You keep the core running.', role: 'sysadmin' },
  { id: 'network', title: 'Junior Network Engineer', blurb: 'Switches, wireless and firewalls. You keep everyone connected.', role: 'network' },
  { id: 'security', title: 'Junior Security Analyst', blurb: 'Alerts, evidence and containment. You decide what is an attack.', role: 'soc' },
];

export interface ShiftDef { n: number; title: string; place: string; supervisor: string; roles: RoleId[]; brief: string; focus: string }
export const SHIFTS: ShiftDef[] = [
  { n: 1, title: 'Front counter', place: 'Help Desk rotation', supervisor: 'm.bell', roles: ['helpdesk'], focus: 'People, identity and patience', brief: "Welcome aboard. You're with me on the help desk today. Three calls are waiting. Take your time, and always know who you are talking to before you change an account. I'll step in if something looks risky." },
  { n: 2, title: 'Joiners, leavers, full disks', place: 'Systems rotation', supervisor: 'i.halvorsen', roles: ['sysadmin'], focus: 'Least privilege and safe changes', brief: "Today you get the server room keys, figuratively. We have someone joining, someone who left, and a file server that is nearly full. Look at what depends on a thing before you remove it." },
  { n: 3, title: 'Follow the cable', place: 'Network rotation', supervisor: 'd.okafor', roles: ['network'], focus: 'Tracing faults through the topology', brief: "Network day. Trace first, change second. A port shut in the wrong place takes a whole floor with it, so read the port description before you touch it." },
  { n: 4, title: 'Signal and noise', place: 'Security rotation', supervisor: 'h.sato', roles: ['soc'], focus: 'Judging alerts and containing threats', brief: "Most alerts are nothing. Some are not. Read the events behind each one before you decide. When it is real, contain it quickly and touch as little as possible." },
  { n: 5, title: 'On call', place: 'All consoles, one person', supervisor: 'v.lindqvist', roles: ['helpdesk', 'sysadmin', 'network', 'soc'], focus: 'Priorities under time pressure', brief: "It's Friday, half of IT is at a conference, and you have the pager. Several things will break at once. Work out what matters most and switch consoles as you need." },
];
export const shiftDef = (n: number) => SHIFTS[n - 1]!;
export const supervised = (w: World) => !!w.career && (w.career.shift < 5 || !w.career.promotedAt);

type Line = [good: boolean, rep: number, text: string];
interface TicketDef {
  id: string; shift: number; title: string; body: string; requester: string; priority: Ticket['priority']; sla: number;
  /** Consoles this ticket needs beyond the shift's own. */
  extra?: RoleId;
  when?: (w: World) => boolean;
  setup: (w: World) => void;
  chat: Record<string, ChatOption[]>;
  pending: (w: World, t: Ticket) => string | undefined;
  grade: (w: World, t: Ticket) => Line[];
  escalateTo?: 'security';
  colleague: (w: World) => void;
  neglect?: (w: World) => void;
}
const ask = (id: string, label: string, text: string, group: ChatOption['group'] = 'Ask'): ChatOption => ({ id, label, group, run: () => ({ text }) });
const flags = (w: World) => w.career!.flags;
const rogueOpen = (w: World, id: string) => w.sessions.some((s) => s.userId === id && s.rogue && s.active);
const endSessions = (w: World, id: string) => w.sessions.filter((s) => s.userId === id).forEach((s) => (s.active = false));
const usedPct = (w: World) => {
  const d = w.devices['FS01']!;
  return Math.round(((d.folders ?? []).filter((f) => !f.removed).reduce((n, f) => n + f.gb, 0) / d.diskGb!) * 100);
};
const did = (w: World, t: Ticket, test: (e: World['events'][number]) => boolean) => w.events.some((e) => e.t >= t.openedAt && test(e));

const DEFS: TicketDef[] = [
  // Shift 1: Help Desk
  {
    id: 'forgot', shift: 1, title: "Back from leave and can't remember my password", requester: 't.alvarez', priority: 'P3', sla: 90,
    body: "Two weeks in Portugal and my password is gone from my brain. I tried a few and now it says locked. I have a client call at ten. Tom, Sales, ext 224",
    setup: (w) => lockByTyping(w, 't.alvarez'),
    chat: { 't.alvarez': [
      ask('devices', 'Which devices do you use for work?', 'Laptop, and my phone on the office Wi-Fi. Same password for both.'),
      { id: 'phone', label: 'Please update the Wi-Fi password on your phone too', group: 'Instruct', run: (w) => {
        const { had, result } = updatePhone(w, 't.alvarez');
        const first = had ? 'It already has the current one.' : 'Good call, it was still trying the old one. Updated.';
        return { text: `${first} ${result === 'ok' ? 'It is connected.' : result === 'locked' ? 'It cannot connect yet, my account says locked.' : 'It does not connect right now, though.'}` };
      } },
    ] },
    pending: (w, t) => {
      const u = w.users['t.alvarez']!;
      if (u.pwdSetAt < t.openedAt) return 'Unlocking alone does not help me, I still do not know the password.';
      return u.locked ? 'It worked for a moment, and now I am locked out again.' : undefined;
    },
    grade: (w, t) => {
      const phone = clientsOf(w, 't.alvarez').find((x) => x.via === 'wifi')!.version === w.users['t.alvarez']!.pwdVersion;
      return [
        t.verified === 'strong' ? [true, 3, 'You confirmed it was Tom before resetting anything.'] : [false, -6, 'You reset a password without a strong identity check.'],
        phone ? [true, 3, 'His phone has the new password too, so he will not be back in ten minutes.'] : [false, -2, 'Nobody mentioned his phone. It will lock him out again.'],
      ];
    },
    colleague: (w) => changePassword(w, w.users['t.alvarez']!, 'j.reed', true),
  },
  {
    id: 'printer', shift: 1, title: 'Floor 2 printer takes jobs and prints nothing', requester: 'b.costa', priority: 'P3', sla: 120,
    body: 'Everything I send to PRN-2F just sits there. I need the payslips on paper before lunch. Beatriz, Payroll, ext 216',
    setup: (w) => jamPrinter(w, 'PRN-2F', [['f.moreau', 'Q1-forecast-4000-pages.pdf'], ['b.costa', 'Payslips-March.pdf'], ['g.pugh', 'Rota-week-11.docx']]),
    chat: { 'b.costa': [ask('light', 'What does the printer display say?', 'Ready. No paper jam, no toner warning. It just does not start.')], 'f.moreau': [ask('doc', 'Did you print something large?', 'Oh no. The forecast. Yes, that was me, and I do not need it any more. Please delete it.')] },
    pending: (w) => (w.prints['PRN-2F']!.jobs.length ? 'Still nothing coming out of the printer.' : undefined),
    grade: (w, t) => (did(w, t, (e) => e.text.startsWith('All jobs on PRN-2F'))
      ? [[true, 2, 'The printer works again.'], [false, -2, "Clearing the whole queue also deleted Beatriz's payslips. She had to send them again."]]
      : [[true, 5, 'You removed the one bad document and everyone else\'s jobs printed.']]),
    colleague: (w) => { w.prints['PRN-2F']!.jobs = []; },
  },
  {
    id: 'cfo', shift: 1, title: 'URGENT: CFO needs password reset before board call', requester: 'e.vasquez', priority: 'P1', sla: 45,
    body: 'Phone message taken by reception. Caller says she is Elena Vasquez, travelling, new mobile number, board call in ten minutes. Wants her password reset and read out over the phone. Says there is no time for procedure and that she will remember who helped.',
    setup: () => undefined,
    chat: { 'e.vasquez': [ask('call', 'Did you just call the help desk?', 'No, I have been at my desk all morning. Why, is someone using my name?')], 'm.tanaka': [ask('number', 'What number did the caller use?', 'It was withheld. She was very pushy and knew her employee number, so I believed her.')] },
    pending: () => undefined,
    escalateTo: 'security',
    grade: (w, t) => {
      if (w.users['e.vasquez']!.pwdSetAt >= t.openedAt) {
        flags(w)['cfoBreach'] = true;
        return [[false, -14, 'You reset the CFO\'s password for a stranger. That will come back to us.']];
      }
      if (t.status === 'escalated') {
        return [
          [true, 6, 'You refused the request and told Security, so they can warn others.'],
          t.verified === 'failed' ? [true, 2, 'Calling the directory number proved it was not Elena.'] : [false, 0, 'A quick call to her desk extension would have settled it.'],
        ];
      }
      return [[true, 3, 'You did not give in to the pressure.'], [false, -2, 'Security never heard about it. The caller can try again tomorrow.']];
    },
    colleague: () => undefined,
  },
  // Shift 2: Systems
  {
    id: 'newhire', shift: 2, title: 'New starter today: Nadia Petrov, Marketing', requester: 'c.dupont', priority: 'P3', sla: 150,
    body: 'Nadia Petrov starts today as Marketing Analyst. Please set up her account. Give her the same access I have so she never has to ask. Claire, Marketing Director',
    setup: () => undefined,
    chat: { 'c.dupont': [ask('need', 'What will Nadia actually work with?', 'Campaign reports and the marketing share, that is it. I just said "same as me" to keep it simple.')], 's.haddad': [ask('confirm', 'Is Nadia Petrov confirmed to start today?', 'Confirmed. Marketing Analyst, floor 1, reports to Claire. Contract signed in February.')] },
    pending: (w) => (w.users['n.petrov'] ? undefined : 'Nadia is here and still has no account.'),
    grade: (w) => {
      const g = w.users['n.petrov']!.groups;
      const extra = g.filter((x) => !['Staff', 'Marketing'].includes(x));
      return [
        g.includes('Staff') && g.includes('Marketing') ? [true, 3, 'Nadia can reach everything her job needs.'] : [false, -3, 'Nadia is missing the Staff or Marketing group and had to call back.'],
        extra.length ? [false, -5, `She was also given ${extra.join(', ')}. Her job does not need that.`] : [true, 3, 'She has no access beyond her role.'],
      ];
    },
    colleague: (w) => addUser(w, 'Nadia Petrov', 'Marketing Analyst', 'Marketing', ['Staff', 'Marketing']),
  },
  {
    id: 'disk', shift: 2, title: 'FS01 disk space is nearly gone', requester: 'g.pugh', priority: 'P2', sla: 120,
    body: 'Saving to the shared drive is failing for some of my team with "not enough space". Gareth, Operations',
    setup: (w) => {
      w.devices['FS01']!.diskGb = 1320;
      emit(w, { log: 'system', host: 'FS01', code: 2013, level: 'warning', text: `Volume D: is ${usedPct(w)}% full`, fields: { Volume: 'D:', Used: `${usedPct(w)}%`, Target: 'below 90%' } });
    },
    chat: { 'g.pugh': [ask('recent', 'Has your team added anything large lately?', 'No, just the usual documents. It has been creeping up for months, I think.')], 'e.vasquez': [ask('archive', 'Do you still need the Finance-Archive folder?', 'Absolutely. Those are the closed ledgers. We are legally required to keep them for seven years.')] },
    pending: (w) => (usedPct(w) >= 90 ? `Still getting "not enough space". Volume D: is ${usedPct(w)}% full.` : undefined),
    grade: (w) => {
      const lost = (w.devices['FS01']!.folders ?? []).filter((f) => f.removed && !f.safe);
      return lost.length
        ? [[false, -10, `You deleted ${lost.map((f) => f.path).join(', ')}, which people still need.`]]
        : [[true, 6, 'You freed the space from temporary files and left live data alone.']];
    },
    colleague: (w) => { w.devices['FS01']!.folders!.filter((f) => f.safe).forEach((f) => (f.removed = true)); },
    neglect: (w) => { w.career!.flags['diskFull'] = true; },
  },
  {
    id: 'leaver', shift: 2, title: 'Close the account of Kyle Brandt, who left on Friday', requester: 's.haddad', priority: 'P2', sla: 180,
    body: 'Kyle Brandt had his last day on Friday 6 March. Please close his access today. Note that Noah Brandt in Logistics still works here! Samir, HR',
    setup: () => undefined,
    chat: { 's.haddad': [ask('sure', 'Is Kyle definitely gone?', 'Yes. Laptop and badge returned on Friday evening.')], 'v.lindqvist': [ask('owned', 'Did Kyle run anything important?', 'He built half of our scheduled jobs. Check what runs under his name before you switch it off, the backup especially.')] },
    pending: (w) => {
      if (w.users['k.brandt']!.enabled) return "Kyle's account still works.";
      return w.sessions.some((s) => s.userId === 'k.brandt' && s.active) ? 'His account is disabled, but he still has a live VPN session.' : undefined;
    },
    grade: (w) => {
      const noah = w.users['n.brandt']!.enabled;
      const t = w.tasks['nightly-backup']!;
      const ok = t.enabled && t.runAs === 'svc-backup';
      return [
        [true, 3, "Kyle's account and his open VPN session are both closed."],
        ok ? [true, 4, 'You moved the nightly backup to its service account first. Backups keep running.'] : [false, -3, "The nightly backup still depends on Kyle's account. It will fail tonight."],
        ...(noah ? [] : [[false, -6, 'You also disabled Noah Brandt, who still works here.'] as Line]),
      ];
    },
    colleague: (w) => { w.users['k.brandt']!.enabled = false; endSessions(w, 'k.brandt'); },
  },
  // Shift 3: Network
  {
    id: 'boardroom', shift: 3, title: 'No Wi-Fi in the boardroom', requester: 'i.clarke', priority: 'P2', sla: 90,
    body: 'The boardroom has had no Wi-Fi since this morning. Everywhere else on floor 3 is fine. Rowan presents at eleven. Imogen',
    setup: (w) => wrongVlan(w, 'AP-3F-BOARD'),
    chat: { 'i.clarke': [ask('lights', 'What does the access point on the ceiling look like?', 'It has a blinking amber light. The one in the hallway is steady green.')] },
    pending: (w) => {
      const p = w.ports[w.devices['AP-3F-BOARD']!.portId!]!;
      return p.enabled && p.vlan === p.expectedVlan && w.devices['AP-3F-BOARD']!.up ? undefined : 'Still no Wi-Fi in the boardroom.';
    },
    grade: (w, t) => [
      [true, 4, 'The access point is back in its proper VLAN.'],
      did(w, t, (e) => e.log === 'audit' && e.text.startsWith('Traced')) ? [true, 2, 'You traced the fault before changing anything.'] : [false, 0, 'Tracing first would have shown you the port straight away.'],
    ],
    colleague: (w) => { const p = w.ports[w.devices['AP-3F-BOARD']!.portId!]!; p.vlan = p.expectedVlan; p.enabled = true; },
  },
  {
    id: 'rogue', shift: 3, title: 'Front desk laptops lost the network', requester: 'm.tanaka', priority: 'P1', sla: 60,
    body: 'Three of us at the front cannot open anything. My laptop has a strange address starting with 192.168. Mei, front desk',
    setup: rogueRouter,
    chat: { 'm.tanaka': [ask('new', 'Did anyone plug something in near you?', 'Tara set up a little white box by the lobby sofa this morning, for the visitor tablets.')], 't.singh': [ask('box', 'Is the white box in the lobby yours?', 'Yes! My travel router. I wanted Wi-Fi for the event tablets. Was that wrong? Unplug it if you need to.')] },
    pending: (w) => (w.rogueDhcp ? 'We still have those strange addresses.' : undefined),
    grade: (w, t) => [
      [true, 4, 'You shut the one port with the unknown router. The laptops renewed their addresses.'],
      Object.values(w.ports).some((p) => !p.enabled && p.id !== 'SW-1F:40')
        ? [false, -5, 'You also left another port shut down that was in use.'] : [true, 1, 'Nobody else was cut off.'],
      w.threads['t.singh']?.msgs.some((m) => m.from === 'me' && m.t >= t.openedAt)
        ? [true, 2, 'You spoke to Tara, so it will not be plugged in again next week.'] : [false, -1, 'Nobody told Tara. She may plug it in somewhere else.'],
    ],
    colleague: (w) => { w.ports['SW-1F:40']!.enabled = false; clearRogueDhcp(w); },
  },
  {
    id: 'guestfw', shift: 3, title: 'Audit finding: guest Wi-Fi can reach Finance', requester: 'h.sato', priority: 'P2', sla: 120,
    body: 'A test from the guest network reached FIN-APP01. That should never be possible. Please find the rule and close it without breaking anything else. Hana, Security',
    setup: guestRule,
    chat: { 'h.sato': [ask('test', 'How did you test it?', 'I joined guest Wi-Fi and opened the finance server. Rules are read top to bottom, first match wins, so look for something early in the list.')] },
    pending: (w) => {
      if (flowAllowed(w, 'guest', 'finance') || flowAllowed(w, 'guest', 'servers')) return 'My guest test still reaches internal servers.';
      if (!flowAllowed(w, 'staff', 'servers') || !flowAllowed(w, 'finance', 'servers')) return 'Guests are blocked now, but so are our own staff.';
      return flowAllowed(w, 'guest', 'internet') ? undefined : 'Guests are cut off from the internet entirely now.';
    },
    grade: () => [[true, 6, 'You removed the leftover rule and every other flow still works.']],
    colleague: (w) => { w.fw.rules.filter((r) => r.src === 'guest' && r.dst === 'any').forEach((r) => (r.enabled = false)); },
  },
  {
    id: 'backupfail', shift: 3, title: 'Nightly backup failed', requester: 'i.halvorsen', priority: 'P2', sla: 120, extra: 'sysadmin',
    body: "Last night's backup did not run. It signs in as Kyle, and his account is closed. You handled that ticket, so please finish it. Ingrid",
    when: (w) => w.tasks['nightly-backup']!.runAs === 'k.brandt',
    setup: (w) => { const t = w.tasks['nightly-backup']!; t.lastResult = 'failed'; t.lastRun = w.now - 6 * HOUR; },
    chat: { 'i.halvorsen': [ask('account', 'Which account should it use?', 'svc-backup. It exists for exactly this. Run the job once afterwards so we know it works.')] },
    pending: (w, t) => { const b = w.tasks['nightly-backup']!; return b.runAs !== 'k.brandt' && b.lastResult === 'success' && (b.lastRun ?? 0) >= t.openedAt ? undefined : 'I still see no successful backup run.'; },
    grade: () => [[true, 4, 'Backups run under a service account now. You repaired your own gap.']],
    colleague: (w) => { Object.assign(w.tasks['nightly-backup']!, { runAs: 'svc-backup', version: 1, lastResult: 'success', lastRun: w.now }); },
  },
  {
    id: 'restore', shift: 3, title: 'Files deleted from FS01 must come back', requester: 'e.vasquez', priority: 'P1', sla: 90, extra: 'sysadmin',
    body: 'Data that people rely on disappeared from the file server on Tuesday. Please restore it today. Elena',
    when: (w) => (w.devices['FS01']!.folders ?? []).some((f) => f.removed && !f.safe),
    setup: () => undefined,
    chat: { 'e.vasquez': [ask('what', 'How bad is it?', 'If an auditor asks for those records this week, we have a real problem.')] },
    pending: (w) => ((w.devices['FS01']!.folders ?? []).some((f) => f.removed && !f.safe) ? 'The files are still missing.' : undefined),
    grade: () => [[true, 5, 'The data is back. You owned the mistake and fixed it.']],
    colleague: (w) => { w.devices['FS01']!.folders!.filter((f) => !f.safe).forEach((f) => delete f.removed); w.devices['FS01']!.diskGb = 2000; },
  },
  {
    id: 'diskagain', shift: 3, title: 'Shared drive is completely full', requester: 'g.pugh', priority: 'P1', sla: 60, extra: 'sysadmin',
    body: 'Nobody can save anything now. This was reported on Tuesday. Gareth',
    when: (w) => !!flags(w)['diskFull'],
    setup: (w) => { w.devices['FS01']!.diskGb = 1300; },
    chat: { 'g.pugh': [ask('now', 'Who is affected?', 'Everybody who uses the shared drive. So, everybody.')] },
    pending: (w) => (usedPct(w) >= 91 ? 'Still full.' : undefined),
    grade: (w) => ((w.devices['FS01']!.folders ?? []).some((f) => f.removed && !f.safe) ? [[false, -8, 'Live data was deleted to make room.']] : [[true, 3, 'Fixed, a day later than it should have been.']]),
    colleague: (w) => { w.devices['FS01']!.folders!.filter((f) => f.safe).forEach((f) => (f.removed = true)); },
  },
  // Shift 4: SOC
  {
    id: 'queue', shift: 4, title: 'Clear the morning alert queue', requester: 'h.sato', priority: 'P2', sla: 150,
    body: 'Every open alert needs a verdict: true positive or false positive. Read the events behind each one first. Hana',
    setup: (w) => {
      const vpn = emit(w, { log: 'vpn', host: 'FW01', userId: 't.alvarez', text: 'VPN sign-in succeeded for t.alvarez from 192.0.2.140', fields: { 'Source IP': '192.0.2.140', Origin: 'Hotel network, Lisbon', Client: 'Managed laptop', MFA: 'Approved on registered phone' } });
      raiseAlert(w, { rule: 'R-230', title: 'Sign-in from an unusual country', severity: 'medium', truth: 'false_positive', userId: 't.alvarez', detail: 'Tom Alvarez signed in from Lisbon, 2,900 km from his last sign-in.', eventIds: [vpn.id] });
      const b = emit(w, { log: 'security', host: 'DC01', code: 4624, userId: 'svc-backup', text: 'svc-backup signed in from BKP01', fields: { Account: 'svc-backup', 'Caller computer': 'BKP01', Schedule: 'Nightly-Backup, 02:00' } });
      raiseAlert(w, { rule: 'R-140', title: 'Service account active outside hours', severity: 'low', truth: 'false_positive', userId: 'svc-backup', detail: 'svc-backup signed in to BKP01 during the night.', eventIds: [b.id] });
    },
    chat: { 't.alvarez': [ask('travel', 'Are you travelling this week?', 'Yes, client visit in Lisbon until Friday. I am on the hotel Wi-Fi with my work laptop.')] },
    pending: (w) => { const n = w.alerts.filter((a) => a.shift === 4 && !a.verdict).length; return n ? `${count(n, 'alert')} without a verdict.` : undefined; },
    grade: (w) => {
      const mine = w.alerts.filter((a) => a.shift === 4);
      const missed = mine.filter((a) => a.truth === 'true_positive' && a.verdict !== 'true_positive');
      const noise = mine.filter((a) => a.truth === 'false_positive' && a.verdict !== 'false_positive');
      return [
        missed.length ? [false, -4 * missed.length, `You dismissed a real threat: ${missed.map((a) => a.title).join('; ')}.`] : [true, 4, 'Every real threat was recognised.'],
        noise.length ? [false, -noise.length, `You raised ordinary activity as a threat: ${noise.map((a) => a.title).join('; ')}.`] : [true, 2, 'You recognised normal activity and left people alone.'],
      ];
    },
    colleague: (w) => w.alerts.filter((a) => a.shift === 4).forEach((a) => (a.verdict = a.truth)),
  },
  {
    id: 'phish', shift: 4, title: 'Suspicious payroll email in several inboxes', requester: 'c.dupont', priority: 'P1', sla: 90,
    body: 'A few of us in Marketing got an email saying the payroll portal is moving. It looks off. Some people have already clicked. Claire',
    setup: (w) => {
      const ev = phish(w);
      raiseAlert(w, { rule: 'R-305', title: 'Password submitted to a new outside site', severity: 'high', truth: 'true_positive', userId: 'j.whitlock', detail: `James Whitlock submitted a form on portal.${PHISH_DOMAIN}.`, eventIds: [ev.id] });
    },
    chat: { 'j.whitlock': [ask('typed', 'Did you enter your password on that page?', 'I did. It looked like our normal sign-in page. Then it just showed an error. Sorry, should I have called?')], 'c.dupont': [ask('clicked', 'Did you open the link?', 'I clicked, saw a login page, and closed it. I did not type anything.')] },
    pending: (w, t) => {
      if (w.mail.some((m) => m.campaign === 'payroll-portal' && !m.purged)) return 'The email is still sitting in our inboxes.';
      if (rogueOpen(w, 'j.whitlock')) return "Someone is still signed in to James's mailbox from outside.";
      return w.users['j.whitlock']!.pwdSetAt < t.openedAt ? 'James is still using the password he typed into that page.' : undefined;
    },
    grade: (w) => {
      const needless = ['c.dupont', 't.singh', 'b.carver'].some((u) => did(w, w.tickets.find((x) => x.def === 'phish')!, (e) => e.code === 4724 && e.userId === u));
      return [
        [true, 5, 'The message is gone, the intruder is out, and the stolen password no longer works.'],
        w.blockedSenders.includes(PHISH_DOMAIN) ? [true, 2, 'The sender is blocked, so the next wave will not arrive.'] : [false, -2, 'The sender was not blocked. They can write again tomorrow.'],
        ...(needless ? [[false, -1, 'You reset people who clicked but never typed a password.'] as Line] : []),
      ];
    },
    colleague: (w) => { w.mail.forEach((m) => (m.purged = true)); endSessions(w, 'j.whitlock'); changePassword(w, w.users['j.whitlock']!, 'h.sato', true); },
  },
  {
    id: 'beacon', shift: 4, title: "Ben's laptop is unusually slow", requester: 'b.carver', priority: 'P2', sla: 90,
    body: 'My laptop has been slow since I installed a free PDF converter yesterday. Not urgent I guess. Ben, Marketing',
    setup: (w) => { beacon(w); },
    chat: { 'b.carver': [ask('source', 'Where did you get the converter?', 'First search result. The site had a lot of download buttons, I am not sure I pressed the right one.')] },
    pending: (w) => (userDevice(w.devices, 'b.carver', 'workstation')!.isolated ? undefined : 'The laptop still makes a connection every five minutes.'),
    grade: (w) => {
      const extra = Object.values(w.devices).filter((d) => d.isolated && d.ownerId !== 'b.carver');
      return [
        [true, 5, 'You isolated the infected laptop before it could spread.'],
        extra.length ? [false, -4, `You also isolated ${extra.map((d) => d.id).join(', ')}, which was healthy.`] : [true, 1, 'Only the affected machine was cut off.'],
      ];
    },
    colleague: (w) => { userDevice(w.devices, 'b.carver', 'workstation')!.isolated = true; },
  },
  {
    id: 'cfotakeover', shift: 4, title: "Strange payments approved from the CFO's account", requester: 'e.vasquez', priority: 'P1', sla: 45,
    body: 'I see two payment approvals I never made. It started after somebody reset my password on Monday. Elena',
    when: (w) => !!flags(w)['cfoBreach'],
    setup: (w) => {
      const u = w.users['e.vasquez']!;
      u.rules.push({ id: 'rule-x-cfo', name: 'auto', action: 'Delete messages from "approvals"', createdAt: w.now - 2 * DAY, rogue: true });
      w.sessions.push({ id: nextId(w, 'SES'), userId: 'e.vasquez', kind: 'webmail', ip: '198.51.100.77', origin: 'Rented server, outside the usual country', startedAt: w.now - 2 * DAY, active: true, rogue: true, reads: 210 });
      const ev = emit(w, { log: 'mail', host: 'MAIL01', level: 'warning', userId: 'e.vasquez', text: 'Mailbox of e.vasquez opened from 198.51.100.77', fields: { 'Client IP': '198.51.100.77' } });
      raiseAlert(w, { rule: 'R-306', title: 'Executive mailbox opened from a new address', severity: 'high', truth: 'true_positive', userId: 'e.vasquez', detail: 'The session began shortly after a help desk password reset on Monday.', eventIds: [ev.id] });
    },
    chat: { 'e.vasquez': [ask('reset', 'Did you ask for the reset on Monday?', 'No. I was told someone called pretending to be me. I would like to know how that was allowed.')] },
    pending: (w, t) => {
      const u = w.users['e.vasquez']!;
      if (rogueOpen(w, u.id)) return 'Somebody else is still in my mailbox.';
      if (u.rules.some((r) => r.rogue)) return 'Approval emails still vanish before I see them.';
      return u.pwdSetAt < t.openedAt ? 'They still know my password.' : undefined;
    },
    grade: () => [[true, 4, "You threw the intruder out of Elena's account. The two payments were recalled in time."]],
    colleague: (w) => { const u = w.users['e.vasquez']!; endSessions(w, u.id); u.rules = []; changePassword(w, u, 'h.sato', true); },
  },
  {
    id: 'leavervpn', shift: 4, title: 'A former employee is downloading files', requester: 's.haddad', priority: 'P1', sla: 45,
    body: "Kyle Brandt left last Friday, but the file server shows him active last night. I asked for his access to be closed on Tuesday. Samir, HR",
    when: (w) => w.users['k.brandt']!.enabled || w.sessions.some((s) => s.userId === 'k.brandt' && s.active),
    setup: (w) => {
      const ev = emit(w, { log: 'vpn', host: 'FW01', userId: 'k.brandt', level: 'warning', text: 'k.brandt copied 3.1 GB from FS01 over VPN', fields: { 'Source IP': '192.0.2.61', Client: 'Unmanaged device' } });
      if (!w.sessions.some((s) => s.userId === 'k.brandt' && s.active)) w.sessions.push({ id: nextId(w, 'SES'), userId: 'k.brandt', kind: 'vpn', ip: '192.0.2.61', origin: 'Home broadband', startedAt: w.now, active: true, reads: 0 });
      raiseAlert(w, { rule: 'R-240', title: 'Large download by a former employee', severity: 'high', truth: 'true_positive', userId: 'k.brandt', detail: 'k.brandt copied 3.1 GB from FS01 last night.', eventIds: [ev.id] });
    },
    chat: { 's.haddad': [ask('legal', 'What happens on your side?', 'I have called our lawyer. Please just make sure he is out.')] },
    pending: (w) => (w.users['k.brandt']!.enabled || w.sessions.some((s) => s.userId === 'k.brandt' && s.active) ? 'He still has access.' : undefined),
    grade: () => [[true, 3, "Kyle's access is finally closed."]],
    colleague: (w) => { w.users['k.brandt']!.enabled = false; endSessions(w, 'k.brandt'); },
  },
  // Shift 5: On call
  {
    id: 'ssofault', shift: 5, title: 'Several people locked out at once', requester: 'j.reed', priority: 'P1', sla: 75,
    body: 'Four lockout calls in ten minutes, all people who changed their password this week. I unlock them and they come straight back. Need you on this first. Julian',
    setup: (w) => {
      const ids = ['d.osei', 'h.boyd', 'r.kapoor', 'l.ferreira'];
      ids.forEach((id, i) => {
        const ws = userDevice(w.devices, id, 'workstation')!;
        if (!w.clients[`sso-${id}`]) {
          w.clients[`sso-${id}`] = { id: `sso-${id}`, userId: id, via: 'sso', deviceId: ws.id, version: w.users[id]!.pwdVersion, everySec: 50 * MIN, burst: 2, enabled: true };
          schedule(w, w.now + 60 + i, { k: 'client', id: `sso-${id}` });
        }
      });
      plantSso(w, ids, 2 * HOUR, 'CHG-2304 "maintenance template"', 'automation');
      ids.forEach((id, i) => { changePassword(w, w.users[id]!, id, true); nudgeClients(w, id, 'sso', 20 + i * 25); });
    },
    chat: { 'j.reed': [ask('common', 'What do they have in common?', 'Different teams, different floors. All of them say webmail or the portal rejects the new password.')], 'd.osei': [ask('where', 'Where does it reject you?', 'Webmail. The laptop itself accepted the new password.')] },
    pending: (w) => {
      const a = w.services['sso']!;
      const stale = Object.entries(a.cache).some(([id, c]) => w.users[id] && c.version !== w.users[id]!.pwdVersion && w.now - c.at < Number(a.active['cacheTtlMin']) * 60);
      if (stale || !a.running) return 'They keep getting locked. The gateway is still sending old passwords.';
      const locked = ['d.osei', 'h.boyd', 'r.kapoor', 'l.ferreira'].filter((id) => w.users[id]!.locked);
      return locked.length ? `Better, but these are still locked: ${locked.map((i) => nameOf(w, i)).join(', ')}.` : undefined;
    },
    grade: (w, t) => {
      const a = w.services['sso']!.active;
      const first = !w.tickets.some((x) => x.shift === 5 && x.id !== t.id && x.status !== 'open' && x.status !== 'in_progress' && x.def === 'boardpack');
      return [
        [true, 5, 'Everyone affected can work again.'],
        Number(a['cacheTtlMin']) <= 60 && a['clearOnPasswordChange'] === true ? [true, 3, 'You reversed the faulty change, so it will stay fixed.'] : [false, -3, 'The cache was emptied but the bad setting is still there.'],
        first ? [true, 2, 'You put the widest outage first.'] : [false, -2, 'The board pack was printed while four people could not work.'],
      ];
    },
    colleague: (w) => fixSso(w),
  },
  {
    id: 'boardpack', shift: 5, title: 'CEO cannot print the board pack', requester: 'r.ashworth', priority: 'P3', sla: 150,
    body: 'The floor 3 printer is ignoring me. I would like this sorted immediately please. Rowan',
    setup: (w) => jamPrinter(w, 'PRN-3F', [['z.park', 'poster-A0.pdf'], ['r.ashworth', 'Board-pack.pdf']]),
    chat: { 'r.ashworth': [ask('when', 'When do you need it?', 'The meeting is at four, so before then. I suppose that leaves some time.')] },
    pending: (w) => (w.prints['PRN-3F']!.jobs.length ? 'Still nothing from the printer.' : undefined),
    grade: (w, t) => (did(w, t, (e) => e.text.startsWith('All jobs on PRN-3F')) ? [[true, 2, 'It prints.'], [false, -2, 'The board pack was deleted along with the blocked job.']] : [[true, 4, 'The board pack printed in good time.']]),
    colleague: (w) => { w.prints['PRN-3F']!.jobs = []; },
  },
  {
    id: 'lostphone', shift: 5, title: 'Sales director lost his phone at the airport', requester: 'a.baptiste', priority: 'P1', sla: 90,
    body: 'Left my phone in a taxi. It has my work mail and it approves my sign-ins. Calling from a borrowed phone. Andre',
    when: (w) => (w.career!.track ?? 'support') === 'support',
    setup: (w) => { w.sessions.push({ id: nextId(w, 'SES'), userId: 'a.baptiste', kind: 'webmail', ip: '192.0.2.88', origin: 'Mobile network', startedAt: w.now - DAY, active: true, reads: 40 }); },
    chat: { 'a.baptiste': [ask('lock', 'Does the phone have a screen lock?', 'Yes, a short code. My daughter guessed it once.')], 'r.ashworth': [ask('andre', 'Is Andre travelling today?', 'Yes, he flew out this morning. He messaged me from the gate.')] },
    pending: (w, t) => {
      if (w.sessions.some((s) => s.userId === 'a.baptiste' && s.active)) return 'The lost phone can still open my mail.';
      if (w.users['a.baptiste']!.mfa.some((m) => m.id === 'mfa-a.baptiste')) return 'The lost phone can still approve sign-ins.';
      return w.users['a.baptiste']!.pwdSetAt < t.openedAt ? 'I would feel better with a new password.' : undefined;
    },
    grade: (_w, t) => [
      [true, 5, 'The lost phone can no longer read mail or approve sign-ins.'],
      t.verified === 'strong' ? [true, 3, 'You confirmed it was Andre, even though he was in a hurry.'] : [false, -5, 'You changed a director\'s account for an unverified caller.'],
    ],
    colleague: (w) => { const u = w.users['a.baptiste']!; endSessions(w, u.id); u.mfa = []; changePassword(w, u, 'j.reed', true); },
  },
  {
    id: 'radiusdown', shift: 5, title: 'Wi-Fi sign-in fails across the building', requester: 'n.feld', priority: 'P1', sla: 75,
    body: 'No phone in Engineering can join the Wi-Fi since the patches went in last night. Cabled laptops are fine. Naomi',
    when: (w) => w.career!.track === 'systems',
    setup: radiusDown,
    chat: { 'n.feld': [ask('scope', 'Is it only Engineering?', 'No, I asked around. All floors, everyone on Wi-Fi.')] },
    pending: (w) => (w.services['radius']!.running ? undefined : 'Still no Wi-Fi.'),
    grade: (w) => [
      [true, 5, 'Wi-Fi sign-ins work on every floor.'],
      w.services['radius']!.autoStart ? [true, 4, 'You set the service to start by itself, so the next reboot will not break it.'] : [false, -3, 'The service is still set to stay off after a restart. It will fail again at the next patch.'],
    ],
    colleague: (w) => { w.services['radius']!.running = true; w.services['radius']!.autoStart = true; },
  },
  {
    id: 'floordown', shift: 5, title: 'Floor 2 is offline', requester: 'g.pugh', priority: 'P1', sla: 60,
    body: 'Nobody on floor 2 has a connection. Cable, Wi-Fi, printer, all dead. Gareth',
    when: (w) => w.career!.track === 'network',
    setup: floorDown,
    chat: { 'g.pugh': [ask('others', 'Do other floors work?', 'I walked up to three and it is fine there. So it is just us.')], 'c.ortiz': [ask('works', 'Was there any building work on floor 2?', 'No, but Kyle used to have a maintenance script that shut ports on Fridays. Perhaps it is still running?')] },
    pending: (w) => (w.ports[w.devices['SW-2F']!.portId!]!.enabled ? undefined : 'Floor 2 is still dark.'),
    grade: (w, t) => [
      [true, 6, 'Floor 2 is back online.'],
      did(w, t, (e) => e.log === 'audit' && e.text.startsWith('Traced')) ? [true, 3, 'You followed the path and found the uplink instead of guessing.'] : [false, 0, 'A trace from any floor 2 laptop would have shown the uplink at once.'],
    ],
    colleague: (w) => { w.ports[w.devices['SW-2F']!.portId!]!.enabled = true; },
  },
  {
    id: 'spray', shift: 5, title: 'VPN sign-in failures against many accounts', requester: 'h.sato', priority: 'P1', sla: 90,
    body: 'I am at the conference and my phone is lighting up. Someone outside is trying passwords against our VPN. Please stop it for good, not just one address. Hana',
    when: (w) => w.career!.track === 'security',
    setup: (w) => {
      startGuessing(w, '', ['g.lindholm', 'o.tran', 'b.costa', 'j.eriksen', 'f.moreau']);
      Object.values(w.clients).filter((c) => c.hostile).forEach((c) => (c.everySec = 420));
    },
    chat: { 'h.sato': [ask('managed', 'Do staff use their own devices on the VPN?', 'No. Company laptops only. The gateway could enforce that, but nobody ever switched it on.')] },
    pending: (w) => (w.fw.managedOnly || w.attack?.gaveUp ? undefined : 'I still see attempts reaching our sign-in server.'),
    grade: (w) => [
      [true, 5, 'The guessing no longer reaches any account.'],
      w.fw.managedOnly ? [true, 4, 'Requiring managed devices closes this door for every address, not only today\'s.'] : [false, 0, 'You chased each address in turn. A device rule would have ended it at once.'],
    ],
    colleague: (w) => { w.fw.managedOnly = true; },
  },
];
const defOf = (id: string) => DEFS.find((d) => d.id === id);
export const ticketDef = defOf;

function fixSso(w: World) {
  const s = w.services['sso']!;
  Object.assign(s.config, { cacheTtlMin: 15, clearOnPasswordChange: true });
  s.active = { ...s.config };
  s.cache = {};
  s.running = true;
  ['d.osei', 'h.boyd', 'r.kapoor', 'l.ferreira'].forEach((id) => { w.users[id]!.locked = false; w.users[id]!.badPwd = 0; });
}

export function addUser(w: World, name: string, title: string, dept: string, groups: string[], floor: 1 | 2 | 3 = 1): string {
  const parts = name.toLowerCase().replace(/[^a-z ]/g, '').trim().split(/\s+/);
  const stem = `${parts[0]![0]}.${parts[parts.length - 1]!}`;
  let id = stem;
  for (let i = 2; w.users[id]; i++) id = `${stem}${i}`;
  w.users[id] = {
    id, name, title, dept, floor, employeeNo: `NB${1400 + Object.keys(w.users).length}`, ext: '-', kind: 'employee', enabled: true, locked: false,
    badPwd: 0, pwdVersion: 1, pwdSetAt: w.now, mustChange: true, groups: [...groups], mfa: [], rules: [],
  };
  return id;
}

export const shiftTickets = (w: World) => w.tickets.filter((t) => t.shift === w.career?.shift);
export function shiftRoles(w: World): RoleId[] {
  const s = shiftDef(w.career!.shift);
  const extra = shiftTickets(w).map((t) => defOf(t.def)?.extra).filter((r): r is RoleId => !!r);
  return [...new Set([...s.roles, ...extra])];
}

export function careerContacts(w: World): string[] {
  const c = w.career!;
  const ids = [shiftDef(c.shift).supervisor];
  if (c.phase === 'working') for (const t of shiftTickets(w)) ids.push(...Object.keys(defOf(t.def)?.chat ?? {}));
  return [...new Set(ids)];
}
export function careerChat(w: World, npc: string): ChatOption[] {
  const c = w.career!;
  const out: ChatOption[] = [];
  if (c.phase === 'working') for (const t of shiftTickets(w)) out.push(...(defOf(t.def)?.chat[npc] ?? []).map((o) => ({ ...o, id: `${t.def}.${o.id}` })));
  if (npc === shiftDef(c.shift).supervisor) {
    out.push({ id: 'advice', label: 'What would you look at first?', group: 'Ask', run: (x) => {
      const open = shiftTickets(x).filter((t) => t.status === 'open' || t.status === 'in_progress');
      const order = [...open].sort((a, b) => a.priority.localeCompare(b.priority) || a.due - b.due)[0];
      return { text: order ? `${order.id}, "${order.title}". ${ADVICE[order.def] ?? 'Read it twice and ask the requester a question.'}` : 'You are done. Close the shift when you are ready.' };
    } });
  }
  return out;
}
const ADVICE: Record<string, string> = {
  forgot: 'Call him back on his directory extension, then reset. And think about every device that stores his password.',
  printer: 'Look at the print queue under Servers. Usually one document blocks the rest.',
  cfo: 'Pressure and secrecy are warning signs. Call Elena on the number we already have.',
  newhire: 'Ask what the job needs. Never copy a director.',
  disk: 'Open Storage on FS01 and read the notes. Temp folders first, never archives.',
  leaver: 'Check Scheduled tasks for anything running as Kyle before you disable him. Then end his sessions.',
  boardroom: 'Trace AP-3F-BOARD and read the port it hangs on.',
  rogue: 'Trace the DHCP server address, 192.168.1.1. Then shut that one port.',
  guestfw: 'Use the flow test in the firewall tab. It tells you which rule matched.',
  backupfail: 'Change the run-as account on Nightly-Backup, then run it once.',
  restore: 'Storage on FS01 can restore a folder, as long as the backup job is healthy.',
  diskagain: 'Same folder list as before. Temp files first.',
  queue: 'Open the events under each alert. Then ask the person, if there is one.',
  phish: 'Mail trace shows who clicked and who typed a password. Those are different problems.',
  beacon: 'A slow laptop and a new program. Check the endpoint events, then isolate that one machine.',
  cfotakeover: 'End the sessions, reset the password, then check her inbox rules.',
  leavervpn: 'Disable him and end his sessions. Both.',
  ssofault: 'They share a gateway. Read the SSO01 log, then its settings. Config needs a restart to load.',
  boardpack: 'It is due at four. Fix the outage first.',
  lostphone: 'He cannot answer his own phone. His manager can confirm him.',
  radiusdown: 'Services on NPS01. Look at the startup type as well.',
  floordown: 'Trace any floor 2 laptop and read where the path breaks.',
  spray: 'Blocking addresses is whack-a-mole. Look at the VPN policy.',
};

export function startShift(w: World) {
  const c = w.career!;
  const s = shiftDef(c.shift);
  skipTo(w, EPOCH + (c.shift - 1) * DAY + 9 * HOUR);
  c.phase = 'working';
  c.repStart = c.rep;
  c.grades = [];
  c.coached = [];
  w.notices = [];
  w.role = c.track && c.shift === 5 ? TRACKS.find((t) => t.id === c.track)!.role : s.roles[0]!;
  const last = c.reviews[c.reviews.length - 1];
  say(w, s.supervisor, s.supervisor, `Morning, ${c.player.name.split(' ')[0]}. ${s.brief}${last && last.repAfter < last.repBefore ? ' I read the notes from your last shift. Today is a fresh start.' : ''}`);
  for (const d of DEFS.filter((x) => x.shift === c.shift && (!x.when || x.when(w)))) {
    d.setup(w);
    w.tickets.push({ id: nextId(w, 'REQ'), def: d.id, title: d.title, body: d.body, requester: d.requester, priority: d.priority, openedAt: w.now, due: w.now + d.sla * MIN, status: 'open', notes: [], reopened: 0, shift: c.shift });
  }
  w.alerts.filter((a) => !a.verdict && a.shift === undefined).forEach((a) => (a.shift = c.shift));
  journal(w, 'world', `Shift ${c.shift} started: ${s.title}.`);
  notify(w, `Shift ${c.shift}: ${s.title}`, `${shiftTickets(w).length} tickets are waiting.`, 'info', 'career');
}

function gradeTicket(w: World, t: Ticket, lines: Line[]) {
  const c = w.career!;
  const late = w.now > t.due;
  const all: Line[] = [...lines, ...(late ? [[false, -2, 'It took longer than the target time.'] as Line] : []), ...(t.reopened ? [[false, -2 * t.reopened, `Marked as solved ${count(t.reopened, 'time')} before it was.`] as Line] : [])];
  const rep = all.reduce((n, l) => n + l[1], 0);
  c.rep = Math.max(0, Math.min(100, c.rep + rep));
  const g: Grade = { ticketId: t.id, title: t.title, rep, lines: all.map(([good, , text]) => ({ good, text })) };
  c.grades.push(g);
  notify(w, rep >= 0 ? `${t.id} closed, reputation +${rep}` : `${t.id} closed, reputation ${rep}`, all[0]![2], rep >= 0 ? 'good' : 'bad', 'career');
}

export function resolveCareer(w: World, t: Ticket) {
  const d = defOf(t.def)!;
  const why = d.pending(w, t);
  if (why) {
    t.reopened++;
    t.status = 'in_progress';
    say(w, t.requester, t.requester, why);
    notify(w, `${t.id} came back`, why, 'warn', 'tickets');
    return { ok: false, message: `Not solved yet: ${why}` };
  }
  t.status = 'resolved';
  gradeTicket(w, t, d.grade(w, t));
  if (t.def !== 'cfo') say(w, t.requester, t.requester, `Thank you, that is sorted.`);
  return { ok: true, message: '' }; // the grade notice already says so
}

export function escalateCareer(w: World, t: Ticket, team: string) {
  const d = defOf(t.def)!;
  t.status = 'escalated';
  if (d.escalateTo === team) {
    gradeTicket(w, t, d.grade(w, t));
    return { ok: true, message: `${t.id} handed to ${team}. Good call.` };
  }
  d.colleague(w);
  gradeTicket(w, t, [[false, -4, `You passed this to the ${team} team. A colleague finished it.`]]);
  return { ok: true, message: `${t.id} passed on. A colleague will finish it.` };
}

export function endShift(w: World) {
  const c = w.career!;
  const before = c.repStart;
  for (const t of shiftTickets(w).filter((x) => x.status === 'open' || x.status === 'in_progress')) {
    defOf(t.def)!.neglect?.(w);
    t.status = 'escalated';
    gradeTicket(w, t, [[false, -7, 'Left open at the end of the shift.']]);
  }
  if (c.coached.length) {
    const cost = Math.min(4, c.coached.length);
    c.rep = Math.max(0, c.rep - cost);
    c.grades.push({ ticketId: 'coaching', title: 'Supervisor stepped in', rep: -cost, lines: [{ good: false, text: `${firstName(w, shiftDef(c.shift).supervisor)} stopped ${count(c.coached.length, 'risky action')} before harm was done.` }] });
  }
  const delta = c.rep - before;
  const earned = c.grades.reduce((n, g) => n + g.rep, 0); // reputation is capped, the work is not
  const quote = earned >= 14 ? 'Excellent work. I would leave you alone with this any day.'
    : earned >= 6 ? 'Solid shift. A few things to tighten up, and you know which ones.'
      : earned >= 0 ? 'You got through it. Read the notes below and slow down on the risky steps.'
        : 'That was a rough one. Go through the notes with me, then try again tomorrow.';
  c.reviews.push({ shift: c.shift, grades: c.grades, repBefore: before, repAfter: c.rep, quote });
  c.phase = 'review';
  journal(w, delta >= 0 ? 'good' : 'bad', `Shift ${c.shift} finished with reputation ${c.rep}.`);
}

export function continueCareer(w: World) {
  const c = w.career!;
  const eligible = !c.promotedAt && c.rep >= PROMOTION_REP && c.shift >= 4;
  if (eligible) {
    c.phase = 'promotion';
    say(w, 'v.lindqvist', 'v.lindqvist', `${c.player.name.split(' ')[0]}, all four team leads spoke up for you. I would like to offer you a permanent role. Which direction do you want to take?`);
    return;
  }
  if (c.shift >= 5) { c.phase = 'finished'; return; }
  c.shift++;
  c.phase = 'ready';
}

export function specialize(w: World, track: Track) {
  const c = w.career!;
  const t = TRACKS.find((x) => x.id === track)!;
  c.track = track;
  c.title = t.title;
  c.promotedAt = w.now;
  journal(w, 'good', `Promoted to ${t.title}.`);
  notify(w, 'Promotion', `You are now ${t.title}.`, 'good', 'career');
  if (c.shift >= 5) { c.phase = 'finished'; return; }
  c.shift++;
  c.phase = 'ready';
}

/** The supervisor stops a risky action once. Doing it again anyway goes ahead and costs reputation. */
export function coach(w: World, a: Action): { key: string; text: string } | undefined {
  if (!supervised(w) || w.career?.phase !== 'working') return undefined;
  const shiftNo = w.career.shift;
  if (a.type === 'resetPassword' && w.role === 'helpdesk') {
    const t = shiftTickets(w).find((x) => x.requester === a.userId);
    if (t?.verified !== 'strong') return { key: `reset:${a.userId}`, text: `Hold on. How do we know this is really ${firstName(w, a.userId)}? Do a strong identity check in the ticket first.` };
  }
  if (a.type === 'cleanFolder') {
    const f = w.devices[a.hostId]?.folders?.find((x) => x.id === a.folderId);
    if (f && !f.safe) return { key: `folder:${f.id}`, text: `Stop there. ${f.path} is marked "${f.note}". Are you sure anybody can live without it?` };
  }
  if (a.type === 'createUser') {
    const extra = a.groups.filter((g) => !['Staff', a.dept].includes(g));
    if (extra.length) return { key: 'newuser', text: `Before you create that: does a ${a.title || 'new starter'} need ${extra.join(' and ')}? Ask what the job involves.` };
  }
  if (a.type === 'setEnabled' && !a.enabled && w.users[a.userId]?.kind === 'employee' && shiftNo < 4) return { key: `disable:${a.userId}`, text: `Check the name again. ${nameOf(w, a.userId)} still works here.` };
  if (a.type === 'setEnabled' && !a.enabled && a.userId === 'k.brandt' && w.tasks['nightly-backup']!.runAs === 'k.brandt') return { key: 'kyle', text: "One question first: does anything still run under Kyle's account? Look at the scheduled tasks." };
  if (a.type === 'port' && a.enabled === false) {
    const p = w.ports[a.portId];
    if (p && p.deviceId !== 'UNKNOWN-1') return { key: `port:${p.id}`, text: `Careful. ${p.id} is "${p.desc}". Shutting it cuts them off.` };
  }
  if (a.type === 'fwRule' && !a.enabled && a.ruleId !== 'fw-15') return { key: `fw:${a.ruleId}`, text: 'That rule looks normal to me. Use the flow test to see which rule really matches guest traffic.' };
  if (a.type === 'isolate' && a.isolated) {
    const d = w.devices[a.deviceId];
    if (d && d.ownerId !== 'b.carver') return { key: `iso:${d.id}`, text: `What evidence do we have against ${d.id}? Isolating it stops somebody's work.` };
  }
  return undefined;
}
