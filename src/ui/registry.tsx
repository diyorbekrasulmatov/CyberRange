
import { BookOpen, Boxes, BriefcaseBusiness, FolderSearch, MessagesSquare, Network, ScrollText, Server, Settings, ShieldAlert, SquareTerminal, Ticket, Trophy, UsersRound, type LucideIcon } from 'lucide-react';
import type { RoleId, World } from '../engine/types';

export interface AppDef { id: string; title: string; icon: LucideIcon; w: number; h: number; roles?: RoleId[]; show?: (w: World) => boolean }
const mode = (m: string) => (w: World) => w.config.mode === m;

export const APPS: AppDef[] = [
  { id: 'case', title: 'Case File', icon: FolderSearch, w: 620, h: 600, show: mode('incident') },
  { id: 'career', title: 'My Shift', icon: BriefcaseBusiness, w: 760, h: 640, show: mode('career') },
  { id: 'sandbox', title: 'Range Console', icon: Boxes, w: 780, h: 640, show: mode('sandbox') },
  { id: 'tickets', title: 'Tickets', icon: Ticket, w: 820, h: 600, show: (w) => w.config.mode !== 'sandbox' },
  { id: 'chat', title: 'Chat', icon: MessagesSquare, w: 760, h: 580 },
  { id: 'directory', title: 'Directory', icon: UsersRound, w: 940, h: 620, roles: ['helpdesk', 'sysadmin', 'soc'] },
  { id: 'events', title: 'Event Viewer', icon: ScrollText, w: 980, h: 620, roles: ['sysadmin'] },
  { id: 'servers', title: 'Servers', icon: Server, w: 860, h: 600, roles: ['helpdesk', 'sysadmin'] },
  { id: 'network', title: 'Network', icon: Network, w: 1060, h: 680, roles: ['network'] },
  { id: 'siem', title: 'SIEM', icon: ShieldAlert, w: 980, h: 640, roles: ['soc'] },
  { id: 'terminal', title: 'Terminal', icon: SquareTerminal, w: 800, h: 480 },
  { id: 'handbook', title: 'Handbook', icon: BookOpen, w: 780, h: 600 },
  { id: 'debrief', title: 'Debrief', icon: Trophy, w: 900, h: 680, show: (w) => !!w.case?.closed },
  { id: 'settings', title: 'Settings', icon: Settings, w: 560, h: 560 },
];
export const appDef = (id: string) => APPS.find((a) => a.id === id)!;
export const appsFor = (w: World) => APPS.filter((a) => (!a.show || a.show(w)) && (!a.roles || w.role === 'admin' || a.roles.includes(w.role)));
