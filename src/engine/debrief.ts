import type { World } from './types';
import { CAUSES, EXPOSURES, ROOT_CAUSES, SCOPES, type ClueDef } from './causes';
import { ROLE_NAMES } from './company';
import { count } from './core';
import { scoreReport, type ReportScore } from './report';
import type { ReportFields } from './types';

export interface ScoreLine { good: boolean; points: number; max: number; text: string }
export interface ScoreArea { name: string; points: number; max: number; lines: ScoreLine[] }
export interface Debrief {
  score: number; grade: string; areas: ScoreArea[]; penalties: { text: string; cost: number }[];
  clues: { def: ClueDef; found: boolean; roleName: string }[]; fixNotes: string[]; fixState: 'active' | 'partial' | 'fixed';
  /** Missing for cases closed in version 1.0, which are scored by the rules they were played under. */
  report?: ReportScore;
  answers: { label: string; given: string; right: string; ok: boolean }[];
}
const label = (list: { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? 'Not answered';

export function buildDebrief(w: World): Debrief {
  const cause = CAUSES[w.config.cause!];
  const c = w.case!;
  const t = w.tickets.find((x) => x.def === 'lockout')!;
  const fix = cause.fix(w);
  const line = (cond: boolean, max: number, yes: string, no: string, part?: number): ScoreLine => ({ good: cond, max, points: cond ? (part ?? max) : 0, text: cond ? yes : no });
  const area = (name: string, lines: ScoreLine[]): ScoreArea => ({ name, lines, points: lines.reduce((n, l) => n + l.points, 0), max: lines.reduce((n, l) => n + l.max, 0) });

  const clues = cause.clues.map((def) => ({ def, found: w.evidence.some((e) => e.clue && def.match.includes(e.clue)), roleName: ROLE_NAMES[def.role] }));
  const cl = c.closed;
  const old = !cl?.evidenceIds;
  const report = old ? undefined : scoreReport(w, cl as ReportFields);
  // Points per area. Version 1.0 had no area for the closing report.
  const P = old ? { id: [10, 5], clues: 30, fix: [19, 9, 6, 2], ver: [6, 4], hand: [3, 3, 4] } : { id: [7, 3], clues: 24, fix: [15, 7, 5, 1.7], ver: [5, 3], hand: [2, 3, 3] };
  const each = P.clues / clues.length;
  const withEvidence = new Set(c.handoffs.filter((h) => h.evidenceIds.length).map((h) => h.to));
  const relockCost = Math.min(P.fix[2]!, Math.min(3, c.relocks) * P.fix[3]!);
  const mine = w.alerts.filter((a) => a.userId === 's.mitchell' || a.clue);
  const alertsOk = mine.length > 0 && mine.every((a) => a.verdict === a.truth);
  const intrusion = cause.id === 'intrusion';

  const areas: ScoreArea[] = [
    area('Identity and access', [
      line(t.verified === 'strong', P.id[0]!, 'You confirmed Sarah\'s identity with a strong check.', 'Her identity was never confirmed with a strong check.'),
      line(!c.violations.some((v) => v.id === 'unverified'), P.id[1]!, 'No account was changed before that check.', 'Her account was changed before you knew it was her.'),
    ]),
    area('Investigation', clues.map(({ def, found }) => line(found, each, `Pinned: ${def.title}.`, `Missed: ${def.title}.`))),
    area('Remediation', [
      { good: fix.state === 'fixed', max: P.fix[0]!, points: fix.state === 'fixed' ? P.fix[0]! : fix.state === 'partial' ? P.fix[1]! : 0, text: fix.notes.join(' ') },
      { good: c.relocks === 0, max: P.fix[2]!, points: P.fix[2]! - relockCost, text: c.relocks ? `Sarah was locked out ${count(c.relocks, 'more time')} while you worked.` : 'Sarah was never locked out again.' },
    ]),
    area('Verification', [
      line(c.watch?.status === 'passed', P.ver[0]!, 'A 15-minute watch passed after the fix.', 'No verification watch passed.'),
      line(!!c.confirmedSignIn, P.ver[1]!, 'Sarah confirmed that she can sign in.', 'Nobody asked Sarah whether she could sign in.'),
    ]),
    area('Handoffs', [
      line(withEvidence.has('sysadmin'), P.hand[0]!, 'Systems Admin received evidence with the case.', 'Systems Admin received no evidence with the case.'),
      line(withEvidence.has('network'), P.hand[1]!, 'Network Admin received evidence with the case.', 'Network Admin was not given evidence to work with.'),
      line(withEvidence.has('soc'), P.hand[2]!, 'The SOC received evidence with the case.', 'The SOC had to judge the case without evidence.'),
    ]),
    area(old ? 'Impact and closure' : 'Diagnosis and impact', [
      line(cl?.rootCause === cause.id, 4, 'You named the right cause.', `The recorded cause was wrong. It was: ${label(ROOT_CAUSES, cause.id)}.`),
      line(cl?.scope === cause.scope, 2, 'The scope was right.', `The right scope was: ${label(SCOPES, cause.scope)}.`),
      line(cl?.exposure === cause.exposure, 2, 'The exposure level was right.', `The right exposure level was: ${label(EXPOSURES, cause.exposure)}.`),
      intrusion ? line(!!c.declared, 2, 'You declared a security incident.', 'A confirmed compromise should be declared as a security incident.')
        : line(alertsOk, 2, 'Alerts on this case carry the right verdict.', 'Some alerts on this case were left open or judged wrongly.'),
    ]),
    ...(report ? [area('Closing report', report.lines)] : []),
  ];
  const penalties = [
    ...(c.hintsUsed ? [{ text: `${count(c.hintsUsed, 'hint')} used`, cost: Math.min(10, c.hintsUsed * 2) }] : []),
    ...c.violations.filter((v) => v.id !== 'unverified').map((v) => ({ text: v.text, cost: v.cost })),
    ...(c.fraudSent ? [{ text: 'A fraudulent email reached a supplier while the session was open.', cost: 8 }] : []),
  ];
  const raw = areas.reduce((n, a) => n + a.points, 0) - penalties.reduce((n, p) => n + p.cost, 0);
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const grade = score >= 90 ? 'Outstanding' : score >= 75 ? 'Strong' : score >= 55 ? 'Capable' : score >= 35 ? 'Needs practice' : 'Try this one again';
  return {
    score, grade, areas, penalties, clues, fixNotes: fix.notes, fixState: fix.state, ...(report ? { report } : {}),
    answers: [
      { label: 'Cause', given: label(ROOT_CAUSES, cl?.rootCause ?? ''), right: label(ROOT_CAUSES, cause.id), ok: cl?.rootCause === cause.id },
      { label: 'Scope', given: label(SCOPES, cl?.scope ?? ''), right: label(SCOPES, cause.scope), ok: cl?.scope === cause.scope },
      { label: 'Exposure', given: label(EXPOSURES, cl?.exposure ?? ''), right: label(EXPOSURES, cause.exposure), ok: cl?.exposure === cause.exposure },
    ],
  };
}
