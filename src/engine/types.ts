/** Every type here is plain JSON: the whole world can be cloned, stored and hashed. */

export type Mode = 'incident' | 'career' | 'sandbox';
export type RoleId = 'helpdesk' | 'sysadmin' | 'network' | 'soc' | 'admin';
export type CauseId = 'wifi' | 'task' | 'sso' | 'intrusion';
export type Track = 'support' | 'systems' | 'network' | 'security';

export interface MfaDevice { id: string; label: string; addedAt: number; rogue?: boolean }
export interface InboxRule { id: string; name: string; action: string; createdAt: number; rogue?: boolean }

export interface User {
  id: string;
  name: string;
  title: string;
  dept: string;
  floor: 1 | 2 | 3;
  managerId?: string;
  employeeNo: string;
  ext: string;
  kind: 'employee' | 'service' | 'leaver';
  enabled: boolean;
  locked: boolean;
  lockedAt?: number;
  badPwd: number;
  lastBadPwd?: number;
  lastLogon?: number;
  /** Password generations stand in for real passwords: no secret text exists anywhere. */
  pwdVersion: number;
  pwdSetAt: number;
  mustChange: boolean;
  groups: string[];
  mfa: MfaDevice[];
  rules: InboxRule[];
}

export type DeviceKind =
  | 'workstation' | 'phone' | 'server' | 'printer' | 'ap' | 'switch'
  | 'firewall' | 'controller' | 'internet' | 'rogue';

export interface Device {
  id: string;
  kind: DeviceKind;
  label: string;
  ip: string;
  mac: string;
  ownerId?: string;
  floor?: 1 | 2 | 3;
  /** Powered on. Whether it can be reached is worked out by `connect` in net.ts. */
  up: boolean;
  isolated: boolean;
  /** Forwards traffic but is configured to ignore ping and traceroute. */
  silent?: boolean;
  /** Wireless clients associate to an AP; everything else hangs off a switch port. */
  apId?: string;
  portId?: string;
  folders?: Folder[];
  diskGb?: number;
}
export interface Folder { id: string; path: string; gb: number; note: string; safe: boolean; removed?: boolean }

export interface SwitchPort {
  id: string;
  switchId: string;
  num: number;
  vlan: number;
  expectedVlan: number;
  enabled: boolean;
  deviceId?: string;
  desc: string;
}

export type Zone = 'staff' | 'guest' | 'servers' | 'finance' | 'internet';
export interface FwRule { id: string; order: number; src: Zone | 'any'; dst: Zone | 'any'; action: 'allow' | 'deny'; enabled: boolean; note: string }

export type Via = 'desktop' | 'wifi' | 'sso' | 'task' | 'vpn';

/** Something that stores a credential and presents it on a timer. */
export interface CredClient {
  id: string;
  userId: string;
  via: Via;
  deviceId: string;
  version: number;
  everySec: number;
  burst: number;
  enabled: boolean;
  ip?: string;
  /** Hostile clients never learn new passwords. */
  hostile?: boolean;
}

export type ServiceKind = 'directory' | 'radius' | 'sso' | 'spooler' | 'mail' | 'backup' | 'app';
export interface Service {
  id: string;
  name: string;
  kind: ServiceKind;
  hostId: string;
  running: boolean;
  autoStart: boolean;
  /** `config` is what is on disk, `active` is what the process loaded at its last start. */
  config: Record<string, string | number | boolean>;
  active: Record<string, string | number | boolean>;
  cache: Record<string, { version: number; at: number }>;
}

export interface ScheduledTask {
  id: string;
  name: string;
  hostId: string;
  runAs: string;
  version: number;
  everySec: number;
  retries: number;
  enabled: boolean;
  lastRun?: number;
  lastResult: 'success' | 'failed' | 'never';
  purpose: string;
  author: string;
}

export interface Session {
  id: string;
  userId: string;
  kind: 'vpn' | 'webmail';
  ip: string;
  origin: string;
  startedAt: number;
  active: boolean;
  rogue?: boolean;
  reads: number;
}

export interface PrintJob { id: string; owner: string; doc: string; status: 'error' | 'queued' }
export interface PrintedJob { id: string; owner: string; doc: string; t: number }
/** `done` holds the last few printed documents, newest first. */
export interface PrintQueue { deviceId: string; jobs: PrintJob[]; done?: PrintedJob[] }

export type LogName =
  | 'security' | 'system' | 'radius' | 'wlan' | 'vpn' | 'firewall' | 'mail' | 'sso' | 'task' | 'audit' | 'endpoint';
export type Level = 'info' | 'warning' | 'error' | 'critical';

