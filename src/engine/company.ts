import type { Device, FwRule, RoleId, SwitchPort, User } from './types';

/** Fictional staff. [name, title, dept, floor, manager id] */
const STAFF: [string, string, string, 1 | 2 | 3, string?][] = [
  ['Elena Vasquez', 'Chief Financial Officer', 'Executive', 3, 'r.ashworth'],
  ['Rowan Ashworth', 'Chief Executive Officer', 'Executive', 3],
  ['Imogen Clarke', 'Chief of Staff', 'Executive', 3, 'r.ashworth'],
  ['Grace Lindholm', 'Accounting Manager', 'Accounting', 2, 'e.vasquez'],
  ['Sarah Mitchell', 'Accounts Payable Specialist', 'Accounting', 2, 'g.lindholm'],
  ['Owen Tran', 'Accounts Receivable Specialist', 'Accounting', 2, 'g.lindholm'],
  ['Beatriz Costa', 'Payroll Specialist', 'Accounting', 2, 'g.lindholm'],
  ['Felix Moreau', 'Financial Analyst', 'Accounting', 2, 'g.lindholm'],
  ['Joan Eriksen', 'Staff Accountant', 'Accounting', 2, 'g.lindholm'],
  ['Samir Haddad', 'HR Manager', 'People', 1, 'i.clarke'],
  ['Lucy Abara', 'Recruiter', 'People', 1, 's.haddad'],
  ['Connor Walsh', 'HR Generalist', 'People', 1, 's.haddad'],
  ['Mei Tanaka', 'Front Desk Coordinator', 'People', 1, 's.haddad'],
  ['Andre Baptiste', 'Sales Director', 'Sales', 1, 'r.ashworth'],
  ['Tom Alvarez', 'Account Executive', 'Sales', 1, 'a.baptiste'],
  ['Rina Kapoor', 'Account Executive', 'Sales', 1, 'a.baptiste'],
  ['Daniel Osei', 'Account Executive', 'Sales', 1, 'a.baptiste'],
  ['Kirsten Vogel', 'Sales Engineer', 'Sales', 1, 'a.baptiste'],
  ['Luis Ferreira', 'Sales Development Rep', 'Sales', 1, 'a.baptiste'],
  ['Hannah Boyd', 'Customer Success Manager', 'Sales', 1, 'a.baptiste'],
  ['Pavel Novak', 'Customer Success Manager', 'Sales', 1, 'a.baptiste'],
  ['Claire Dupont', 'Marketing Director', 'Marketing', 1, 'r.ashworth'],
  ['James Whitlock', 'Content Strategist', 'Marketing', 1, 'c.dupont'],
  ['Yuki Mori', 'Brand Designer', 'Marketing', 1, 'c.dupont'],
  ['Tara Singh', 'Events Manager', 'Marketing', 1, 'c.dupont'],
  ['Ben Carver', 'Digital Marketing Analyst', 'Marketing', 1, 'c.dupont'],
  ['Naomi Feld', 'VP Engineering', 'Engineering', 3, 'r.ashworth'],
  ['Arjun Mehta', 'Staff Engineer', 'Engineering', 3, 'n.feld'],
  ['Sofia Rossi', 'Software Engineer', 'Engineering', 3, 'n.feld'],
  ['Liam Gallagher-Reyes', 'Software Engineer', 'Engineering', 3, 'n.feld'],
  ['Chidi Eze', 'Software Engineer', 'Engineering', 3, 'n.feld'],
  ['Freya Nilsen', 'QA Engineer', 'Engineering', 3, 'n.feld'],
  ['Marco Bianchi', 'Firmware Engineer', 'Engineering', 3, 'n.feld'],
  ['Aisha Rahman', 'Data Engineer', 'Engineering', 3, 'n.feld'],
  ['Peter Hollis', 'Hardware Engineer', 'Engineering', 3, 'n.feld'],
  ['Zoe Park', 'Product Designer', 'Engineering', 3, 'n.feld'],
  ['Viktor Sorokin', 'DevOps Engineer', 'Engineering', 3, 'n.feld'],
  ['Emily Foster', 'Technical Writer', 'Engineering', 3, 'n.feld'],
  ['Gareth Pugh', 'Operations Manager', 'Operations', 2, 'i.clarke'],
  ['Leila Azizi', 'Supply Chain Planner', 'Operations', 2, 'g.pugh'],
  ['Noah Brandt', 'Logistics Coordinator', 'Operations', 2, 'g.pugh'],
  ['Carmen Ortiz', 'Facilities Coordinator', 'Operations', 2, 'g.pugh'],
  ['Victor Lindqvist', 'IT Director', 'IT', 2, 'r.ashworth'],
  ['Marcus Bell', 'Help Desk Lead', 'IT', 2, 'v.lindqvist'],
  ['Ingrid Halvorsen', 'Systems Administrator', 'IT', 2, 'v.lindqvist'],
  ['Dele Okafor', 'Network Engineer', 'IT', 2, 'v.lindqvist'],
  ['Hana Sato', 'Security Analyst', 'IT', 2, 'v.lindqvist'],
  ['Julian Reed', 'IT Support Technician', 'IT', 2, 'm.bell'],
];

