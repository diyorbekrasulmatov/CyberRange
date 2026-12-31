# CyberRange

[![CI](https://github.com/diyorbekrasulmatov/CyberRange/actions/workflows/ci.yml/badge.svg)](https://github.com/diyorbekrasulmatov/CyberRange/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-1.1.0-12353d)](RELEASE_NOTES.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[![Play Live Demo](https://img.shields.io/badge/Play%20Live%20Demo-GitHub%20Pages-0b6e4f?style=for-the-badge)](https://diyorbekrasulmatov.github.io/CyberRange/)
[![Download Release](https://img.shields.io/badge/Download%20v1.1.0-Offline%20ZIP-1f4e79?style=for-the-badge)](https://github.com/diyorbekrasulmatov/CyberRange/releases/latest)

**Live Demo:** [https://diyorbekrasulmatov.github.io/CyberRange/](https://diyorbekrasulmatov.github.io/CyberRange/)

CyberRange is a single-player browser simulation of corporate IT operations and security incident response. You work at **Northbridge Technologies**, a fictional 48-person company, investigating realistic operational and security problems using an integrated desktop of tickets, directory management, Windows and RADIUS event logs, an interactive network topology map, a SIEM, and a simulated command console.

Everything runs locally in your browser. There is no backend, no external API, no telemetry, and no host command execution.

![CyberRange main menu showing saved Incident and Career progress alongside Sandbox mode](docs/screenshots/menu.png)

| Incident investigation desktop (dark theme) | Interactive network topology in Sandbox mode |
| --- | --- |
| ![Case File handoff and Chat investigation in Incident Mode](docs/screenshots/desktop.png) | ![Network map tracing PRN-2F during a Sandbox floor uplink outage](docs/screenshots/map.png) |

<details>
<summary>Spoiler: Scored closing report and debrief view (reveals an Incident Mode solution)</summary>

![Scored closing report and debrief rationale](docs/screenshots/debrief.png)

</details>

---

## Game Modes

CyberRange runs all three modes on the same deterministic simulation engine, with separate per-mode browser saves:

- **Incident Mode** — An Accounting employee changed her password and keeps getting locked out. Investigate across all four operational roles (`Help Desk`, `Systems Admin`, `Network Admin`, and `SOC Analyst`) using evidence handoffs. Each case seed deterministically selects one of **four hidden root causes** spanning user devices, server automation, shared authentication infrastructure, and unauthorized account activity. After fixing the root cause and running a 15-minute verification watch, you file a structured closing report checked against the actual case record (contradictions and missing proof are flagged with reasons) and review a full debrief. Progressive hints are available on demand.

<details>
<summary>Spoilers: Incident Mode hidden root causes and deterministic case numbers</summary>

Each case number maps deterministically to one of four hidden causes (useful for replaying specific scenarios or demonstrating the project):

1. **Case `1`** — A personal phone still authenticating to staff Wi-Fi with the old password.
2. **Case `3`** — A scheduled task (`AP-Ledger-Sync`) on `FIN-APP01` running under Sarah's personal account.
3. **Case `7`** — A misconfigured SSO gateway (`SSO01`) with a 30-day credential cache affecting multiple users.
4. **Case `2`** — An unauthorized account takeover over VPN with rogue MFA, a hidden inbox rule, and an active webmail session.

</details>

- **Career Mode** — Start as a named IT intern across **five supervised shifts** (*Front counter*, *Joiners, leavers, full disks*, *Follow the cable*, *Signal and noise*, and *On call*). Mistakes and neglected work carry forward into later shifts. Reach **70 reputation** by the end of Shift 4 to earn promotion and choose one of four specializations: *Senior Support Technician*, *Junior Systems Administrator*, *Junior Network Engineer*, or *Junior Security Analyst*.

- **Sandbox Mode** — Full access to every console, account, service, switch port, and firewall rule as `Range Operator`. Inject **12 realistic operational and security faults** across accounts, servers, network, and security, observe live telemetry across all logs and devices, and save or restore full world snapshots.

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

## How the Simulation Works

### Unified Network Connectivity (Sandbox Example)
In Sandbox Mode, injecting a **Floor 2 uplink down** fault disables the core switch uplink serving Floor 2. Because `ping`, `tracert`, the network topology map, printing, and authentication all query one shared connectivity engine:
- `ping PRN-2F` times out and `tracert PRN-2F` stops at the last reachable routed hop without leaking the exact failed switch port in standard terminal output.
- The Network console distinguishes devices that still have power from devices that cannot be reached behind the broken link, while unaffected floors stay reachable.
- Restoring a saved snapshot recovers the entire topology, account state, and event log history.

### Guided Walkthroughs (Spoilers)

If you want to play Incident Mode and Career Mode blind first, skip the two collapsed walkthroughs below.

<details>
<summary>Spoiler: Step-by-step Incident Mode walkthrough (Case 1)</summary>

1. **Help Desk** verifies Sarah by calling back on her directory extension (rather than trusting caller ID alone), learns she only changed her password on her laptop, pins the statement, and hands the case to Systems Admin.
2. **Systems Admin** checks `DC01` Event `4740` (account locked), finds caller computer `NPS01`, then inspects `NPS01` Event `6273` (RADIUS access denied) to obtain the client MAC address.
3. **Network Admin** traces that MAC address on the topology map to `PHN-SMITCHELL` connected to `AP-2F-EAST`.
4. **Remediation & Verification:** Unlocking the account alone causes another lockout within minutes. Updating Sarah's saved Wi-Fi password while locked stops retries without falsely claiming access until her account is unlocked. After both steps, a 15-minute verification watch confirms zero new failures.
5. **SOC Analyst** triages the SIEM alerts, links pinned evidence, selects verified actions and checks, writes a concrete summary, and reviews the scored report breakdown in the Debrief.

</details>

<details>
<summary>Spoiler: Career Mode Shift 1 example scenario (social engineering)</summary>

In Shift 1, an urgent ticket claims the CFO needs an immediate password reset before a board call from a withheld number, using pressure and a leaked employee ID. Calling the CFO's directory extension exposes the impersonation; refusing the reset and escalating to Security earns reputation, while resetting it triggers downstream consequences in later shifts.

</details>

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

For full architectural notes, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). For interview preparation notes *(contains gameplay spoilers)*, see [docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md).

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| UI & Visualization | React 19, TypeScript 5.9, React Flow (`@xyflow/react`), Lucide React, Instrument Sans & IBM Plex Mono (`@fontsource`) |
| Build & Tooling | Vite 8, ESLint 9 (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`) |
| Persistence | Browser IndexedDB (`src/storage/db.ts`) with automatic v1.0 to v1.1 save migration |
| Testing | Vitest 5 (unit & simulation tests), Playwright (end-to-end browser tests), `@axe-core/playwright` (WCAG 2.1 A/AA checks) |

---

## Installation & Running Locally

### Option 1 — Play the Live Demo (No Setup)
Open [https://diyorbekrasulmatov.github.io/CyberRange/](https://diyorbekrasulmatov.github.io/CyberRange/) in a modern browser. Chromium has the most extensive test coverage.

### Option 2 — Offline Release ZIP
Download `cyberrange-v1.1.0.zip` and `cyberrange-v1.1.0.zip.sha256` from [GitHub Releases](https://github.com/diyorbekrasulmatov/CyberRange/releases/latest), optionally verify the checksum (`sha256sum -c cyberrange-v1.1.0.zip.sha256`), extract the archive, and launch the bundled local server (opening `app/index.html` directly over `file://` is blocked by browser module CORS rules):

```bash
# Linux / macOS
./start.sh        # serves on http://127.0.0.1:4320 (pass a port as $1 if needed)

# Windows or cross-platform (requires Node.js 18+ or Python 3)
node serve.mjs
# or
python3 -m http.server 4320 --bind 127.0.0.1 --directory app
```

### Option 3 — Run from Source

Requires **Node.js 22.12+ or 24** (developed and tested on Node.js 24):

```bash
git clone https://github.com/diyorbekrasulmatov/CyberRange.git
cd CyberRange
npm install
npm run dev
```

Open `http://127.0.0.1:4317` in your browser.

### Build & Package Commands

```bash
# Relocatable production build (used by local preview and the standalone release ZIP)
npm run build
npm run preview   # serves dist/ at http://127.0.0.1:4318

# GitHub Pages production build (with /CyberRange/ base path)
npm run build:pages

# Build the standalone release ZIP and SHA-256 checksum in release/
npm run package
```

### Publishing the Live Demo

Every push to `main` runs all checks. If they pass, the same CI run publishes the GitHub Pages build it has just tested. Pull requests, forks and other branches never publish.

To publish again by hand, open **Actions → CI → Run workflow** and choose `main`. This repeats every check first. Repeating an older run does not publish it, because only the newest commit on `main` is accepted. `tests/unit/deployment.test.ts` checks these rules.

---

## Testing

Run the full verification pipeline:

```bash
npm run typecheck   # TypeScript strict typecheck (tsc -b --noEmit)
npm run lint        # ESLint with --max-warnings 0 and jsx-a11y rules
npm test            # 160 Vitest unit tests across 9 suites
npm run build       # Production bundle verification
npm run e2e         # 49 Playwright browser & WCAG 2.1 AA tests against dist/
```

You can also run all five checks in one command.

```bash
npm run check
```

### Firefox and WebKit

CI runs the full Chromium suite plus ten checks each in Playwright Firefox and WebKit on Linux. The `@cross-browser` tests cover all three game modes, saved progress, keyboard controls, themes, role handoffs, text scaling and network map layout.

After `npm ci`, install both additional engines and run the cross-browser tests.

```bash
npx playwright install --with-deps firefox webkit
npm run build
npm run e2e:cross
```

Use `npx playwright test --project=firefox` or `--project=webkit` to run one engine. The Chromium executable override applies only to the Chromium project.

#### Browser settings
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

- **Browser and OS coverage** — Linux CI covers Chromium and selected Firefox and WebKit workflows. Testing WebKit on Linux does not verify Safari on Apple devices. Windows, macOS and physical mobile devices remain untested. Phone layout checks use a `390x844` viewport.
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

CyberRange is released under the **MIT License** (`Copyright (c) 2026 Diyorbek Rasulmatov`). See [LICENSE](LICENSE) for full terms.

Bundled third-party software retains its own licenses, including React, React Flow, D3 modules, Zustand, and Lucide icons (MIT, ISC, and BSD-3-Clause), and the fonts Instrument Sans and IBM Plex Mono (SIL Open Font License 1.1). Running `npm run package` generates full bundled license texts in `THIRD_PARTY_LICENSES.txt`, which is also included inside the official release ZIP.
