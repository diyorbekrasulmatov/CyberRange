import type { Device, FwRule, World, Zone } from './types';

/**
 * One connectivity model. `connect` walks the physical path and stops at the first break.
 * Ping, tracert, the topology map, device traces, printing and every sign-in use its answer.
 */
export function parentOf(w: World, d: Device): string | undefined {
  if (d.kind === 'phone') return d.apId;
  if (d.portId) return w.ports[d.portId]?.switchId;
  if (d.id === 'CORE-SW') return 'FW01';
  if (d.id === 'FW01') return 'INTERNET';
  return undefined;
}

function chain(w: World, id: string): string[] {
  const out: string[] = [];
  let cur: string | undefined = id;
  while (cur && w.devices[cur] && !out.includes(cur)) {
    out.push(cur);
    cur = parentOf(w, w.devices[cur]!);
  }
  return out;
}

/** Physical path between two devices, joined at their nearest shared ancestor. */
export function pathBetween(w: World, from: string, to: string): string[] {
  const a = chain(w, from);
  const b = chain(w, to);
  const meet = a.find((x) => b.includes(x));
  if (!meet) return [];
  return [...a.slice(0, a.indexOf(meet) + 1), ...b.slice(0, b.indexOf(meet)).reverse()];
}

/** The admin console, ping and tracert all test from the core. */
export const VANTAGE = 'CORE-SW';
/** Only these forward between networks. Access switches and access points pass frames and never show up as hops. */
const ROUTERS = new Set(['CORE-SW', 'FW01']);

export type FaultKind = 'off' | 'isolated' | 'port' | 'vlan' | 'controller' | 'address';
export interface Fault { at: string; kind: FaultKind; portId?: string }
export interface Connection { ok: boolean; path: string[]; reached: string[]; fault?: Fault }

const nodeFault = (d: Device): Fault | undefined => (!d.up ? { at: d.id, kind: 'off' } : d.isolated ? { at: d.id, kind: 'isolated' } : undefined);

/** State of the one link between a device and whatever it hangs on. */
export function linkFault(w: World, d: Device): Fault | undefined {
  const p = d.portId ? w.ports[d.portId] : undefined;
  if (p && !p.enabled) return { at: d.id, kind: 'port', portId: p.id };
  if (p && p.vlan !== p.expectedVlan) return { at: d.id, kind: 'vlan', portId: p.id };
  if (d.kind === 'phone') {
    const c = w.devices['WLC01']!;
    if (nodeFault(c) ?? linkFault(w, c)) return { at: 'WLC01', kind: 'controller' };
  }
  return undefined;
}
const addressFault = (w: World, id: string): Fault | undefined =>
  (w.rogueDhcp && w.ports[w.rogueDhcp.portId]?.enabled && w.rogueDhcp.affected.includes(id) ? { at: id, kind: 'address' } : undefined);

export function connect(w: World, from: string, to: string): Connection {
  const path = pathBetween(w, from, to);
  if (!path.length) return { ok: false, path, reached: [] };
  const reached: string[] = [];
  const stop = (fault: Fault): Connection => ({ ok: false, path, reached, fault });
  for (const [i, id] of path.entries()) {
    const d = w.devices[id]!;
    if (i > 0) {
      const before = w.devices[path[i - 1]!]!;
      const broken = linkFault(w, parentOf(w, d) === before.id ? d : before);
      if (broken) return stop(broken);
    }
    const fault = nodeFault(d) ?? (id === from || id === to ? addressFault(w, id) : undefined);
    if (fault) return stop(fault);
    reached.push(id);
  }
  return { ok: true, path, reached };
}

/** What the map shows: `powered` is about electricity, `reachable` is about answers from the core. */
export function deviceHealth(w: World, id: string): { powered: boolean; reachable: boolean; ownFault?: Fault } {
  const d = w.devices[id]!;
  const own = nodeFault(d) ?? linkFault(w, d) ?? addressFault(w, id);
  return { powered: d.up, reachable: connect(w, VANTAGE, id).ok, ...(own ? { ownFault: own } : {}) };
}