export const HEADCOUNT = STAFF.length;
export const samFor = (name: string) => {
  const parts = name.toLowerCase().split(' ');
  return `${parts[0]![0]}.${parts[parts.length - 1]!.replace(/[^a-z]/g, '')}`;
};

export const GROUPS = [
  'Staff', 'Accounting', 'Payroll', 'People', 'Sales', 'Marketing', 'Engineering', 'Operations',
  'Executive', 'IT-Support', 'VPN-Users', 'Finance-Approvers', 'Domain-Admins',
];
export const DEPTS = ['Accounting', 'Engineering', 'Executive', 'IT', 'Marketing', 'Operations', 'People', 'Sales'];

const DEPT_GROUP: Record<string, string> = { IT: 'IT-Support' };

export const ROLE_NAMES: Record<RoleId, string> = {
  helpdesk: 'Help Desk', sysadmin: 'Systems Admin', network: 'Network Admin', soc: 'SOC Analyst', admin: 'Range Operator',
};

const mac = (n: number) =>
  `02:4E:42:${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(':')}`;

export function buildUsers(pwdBase: number): Record<string, User> {
  const out: Record<string, User> = {};
  const add = (u: Partial<User> & Pick<User, 'id' | 'name'>) => {
    out[u.id] = {
      title: '', dept: 'IT', floor: 2, employeeNo: '-', ext: '-', kind: 'employee', enabled: true, locked: false,
      badPwd: 0, pwdVersion: 1, pwdSetAt: pwdBase, mustChange: false, groups: [], mfa: [], rules: [], ...u,
    };
  };
  STAFF.forEach(([name, title, dept, floor, managerId], i) => {
    const id = samFor(name);
    const groups = ['Staff', DEPT_GROUP[dept] ?? dept];
    if (['Sales', 'Executive', 'IT', 'Accounting'].includes(dept)) groups.push('VPN-Users');
    if (name === 'Beatriz Costa') groups.push('Payroll');
    if (['Elena Vasquez', 'Grace Lindholm'].includes(name)) groups.push('Finance-Approvers');
    if (['Ingrid Halvorsen', 'Victor Lindqvist'].includes(name)) groups.push('Domain-Admins');
    add({
      id, name, title, dept, floor, ...(managerId ? { managerId } : {}),
      employeeNo: `NB${1040 + i * 7}`, ext: `2${two(i + 10)}`, groups,
      pwdSetAt: pwdBase - (i % 11) * 5 * 86400,
      mfa: [{ id: `mfa-${id}`, label: `${name.split(' ')[0]}'s phone (authenticator)`, addedAt: pwdBase - 200 * 86400 }],
    });
  });
  const svc: [string, string, string][] = [
    ['svc-ledger', 'Ledger sync service', 'Runs accounting integrations on FIN-APP01'],
    ['svc-backup', 'Backup service', 'Runs nightly backups on BKP01'],
    ['svc-scanner', 'Vulnerability scanner', 'Authorised internal scanning'],
  ];
  svc.forEach(([id, name, title]) => add({ id, name, title, kind: 'service', groups: ['Service-Accounts'] }));
  add({
    id: 'k.brandt', name: 'Kyle Brandt', title: 'Systems Analyst (left Fri 6 Mar)', kind: 'leaver', employeeNo: 'NB1391',
    ext: '259', managerId: 'v.lindqvist', enabled: false, groups: ['Staff', 'IT-Support', 'VPN-Users'],
  });
  return out;
}
const two = (n: number) => String(n).padStart(2, '0');

