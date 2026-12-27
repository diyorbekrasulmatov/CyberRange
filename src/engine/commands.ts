import type { Device, Result, RoleId, World } from './types';
import { ROLE_NAMES, VLANS } from './company';
import { clock, stamp } from './core';
import { denied, handle } from './actions';
import { answersPing, findDevice, traceRoute } from './net';
import { isForwarded, searchEvents } from './siem';

type Out = string[] | { error: string };
export interface Command { name: string; aliases?: string[]; usage: string; help: string; roles?: RoleId[]; run: (w: World, args: string[]) => Out }

const err = (error: string): Out => ({ error });
const pad = (s: string, n: number) => (s.length >= n ? `${s.slice(0, n - 1)} ` : s.padEnd(n));
const evLine = (e: World['events'][number]) => `${stamp(e.t)}  ${pad(e.host, 11)}${pad(String(e.code ?? '-'), 6)}${e.text}`;
const user = (w: World, id?: string) => (id ? w.users[id.toLowerCase()] : undefined);
const act = (w: World, a: Parameters<typeof handle>[1]): Out => {
  const block = denied(w, a.type);
  if (block) return err(block);
  const r = handle(w, a);
  return r.ok ? [r.message] : err(r.message);
};

const addr = (d: Device) => (d.ip === '-' ? 'outside' : d.ip);
const IGNORES = 'This device may ignore probes. Trace a host behind it to tell silence from an outage.';
const SERVERS = (w: World) => Object.values(w.devices).filter((d) => d.kind === 'server').map((d) => d.id);

