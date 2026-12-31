# Beginner interview guide

How to present CyberRange and talk about what it teaches. Play each cause once before an interview. You should be able to explain every step without notes.

## Be honest about the project
This is a simulation, not work experience. It was built with AI assistance, so say so if you are asked how it was made, and describe your own part accurately. Claim only what you can explain or demonstrate.

## Thirty-second introduction
> CyberRange is a browser simulation of a 48-person company. A user keeps getting locked out after a password change, and I investigate as help desk, sysadmin, network and SOC. The cause differs between cases, so I have to follow evidence: event logs, RADIUS records, a network trace and SIEM alerts. Then I fix the source and prove that the fix holds.

## Five-minute demo
Choose "Play a specific case number" and enter **1** (a phone with an old Wi-Fi password).

1. **Help Desk.** Take the ticket, call Sarah back on the directory number, and ask where she changed her password. Pin the answer.
2. **Hand off** to Systems Admin in Case File, with the evidence.
3. **Systems Admin.** Find event 4740 on DC01. The caller is NPS01, the RADIUS server. On NPS01, event 6273 shows a hardware address. Pin both.
4. **Network Admin.** Trace that address on the map. It is Sarah's phone. Pin it.
5. **Fix.** Ask Sarah to update the saved Wi-Fi password, unlock her account, and start the 15-minute watch.
6. **SOC Analyst.** Judge the alerts, then write the closing report: cause, scope, exposure, the evidence, what you did and how you know it holds. Close the case and open the Report tab of the debrief.

The top bar switches roles. After a handoff, a button takes you straight to the next one.

To show why the order matters, unlock the account first and wait 15 minutes. It locks again. The other order also teaches something: if Sarah updates the phone while the account is still locked, the retries stop, but she has no access until you unlock her.

Other causes: case **3** is a scheduled task, **7** is the SSO gateway, **2** is an account takeover.

## Concepts to know
| Term | Plain explanation |
| --- | --- |
| Account lockout | After several wrong passwords the account is blocked for a while, which slows down guessing. |
| Active Directory | Microsoft's directory of users, computers and groups. Domain controllers check sign-ins against it. |
| RADIUS | The service that Wi-Fi and VPN equipment asks whether a sign-in is allowed. |
| SSO | Sign in once, then use several applications. |
| MFA | A second proof besides the password, such as an app prompt. |
| Service account | An account for software. It keeps jobs independent of a person's password. |
| VLAN | A separate logical network on shared equipment, such as guests and Finance. |
| DHCP | Gives devices their network addresses. A rogue DHCP server hands out wrong ones. |
| SIEM | Collects logs from many systems, and raises alerts from patterns. |
| True or false positive | The alert was right, or it reacted to normal activity. |

| Windows event | Meaning |
| --- | --- |
| 4740 | Account locked. Names the caller computer. |
| 4625 | Sign-in failed. Logon type 4 is a scheduled job. |
| 4771, 4776 | Wrong password through Kerberos, or through NTLM. |
| 6273 | The RADIUS server denied access. |

Event 3110 on the SSO gateway and the `R-` alert rules are invented for the game.

## Likely questions
**A user keeps getting locked out. What do you do?**
Verify who is calling. Find the lockout event and its caller computer, then follow that to the real source: phone, scheduled task, service, saved credential or attacker. Fix the source, unlock, watch that it holds, and document it.

**Why not just unlock the account?**
The device with the old password keeps trying, so it locks again. If the source is an attacker, unlocking also gives them more guesses.

**How do you verify a caller?**
With something the caller does not control, such as calling back on the number in the directory. Caller ID can be faked, and employee numbers can leak.

**How do you tell a mistake from an attack?**
Look at the source and the pattern. An internal device failing at regular intervals suggests a saved password. An outside address, several accounts or a success after failures suggests an attack.

**The password was changed after a takeover. Is that enough?**
No. End open sessions, remove unknown MFA devices and inbox rules, block the source, check what was accessed, and declare the incident.

**How do you know a fix worked?**
I test it and then watch for longer than the fault takes to return. The user also confirms.

**A printer does not answer ping. Is it off?**
Not necessarily. It can have power and be cut off by a failed link before it, or it can ignore ping. I check whether its neighbours answer and where the path stops, then look at the switch port.

**What belongs in a closing report?**
The cause, the evidence for it, what was changed, the scope, and how the fix was verified. Another technician should be able to follow it without asking me.

**Several people report the same fault. What changes?**
Priority rises, and I look for what they share and what changed there recently, instead of solving each ticket alone.

**What is least privilege?**
People and services get only the access they need. In shift two, a new starter gets the Marketing group and nothing else.

## Technical questions about the project
- **How is evidence kept consistent?** Every sign-in goes through one function, which writes the events for all systems involved. Screens only read them.
- **How do ping and the map agree?** Both ask one function that walks the path and finds the first break. A test compares them for every device under every kind of break.
- **How is the report judged without AI?** Selected actions and checks are compared with a record of what happened. The text is only searched for concrete facts, in many wordings, so an unusual phrasing can be missed.
- **How does replay work?** A session stores a seed and the list of actions. The same input rebuilds the same world.
- **How was it tested?** 160 unit tests, 133 of them on the simulation engine and saving, and 49 Playwright browser tests against the production build. See the Testing section in `README.md`.
- **What would you improve?** Test other browsers, let players export saves, and model Active Directory's handling of recent old passwords.

## A story to practise
Use situation, task, action, result, and say that it comes from a simulation:
> In a simulated case, the logs blamed a server for a user's lockouts. It was tempting to restart that server. I checked its log and found that it only forwarded requests from a phone. We updated the phone, the account stayed unlocked for the 15-minute watch, and I documented the cause. I learned that the first system in the log is often a messenger.
