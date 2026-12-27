import { useEffect, useMemo, useRef, useState } from 'react';
import { Background, Handle, Panel, Position, ReactFlow, useReactFlow, useViewportStore, type ReactFlowInstance, type Edge, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Cloud, HardDrive, Maximize, Minus, MonitorSmartphone, Plus, Printer, Router, ShieldCheck, Smartphone, TriangleAlert, Wifi } from 'lucide-react';
import type { Device, World, Zone } from '../../engine/types';
import { clock, stamp } from '../../engine/core';
import { FLOOR_APS, VLANS } from '../../engine/company';
import { deviceHealth, explain, matchRule, parentOf } from '../../engine/net';
import { act, askConfirm, useWorld } from '../../store';
import { Act, Badge, Empty, Field, PinButton, Tabs, WorkOrder } from '../kit';

type Tab = 'map' | 'wireless' | 'ports' | 'edge';
export default function NetworkApp() {
  const [tab, setTab] = useState<Tab>('map');
  const [q, setQ] = useState('');
  const go = (s: string) => { setQ(s); act({ type: 'trace', query: s }); setTab('map'); };
  return (
    <div className="stack">
      <Tabs<Tab> label="Network sections" value={tab} onChange={setTab} tabs={[{ id: 'map', label: 'Topology' }, { id: 'wireless', label: 'Wireless' }, { id: 'ports', label: 'Switch ports' }, { id: 'edge', label: 'Firewall and VPN' }]} />
      {tab === 'map' && <Topology q={q} setQ={setQ} go={go} />}
      {tab === 'wireless' && <div className="pane"><WorkOrder /><Wireless go={go} /></div>}
      {tab === 'ports' && <div className="pane"><WorkOrder /><Ports go={go} /></div>}
      {tab === 'edge' && <div className="pane"><WorkOrder /><EdgeTab go={go} /></div>}
    </div>
  );
}

const ICONS = { internet: Cloud, firewall: ShieldCheck, switch: Router, controller: Router, ap: Wifi, printer: Printer, server: HardDrive, phone: Smartphone, workstation: MonitorSmartphone, rogue: TriangleAlert };
type State = 'ok' | 'off' | 'port' | 'cut' | 'odd';
interface NodeData extends Record<string, unknown> { d: Device; state: State; hit: boolean; load: string }
const STATE: Record<State, string> = { ok: '', off: 'Off', port: 'Check port', cut: 'Unreachable', odd: 'Unknown device' };

