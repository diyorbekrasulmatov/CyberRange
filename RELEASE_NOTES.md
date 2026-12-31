# Unreleased

## Fixed
- "Save and return to menu" could lose your last action, or show no save at all, when an earlier save was still being written. It now waits until everything is saved.

## Changed
- Firefox and WebKit are tested in CI, next to Chromium.
- The live demo is published by the CI run that checked and built it, and only for the newest commit on `main`. Pull requests and forks cannot publish it.
- Updated a development dependency (`js-yaml`) with a known vulnerability. It was never part of the game.

# CyberRange 1.1.0

One consistent network, honest reports and a new workplace.

## Changed
- **Network.** Ping, tracert, the map, printing and logs share one model. A broken link stops everything beyond it and nothing else. Devices show separately whether they have power and whether they can be reached.
- **Terminal.** Ping, tracert and trace show symptoms. The failed port and its cause are found in the consoles, in the evidence or through hints.
- **Sarah's phone.** Updating the Wi-Fi password while her account is locked stops the retries, but gives no access until the unlock. Chat, logs, account, alerts and the watch agree in either order.
- **Closing report.** Link evidence, and select what you did and how you verified it. Reports with filler, gaps or contradictions come back with reasons. The debrief shows your report and why it scored as it did. It now counts for 20 of 100 points.
- **Workplace.** New Northbridge design, light and dark themes, equal mode cards with saved progress, and a strip with role, task and next step. Handoffs offer a direct switch.
- **Windows.** Better placement, snapping, a window menu, more keyboard control. Windows can no longer be lost off screen.
- **Map.** Names stay readable at any size. Larger zoom buttons and a legend.
- **Printing.** Clearing a queue says at once what was printed.

## Saves from 1.0
Open 1.1 at the same address as before (http://127.0.0.1:4320 by default). Saves and snapshots are converted when you open them. A case you closed in 1.0 keeps its score. Version 1.0 cannot open a converted save. An untouched copy of the original stays in the browser database, but there is no button to restore it.

## Known limits
- Needs a small local web server. `start.sh` is for Linux and macOS. On Windows, run `node serve.mjs`.
- Tested in Chromium on Linux only. Firefox, Safari, macOS and Windows are untested. The phone layout was tested at phone size, not on a phone.
- Accessibility was checked with automated WCAG 2.1 A and AA rules and keyboard tests, not with a screen reader.
- The report check recognizes many wordings, not all. If it misses yours, you can file the report as it is, unless parts are missing or the case record contradicts it.
- The replay check of a converted save starts at the conversion.
- Saves stay in one browser and cannot be exported.
- Some systems are simplified. For example, real Active Directory can ignore recently used old passwords when it counts failed sign-ins.
- English only.

# CyberRange 1.0.0

First complete release.

## Included
- One deterministic simulation shared by all modes: 48 employees, devices, network, sign-ins, tickets and event history.
- Incident Mode with four roles, evidence handoffs, four hidden causes, a verification watch, hints and a scored debrief.
- Career Mode with five different shifts, lasting consequences, reputation, promotion and four specializations.
- Sandbox Mode with 12 faults, editable accounts and network, and snapshots.
- Desktop with windows, taskbar, chat, notifications and a simulated terminal.
- Autosave per mode, reset, retry and a replay check.
- Keyboard control, text up to 125%, reduced motion and a phone layout.

## Known limits
- Needs a small local web server. `start.sh` is for Linux and macOS. On Windows, run `node serve.mjs`.
- Tested in Chromium on Linux only. Firefox, Safari, macOS and Windows are untested.
- Accessibility was checked with automated WCAG 2.1 A and AA rules and keyboard tests, not with a screen reader.
- Saves stay in one browser and cannot be exported.
- Some systems are simplified. For example, real Active Directory can ignore recently used old passwords when it counts failed sign-ins.
- English only.
