import { useState } from 'react';
import { showTour } from '../../store';

const PAGES: { id: string; title: string; body: React.ReactNode }[] = [
  { id: 'start', title: 'How this works', body: <>
    <p>You work inside a simulated company. Apps show its real state, and your changes alter that state. If a fix is right, the symptoms stop. If it is not, somebody will call.</p>
    <h4>Windows</h4><p>Drag a title bar to move a window, and its corner to resize it. Drag it to the left or right edge to fill half the screen, or to the top to fill all of it. The icon in the title bar opens the same choices as a menu.</p><p>With the keyboard, focus that icon: arrow keys move, Shift and arrow keys resize, Ctrl and arrow keys snap. F6 goes to the next window.</p>
    <h4>The bar at the top</h4><p>It shows your role, the current task and a sensible next step. It follows your progress and knows nothing about the hidden cause.</p>
    <h4>Time</h4><p>The clock moves a little with every action. Use the clock menu to let minutes pass or to run it continuously.</p>
    <h4>Saving</h4><p>The game saves after every action, separately for each mode.</p>
    <button type="button" className="btn" onClick={showTour}>Show the introduction again</button></> },
  { id: 'identity', title: 'Identity checks', body: <>
    <p>Anyone can call and claim a name. Confirm it before you change an account.</p>
    <dl className="defs"><dt>Strong</dt><dd>Calling back on the number in our directory, or asking the person's manager. The caller cannot control either one.</dd><dt>Weak</dt><dd>Employee number and caller ID. The number is printed on badges, and caller ID can be faked.</dd></dl>
    <p>Urgency, secrecy and a new phone number together are a warning sign. If a check fails, change nothing and tell Security.</p></> },
  { id: 'lockouts', title: 'Account lockouts', body: <>
    <p>Five wrong passwords within the counting window lock an account. The question is always who, or what, sent them.</p>
    <ol><li>Find event 4740 on the domain controller. It names the <strong>caller computer</strong>.</li><li>Open the log on that computer. A gateway or RADIUS server only passes sign-ins on, so look for the client it names.</li><li>Fix the source. Then unlock. Then watch.</li></ol>
    <p>Anything that stores a password can go stale: phones, scheduled tasks, gateways, mapped drives.</p></> },
  { id: 'events', title: 'Event numbers', body: <table><thead><tr><th scope="col">ID</th><th scope="col">Meaning</th></tr></thead><tbody>{[
    ['4624', 'Sign-in succeeded'], ['4625', 'Sign-in failed on this computer. Logon type 4 is a scheduled task'], ['4771', 'Wrong password, Kerberos'], ['4776', 'Wrong password, checked for another server such as RADIUS'], ['4740', 'Account locked out, with caller computer'], ['4767', 'Account unlocked'], ['4723 / 4724', 'Password changed by the user / reset by staff'], ['4720, 4722, 4725', 'Account created, enabled, disabled'], ['4728 / 4729', 'Added to / removed from a group'], ['4739', 'Domain policy changed'], ['6272 / 6273', 'RADIUS access granted / denied'], ['104 / 201', 'Scheduled task failed / completed'], ['3110', 'SSO gateway used a cached credential'], ['7036', 'Service started or stopped'],
  ].map(([a, b]) => <tr key={a}><th scope="row" className="mono">{a}</th><td>{b}</td></tr>)}</tbody></table> },
  { id: 'wifi', title: 'Wi-Fi, VPN and RADIUS', body: <>
    <p>Staff Wi-Fi and the VPN both check passwords through RADIUS on NPS01. The domain controller therefore sees NPS01 as the caller for both.</p>
    <dl className="defs"><dt>Calling station</dt><dd>The device that asked. For Wi-Fi it is a hardware address. For VPN it is an internet address.</dd><dt>NAS identifier</dt><dd>Where it connected. WLC01 means Wi-Fi, FW01 means VPN.</dd></dl>
    <p>Network Admin can trace a hardware address to a device and an access point.</p></> },
  { id: 'services', title: 'Services and tasks', body: <>
    <p>A service reads its settings when it starts. After a change, restart it, or nothing happens. The SSO gateway keeps its credential cache on disk, so a restart does not empty it.</p>
    <p>Scheduled tasks sign in with a stored password. Run them under a service account, never under a person's account. The ledger job has svc-ledger and the backup job has svc-backup.</p></> },
  { id: 'network', title: 'Switches and firewall', body: <>
    <p>Each port belongs to a VLAN. A device in the wrong VLAN has power and a link, and still cannot reach anything. VLAN 999 is quarantine.</p>
    <p><strong>Powered</strong> and <strong>reachable</strong> are different things. A printer behind a dead switch still has power, and still answers nobody. On the map, “Check port” marks the link that failed. “Unreachable” marks what lost its connection because of it.</p>
    <p>Tracert lists routers only. A hop that stays silent while later hops answer ignores probes and works. When nothing answers any more, the break is behind the last reply. Switches in between do not show up there, so follow the physical path on the map.</p>
    <p>Firewall rules are read from the top and the first match decides. Use the flow test before and after a change.</p></> },
  { id: 'soc', title: 'Alerts and incidents', body: <>
    <dl className="defs"><dt>True positive</dt><dd>The alert describes something that needs a response.</dd><dt>False positive</dt><dd>The activity is real but expected, such as an authorised scan.</dd></dl>
    <p>Changing a password does not end open sessions, and it does not remove an approval device or inbox rule that an intruder added. Check all three.</p>
    <p>Declare a security incident when evidence shows that an outsider got in. Failed attempts alone are not enough.</p></> },
  { id: 'closing', title: 'Closing a case', body: <>
    <p>A good closing report answers four questions: what happened, what you changed, how you know it holds, and who else was affected.</p>
    <p>The report is compared with the case record. Link the evidence that shows the cause, select only what was really done, and name real systems in the summary. If something is missing or contradicts the record, the report comes back with the reasons and you can revise it.</p>
    <p>In Incident Mode a 15-minute verification watch must pass first.</p></> },
];
export function HandbookApp() {
  const [id, setId] = useState('start');
  const p = PAGES.find((x) => x.id === id)!;
  return (
    <div className="split"><ul className="list" aria-label="Handbook pages">{PAGES.map((x) => <li key={x.id}><button type="button" aria-current={x.id === id} onClick={() => setId(x.id)}><strong>{x.title}</strong></button></li>)}</ul>
      <article className="pane prose"><h3>{p.title}</h3>{p.body}</article></div>
  );
}