/** Text on the map never drops below about 11 pixels on screen. Icons give way before names do. */
function DeviceNode({ data, selected }: NodeProps<Node<NodeData>>) {
  const Icon = ICONS[data.d.kind];
  const zoom = useViewportStore((s) => Math.round(s.transform[2] * 20) / 20) || 1;
  const big = Math.min(22, Math.max(13, 11.5 / zoom));
  const tight = zoom < 0.72;
  const sub = data.state === 'ok' ? (tight ? '' : data.load) : data.d.isolated ? 'Isolated' : STATE[data.state];
  return (
    <div className={`node ${data.state} ${data.hit ? 'hit' : ''} ${selected ? 'sel' : ''}`} style={{ fontSize: big }}>
      {(['Top', 'Left', 'Right'] as const).map((p) => <Handle key={p} id={`t${p}`} type="target" position={Position[p]} isConnectable={false} />)}
      {!tight && <Icon size={18} aria-hidden />}<div><strong>{data.d.id}</strong>{sub && <small style={{ fontSize: Math.min(big, Math.max(11, 10.5 / zoom)) }}>{sub}</small>}</div>
      <Handle id="sBottom" type="source" position={Position.Bottom} isConnectable={false} />
      <Handle id="sTree" type="source" position={Position.Bottom} style={{ left: 10 }} isConnectable={false} />
      <Handle id="sRight" type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
/** Leaves room for the zoom buttons, so they never cover a device. */
const FIT = { padding: { left: '54px', right: '10px', top: '12px', bottom: '12px' } } as const;
const nodeTypes = { device: DeviceNode };

/** Two floor plans of the same network. The narrow one stacks the servers below the floors, so names stay readable on a phone. */
const ROW = 60;
interface Plan { pos: Record<string, [number, number]>; floor: (f: number) => number; leaf: number; row: number; serverCols: number }
function plan(narrow: boolean): Plan {
  const pos: Record<string, [number, number]> = {};
  const floor = (f: number) => (narrow ? (f - 1) * 196 : 392 + (f - 1) * 214);
  const indent = narrow ? 14 : 24;
  const row = narrow ? 52 : ROW;
  const leaf = narrow ? 166 : 300;
  pos['INTERNET'] = [floor(1), 0];
  pos['FW01'] = narrow ? [floor(2), 0] : [floor(1), 72];
  pos['CORE-SW'] = narrow ? [floor(2), 55] : [floor(1), 144];
  pos['WLC01'] = [floor(narrow ? 3 : 2) + indent, narrow ? 55 : 144];
  ([1, 2, 3] as const).forEach((f) => {
    pos[`SW-${f}F`] = [floor(f), narrow ? 111 : 232];
    [...FLOOR_APS[f], `PRN-${f}F`].forEach((id, i) => { pos[id] = [floor(f) + indent, leaf + i * row]; });
  });
  const base = narrow ? 356 : 300;
  pos['SRV-SW'] = narrow ? [floor(2), base] : [95, 232];
  const cols = narrow ? [floor(1), floor(3)] : [0, 190];
  ['DC01', 'NPS01', 'MAIL01', 'FIN-APP01', 'BKP01'].forEach((id, i) => { pos[id] = [cols[0]!, base + i * row]; });
  ['DC02', 'SSO01', 'FS01', 'PRINT01', 'SIEM01'].forEach((id, i) => { pos[id] = [cols[1]!, base + i * row]; });
  return { pos, floor: (f) => floor(f) + indent, leaf, row, serverCols: cols[0]! };
}
const WIDE = plan(false);
const NARROW = plan(true);

/** Which side of the child the line enters, and which side of the parent it leaves. */
function ports(id: string, d: Device, p: Plan): [string, string] {
  if (d.kind === 'phone') return ['sRight', 'tRight'];
  if (d.kind === 'server') return ['sBottom', p.pos[id]![0] === p.serverCols ? 'tRight' : 'tLeft'];
  if (id === 'WLC01' || (id === 'FW01' && p === NARROW)) return ['sRight', 'tLeft'];
  return ['ap', 'printer', 'workstation', 'rogue'].includes(d.kind) ? ['sTree', 'tLeft'] : ['sBottom', 'tTop'];
}
/** Power and reachability come from the same model as ping. */
function stateOf(w: World, d: Device): State {
  const h = deviceHealth(w, d.id);
  if (!h.powered || d.isolated) return 'off';
  if (h.ownFault) return 'port';
  if (!h.reachable) return 'cut';
  return d.kind === 'rogue' ? 'odd' : 'ok';
}

function build(w: World, p: Plan, selected?: string): { nodes: Node<NodeData>[]; edges: Edge[] } {
  const path = w.trace?.path ?? [];
  const extra = [...new Set([...path, ...(w.devices['UNKNOWN-1'] ? ['UNKNOWN-1'] : [])])].filter((id) => !p.pos[id] && w.devices[id]);
  const ids = [...Object.keys(p.pos), ...extra];
  const kids = (id: string) => Object.values(w.devices).filter((d) => parentOf(w, d) === id && (d.kind === 'workstation' || d.kind === 'phone')).length;
  const states = Object.fromEntries(ids.map((id) => [id, stateOf(w, w.devices[id]!)]));
  const nodes = ids.map((id): Node<NodeData> => {
    const d = w.devices[id]!;
    const row = id === 'UNKNOWN-1' ? 3 : w.devices['UNKNOWN-1'] && d.floor === 1 ? 4 : 3;
    const at = p.pos[id] ?? [p.floor(d.floor ?? 1), p.leaf + row * p.row];
    const n = kids(id);
    const state = states[id]!;
    return {
      id, type: 'device', position: { x: at[0]!, y: at[1]! }, selected: id === selected, draggable: false, ariaLabel: `${id}, ${d.label}, ${state === 'ok' ? 'online' : d.isolated ? 'isolated' : STATE[state].toLowerCase()}`,
      data: { d, state, hit: path.includes(id), load: d.kind === 'ap' ? `${n} clients` : d.kind === 'switch' && n ? `${n} desks` : d.kind === 'phone' || d.kind === 'workstation' ? d.label : d.ip === '-' ? 'Outside' : d.ip },
    };
  });
  const edges = ids.flatMap((id): Edge[] => {
    const d = w.devices[id]!;
    const up = parentOf(w, d);
    if (!up || !ids.includes(up)) return [];
    const i = path.indexOf(id);
    const hit = i >= 0 && (path[i + 1] === up || path[i - 1] === up);
    const bad = states[id] === 'port' || states[id] === 'off';
    const [sourceHandle, targetHandle] = ports(id, d, p);
    return [{ id: `${up}-${id}`, type: 'smoothstep', source: up, target: id, sourceHandle, targetHandle, className: `${hit ? 'hit' : ''} ${bad ? 'bad' : states[id] === 'cut' ? 'cut' : ''} ${d.kind === 'phone' ? 'air' : ''}`, animated: hit && !bad && states[id] !== 'cut', focusable: false }];
  });
  return { nodes, edges };
}

function MapControls() {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  return (
    <Panel position="top-left" className="map-controls">
      <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => void zoomIn()}><Plus size={18} aria-hidden /></button>
      <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => void zoomOut()}><Minus size={18} aria-hidden /></button>
      <button type="button" aria-label="Show the whole map" title="Show the whole map" onClick={() => void fitView(FIT)}><Maximize size={16} aria-hidden /></button>
    </Panel>
  );
}

