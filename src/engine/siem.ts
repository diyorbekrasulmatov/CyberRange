import type { SimEvent, World } from './types';
import { count, HOUR, nameOf, raiseAlert } from './core';

/** Logs forwarded to the SIEM. The rest stay on their own host, which is why the roles need each other. */
export const FORWARDED = new Set(['security', 'vpn', 'firewall', 'mail', 'audit', 'endpoint']);
export const isForwarded = (e: SimEvent) => FORWARDED.has(e.log) && e.host !== 'FIN-APP01';

/** Query language shared by Event Viewer and the SIEM: `user:s.mitchell id:4740 host:DC01 free text`. */
export function searchEvents(events: SimEvent[], query: string): SimEvent[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return events;
  return events.filter((e) => terms.every((term) => {
    const i = term.indexOf(':');
    const key = i > 0 ? term.slice(0, i) : '';
    const val = i > 0 ? term.slice(i + 1) : '';
    if (key === 'user') return (e.userId ?? '').includes(val);
    if (key === 'id') return String(e.code ?? '') === val;
    if (key === 'host') return e.host.toLowerCase().includes(val);
    if (key === 'log') return e.log === val;
    if (key === 'level') return e.level === val;
    if (key === 'ip') return Object.values(e.fields).some((v) => v.toLowerCase().includes(val));
    return `${e.text} ${e.code ?? ''} ${e.host} ${e.userId ?? ''} ${Object.values(e.fields).join(' ')}`.toLowerCase().includes(term);
  }));
}

const recent = (w: World, span: number) => w.events.filter((e) => e.t >= w.now - span);

export function correlate(w: World, ev: SimEvent) {
  if (ev.code === 4740 && ev.userId) {
    const locks = recent(w, 2 * HOUR).filter((e) => e.code === 4740);
    const mine = locks.filter((e) => e.userId === ev.userId);
    if (mine.length >= 2 && !w.alerts.some((a) => a.rule === 'R-101' && a.userId === ev.userId && a.t > w.now - 2 * HOUR)) {
      raiseAlert(w, {
        rule: 'R-101', title: 'Repeated account lockout', severity: 'medium', userId: ev.userId, truth: 'true_positive',
        detail: `${nameOf(w, ev.userId)} locked out ${mine.length} times in two hours. Last caller: ${ev.fields['Caller computer']}.`,
        eventIds: mine.map((e) => e.id), clue: 'alert-repeat',
      });
    }
    const caller = ev.fields['Caller computer'] ?? '';
    const sameSource = locks.filter((e) => e.fields['Caller computer'] === caller);
    const people = [...new Set(sameSource.map((e) => e.userId!))];
    if (people.length >= 2 && !w.alerts.some((a) => a.rule === `R-102/${caller}` && a.t > w.now - 3 * HOUR)) {
      raiseAlert(w, {
        rule: `R-102/${caller}`, title: `Several accounts locked through ${caller}`, severity: 'high', truth: 'true_positive',
        detail: `${people.map((p) => nameOf(w, p)).join(', ')} were all locked by sign-ins arriving from ${caller}.`,
        eventIds: sameSource.map((e) => e.id), clue: 'alert-multi',
      });
    }
  }
  if (ev.log === 'vpn' && ev.level === 'warning') {
    const ip = ev.fields['Source IP'] ?? '';
    const fails = recent(w, HOUR).filter((e) => e.log === 'vpn' && e.level === 'warning' && e.fields['Source IP'] === ip);
    if (fails.length >= 4 && !w.alerts.some((a) => a.rule === `R-201/${ip}`)) {
      const people = [...new Set(fails.map((e) => e.userId!))];
      raiseAlert(w, {
        rule: `R-201/${ip}`, title: 'VPN password guessing from outside', severity: 'high', truth: 'true_positive',
        detail: `${fails.length} failed VPN sign-ins from ${ip} against ${count(people.length, 'account')} in an hour.`,
        eventIds: fails.map((e) => e.id), clue: 'alert-vpn', ...(people[0] ? { userId: people[0] } : {}),
      });
    }
  }
}
