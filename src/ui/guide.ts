import type { RoleId, World } from '../engine/types';
import { ROLE_NAMES } from '../engine/company';
import { shiftDef } from '../engine/career';

/** What the bar above the desktop says. `app` and `arg` open the right place, `role` offers a direct switch. */
export interface Guide { task: string; step: string; app?: string; arg?: string; role?: RoleId }

/** Follows the player's own progress. It never depends on the hidden cause, so it cannot give it away. */
export function guide(w: World): Guide {
  if (w.case) return caseGuide(w);
  if (w.career) return careerGuide(w);
  const broken = Object.values(w.ports).filter((p) => !p.enabled || p.vlan !== p.expectedVlan).length + Object.values(w.users).filter((u) => u.locked).length
    + Object.values(w.services).filter((s) => !s.running).length + Object.values(w.devices).filter((d) => !d.up).length;
  return broken
    ? { task: 'Observe the company', step: 'Something is not right. Follow the effects, or restore a snapshot.', app: 'sandbox' }
    : { task: 'Run your own experiment', step: 'All quiet. Save a snapshot, then inject a fault.', app: 'sandbox' };
}

function caseGuide(w: World): Guide {
  const c = w.case!;
  const task = 'Find what keeps locking Sarah out';
  const t = w.tickets.find((x) => x.def === 'lockout')!;
  if (c.closed) return { task: 'Case closed', step: 'Read what you did well and what you missed.', app: 'debrief' };
  const me = c.engaged.includes(w.role);
  const go = (step: string, role: RoleId[], app: string, arg?: string): Guide => {
    const use = role.includes(w.role) ? undefined : role[0];
    return { task, step: use ? `${step.replace(/\.$/, '')}, as ${ROLE_NAMES[use]}.` : step, ...(use ? { role: use } : { app, ...(arg ? { arg } : {}) }) };
  };
  if (t.verified !== 'strong') return go('Confirm that the caller really is Sarah.', ['helpdesk', 'soc'], 'tickets');
  if (!me) return { task, step: `${ROLE_NAMES[w.role]} is read only. Send this role a handoff to work here.`, app: 'case', arg: 'handoffs' };
  if (!w.evidence.some((e) => e.ref.kind === 'chat')) return { task, step: 'Ask Sarah what changed, and pin what she says.', app: 'chat', arg: 's.mitchell' };
  if (c.engaged.length < 2) return { task, step: 'Hand the case to a role that can read the server logs.', app: 'case', arg: 'handoffs' };
  if (!w.evidence.some((e) => e.ref.kind !== 'chat')) return go('Find the lockout in the logs and pin it.', ['sysadmin', 'soc'], w.role === 'soc' ? 'siem' : 'events');
  if (c.watch?.status === 'running') return { task, step: 'The watch is running. Let the time pass.', app: 'case', arg: 'verify' };
  if (c.watch?.status !== 'passed') {
    return w.users['s.mitchell']!.locked ? go('Fix the source you found, then unlock Sarah.', ['helpdesk', 'sysadmin'], 'directory', 's.mitchell')
      : { task, step: 'Prove that the fix holds with a 15-minute watch.', app: 'case', arg: 'verify' };
  }
  if (!c.confirmedSignIn) return { task, step: 'Ask Sarah to try signing in.', app: 'chat', arg: 's.mitchell' };
  if (!c.engaged.includes('soc')) return { task, step: 'Hand the case to the SOC with your best evidence.', app: 'case', arg: 'handoffs' };
  if (w.alerts.some((a) => a.userId === 's.mitchell' && !a.verdict)) return go("Judge the open alerts on Sarah's account.", ['soc'], 'siem');
  return go('Write the closing report.', ['soc'], 'case', 'close');
}

function careerGuide(w: World): Guide {
  const c = w.career!;
  const task = `${shiftDef(c.shift).title}, shift ${c.shift} of 5`;
  if (c.phase === 'ready') return { task, step: 'Read the briefing and start your shift.', app: 'career' };
  if (c.phase === 'review') return { task, step: 'Read your shift review.', app: 'career' };
  if (c.phase === 'promotion') return { task, step: 'Choose your specialization.', app: 'career' };
  if (c.phase === 'finished') return { task: 'Career complete', step: 'See how it ended.', app: 'career' };
  const open = w.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').sort((a, b) => a.priority.localeCompare(b.priority) || a.due - b.due);
  return open[0] ? { task, step: `${open.length} open. Next: ${open[0].title}`, app: 'tickets', arg: open[0].id } : { task, step: 'Every ticket is handled. Finish the shift.', app: 'career' };
}