export const COMMANDS: Command[] = [
  { name: 'help', usage: 'help', help: 'List the commands your role can use', run: (w) => available(w).map((c) => `${pad(c.usage, 34)}${c.help}`) },
  { name: 'whoami', usage: 'whoami', help: 'Show the role you are working as', run: (w) => [`northbridge\\${w.role}  (${ROLE_NAMES[w.role]})`] },
  { name: 'date', usage: 'date', help: 'Show the simulated date and time', run: (w) => [stamp(w.now)] },
  { name: 'clear', usage: 'clear', help: 'Empty the screen', run: (w) => { w.terminal = []; return []; } },
  { name: 'ping', usage: 'ping <host>', help: 'Test whether a device answers', run: (w, [h]) => {
    const d = h ? findDevice(w, h) : undefined;
    if (!d) return err(h ? `Could not find host ${h}.` : 'Usage: ping <host>');
    const from = `Pinging ${d.id} [${addr(d)}]`;
    if (answersPing(w, d.id)) return [from, `Reply from ${addr(d)}: time=1ms`, `Reply from ${addr(d)}: time=1ms`, 'Packets: sent 2, received 2, lost 0'];
    return [from, 'Request timed out.', 'Request timed out.', 'Packets: sent 2, received 0, lost 2', d.silent ? IGNORES : `No reply. That does not say why. "tracert ${d.id}" shows how far replies get.`];
  } },
  { name: 'nslookup', usage: 'nslookup <host>', help: 'Look up a name or address', run: (w, [h]) => {
    const d = h ? findDevice(w, h) : undefined;
    return d ? [`Name:     ${d.id}.northbridge.example`, `Address:  ${d.ip}`, `Hardware: ${d.mac}`] : err('No such name.');
  } },
  { name: 'tracert', aliases: ['traceroute'], usage: 'tracert <host>', help: 'Show the path to a device', run: (w, [h]) => {
    const d = h ? findDevice(w, h) : undefined;
    if (!d) return err('No such host.');
    const r = traceRoute(w, d.id);
    const out = [`Tracing route to ${d.id} [${addr(d)}]`, ...r.hops.map((h) => (h.answered
      ? `${String(h.n).padStart(2)}  1 ms   ${pad(h.id, 16)}${addr(w.devices[h.id]!)}` : `${String(h.n).padStart(2)}  *      Request timed out.`))];
    const end = r.hops[r.hops.length - 1]!;
    if (r.silent.length) out.push(`Hop ${r.hops.filter((h) => r.silent.includes(h.id)).map((h) => h.n).join(', ')} stayed silent, but replies came from behind it. It forwards traffic and ignores probes.`);
    if (end.answered) out.push('Trace complete.');
    else if (d.silent) out.push(IGNORES);
    else out.push(`Trace incomplete. ${r.lastAnswer ? `The last reply came from ${r.lastAnswer}. Nothing behind it answered` : 'No hop answered'}, so ${d.id} was not reached.`, 'Next: a Network Admin can check the links on that path in the Network console.');
    return out;
  } },
  { name: 'net user', usage: 'net user <account>', help: 'Show account status', roles: ['helpdesk', 'sysadmin', 'soc'], run: (w, [id]) => {
    const u = user(w, id);
    if (!u) return err('The user name could not be found.');
    return [
      `User name                 ${u.id}`, `Full name                 ${u.name}`, `Department                ${u.dept}`,
      `Account active            ${u.enabled ? 'Yes' : 'No'}`, `Account locked            ${u.locked ? `Yes, since ${clock(u.lockedAt!)}` : 'No'}`,
      `Wrong password count      ${u.badPwd}`, `Password last set         ${stamp(u.pwdSetAt)}`, `Groups                    ${u.groups.join(', ')}`,
    ];
  } },
  { name: 'search-adaccount -lockedout', usage: 'Search-ADAccount -LockedOut', help: 'List every locked account', roles: ['helpdesk', 'sysadmin', 'soc'], run: (w) => {
    const l = Object.values(w.users).filter((u) => u.locked);
    return l.length ? l.map((u) => `${pad(u.id, 18)}${pad(u.name, 24)}locked ${clock(u.lockedAt!)}`) : ['No accounts are locked.'];
  } },
  { name: 'unlock-adaccount', usage: 'Unlock-ADAccount <account>', help: 'Unlock an account', roles: ['helpdesk', 'sysadmin'], run: (w, [id]) => (user(w, id) ? act(w, { type: 'unlock', userId: id!.toLowerCase() }) : err('Account not found.')) },
  { name: 'get-winevent', usage: 'Get-WinEvent <host> [id] [text]', help: 'Read the newest events on a server', roles: ['sysadmin'], run: (w, [host, ...rest]) => {
    if (!host || !w.devices[host.toUpperCase()]) return err('Usage: Get-WinEvent <host> [id] [text]');
    if (!SERVERS(w).includes(host.toUpperCase())) return err(`${host.toUpperCase()} does not keep a Windows event log. Servers do: ${SERVERS(w).join(', ')}.`);
    const q = rest.map((r) => (/^\d+$/.test(r) ? `id:${r}` : r)).join(' ');
    const hit = searchEvents(w.events.filter((e) => e.host === host.toUpperCase()), q).slice(-15).reverse();
    return hit.length ? hit.flatMap((e) => [evLine(e), `      ${Object.entries(e.fields).map(([k, v]) => `${k}=${v}`).join('; ')}`]) : ['No matching events.'];
  } },
  { name: 'schtasks', usage: 'schtasks <host>', help: 'List scheduled tasks on a server', roles: ['sysadmin'], run: (w, [h]) => {
    const l = Object.values(w.tasks).filter((t) => t.hostId === h?.toUpperCase());
    return l.length ? l.map((t) => `${pad(t.name, 18)}${pad(t.runAs, 14)}${pad(t.enabled ? 'Ready' : 'Disabled', 10)}last: ${t.lastResult}`) : ['No scheduled tasks on that host.'];
  } },
  { name: 'get-service', usage: 'Get-Service', help: 'List services and their state', roles: ['sysadmin'], run: (w) => Object.values(w.services).map((s) => `${pad(s.id, 12)}${pad(s.running ? 'Running' : 'Stopped', 10)}${pad(s.hostId, 11)}${s.name}`) },
  { name: 'restart-service', usage: 'Restart-Service <service>', help: 'Restart a service', roles: ['sysadmin'], run: (w, [id]) => (id && w.services[id] ? act(w, { type: 'service', serviceId: id, op: 'restart' }) : err('Service not found. Try Get-Service.')) },
  { name: 'show wireless', usage: 'show wireless', help: 'Recent wireless failures', roles: ['network'], run: (w) => {
    const l = w.events.filter((e) => e.log === 'wlan' && e.level === 'warning').slice(-12).reverse();
    return l.length ? l.map((e) => `${clock(e.t, true)}  ${e.fields['Client']}  ${pad(e.fields['Access point'] ?? '', 14)}${e.fields['Result']}`) : ['No wireless failures on record.'];
  } },
  { name: 'show vpn', usage: 'show vpn', help: 'Recent VPN sign-ins', roles: ['network'], run: (w) => {
    const l = w.events.filter((e) => e.log === 'vpn').slice(-12).reverse();
    return l.length ? l.map((e) => `${stamp(e.t)}  ${pad(e.fields['Source IP'] ?? '-', 17)}${e.text}`) : ['No VPN activity on record.'];
  } },
  { name: 'show ports', usage: 'show ports <switch>', help: 'Port states on a switch', roles: ['network'], run: (w, [s]) => {
    const l = Object.values(w.ports).filter((p) => p.switchId === s?.toUpperCase());
    return l.length ? l.map((p) => `${pad(String(p.num), 5)}${pad(p.enabled ? 'up' : 'down', 7)}${pad(`${p.vlan} ${VLANS[p.vlan] ?? ''}`, 20)}${p.desc}`) : err('Switch not found.');
  } },
  { name: 'trace', usage: 'trace <host, address or account>', help: 'Locate a device and draw its path', roles: ['network'], run: (w, a) => { const r = act(w, { type: 'trace', query: a.join(' ') }); return Array.isArray(r) ? [`Found ${w.trace!.title}`, w.trace!.brief ?? '', 'The Network console shows the full path and the state of each link.'].filter(Boolean) : r; } },
  { name: 'block', usage: 'block <ip>', help: 'Block an outside address at the edge', roles: ['network'], run: (w, [ip]) => act(w, { type: 'blockIp', ip: ip ?? '', blocked: true }) },
  { name: 'search', usage: 'search <query>', help: 'Search forwarded logs in the SIEM', roles: ['soc'], run: (w, a) => {
    const l = searchEvents(w.events.filter(isForwarded), a.join(' ')).slice(-15).reverse();
    return l.length ? l.map(evLine) : ['No matching events.'];
  } },
  { name: 'alerts', usage: 'alerts', help: 'List alerts and verdicts', roles: ['soc'], run: (w) => w.alerts.map((a) => `${pad(a.id, 9)}${pad(a.severity, 8)}${pad(a.verdict?.replace('_', ' ') ?? 'open', 16)}${a.title}`) },
];
export const available = (w: World) => COMMANDS.filter((c) => !c.roles || w.role === 'admin' || c.roles.includes(w.role));