function Topology({ q, setQ, go }: { q: string; setQ: (s: string) => void; go: (s: string) => void }) {
  const w = useWorld();
  const [sel, setSel] = useState<string>();
  const [narrow, setNarrow] = useState(false);
  const graph = useMemo(() => build(w, narrow ? NARROW : WIDE, sel), [w, sel, narrow]);
  const d = sel ? w.devices[sel] : undefined;
  const box = useRef<HTMLDivElement>(null);
  const flow = useRef<ReactFlowInstance<Node<NodeData>, Edge>>(null);
  const traced = w.trace?.id;
  // Keep the whole map in view when the window is resized or a trace adds a device.
  useEffect(() => {
    const fit = () => void flow.current?.fitView(FIT);
    const watch = new ResizeObserver(() => { const width = box.current?.clientWidth ?? 0; if (width) { setNarrow(width < 640); requestAnimationFrame(fit); } });
    if (box.current) watch.observe(box.current);
    const late = setTimeout(fit, 80);
    return () => { watch.disconnect(); clearTimeout(late); };
  }, [traced, narrow]);
  return (
    <div className={`topo ${d ? 'picked' : ''}`}>
      <div className="map">
        <form className="filters" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go(q); }}>
          <input aria-label="Trace a device" placeholder="Hardware address, IP, hostname or account" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" className="btn primary" disabled={!q.trim()}>Trace</button>
        </form>
        {w.trace && <div className="trace" role="status"><div><strong>{w.trace.title}</strong><p>{w.trace.detail}</p><small className="mono way">{w.trace.path.join(' > ')}</small></div><PinButton to={{ kind: 'trace', id: w.trace.id }} name={`trace of ${w.trace.query}`} /></div>}
        <div className="flow" ref={box}>
          <ReactFlow nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} onInit={(i) => { flow.current = i; }} fitView fitViewOptions={FIT} minZoom={0.2} maxZoom={1.8} nodesConnectable={false} nodesDraggable={false}
            onNodeClick={(_, n) => setSel(n.id)} onNodesChange={(c) => { for (const x of c) if (x.type === 'select' && x.selected) setSel(x.id); }}>
            <Background gap={24} color="var(--grid)" /><MapControls />
          </ReactFlow>
        </div>
        <ul className="legend" aria-label="Map legend"><li className="off">Off</li><li className="port">Check port: this link failed</li><li className="cut">Unreachable: has power, no way through</li></ul>
      </div>
      <aside className="side" aria-label="Device details">
        <WorkOrder />
        <Field label="Device">{(id) => <select id={id} value={sel ?? ''} onChange={(e) => setSel(e.target.value || undefined)}><option value="">Choose, or select on the map</option>{graph.nodes.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}</select>}</Field>
        {d ? <DeviceCard d={d} go={go} /> : <Empty>Select a device to see its port, its clients and its controls.</Empty>}
      </aside>
    </div>
  );
}

