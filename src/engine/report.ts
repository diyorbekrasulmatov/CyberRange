import type { Action, CaseFact, CauseId, Evidence, ReportFields, World } from './types';
import { CAUSES, EXPOSURES, phoneClient, ROOT_CAUSES, SCOPES } from './causes';
import { SARAH } from './faults';
import { clock, nameOf } from './core';

/**
 * Closing reports. The structured fields are compared with what really happened in the case.
 * The written summary only has to name concrete facts. No sentence is ever matched as a whole.
 */
type Claim = { id: string; label: string };

export const REPORT_ACTIONS: { area: string; items: Claim[] }[] = [
  { area: 'Account', items: [
    { id: 'identity', label: "Confirmed Sarah's identity with a strong check" },
    { id: 'unlocked', label: "Unlocked Sarah's account" },
    { id: 'others-unlocked', label: 'Unlocked other affected accounts' },
    { id: 'password-reset', label: "Reset Sarah's password" },
    { id: 'policy-changed', label: 'Changed the lockout policy' },
  ] },
  { area: 'Phone and Wi-Fi', items: [
    { id: 'phone-updated', label: "Had the saved Wi-Fi password on Sarah's phone updated" },
    { id: 'phone-blocked', label: "Blocked Sarah's phone from Wi-Fi" },
  ] },
  { area: 'Servers', items: [
    { id: 'task-account', label: 'Moved the ledger task to a service account' },
    { id: 'task-password', label: 'Updated the password stored in the ledger task' },
    { id: 'task-disabled', label: 'Disabled the ledger task' },
    { id: 'sso-settings', label: "Corrected the SSO gateway's settings and restarted it" },
    { id: 'sso-flush', label: "Cleared the SSO gateway's credential cache" },
  ] },
  { area: 'Containment', items: [
    { id: 'sessions-ended', label: "Ended Sarah's open sessions" },
    { id: 'mfa-removed', label: 'Removed an unknown sign-in approval device' },
    { id: 'rule-removed', label: 'Removed an inbox rule' },
    { id: 'vpn-managed', label: 'Limited VPN sign-in to managed devices' },
    { id: 'ip-blocked', label: 'Blocked an outside address' },
    { id: 'declared', label: 'Declared a security incident' },
  ] },
];
export const REPORT_CHECKS: Claim[] = [
  { id: 'watch', label: 'The 15-minute watch passed' },
  { id: 'user', label: 'Sarah confirmed that she can sign in' },
  { id: 'alerts', label: 'Every alert about Sarah has a verdict' },
];
const ALL_ACTIONS = REPORT_ACTIONS.flatMap((g) => g.items);
export const claimLabel = (id: string) => [...ALL_ACTIONS, ...REPORT_CHECKS].find((x) => x.id === id)?.label ?? id;

/** What removes each cause. Every group needs one of its actions. */
const REMEDY: Record<CauseId, string[][]> = {
  wifi: [['phone-updated', 'phone-blocked']],
  task: [['task-account', 'task-password', 'task-disabled']],
  sso: [['sso-settings', 'sso-flush']],
  intrusion: [['sessions-ended'], ['vpn-managed', 'ip-blocked']],
};
/** Actions worth reporting when they happened. */
const NOTABLE: Record<CauseId, string[]> = {
  wifi: ['phone-updated', 'phone-blocked', 'unlocked'],
  task: ['task-account', 'task-password', 'task-disabled', 'unlocked'],
  sso: ['sso-settings', 'sso-flush', 'unlocked', 'others-unlocked'],
  intrusion: ['sessions-ended', 'mfa-removed', 'rule-removed', 'vpn-managed', 'ip-blocked', 'declared', 'unlocked'],
};
/** Clues that point at one cause and no other. The lockout event alone only names a messenger. */
const PROOF: Record<CauseId, string[]> = { wifi: ['radius', 'client'], task: ['batch', 'record'], sso: ['cache', 'config'], intrusion: ['vpn', 'success', 'persist', 'session'] };
const isCause = (id: string): id is CauseId => id in CAUSES;

// ---- The record: what the player really did ----

