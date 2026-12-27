# CyberRange

[![CI](https://github.com/diyorbekrasulmatov/CyberRange/actions/workflows/ci.yml/badge.svg)](https://github.com/diyorbekrasulmatov/CyberRange/actions/workflows/ci.yml)
[![Deploy GitHub Pages](https://github.com/diyorbekrasulmatov/CyberRange/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/diyorbekrasulmatov/CyberRange/actions/workflows/deploy-pages.yml)
[![Version](https://img.shields.io/badge/version-1.1.0-12353d)](RELEASE_NOTES.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Live Demo:** [https://diyorbekrasulmatov.github.io/CyberRange/](https://diyorbekrasulmatov.github.io/CyberRange/)

CyberRange is a single-player browser simulation of corporate IT operations and security incident response. You work at **Northbridge Technologies**, a fictional 48-person company, investigating realistic operational and security problems using an integrated desktop of tickets, directory management, Windows and RADIUS event logs, an interactive network topology map, a SIEM, and a simulated command console.

Everything runs locally in your browser. There is no backend, no external API, no telemetry, and no host command execution.

![CyberRange main menu showing saved Incident and Career progress alongside Sandbox mode](docs/screenshots/menu.png)

| Incident investigation desktop (dark theme) | Interactive network topology with a floor uplink outage |
| --- | --- |
| ![Case File handoff and Chat investigation in Incident Mode](docs/screenshots/desktop.png) | ![Network map tracing PRN-2F past a shut down core switch port](docs/screenshots/map.png) |

![Scored closing report and debrief rationale](docs/screenshots/debrief.png)

---

## Game Modes

CyberRange runs all three modes on the same deterministic simulation engine, with separate per-mode browser saves:

- **Incident Mode** — Sarah Mitchell in Accounting changed her password and keeps getting locked out. Investigate across all four operational roles (`Help Desk`, `Systems Admin`, `Network Admin`, and `SOC Analyst`) using evidence handoffs. Each case seed deterministically selects one of **four hidden root causes**:
  1. A personal phone still authenticating to staff Wi-Fi with the old password (case `1`)
  2. A scheduled task (`AP-Ledger-Sync`) on `FIN-APP01` running under Sarah's personal account (case `3`)
  3. A misconfigured SSO gateway (`SSO01`) with a 30-day credential cache affecting multiple users (case `7`)
  4. An unauthorized account takeover over VPN with rogue MFA, a hidden inbox rule, and an active webmail session (case `2`)

  After fixing the root cause and running a 15-minute verification watch, you file a structured closing report checked against the actual case record (contradictions and missing proof are flagged with reasons) and review a full debrief. Optional progressive hints are built in.

- **Career Mode** — Start as a named IT intern across **five supervised shifts** (*Front counter*, *Joiners, leavers, full disks*, *Follow the cable*, *Signal and noise*, and *On call*). Mistakes and neglected work carry forward into later shifts. Reach **70 reputation** by the end of Shift 4 to earn promotion and choose one of four specializations: *Senior Support Technician*, *Junior Systems Administrator*, *Junior Network Engineer*, or *Junior Security Analyst*.

- **Sandbox Mode** — Full access to every console, account, service, switch port, and firewall rule as `Range Operator`. Inject **12 realistic faults** (stale phone password, scheduled task on a personal account, SSO credential cache fault, account takeover, phishing campaign, malware beacon, access point in wrong VLAN, rogue DHCP router, leftover guest firewall rule, Floor 2 uplink down, RADIUS service stopped, and blocked print queue), observe live telemetry across all logs and devices, and save/restore full world snapshots.

---

## Operational Roles

| Role | Primary Focus | Key Consoles & Tools | Example Terminal Commands |
| --- | --- | --- | --- |
| **Help Desk** | Caller identity verification, user interviews, ticket intake, safe unlocks/resets, print queues | Tickets, Chat, Directory, Case File | `net user`, `Search-ADAccount -LockedOut`, `Unlock-ADAccount`, `ping`, `nslookup` |
| **Systems Admin** | Domain/RADIUS/SSO event logs, service configuration, scheduled tasks, account persistence cleanup | Event Viewer, Servers, Directory | `Get-WinEvent`, `schtasks`, `Get-Service`, `Restart-Service` |
| **Network Admin** | Physical/routed path tracing, wireless client logs, switch ports, VLANs, firewall and VPN controls | Network (Topology, Wireless, Switch ports, Firewall & VPN) | `tracert`, `trace`, `show wireless`, `show vpn`, `show ports`, `block` |
| **SOC Analyst** | SIEM log correlation, alert triage (true vs. false positive), compromise scoping, incident declaration and closing reports | SIEM, Case File, Debrief | `search`, `alerts` |
| **Range Operator** *(Sandbox)* | Fault injection, cross-role observation, snapshot save/restore | Range Console + all consoles above | Full access to all simulated commands |

---

## Realistic Scenarios & Examples

### 1. Tracing a Recurring Lockout Across Roles (Incident Case `1`)
1. **Help Desk** verifies Sarah by calling back on her directory extension (rather than trusting caller ID alone), learns she only changed her password on her laptop, pins the statement, and hands the case to Systems Admin.
2. **Systems Admin** checks `DC01` Event `4740` (account locked), finds caller computer `NPS01`, then inspects `NPS01` Event `6273` (RADIUS access denied) to obtain the client MAC address.
3. **Network Admin** traces that MAC address on the topology map to `PHN-SMITCHELL` connected to `AP-2F-EAST`.
4. **Remediation & Verification**: Simply unlocking the account causes another lockout within minutes. Updating Sarah's saved Wi-Fi password while locked stops retries without falsely claiming access until her account is unlocked. After both steps, a 15-minute verification watch confirms zero new failures.
5. **SOC Analyst** triages the SIEM alerts, links pinned evidence, selects verified actions/checks, writes a concrete summary, and reviews the scored report breakdown in the Debrief.

### 2. Unified Network Connectivity & Fault Isolation (Sandbox)
Injecting **Floor 2 uplink down** shuts down switch port `CORE-SW:3` leading to `SW-2F`. Because `ping`, `tracert`, the network topology map, printing, and authentication all query the same connectivity engine:
- `ping PRN-2F` times out and `tracert PRN-2F` stops at the last reachable routed hop (`CORE-SW`) without leaking the failed switch port in standard terminal output.
- The Network console distinguishes devices that still have power from devices that are unreachable behind the broken link, while `PRN-1F` remains reachable.
- Restoring a saved snapshot cleanly recovers the entire topology, accounts, and logs.

### 3. Social Engineering & Least Privilege (Career Mode)
In Shift 1, an urgent ticket claims the CFO needs an immediate password reset before a board call from a withheld number, using pressure and a leaked employee ID. Calling the CFO's directory extension exposes the impersonation; refusing the reset and escalating to Security earns reputation, while resetting it triggers downstream consequences in later shifts.

---

## Architecture

CyberRange separates its deterministic simulation engine from browser storage and React UI components so that every console, log, alert, and terminal command reads from one consistent world state.

```mermaid
flowchart LR
    UI["src/ui/<br/>Desktop, Windows, Apps, Themes"] -->|dispatch Action| Store["src/store.ts<br/>Session State & Autosave"]
    Store -->|pure transition| Engine["src/engine/<br/>World, Auth, Net, Jobs, Causes, Career, Report"]
    Engine -->|new World snapshot| Store
    Store -->|read state| UI
    Store <-->|per-mode saves & snapshots| Storage["src/storage/<br/>IndexedDB & v1->v2 Migration"]
```

Key design properties:
- **Pure simulation engine (`src/engine/`)** — No DOM APIs, `Date.now()`, or `Math.random()`. All state transitions pass through `dispatch()` using a seeded PRNG and simulated clock, enabling deterministic session replay and fingerprint verification.
- **Single authentication path (`src/engine/auth.ts`)** — Desktop, Wi-Fi, SSO, scheduled tasks, and VPN sign-ins all call `attempt()`, generating correlated `DC01`, `NPS01`, `SSO01`, wireless, VPN, and SIEM events from one source of truth. Passwords are modeled as generation counters; no real password strings exist.
- **Single connectivity model (`src/engine/net.ts`)** — `connect()` walks the physical path and identifies the first break, keeping `ping`, `tracert`, the React Flow map, printing, and sign-in paths in agreement.
- **Fact-checked closing reports (`src/engine/report.ts`)** — Evaluates structured root cause, scope, exposure, linked evidence, recorded remediation actions, and summary facts without AI or rigid exact-phrase matching.

For full architectural notes, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). For guidance on discussing the concepts modeled in this project, see [docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md).

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| UI & Visualization | React 19, TypeScript 5.9, React Flow (`@xyflow/react`), Lucide React, Instrument Sans & IBM Plex Mono (`@fontsource`) |
| Build & Tooling | Vite 8, ESLint 9 (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`) |
| Persistence | Browser IndexedDB (`src/storage/db.ts`) with automatic v1.0 to v1.1 save migration |
| Testing | Vitest 5 (unit & simulation tests), Playwright (end-to-end browser tests), `@axe-core/playwright` (WCAG 2.1 A/AA checks) |

---

## Installation & Local Development

### Prerequisites
- **Node.js 22.12+ or 24** (developed and tested on Node.js 24)
- A modern Chromium-based browser

### Run from source

```bash
git clone https://github.com/diyorbekrasulmatov/CyberRange.git
cd CyberRange
npm install
npm run dev
```

Open `http://127.0.0.1:4317` in your browser.

### Build locally & for GitHub Pages

```bash
# Relocatable production build (used by local preview and the standalone release ZIP)
npm run build
npm run preview   # serves dist/ at http://127.0.0.1:4318

# GitHub Pages production build (with /CyberRange/ base path)
npm run build:pages
```

### Build and run the standalone release ZIP

```bash
npm run package
```

This creates `release/cyberrange-v1.1.0.zip` and its SHA-256 checksum (with bundled `THIRD_PARTY_LICENSES.txt`). After extracting the archive, serve it locally (opening `app/index.html` directly over `file://` is blocked by browser module CORS rules):

```bash
# Linux / macOS
./start.sh        # serves on http://127.0.0.1:4320 (pass a port as $1 if needed)

# Windows or cross-platform
node serve.mjs
# or
python3 -m http.server 4320 --bind 127.0.0.1 --directory app
```

---

## Testing

Run the full verification pipeline:

```bash
npm run typecheck   # TypeScript strict typecheck (tsc -b --noEmit)
npm run lint        # ESLint with --max-warnings 0 and jsx-a11y rules
npm test            # 132 Vitest unit tests across 7 suites
npm run build       # Production bundle verification
npm run e2e         # 49 Playwright browser & WCAG 2.1 AA tests against dist/
```

Or run all five checks together with:

```bash
npm run check
```

Notes for browser tests:
- Playwright automatically uses `CHROMIUM_PATH` if set, `/usr/bin/chromium` when installed on Linux, or Playwright's managed Chromium (`npx playwright install chromium`).
- `npm run e2e` serves `dist/` on `127.0.0.1:4318`. To run the suite against an already running instance (for example, an extracted release archive), pass `E2E_BASE_URL=http://127.0.0.1:4320 npm run e2e`.

---

## Privacy & Safety

- **100% client-side execution** — CyberRange does not connect to any backend server, analytics service, or external API.
- **Browser-local saves** — Game progress, snapshots, and theme/accessibility settings are stored strictly in your browser's IndexedDB database (`cyberrange`), isolated by mode. Clearing site data removes local saves.
- **v1.0 save migration** — Saves and snapshots created in v1.0.0 on the same origin automatically migrate to v1.1.0 while keeping an untouched backup copy in IndexedDB.
- **Fictional data & sandboxed console** — All users, domains (`northbridge.example`), IP addresses (RFC 1918 / RFC 5737 documentation ranges), logs, and tickets are synthetic. Terminal commands operate exclusively on in-memory JavaScript state and never touch your computer or network.

---

## Known Limitations

- **Browser and OS coverage** — Automated and manual verification has been performed on **Chromium on Linux only**. Firefox, Safari, macOS, Windows, and physical mobile devices are currently untested (mobile layout is tested via emulated phone viewports at `390x844`).
- **Accessibility testing scope** — Verified with automated WCAG 2.1 Level A and AA checks (`axe-core`) and keyboard navigation tests, not with assistive screen readers.
- **Closing report matching** — The rule-based report checker recognizes many natural phrasings without AI, but unusual wording may trigger a warning; players can still submit a report with warnings unless required facts are missing or contradicted by the case record.
- **Save portability** — Saves remain in a single browser/origin and cannot yet be exported or imported across devices.
- **Simulation simplifications** — Real-world behaviors such as Active Directory's recent-password lockout grace handling, multi-DC replication, Kerberos tickets, and certificate-based Wi-Fi are intentionally simplified.
- **Language** — English only.

See [RELEASE_NOTES.md](RELEASE_NOTES.md) for the complete v1.1.0 and v1.0.0 changelog and known limits.

---

## Development Status & Transparency

CyberRange **v1.1.0** is a stable, complete release covering all three modes, unified network connectivity, fact-checked closing reports, light/dark workplace themes, window snapping, keyboard controls, and v1.0 save migration.

CyberRange was built with AI assistance (Claude Code) and is intended as an educational, hands-on IT operations and security simulation—not a replacement for production operational experience.

---

## License & Third-Party Notices

CyberRange is released under the **MIT License**. See [LICENSE](LICENSE) for details.

Bundled third-party software retains its own licenses, including React, React Flow, D3 modules, Zustand, and Lucide icons (MIT, ISC, and BSD-3-Clause), and the fonts Instrument Sans and IBM Plex Mono (SIL Open Font License 1.1). Running `npm run package` generates full bundled license texts in `THIRD_PARTY_LICENSES.txt`.