function DeviceCard({ d, go }: { d: Device; go: (s: string) => void }) {
  const w = useWorld();
  const p = d.portId ? w.ports[d.portId] : undefined;
  const kids = Object.values(w.devices).filter((x) => parentOf(w, x) === d.id && (x.kind === 'workstation' || x.kind === 'phone' || x.kind === 'rogue'));
  const h = deviceHealth(w, d.id);
  const canPower = ['server', 'ap', 'switch', 'controller', 'printer', 'firewall'].includes(d.kind);
  return (
    <>
      <h3>{d.id}</h3><p className="muted">{d.label}</p>
      <dl className="facts one"><div><dt>Power</dt><dd>{h.powered ? <Badge tone="good">On</Badge> : <Badge tone="bad">Off</Badge>}</dd></div><div><dt>From the core</dt><dd>{h.reachable ? <Badge tone="good">Reachable</Badge> : <Badge tone="bad">Unreachable</Badge>}{h.ownFault ? <small className="why">{explain(w, h.ownFault)}</small> : !h.reachable && <small className="why">This device is fine. The path to it is broken further up.</small>}</dd></div><div><dt>Address</dt><dd className="mono">{d.ip}</dd></div><div><dt>Hardware</dt><dd className="mono">{d.mac}</dd></div>
        {p && <div><dt>Port</dt><dd><span className="mono">{p.id}</span>, VLAN {p.vlan} {p.enabled ? '' : '(shut down)'}</dd></div>}{d.apId && <div><dt>Joined to</dt><dd className="mono">{d.apId}</dd></div>}</dl>
      <div className="row">
        <button type="button" className="btn" onClick={() => go(d.id)}>Trace path</button>
        {canPower && (d.up ? (w.case && !w.case.engaged.includes(w.role) ? null : <button type="button" className="btn danger" onClick={() => askConfirm({ title: `Switch off ${d.id}?`, text: 'Everything connected through it loses its service.', confirm: 'Switch off', run: () => act({ type: 'power', deviceId: d.id, up: false }) })}>Switch off</button>) : <Act action={{ type: 'power', deviceId: d.id, up: true }} kind="primary">Switch on</Act>)}
      </div>
      {p && <PortEditor id={p.id} />}
      {d.kind === 'phone' && <Act action={{ type: 'isolate', deviceId: d.id, isolated: !d.isolated }} kind={d.isolated ? '' : 'danger'}>{d.isolated ? 'Allow on Wi-Fi again' : 'Block from Wi-Fi'}</Act>}
      {kids.length > 0 && <section><h4>Connected here</h4><ul className="mini links">{kids.map((k) => <li key={k.id}><button type="button" className="link" onClick={() => go(k.id)}>{k.id}</button> <small>{k.label}</small></li>)}</ul></section>}
    </>
  );
}