const good = (w: World, id: CauseId) => CAUSES[id].fix(w).state === 'fixed';
/** Called after every successful action of a case. `phoneBefore` is the password version Sarah's phone held before it. */
export function recordFacts(w: World, a: Action, phoneBefore: number) {
  const add = (id: string) => (w.case!.facts ??= []).push({ id, t: w.now, role: w.role });
  const sarah = 'userId' in a && a.userId === SARAH;
  switch (a.type) {
    case 'verifyIdentity': if (a.method === 'callback' || a.method === 'manager') add('identity'); break;
    case 'unlock': add(sarah ? 'unlocked' : 'others-unlocked'); break;
    case 'cmd': {
      const id = /^unlock-adaccount\s+(\S+)/i.exec(a.line.trim())?.[1]?.toLowerCase();
      if (id) add(id === SARAH ? 'unlocked' : 'others-unlocked');
      if (/^restart-service\s+sso$/i.test(a.line.trim())) settings(w, add);
      if (/^block\s/i.test(a.line.trim())) add('ip-blocked');
      break;
    }
    case 'resetPassword': if (sarah) add('password-reset'); break;
    case 'policy': add('policy-changed'); break;
    case 'isolate': if (a.isolated && a.deviceId === phoneClient(w).deviceId) add('phone-blocked'); break;
    case 'task': if (a.taskId === 'ledger-sync') {
      if (a.op === 'runAs' && w.users[a.runAs ?? '']?.kind === 'service') add('task-account');
      if (a.op === 'updatePassword') add('task-password');
      if (a.op === 'disable') add('task-disabled');
    } break;
    case 'serviceConfig': if (a.serviceId === 'sso') add('sso-config'); break;
    case 'service': if (a.serviceId === 'sso') {
      if (a.op === 'flush') add('sso-flush');
      if (a.op === 'restart' || a.op === 'start') settings(w, add);
    } break;
    case 'revokeSessions': if (sarah) add('sessions-ended'); break;
    case 'removeMfa': if (a.mfaId.startsWith('mfa-x-')) add('mfa-removed'); break;
    case 'removeRule': add('rule-removed'); break;
    case 'vpnPolicy': if (a.managedOnly) add('vpn-managed'); break;
    case 'blockIp': if (a.blocked) add('ip-blocked'); break;
    case 'declareIncident': add('declared'); break;
  }
  if (phoneBefore !== w.users[SARAH]!.pwdVersion && phoneClient(w).version === w.users[SARAH]!.pwdVersion) add('phone-updated');
}
const settings = (w: World, add: (id: string) => void) => { if (did(w, 'sso-config') && good(w, 'sso')) add('sso-settings'); };

const facts = (w: World): CaseFact[] => w.case?.facts ?? [];
/** The last time something was done, or nothing when it never was. */
export const did = (w: World, id: string): CaseFact | undefined => [...facts(w)].reverse().find((f) => f.id === id);
export function checked(w: World, id: string): boolean {
  const c = w.case!;
  if (id === 'watch') return c.watch?.status === 'passed';
  if (id === 'user') return !!c.confirmedSignIn && !w.users[SARAH]!.locked;
  const mine = w.alerts.filter((a) => a.userId === SARAH);
  return id === 'alerts' && mine.length > 0 && mine.every((a) => a.verdict);
}

// ---- The written summary ----