export interface SimEvent {
  id: string;
  t: number;
  log: LogName;
  host: string;
  code?: number;
  level: Level;
  text: string;
  fields: Record<string, string>;
  userId?: string;
  clue?: string;
}

export type Verdict = 'true_positive' | 'false_positive';
export interface Alert {
  id: string;
  t: number;
  rule: string;
  title: string;
  detail: string;
  severity: 'low' | 'medium' | 'high';
  eventIds: string[];
  userId?: string;
  verdict?: Verdict;
  truth: Verdict;
  clue?: string;
  shift?: number;
}

export interface MailMessage {
  id: string;
  t: number;
  from: string;
  subject: string;
  to: string;
  clicked: boolean;
  submitted: boolean;
  purged: boolean;
  campaign?: string;
}

export interface Ticket {
  id: string;
  def: string;
  title: string;
  body: string;
  requester: string;
  priority: 'P1' | 'P2' | 'P3' | 'P4';
  openedAt: number;
  due: number;
  status: 'open' | 'in_progress' | 'resolved' | 'escalated';
  notes: { t: number; by: string; text: string }[];
  verified?: 'strong' | 'weak' | 'failed';
  reopened: number;
  shift?: number;
}

export interface ChatMsg { id: string; t: number; from: string; text: string; clue?: string }
export interface Thread { id: string; unread: number; msgs: ChatMsg[] }
export interface Notice { id: string; t: number; title: string; text: string; tone: 'info' | 'good' | 'warn' | 'bad'; read: boolean; app?: string; role?: RoleId }

export type RefKind = 'event' | 'alert' | 'chat' | 'task' | 'service' | 'session' | 'mfa' | 'rule' | 'trace' | 'account';
export interface Ref { kind: RefKind; id: string }
export interface Evidence { id: string; ref: Ref; t: number; pinnedAt: number; role: RoleId; title: string; detail: string; clue?: string }

export interface Handoff { id: string; t: number; from: RoleId; to: RoleId; evidenceIds: string[]; note: string }
export interface Watch { startedAt: number; endsAt: number; status: 'running' | 'passed' | 'failed'; reason?: string }
/** Something the player really did in a case. Closing reports are checked against this list. */
export interface CaseFact { id: string; t: number; role: RoleId }
export interface ReportFields { rootCause: string; scope: string; exposure: string; evidenceIds: string[]; actions: string[]; verification: string[]; summary: string }
export interface ReportReview { t: number; returns: number; blocks: string[]; warnings: string[] }
export interface JournalEntry { t: number; kind: 'world' | 'player' | 'good' | 'bad'; role?: RoleId; text: string }

export interface CaseState {
  engaged: RoleId[];
  handoffs: Handoff[];
  watch?: Watch;
  hintLevels: Record<string, number>;
  hintsUsed: number;
  hintLog: { t: number; text: string }[];
  relocks: number;
  prematureClosures: number;
  violations: { id: string; text: string; cost: number }[];
  declared?: number;
  confirmedSignIn?: number;
  exposure: number;
  fraudSent?: boolean;
  /** Missing only in worlds built by version 1.0. */
  facts?: CaseFact[];
  review?: ReportReview;
  /** Cases closed in version 1.0 have no evidence, actions or verification fields. */
  closed?: { t: number } & Pick<ReportFields, 'rootCause' | 'scope' | 'exposure' | 'summary'> & Partial<ReportFields>;
}

export interface Grade { ticketId: string; title: string; rep: number; lines: { good: boolean; text: string }[] }
export interface ShiftReview { shift: number; grades: Grade[]; repBefore: number; repAfter: number; quote: string }
export interface CareerState {
  player: { name: string; avatar: number };
  shift: number;
  phase: 'ready' | 'working' | 'review' | 'promotion' | 'finished';
  title: string;
  rep: number;
  repStart: number;
  track?: Track;
  promotedAt?: number;
  coached: string[];
  flags: Record<string, boolean>;
  grades: Grade[];
  reviews: ShiftReview[];
}

export type Job =
  | { k: 'client'; id: string; left?: number }
  | { k: 'task'; id: string }
  | { k: 'rogue' }
  | { k: 'attackerMove' }
  | { k: 'watch' }
  | { k: 'unlock'; userId: string; lockedAt: number }
  | { k: 'notice'; title: string; text: string; tone: Notice['tone'] }
  | { k: 'consequence'; id: string };
export interface QueueItem { at: number; seq: number; job: Job }

export interface WorldConfig {
  seed: number;
  mode: Mode;
  cause?: CauseId;
  playerName?: string;
  avatar?: number;
}