function PortEditor({ id }: { id: string }) {
  const w = useWorld();
  const p = w.ports[id]!;
  const [vlan, setVlan] = useState<number>();
  return (
    <section className="box"><h4>Port {p.id}</h4><p className="muted">{p.desc}. VLAN {p.vlan}, {VLANS[p.vlan] ?? 'unnamed'}.</p>
      <div className="row"><select aria-label={`VLAN for ${p.id}`} value={vlan ?? p.vlan} onChange={(e) => setVlan(Number(e.target.value))}>{Object.entries(VLANS).map(([v, n]) => <option key={v} value={v}>{v} {n}</option>)}</select>
        <Act action={{ type: 'port', portId: p.id, vlan: vlan ?? p.vlan }} disabled={(vlan ?? p.vlan) === p.vlan} onDone={() => setVlan(undefined)}>Set VLAN</Act>
        <Act action={{ type: 'port', portId: p.id, enabled: !p.enabled }} kind={p.enabled ? 'danger' : 'primary'} label={`${p.enabled ? 'Shut down' : 'Enable'} port ${p.id}`}>{p.enabled ? 'Shut down port' : 'Enable port'}</Act></div>
    </section>
  );
}

function Wireless({ go }: { go: (s: string) => void }) {
  const w = useWorld();
  const [bad, setBad] = useState(true);
  const all = w.events.filter((e) => e.log === 'wlan');
  const list = (bad ? all.filter((e) => e.level === 'warning') : all).slice(-60).reverse();
  return (
    <>
      <div className="row between"><h3>Wireless controller log</h3><label className="check"><input type="checkbox" checked={bad} onChange={(e) => setBad(e.target.checked)} /> Failures only</label></div>
      {list.length ? <ul className="rows">{list.map((e) => <li key={e.id}><div><span className={`lv ${e.level}`}>{e.fields['Result']}</span> <span className="mono">{e.fields['Client']}</span><small>{stamp(e.t)}, {e.fields['Access point']}, {e.fields['SSID']}</small></div><button type="button" className="btn" aria-label={`Trace ${e.fields['Client']}`} onClick={() => go(e.fields['Client']!)}>Trace</button><PinButton to={{ kind: 'event', id: e.id }} name={`${e.text} at ${clock(e.t)}`} /></li>)}</ul> : <Empty>{bad ? 'No wireless failures on record. That is worth knowing too.' : 'No wireless activity yet.'}</Empty>}
    </>
  );
}

function Ports({ go }: { go: (s: string) => void }) {
  const w = useWorld();
  const [sw, setSw] = useState('CORE-SW');
  const [open, setOpen] = useState<string>();
  const log = w.events.filter((e) => e.host === sw).slice(-30).reverse();
  const list = Object.values(w.ports).filter((p) => p.switchId === sw).sort((a, b) => a.num - b.num);
  return (
    <>
      <Field label="Switch">{(id) => <select id={id} value={sw} onChange={(e) => { setSw(e.target.value); setOpen(undefined); }}>{['CORE-SW', 'SRV-SW', 'SW-1F', 'SW-2F', 'SW-3F'].map((s) => <option key={s}>{s}</option>)}</select>}</Field>
      <ul className="rows">{list.map((p) => <li key={p.id} className={open === p.id ? 'open' : ''}><div><span className="mono">{p.num}</span> {p.desc}<small>{p.deviceId}, VLAN {p.vlan} {VLANS[p.vlan] ?? ''}</small></div><Badge tone={p.enabled ? (p.vlan === 999 ? 'warn' : 'good') : 'bad'}>{p.enabled ? (p.vlan === 999 ? 'Quarantine' : 'Up') : 'Down'}</Badge>
        {p.deviceId && <button type="button" className="btn" aria-label={`Trace ${p.deviceId}`} onClick={() => go(p.deviceId!)}>Trace</button>}<button type="button" className="btn" aria-expanded={open === p.id} aria-label={`Edit port ${p.id}`} onClick={() => setOpen(open === p.id ? undefined : p.id)}>Edit</button>{open === p.id && <PortEditor id={p.id} />}</li>)}</ul>
      <section><h3>Log of {sw}</h3>{log.length ? <ul className="rows">{log.map((e) => <li key={e.id}><div><span className={`lv ${e.level}`}>{e.level}</span> {e.text}<small>{stamp(e.t)}</small></div><PinButton to={{ kind: 'event', id: e.id }} name={`${e.text} at ${clock(e.t)}`} /></li>)}</ul> : <Empty>No entries for this switch.</Empty>}</section>
    </>
  );
}