const PHONE_OWNERS = [
  's.mitchell', 'g.lindholm', 'o.tran', 'e.vasquez', 't.alvarez', 'r.kapoor', 'a.baptiste', 'c.dupont',
  'j.whitlock', 'n.feld', 'a.mehta', 'g.pugh', 'v.lindqvist', 's.haddad',
];

export const SWITCHES = ['CORE-SW', 'SRV-SW', 'SW-1F', 'SW-2F', 'SW-3F'];
export const FLOOR_APS: Record<1 | 2 | 3, string[]> = {
  1: ['AP-1F-LOBBY', 'AP-1F-SALES'], 2: ['AP-2F-EAST', 'AP-2F-WEST'], 3: ['AP-3F-ENG', 'AP-3F-BOARD'],
};

export function buildEstate(users: Record<string, User>) {
  const devices: Record<string, Device> = {};
  const ports: Record<string, SwitchPort> = {};
  const portCount: Record<string, number> = {};
  let n = 0x100;
  const dev = (d: Partial<Device> & Pick<Device, 'id' | 'kind' | 'label' | 'ip'>) => {
    devices[d.id] = { mac: mac(++n), up: true, isolated: false, ...d };
    return devices[d.id]!;
  };
  const plug = (d: Device, switchId: string, vlan: number, desc: string) => {
    const num = (portCount[switchId] = (portCount[switchId] ?? 0) + 1);
    const id = `${switchId}:${num}`;
    ports[id] = { id, switchId, num, vlan, expectedVlan: vlan, enabled: true, deviceId: d.id, desc };
    d.portId = id;
  };

  dev({ id: 'INTERNET', kind: 'internet', label: 'Internet', ip: '-' });
  dev({ id: 'FW01', kind: 'firewall', label: 'Edge firewall and VPN gateway', ip: '10.20.0.1', silent: true });
  dev({ id: 'CORE-SW', kind: 'switch', label: 'Core switch', ip: '10.20.0.2' });
  plug(dev({ id: 'SRV-SW', kind: 'switch', label: 'Server switch', ip: '10.20.0.3' }), 'CORE-SW', 1, 'Uplink to server switch');
  ([1, 2, 3] as const).forEach((f) =>
    plug(dev({ id: `SW-${f}F`, kind: 'switch', label: `Floor ${f} access switch`, ip: `10.20.0.${10 + f}`, floor: f }), 'CORE-SW', 1, `Uplink to floor ${f}`));
  plug(dev({ id: 'WLC01', kind: 'controller', label: 'Wireless controller', ip: '10.20.0.20' }), 'CORE-SW', 1, 'Wireless controller');

  const servers: [string, string, string][] = [
    ['DC01', 'Domain controller (primary)', '10.20.10.11'], ['DC02', 'Domain controller (secondary)', '10.20.10.12'],
    ['NPS01', 'RADIUS server for Wi-Fi and VPN', '10.20.10.15'], ['SSO01', 'Single sign-on gateway', '10.20.10.16'],
    ['MAIL01', 'Mail and webmail', '10.20.10.21'], ['FS01', 'File server', '10.20.10.31'],
    ['FIN-APP01', 'Finance application server', '10.20.10.35'], ['PRINT01', 'Print server', '10.20.10.41'],
    ['BKP01', 'Backup server', '10.20.10.51'], ['SIEM01', 'Log collection and alerting', '10.20.10.61'],
  ];
  servers.forEach(([id, label, ip]) => plug(dev({ id, kind: 'server', label, ip }), 'SRV-SW', 10, label));
  devices['FS01']!.diskGb = 2000;
  devices['FS01']!.folders = [
    { id: 'depts', path: 'D:\\Shares\\Departments', gb: 640, note: 'Live department shares, in daily use', safe: false },
    { id: 'finarch', path: 'D:\\Shares\\Finance-Archive', gb: 310, note: 'Closed ledgers 2019-2025. Seven-year legal retention', safe: false },
    { id: 'profiles', path: 'D:\\Profiles', gb: 220, note: 'Roaming user profiles', safe: false },
    { id: 'iislogs', path: 'D:\\Temp\\old-installers', gb: 45, note: 'Installers from the 2023 laptop rollout', safe: true },
    { id: 'dumps', path: 'D:\\Temp\\crash-dumps', gb: 60, note: 'Memory dumps from a spooler fault closed in January', safe: true },
  ];

  ([1, 2, 3] as const).forEach((f) => {
    FLOOR_APS[f].forEach((id, i) =>
      plug(dev({ id, kind: 'ap', label: `Access point, floor ${f}`, ip: `10.20.5.${f * 10 + i}`, floor: f }), `SW-${f}F`, 5, 'Wireless access point'));
    plug(dev({ id: `PRN-${f}F`, kind: 'printer', label: `Floor ${f} printer`, ip: `10.20.6.${f}`, floor: f }), `SW-${f}F`, 6, 'Printer');
  });

  let ip = 20;
  Object.values(users).filter((u) => u.kind === 'employee').forEach((u, i) => {
    const vlan = u.dept === 'Accounting' ? 40 : 30;
    const d = dev({
      id: `NB-WS-${101 + i}`, kind: 'workstation', label: `${u.name}'s laptop dock`, ip: `10.20.${vlan}.${ip++}`,
      ownerId: u.id, floor: u.floor,
    });
    plug(d, `SW-${u.floor}F`, vlan, `Desk: ${u.name}`);
  });
  PHONE_OWNERS.forEach((id, i) => {
    const u = users[id]!;
    const aps = FLOOR_APS[u.floor];
    dev({
      id: `PHN-${id.replace('.', '').toUpperCase()}`, kind: 'phone', label: `${u.name.split(' ')[0]}'s phone`,
      ip: `10.20.50.${30 + i}`, ownerId: id, floor: u.floor, apId: id === 's.mitchell' ? 'AP-2F-EAST' : aps[i % aps.length]!,
    });
  });
  return { devices, ports };
}

