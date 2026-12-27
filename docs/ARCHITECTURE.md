# Architecture

```
src/engine/   the simulation: pure TypeScript, no browser APIs
src/store.ts  holds the current session, dispatches actions, autosaves
src/storage/  IndexedDB
src/ui/       desktop, windows and apps; reads the world, sends actions
```

## Engine
- **World** (`types.ts`) is plain JSON: users, devices, switch ports, firewall, services, tasks, sessions, mail, tickets, alerts, event log, chat, clock.
- **Actions** (`actions.ts`) are the only way to change it. `dispatch(session, action)` clones, checks the role's permissions, applies, and lets a little time pass.
- **Clock and jobs** (`jobs.ts`): a queue of recurring work such as phone Wi-Fi retries, scheduled tasks and intruder activity. Waiting 5 + 10 minutes gives the same world as waiting 15.
- **One authentication path** (`auth.ts`): desktop, Wi-Fi, SSO, tasks and VPN all call `attempt()`. It updates the bad-password count, locks accounts and writes the matching events on each system involved, so roles always see consistent evidence. Passwords are modelled as generation numbers. No password text exists.
- **One connectivity model** (`net.ts`): `connect()` walks the physical path and names the first break. Ping, tracert, the map, printing and sign-ins all ask it, so they cannot disagree. Three questions stay separate: does a device have power, can it be reached, and does it answer ping. Tracert lists routed hops only. The map shows every switch.
- **Symptoms and causes**: standard terminal output gives the symptom. The failed port and its reason are shown in the consoles (Network, `show ports`), in hints and in the debrief.
- **Closing report** (`report.ts`): `recordFacts()` notes every relevant successful action. `reviewReport()` returns `blocks` (missing parts, claims the record contradicts) and `warnings` (weak or conflicting reasoning, can be filed anyway). `scoreReport()` explains the points. The summary is read for concrete facts such as systems, addresses, an action and a check, from many wordings. No AI, no required phrase.
- **Causes and faults**: `faults.ts` plants 12 faults and is shared by all modes. `causes.ts` describes the four lockout causes: clues, what counts as fixed, hints.
- **Career** (`career.ts`): tickets with setup, completion check, grading and neglect effects. Neglected or damaging work sets up later tickets.
- **Replay** (`session.ts`): a session stores its seed (or snapshot) and its actions. `replay()` rebuilds the world, `fingerprint()` compares it.

## Saves
Database `cyberrange` has separate stores for incident, career, sandbox, snapshots and settings. One save per mode. Snapshots belong to the sandbox only.

Session version 2 belongs to 1.1. `migrate.ts` turns a version 1 save into one: the saved world stays as it is and becomes the new starting point, and the facts for the closing report come from replaying the old actions. The original is kept in the `meta` store under `original-<mode>`. A save that cannot be read is reported for its mode and does not affect the others.

## Desktop
- `windows.ts` places, snaps and refits windows as pure functions. A new window goes where it covers the least. When the browser window shrinks, every window is pulled back in.
- `guide.ts` derives the current task and next step from the world.
- Messages look for a spot that covers no control, or as few as possible.
- All colours are theme variables in `styles.css`. `Theme.tsx` applies light, dark or the system's choice.

## Decisions
| Decision | Reason |
| --- | --- |
| Hidden cause comes from the case number, before play | Reproducible cases, no change of cause during play |
| Time moves on actions, or on request | Nobody loses because they read slowly |
| Changes need a handoff in Incident Mode | Handoffs carry evidence instead of being a button |
| Store built on `useSyncExternalStore` | One small store does not need a library |
| Network app loads on demand | React Flow is the largest dependency |
| Own ZIP writer in `scripts/package.mjs` | No extra dependency, identical input gives an identical file |
| A migrated save replays from the moment of migration | 1.1 rules differ from 1.0, so older steps would give another result |
| A weak report can be filed, a false one cannot | A wrong conclusion is the player's to make. A claimed action that never happened is not |
| ESLint 9 | The accessibility plugin does not support a newer major version yet |

## Known simplifications
- Every wrong password counts toward lockout. Real Active Directory can ignore the most recent previous passwords for this count, so a stale phone does not always lock an account.
- Replication between domain controllers, Kerberos tickets and certificate-based Wi-Fi are not modelled.