const ZONES: Zone[] = ['staff', 'finance', 'guest', 'servers', 'internet'];
function EdgeTab({ go }: { go: (s: string) => void }) {
  const w = useWorld();
  const [src, setSrc] = useState<Zone>('guest');
  const [dst, setDst] = useState<Zone>('finance');
  const [ip, setIp] = useState('');
  const hit = matchRule(w.fw.rules, src, dst);
  const vpn = w.events.filter((e) => e.log === 'vpn').slice(-40).reverse();
  return (
    <>
      <section className="box"><h3>VPN sign-in policy</h3><p>Currently accepts {w.fw.managedOnly ? 'managed company laptops only. Anything else is refused before it can try a password.' : 'any device that knows a password.'}</p>
        <Act action={{ type: 'vpnPolicy', managedOnly: !w.fw.managedOnly }}>{w.fw.managedOnly ? 'Allow any device' : 'Require managed devices'}</Act></section>
      <section className="box"><h3>Blocked addresses</h3>
        {w.fw.blocked.length ? <ul className="chips">{w.fw.blocked.map((b) => <li key={b} className="mono">{b}<button type="button" aria-label={`Unblock ${b}`} onClick={() => act({ type: 'blockIp', ip: b, blocked: false })}>×</button></li>)}</ul> : <p className="muted">None.</p>}
        <div className="row"><input aria-label="Address to block" placeholder="203.0.113.10" className="mono" value={ip} onChange={(e) => setIp(e.target.value)} /><Act action={{ type: 'blockIp', ip, blocked: true }} disabled={!ip.trim()} onDone={() => setIp('')}>Block</Act></div></section>
      <section className="box"><h3>Firewall rules</h3><p>Read from the top. The first rule that matches decides.</p>
        <ul className="rows">{[...w.fw.rules].sort((a, b) => a.order - b.order).map((r) => <li key={r.id} className={r.enabled ? '' : 'off'}><div><span className="mono">{r.id}</span> {r.src} to {r.dst}: <strong>{r.action}</strong><small>{r.note}{r.enabled ? '' : '. Switched off'}</small></div>{r.id !== 'fw-90' && <Act action={{ type: 'fwRule', ruleId: r.id, enabled: !r.enabled }} label={`${r.enabled ? 'Disable' : 'Enable'} rule ${r.id}`}>{r.enabled ? 'Disable' : 'Enable'}</Act>}</li>)}</ul>
        <div className="row test"><span>Test traffic from</span><select aria-label="From zone" value={src} onChange={(e) => setSrc(e.target.value as Zone)}>{ZONES.map((z) => <option key={z}>{z}</option>)}</select><span>to</span><select aria-label="To zone" value={dst} onChange={(e) => setDst(e.target.value as Zone)}>{ZONES.map((z) => <option key={z}>{z}</option>)}</select>
          <output>{src === dst ? 'Same zone, always allowed' : <>{hit?.action === 'allow' ? <Badge tone="warn">Allowed</Badge> : <Badge tone="good">Denied</Badge>} by {hit?.id ?? 'no rule'}</>}</output></div></section>
      <section><h3>VPN log</h3>{vpn.length ? <ul className="rows">{vpn.map((e) => <li key={e.id}><div><span className={`lv ${e.level}`}>{e.level === 'warning' ? 'Failed' : e.text.includes('refused') ? 'Refused' : 'Info'}</span> {e.text}<small>{stamp(e.t)}, {e.fields['Client']}</small></div>{e.fields['Source IP'] && <button type="button" className="btn" aria-label={`Trace ${e.fields['Source IP']}`} onClick={() => go(e.fields['Source IP']!)}>Trace</button>}<PinButton to={{ kind: 'event', id: e.id }} name={`${e.text} at ${clock(e.t)}`} /></li>)}</ul> : <Empty>No VPN sign-ins on record.</Empty>}</section>
    </>
  );
}