export const VLANS: Record<number, string> = {
  1: 'Infrastructure', 5: 'Wireless APs', 6: 'Printers', 10: 'Servers', 30: 'Staff', 40: 'Finance', 60: 'Guest', 999: 'Quarantine',
};

export const baseRules = (): FwRule[] => [
  { id: 'fw-10', order: 10, src: 'staff', dst: 'servers', action: 'allow', enabled: true, note: 'Staff to business servers' },
  { id: 'fw-20', order: 20, src: 'finance', dst: 'servers', action: 'allow', enabled: true, note: 'Finance to business servers' },
  { id: 'fw-30', order: 30, src: 'staff', dst: 'internet', action: 'allow', enabled: true, note: 'Staff web access' },
  { id: 'fw-40', order: 40, src: 'finance', dst: 'internet', action: 'allow', enabled: true, note: 'Finance web access' },
  { id: 'fw-60', order: 60, src: 'guest', dst: 'internet', action: 'allow', enabled: true, note: 'Guest Wi-Fi, internet only' },
  { id: 'fw-90', order: 90, src: 'any', dst: 'any', action: 'deny', enabled: true, note: 'Default deny' },
];

export const userDevice = (devices: Record<string, Device>, userId: string, kind: 'workstation' | 'phone') =>
  Object.values(devices).find((d) => d.ownerId === userId && d.kind === kind);