/** Many ways to name the same thing. Words that fit any ticket, such as "problem" or "resolved", are left out on purpose. */
const SUBJECT: Record<string, RegExp> = {
  wifi: /\b(phones?|mobile|handset|smartphone|cell ?phone|wi-?fi|wireless|wlan|access point)\b/,
  task: /\b(tasks?|jobs?|scheduled|scheduler|batch|export|sync|ledger|script|unattended)\b/,
  sso: /\b(sso|single sign[- ]on|gateway|cached?|caching|portal|webmail|chg-?\d+)\b/,
  intrusion: /\b(intru\w+|attack\w*|outsiders?|hackers?|compromis\w+|takeover|unauthori[sz]ed|vpn|stolen|third party|someone else|somebody else|malicious|breach\w*)\b/,
  typo: /\b(typos?|mis-?typ\w+|typed (it )?wrong|misspel\w+)\b/,
  policy: /\b(policy|threshold|too strict)\b/,
};
const DID = /\b(updat\w+|chang\w+|replac\w+|re-?enter\w*|enter\w+|typed|retyped|mov\w+|switch\w+|point\w+|assign\w+|restor\w+|revert\w+|roll\w* back|reset|restart\w*|remov\w+|delet\w+|end(ed|ing)|revok\w+|block\w+|unlock\w*|releas\w+|disabl\w+|clear\w+|flush\w*|requir\w+|restrict\w+|limit\w+|correct\w+|set|clos(ed|ing) (her|the|all|every)|kick\w+|cut off|contain\w+|sign\w+ out|now (runs?|uses?|has|holds?|works? with|signs? in with)|no longer (runs?|uses?|has|holds?|sends?)|swapp\w+|migrat\w+|gave (it|her|him))\b/;
const PROVEN = /\b(watch\w*|monitor\w*|observ\w+|verif\w+|confirm\w+|tested|checked|(15|fifteen)|quarter of an hour|signs? in|signed in|logs? in|logged in|(no|without|zero) (\w+ )?(more|further|new|failed|failures?|lockouts?|errors?|rejections?)|stay\w* (unlocked|quiet|clean|open)|(is|was|has been|remained?) (quiet|stable)|held|holds|holding)\b/;
/** Everyday words of the ticket itself. Naming them says nothing about this case. */
const COMMON = new Set(['sarah', 'mitchell', 's.mitchell', 'account', 'accounts', 'password', 'passwords', 'locked', 'lockout', 'lockouts', 'sign', 'signed', 'failed', 'failure', 'user', 'server', 'domain', 'statement', 'alert', 'repeated', 'status', 'trace', 'path', 'healthy', 'with', 'from', 'that', 'this', 'after', 'runs', 'event', 'reason', 'wrong', 'owner', 'last', 'have', 'been', 'was', 'about', 'there', 'where', 'then', 'only', 'just', 'fine', 'before', 'name', 'every', 'result', 'created', 'minutes', 'case', 'issue', 'problem', 'fixed', 'resolved', 'everything', 'should', 'good', 'time', 'morning', 'today', 'system', 'systems', 'access', 'change', 'changed', 'caller', 'computer', 'windows', 'service', 'running', 'source', 'internal', 'connected', 'works', 'working', 'again', 'does', 'still', 'other', 'else', 'told', 'when', 'what', 'under', 'into', 'more', 'than', 'they', 'your', 'type', 'typed', 'network', 'laptop']);
const words = (s: string) => s.toLowerCase().match(/[a-z0-9][a-z0-9.:'-]*[a-z0-9]|[a-z0-9]/g) ?? [];

export interface SummaryRead { subjects: string[]; names: string[]; action: boolean; proof: boolean; distinct: number }
/** Finds the facts a summary names: systems and addresses from the linked evidence, the source, an action and a check. */
export function readSummary(text: string, linked: Evidence[]): SummaryRead {
  const low = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
  const mine = new Set(words(low));
  const known = new Set(linked.flatMap((e) => words(`${e.title} ${e.detail}`)).filter((t) => t.length > 3 && /[a-z]/.test(t) && !COMMON.has(t)
    && (/\d/.test(t) || t.includes('-') || t.includes('.'))).concat(linked.flatMap((e) => words(e.detail).filter((t) => /^\d+\.\d+\.\d+\.\d+$/.test(t)))));
  return {
    subjects: Object.keys(SUBJECT).filter((k) => SUBJECT[k]!.test(low)),
    names: [...known].filter((k) => mine.has(k)),
    action: DID.test(low), proof: PROVEN.test(low), distinct: mine.size,
  };
}
const SUBJECT_WORDS: Record<string, string> = { wifi: 'a phone or the Wi-Fi', task: 'a scheduled task', sso: 'the sign-in gateway', intrusion: 'an outsider', typo: 'mistyping', policy: 'the lockout policy' };

// ---- Review before closing ----

export const cleanReport = (w: World, a: Partial<ReportFields>): ReportFields => ({
  rootCause: a.rootCause ?? '', scope: a.scope ?? '', exposure: a.exposure ?? '',
  evidenceIds: [...new Set(a.evidenceIds ?? [])].filter((id) => w.evidence.some((e) => e.id === id)),
  actions: [...new Set(a.actions ?? [])].filter((id) => ALL_ACTIONS.some((x) => x.id === id)),
  verification: [...new Set(a.verification ?? [])].filter((id) => REPORT_CHECKS.some((x) => x.id === id)),
  summary: (a.summary ?? '').trim().slice(0, 2000),
});
const linkedOf = (w: World, r: ReportFields) => w.evidence.filter((e) => r.evidenceIds.includes(e.id));
const shows = (list: Evidence[], ...clues: string[]) => list.some((e) => e.clue && clues.includes(e.clue));
const proofFor = (cause: CauseId) => CAUSES[cause].clues.filter((c) => PROOF[cause].includes(c.id)).flatMap((c) => c.match);

/** People locked through the same caller as Sarah, read from the event log. */
function alsoLocked(w: World): string[] {
  const locks = w.events.filter((e) => e.code === 4740);
  const callers = new Set(locks.filter((e) => e.userId === SARAH).map((e) => e.fields['Caller computer']));
  return [...new Set(locks.filter((e) => e.userId !== SARAH && callers.has(e.fields['Caller computer'])).map((e) => e.userId!))];
}

/**
 * `blocks` are gaps and claims the case record contradicts: the report cannot be filed like that.
 * `warnings` are weak or conflicting reasoning. The player may still file, because a wrong conclusion is theirs to make.
 * Neither ever says which cause is right.
 */
export function reviewReport(w: World, r: ReportFields): { blocks: string[]; warnings: string[] } {
  const blocks: string[] = [];
  const warnings: string[] = [];
  const linked = linkedOf(w, r);
  const read = readSummary(r.summary, linked);

  if (!linked.length) blocks.push('Evidence: link at least one pinned record that supports your conclusion.');
  if (!r.actions.length) blocks.push('Actions: select what was done about it.');
  for (const id of r.actions) if (!did(w, id)) blocks.push(`Actions: "${claimLabel(id)}" is not in the case record.`);
  if (!r.verification.length) blocks.push('Verification: select how you know that the fix holds.');
  for (const id of r.verification) if (!checked(w, id)) blocks.push(`Verification: "${claimLabel(id)}" is not in the case record.`);
  if (read.distinct < 8) blocks.push('Summary: write at least one full sentence of your own.');
  else if (!read.subjects.length && !read.names.length) blocks.push('Summary: this would fit any ticket. Name the device, system, address or person your evidence points to.');

  const cause = r.rootCause;
  if (linked.length && !(isCause(cause) && shows(linked, ...proofFor(cause)))) {
    warnings.push(`Evidence: nothing you linked shows directly that the cause was "${ROOT_CAUSES.find((x) => x.id === cause)?.label ?? cause}". Link the record that does, or reconsider.`);
  }
  if (r.actions.length && isCause(cause) && !REMEDY[cause].every((g) => g.some((id) => r.actions.includes(id)))) {
    warnings.push('Actions: the ones you selected do not remove the cause you named. Unlocking an account treats the symptom.');
  }
  const others = alsoLocked(w);
  if (r.scope === 'single' && others.length) warnings.push('Scope: the log shows other accounts locked through the same caller computer.');
  if (r.scope === 'several' && !others.length) warnings.push("Scope: the log shows no other account locked through Sarah's caller computer.");
  if ((r.scope === 'compromise') !== (cause === 'intrusion')) warnings.push('Scope and cause disagree. A confirmed compromise means that someone else used the account.');
  if (r.scope === 'compromise' && !shows(linked, 'vpn-success', 'rogue-session', 'rogue-persist', 'mail-access')) warnings.push('Scope: a confirmed compromise needs proof that somebody got in, not only that they tried.');
  if (r.exposure === 'confirmed' && !shows(linked, 'rogue-session', 'mail-access')) warnings.push('Data exposure: link the record that shows an outsider reading the mailbox.');
  if (r.exposure === 'none' && r.scope === 'compromise') warnings.push('Data exposure: you confirm a compromise and rule out any exposure. Explain or correct one of them.');
  if (cause === 'intrusion' && !w.case!.declared) warnings.push('You name an intruder, but no security incident has been declared.');
  const late = w.case!.watch && r.actions.map((id) => did(w, id)).find((f) => f && f.id !== 'identity' && f.id !== 'declared' && f.t > w.case!.watch!.startedAt);
  if (r.verification.includes('watch') && late) warnings.push(`Verification: the watch began before "${claimLabel(late.id)}" at ${clock(late.t)}, so it does not test that change.`);
  if (read.distinct >= 8 && (read.subjects.length || read.names.length)) {
    if (cause && !read.subjects.includes(cause)) {
      const other = read.subjects[0];
      warnings.push(other ? `Summary: it describes ${SUBJECT_WORDS[other]}, but the cause you selected is about ${SUBJECT_WORDS[cause]}.` : 'Summary: say what caused the lockouts.');
    }
    if (!read.action) warnings.push('Summary: say what was changed to fix it.');
    if (!read.proof) warnings.push('Summary: say how you know that it holds.');
  }
  return { blocks, warnings };
}

// ---- Scoring for the debrief ----

export interface ReportLine { good: boolean; points: number; max: number; text: string }
export interface ReportScore {
  lines: ReportLine[];
  evidence: { title: string; relevant: boolean; why: string }[];
  actions: { label: string; when: string }[];
  omitted: string[];
  checks: string[];
}
export function scoreReport(w: World, r: ReportFields): ReportScore {
  const id = w.config.cause!;
  const cause = CAUSES[id];
  const linked = linkedOf(w, r);
  const read = readSummary(r.summary, linked);
  const clueOf = (e: Evidence) => cause.clues.find((c) => e.clue && c.match.includes(e.clue));
  const evidence = linked.map((e) => { const c = clueOf(e); return { title: e.title, relevant: !!c, why: c?.why ?? 'It does not help to explain this case.' }; });
  const kinds = new Set(linked.map((e) => clueOf(e)?.id).filter((x) => x));
  const direct = PROOF[id].some((p) => kinds.has(p));
  const noise = evidence.filter((e) => !e.relevant).length;
  const ev = Math.max(0, Math.min(direct ? 6 : 2, kinds.size * 2) - Math.min(2, noise));
  const done = NOTABLE[id].filter((x) => did(w, x));
  const told = done.filter((x) => r.actions.includes(x));
  const omitted = done.filter((x) => !r.actions.includes(x));
  const act = done.length ? Math.round((4 * told.length) / done.length) : 0;
  const line = (points: number, max: number, text: string): ReportLine => ({ good: points === max, points, max, text });
  const says = (ok: boolean, yes: string, no: string) => line(ok ? 2 : 0, 2, ok ? yes : no);
  return {
    evidence, omitted: omitted.map(claimLabel), checks: r.verification.map(claimLabel),
    actions: r.actions.map((x) => { const f = did(w, x); return { label: claimLabel(x), when: f ? clock(f.t) : 'not on record' }; }),
    lines: [
      line(ev, 6, !kinds.size ? 'None of the linked evidence explains this case.' : !direct ? 'The linked evidence is relevant, but none of it proves the cause directly.'
        : `${kinds.size} kinds of relevant evidence linked${noise ? `, and ${noise} that did not belong` : ''}.${kinds.size < 3 ? ' Three would make it solid.' : ''}`),
      line(act, 4, omitted.length ? `Actions left out of the report: ${omitted.map(claimLabel).join('; ')}.` : done.length ? 'Every action that mattered is listed, and the case record confirms each one.' : 'Nothing on record dealt with the cause.'),
      says(r.verification.includes('watch') && checked(w, 'watch'), 'The report cites the passed watch.', 'The report does not cite the passed watch.'),
      says(r.verification.includes('user') && !!w.case!.confirmedSignIn, `The report cites ${nameOf(w, SARAH)}'s successful sign-in.`, 'The report does not say that the user could sign in.'),
      says(read.subjects.includes(id), 'The summary names what really caused the lockouts.', 'The summary does not name what really caused the lockouts.'),
      says(read.action, 'The summary says what was changed.', 'The summary does not say what was changed.'),
      says(read.proof, 'The summary says how the fix was checked.', 'The summary does not say how the fix was checked.'),
    ],
  };
}
export const answerLabel = (kind: 'cause' | 'scope' | 'exposure', id: string) =>
  ({ cause: ROOT_CAUSES, scope: SCOPES, exposure: EXPOSURES }[kind].find((x) => x.id === id)?.label ?? 'Not answered');