/** Full wording for the Network console and the debrief. The terminal and the affected computers never see it. */
export function explain(w: World, f: Fault): string {
  const p = f.portId ? w.ports[f.portId] : undefined;
  if (f.kind === 'off') return `${f.at} is powered off`;
  if (f.kind === 'isolated') return `${f.at} is isolated by endpoint security`;
  if (f.kind === 'port') return `Switch port ${p!.id} is shut down`;
  if (f.kind === 'vlan') return `Switch port ${p!.id} is in VLAN ${p!.vlan} instead of ${p!.expectedVlan}`;
  if (f.kind === 'controller') return 'Wireless controller WLC01 is not available';
  return `${f.at} has address ${w.devices[f.at]!.ip}, which is not a Northbridge subnet`;
}

export interface Hop { n: number; id: string; answered: boolean }
export interface Route { hops: Hop[]; ok: boolean; lastAnswer?: string; silent: string[] }
/**
 * Routed hops only. A hop that ignores probes is `silent` when something behind it still answers.
 * After a break nothing answers, whatever its power state.
 */
export function traceRoute(w: World, to: string, from = VANTAGE): Route {
  const c = connect(w, from, to);
  const hops = c.path.filter((id) => ROUTERS.has(id) || id === to)
    .map((id, i): Hop => ({ n: i + 1, id, answered: c.reached.includes(id) && !w.devices[id]!.silent }));
  const last = [...hops].reverse().find((h) => h.answered);
  return { hops, ok: c.ok, ...(last ? { lastAnswer: last.id } : {}), silent: hops.filter((h) => !h.answered && last && h.n < last.n).map((h) => h.id) };
}
export const answersPing = (w: World, id: string) => connect(w, VANTAGE, id).ok && !w.devices[id]!.silent;

export function zoneOf(w: World, d: Device): Zone {
  if (d.kind === 'internet') return 'internet';
  if (d.kind === 'phone') return 'staff';
  const vlan = d.portId ? w.ports[d.portId]?.vlan : undefined;
  if (vlan === 40) return 'finance';
  if (vlan === 60) return 'guest';
  if (vlan === 30) return 'staff';
  return 'servers';
}

export function matchRule(rules: FwRule[], src: Zone, dst: Zone): FwRule | undefined {
  return [...rules].sort((a, b) => a.order - b.order)
    .find((r) => r.enabled && (r.src === 'any' || r.src === src) && (r.dst === 'any' || r.dst === dst));
}
export const flowAllowed = (w: World, src: Zone, dst: Zone) => src === dst || matchRule(w.fw.rules, src, dst)?.action === 'allow';

/** Can `from` use `to` right now? `reason` is for network staff, `symptom` is all the computer itself can tell. */
export function reach(w: World, from: string, to: string): { ok: boolean; reason: string; symptom?: string } {
  const a = w.devices[from];
  const b = w.devices[to];
  if (!a || !b) return { ok: false, reason: 'Host not found', symptom: 'Host not found' };
  const c = connect(w, from, to);
  if (!c.ok) return { ok: false, reason: c.fault ? explain(w, c.fault) : 'No path', symptom: `No reply from ${to}` };
  const src = zoneOf(w, a);
  const dst = zoneOf(w, b);
  if (!flowAllowed(w, src, dst)) return { ok: false, reason: `Firewall denies ${src} to ${dst}`, symptom: `Connection to ${to} was refused on the way` };
  return { ok: true, reason: 'Reachable' };
}

export function findDevice(w: World, query: string): Device | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const all = Object.values(w.devices);
  return all.find((d) => d.id.toLowerCase() === q || d.mac.toLowerCase() === q.replace(/-/g, ':') || d.ip === q)
    ?? all.find((d) => d.ownerId === q && d.kind === 'phone')
    ?? all.find((d) => d.ownerId === q)
    ?? (q.length > 2 ? all.find((d) => d.label.toLowerCase().includes(q)) : undefined);
}
export const isExternalIp = (ip: string) => /^\d+\.\d+\.\d+\.\d+$/.test(ip) && !ip.startsWith('10.') && !ip.startsWith('192.168.');