/** Commands read and change the simulated world only. Nothing here can reach the player's computer. */
export function runCommand(w: World, line: string): Result {
  const text = line.trim().slice(0, 300);
  if (!text) return { ok: false, message: '' };
  const lower = text.toLowerCase();
  w.terminal.push({ kind: 'in', text });
  const names = COMMANDS.flatMap((c) => [c.name, ...(c.aliases ?? [])].map((n) => ({ n, c }))).sort((a, b) => b.n.length - a.n.length);
  const hit = names.find(({ n }) => lower === n || lower.startsWith(`${n} `));
  let out: Out;
  if (!hit) out = err(`'${text.split(' ')[0]}' is not recognised. Type help for a list of commands.`);
  else if (!available(w).includes(hit.c)) out = err(`Access denied. ${hit.c.usage} needs ${hit.c.roles!.map((r) => ROLE_NAMES[r]).join(' or ')}.`);
  else out = hit.c.run(w, text.slice(hit.n.length).trim().split(/\s+/).filter(Boolean));
  if (Array.isArray(out)) w.terminal.push(...out.map((t) => ({ kind: 'out' as const, text: t })));
  else w.terminal.push({ kind: 'err', text: out.error });
  if (w.terminal.length > 400) w.terminal.splice(0, w.terminal.length - 400);
  return { ok: Array.isArray(out), message: '' };
}