export interface World {
  schema: 1 | 2;
  config: WorldConfig;
  rng: number;
  seq: number;
  now: number;
  role: RoleId;
  users: Record<string, User>;
  devices: Record<string, Device>;
  ports: Record<string, SwitchPort>;
  fw: { rules: FwRule[]; blocked: string[]; managedOnly: boolean };
  policy: { threshold: number; windowMin: number; durationMin: number };
  clients: Record<string, CredClient>;
  services: Record<string, Service>;
  tasks: Record<string, ScheduledTask>;
  sessions: Session[];
  prints: Record<string, PrintQueue>;
  mail: MailMessage[];
  blockedSenders: string[];
  events: SimEvent[];
  alerts: Alert[];
  tickets: Ticket[];
  threads: Record<string, Thread>;
  notices: Notice[];
  evidence: Evidence[];
  journal: JournalEntry[];
  queue: QueueItem[];
  terminal: { kind: 'in' | 'out' | 'err'; text: string }[];
  trace?: { id: string; query: string; deviceId: string; path: string[]; title: string; detail: string; brief?: string; clue?: string };
  injected: { id: string; t: number; label: string }[];
  rogueDhcp?: { portId: string; affected: string[] };
  attack?: { ip: string; moves: number; gaveUp: boolean };
  case?: CaseState;
  career?: CareerState;
}

export type Action =
  | { type: 'wait'; seconds: number }
  | { type: 'role'; role: RoleId }
  | { type: 'chat'; npc: string; option: string }
  | { type: 'readThread'; npc: string }
  | { type: 'readNotices' }
  | { type: 'takeTicket'; ticketId: string }
  | { type: 'noteTicket'; ticketId: string; text: string }
  | { type: 'verifyIdentity'; ticketId: string; method: 'callback' | 'manager' | 'employeeNo' | 'callerId' }
  | { type: 'resolveTicket'; ticketId: string; note: string }
  | { type: 'escalateTicket'; ticketId: string; team: 'security' | 'systems' | 'network'; note: string }
  | { type: 'unlock'; userId: string }
  | { type: 'resetPassword'; userId: string; guided: boolean }
  | { type: 'setEnabled'; userId: string; enabled: boolean }
  | { type: 'setGroup'; userId: string; group: string; member: boolean }
  | { type: 'createUser'; name: string; title: string; dept: string; groups: string[] }
  | { type: 'editUser'; userId: string; title: string; dept: string }
  | { type: 'revokeSessions'; userId: string }
  | { type: 'removeMfa'; userId: string; mfaId: string }
  | { type: 'removeRule'; userId: string; ruleId: string }
  | { type: 'service'; serviceId: string; op: 'start' | 'stop' | 'restart' | 'flush' }
  | { type: 'serviceConfig'; serviceId: string; key: string; value: string | number | boolean }
  | { type: 'autoStart'; serviceId: string; on: boolean }
  | { type: 'task'; taskId: string; op: 'enable' | 'disable' | 'run' | 'updatePassword' | 'runAs'; runAs?: string }
  | { type: 'cleanFolder'; hostId: string; folderId: string }
  | { type: 'restoreFolder'; hostId: string; folderId: string }
  | { type: 'printJob'; printerId: string; op: 'cancel' | 'clear'; jobId?: string }
  | { type: 'port'; portId: string; enabled?: boolean; vlan?: number }
  | { type: 'power'; deviceId: string; up: boolean }
  | { type: 'fwRule'; ruleId: string; enabled: boolean }
  | { type: 'blockIp'; ip: string; blocked: boolean }
  | { type: 'vpnPolicy'; managedOnly: boolean }
  | { type: 'isolate'; deviceId: string; isolated: boolean }
  | { type: 'trace'; query: string }
  | { type: 'triage'; alertId: string; verdict: Verdict }
  | { type: 'purgeMail'; campaign: string }
  | { type: 'blockSender'; domain: string; blocked: boolean }
  | { type: 'pin'; ref: Ref }
  | { type: 'unpin'; evidenceId: string }
  | { type: 'handoff'; to: RoleId; evidenceIds: string[]; note: string }
  | { type: 'watch' }
  | { type: 'hint' }
  | { type: 'declareIncident' }
  | ({ type: 'closeCase'; accept?: boolean } & Pick<ReportFields, 'rootCause' | 'scope' | 'exposure' | 'summary'> & Partial<ReportFields>)
  | { type: 'policy'; threshold: number; windowMin: number; durationMin: number }
  | { type: 'cmd'; line: string }
  | { type: 'startShift' }
  | { type: 'endShift' }
  | { type: 'continueCareer' }
  | { type: 'specialize'; track: Track }
  | { type: 'inject'; incident: string };

export type ActionType = Action['type'];
export interface Result { ok: boolean; message: string; tone?: Notice['tone'] }
