---
title: 'Day 2 notes – Apps, protect, support'
---

# Day 2 notes – Apps, protect, support

> Summary of what was covered on Day 2, with sources – not a transcript. Recommendations marked "trainer recommendation" are field experience, not Microsoft documentation. "Lab observation" means the trainer saw it in the training tenant. Links marked "community" point to non-Microsoft sources.

## Key takeaways

- Apps and scripts fail in the IME, not in the MDM channel. Start with `IntuneManagementExtension.log` and follow the component it names.
- The detection rule decides Installed – not the exit code alone. When the portal and the log disagree, the log is right.
- Intune has no repair action for a required Win32 app. The lever is the detection rule: an on-demand remediation that removes the detection file (Lab 6.2).
- Context and host decide what a script sees: user or System, 32- or 64-bit. A 32-bit host writes `HKLM\SOFTWARE` to `WOW6432Node`.
- A remediation runs only after detection exits with `1`. An IME restart runs pending platform scripts, not remediations.
- Intune evaluates compliance, Entra ID enforces access. The sign-in log names the policy and what was missing.
- No PRT, no SSO: `dsregcmd /status` first, then `klist`.
- A log viewer shows one device; a script answers one question on every device. Build sensors that only detect – keep diagnosis and repair apart.

## 5. App deployment and the Intune Management Extension

- The IME is a second agent next to the built-in MDM client: PowerShell scripts, remediations, Win32 and Store apps, custom compliance. Installed as an MSI when the first such workload targets the device or user; new versions roll out automatically.
- **When it acts:** a change or sync (IC3 push, within minutes), the required-app timer every 60 minutes as safety net, a full check-in about every 8 hours, service start, Company Portal sync. Failed scripts are retried at the next three check-ins.
- **Client health:** a scheduled task checks the IME against `HealthCheck.xml` and repairs it – `ClientHealth.log`.
- **Snapshots:** a VM reverted to an old snapshot brings back an old IME state – take a new baseline (trainer recommendation).

### IME logs

| Log | Answers |
|---|---|
| `IntuneManagementExtension.log` | Check-in, which policies arrived, which component got them |
| `AppWorkload.log` | Win32 and Store apps: download, install, detection, reporting |
| `AppActionProcessor.log` | Which action the IME decided for an app |
| `AgentExecutor.log` | Platform scripts: command line, exit code, output |
| `HealthScripts.log` | Remediations, custom compliance scripts, managed installer, on-demand runs |
| `ClientHealth.log` | Health of the IME itself |

All in `C:\ProgramData\Microsoft\IntuneManagementExtension\Logs`. More history: `HKLM\SOFTWARE\Microsoft\IntuneWindowsAgent\Logging` – `LogMaxHistory`, `LogMaxSize` (community, Peter van der Woude).

### Win32 app – from policy to Installed

- Stages: policy received → dependencies → detection → applicability and requirements → download (Incoming → Staging → Staged, hash check, decrypt, unzip into `C:\Windows\IMECache`) → install command → exit code → restart check → detection again → compliance state message → report and toast.
- **State in the registry** (community, MSEndpointMgr): `HKLM\SOFTWARE\Microsoft\IntuneManagementExtension\Win32Apps` – device-targeted apps under the all-zeros GUID, user-targeted apps under the user's Entra object ID. The state messages hold Applicability, ComplianceState, DesiredState and ErrorCode as JSON.
- **Global Retry Schedule** (community, confirmed in the lab): a retry code is retried 3 times, 5 minutes apart, then only every 24 hours. Forcing a re-evaluation by deleting the GRS keys works but is unofficial – Lab 6.2 packages it as an on-demand remediation.
- **Checklist:** requirements → status (Apps → Monitor → App install status) → assignment → error code (AppWorkload.log, Learn error reference) → download → install command, return codes, detection rule → pilot.
- App protection and app configuration: APP targets **user groups**; app configuration for managed apps uses the MAM channel (user groups), for managed devices the OS MDM channel (user or device groups). Configure each setting in one channel only.
- Apple accounts on iPhone/iPad: the sign-in decides App Store access and Activation Lock risk – Managed Apple Accounts browse only, apps come as VPP device licenses.

Sources: Learn – Intune management extension · Troubleshoot Win32 app issues · Intune app installation error reference · community: MSEndpointMgr – Win32 app state messages demystified

## 6. Scripts and remediations

| Platform script rule | |
|---|---|
| Context | Logged-on credentials Yes = user, No = System |
| Host | 32-bit unless "Run script in 64-bit PowerShell host" = Yes |
| Signature check | Off by default (lab observation; AgentExecutor sets AllSigned or Bypass) |
| Runs | Once – again only when script or policy changes; device scripts run for every new user |
| Failure | Retried at the next three IME check-ins, then it stays failed; timeout 30 minutes; < 200 KB |
| Not supported | Entra registered only, Windows in S mode, Surface Hub |

- "Succeeded" but nothing happened: check context, host and antivirus sandboxing of AgentExecutor.
- **Remediations:** detection on schedule → exit `1` = issue → remediation → detection again. Any other exit code or empty output = no issue. Output max. 2,048 characters, UTF-8, no reboot commands. License: Windows Enterprise E3/E5, Education A3/A5 or VDA.
- Where to look: Scripts and remediations → Device status (add the output columns), device → Monitor → Remediations, `HealthScripts.log`. **Run remediation** on one device: online, WNS reachable, one at a time.
- An IME restart runs pending platform scripts, not remediations (lab observation, Lab 6.1).
- Lab 6.2: on-demand remediation that removes the detection file and the GRS keys, then restarts the IME after three minutes – never assign it to a group.

Sources: Learn – Use PowerShell scripts on Windows devices · Remediations

## 7. Compliance and Conditional Access

- "Mark devices with no compliance policy assigned as" defaults to **Compliant** – set Not compliant when you use Conditional Access.
- Compliance status validity period: default 30 days – silence alone makes a device noncompliant.
- Windows: client-driven evaluation (preview) – a local change can trigger a new check.
- **Users or devices?** Both work on 1:1 Windows devices. User groups follow the user, but without a signed-in user the policy is not re-evaluated (lab observation). Device groups evaluate under System, so the state is current at first sign-in. Shared and kiosk devices need device groups.
- The result is always a device state written to the Entra device object – Conditional Access reads it there.
- **Blocked?** Entra admin center → Sign-in logs, filter Conditional Access = Failure: the Conditional Access tab names the policy and what was missing; Device info shows what Entra knew. Errors: `53000` DeviceNotCompliant, `53001` DeviceNotDomainJoined, `53003` BlockedByConditionalAccess. Empty device info: the browser did not pass the device identity.

Sources: Learn – Device compliance get started · Monitor results of your Intune device compliance policies · Conditional Access sign-in troubleshooting

## 8. SSO and Microsoft Entra Kerberos

- Microsoft Entra Kerberos issues a cloud TGT, and a partial TGT for on-premises AD through the Kerberos server object – no line of sight to a DC needed for Azure Files.
- Windows Hello for Business cloud Kerberos trust needs Microsoft Entra Kerberos; without it, Hello sign-in gives no access to on-premises resources.
- Azure Files: hybrid identities, Entra Kerberos on the storage account, admin consent for the new service principal, MFA excluded for the storage app, share- and file-level permissions.
- Entra hybrid join via Microsoft Entra Kerberos (preview): no AD FS, no Entra Connect device sync – DC on Windows Server 2025, cloud Kerberos trust, SCP.
- Web sign-in is not supported on hybrid joined or domain joined devices.

| Check | Healthy |
|---|---|
| `dsregcmd /status` → SSO State | `AzureAdPrt`, `CloudTgt`, `OnPremTgt` = YES |
| Kerberos server object | One per domain, keys current (`Get-AzureADKerberosServer`) |
| `klist` | krbtgt from `KERBEROS.MICROSOFTONLINE.COM`, service ticket for the file server |

Sources: Learn – Windows Hello for Business cloud Kerberos trust · Microsoft Entra Kerberos for Azure Files · Hybrid join using Microsoft Entra Kerberos · Web sign-in

## 9. Legacy management conflicts (demo)

- The order of the clients decides the authority: ConfigMgr first → co-management with sliders; Intune first → all workloads stay with Intune until the authority is switched.
- Authority: `HKLM\SOFTWARE\Microsoft\DeviceManageabilityCSP\Provider\MS DM Server`, `ConfigInfo` – `1` Intune, `2` Configuration Manager (community source; the key alone takes effect only after a co-management baseline/compliance trigger).
- Group Policy wins over MDM by default. **MDM Wins Over GP** (Policy CSP ControlPolicyConflict) blocks the GP value – Policy CSP settings only. Proof: `MDMDiagReport.html` → Blocked Group Policies.

Sources: Learn – Policy CSP ControlPolicyConflict · community: Microsoft Community Hub – Windows Autopilot with co-management

## 10. Support, retire and community tools

- **Remove apps and configurations** on one device – temporarily; Restore brings it back, otherwise it returns after 8–24 hours. Gets the user working while you fix the cause.
- **Remote Desktop to Entra joined devices:** mstsc → Advanced → use a web account. Conditional Access applies to the app Microsoft Remote Desktop.
- **Not every problem is in your tenant:** the Windows 11 23H2 security baseline issue IT773677 – check Tenant status → Service health first.
- **Use, don't build, a viewer:** Intune Debug Toolkit v3 (community, MSEndpointMgr) – IME diagnostics, Win32 inspector, remediations reader, RSOP, SyncML Viewer, log reader, CMTrace. OneTrace comes with the ConfigMgr Support Center (`SupportCenterInstaller.msi ADDLOCAL=OneTraceApplication`).
- **AI for log analysis:** remove tenant IDs, user and device names first, use the company-approved tool, check every answer against the log.

Sources: Learn – Remove apps and configuration from devices · Connect to remote Microsoft Entra joined device · Support Center OneTrace · community: MSEndpointMgr – Intune Debug Toolkit

## 11. Troubleshooting at scale with scripts and Graph

- A viewer answers for one device, line by line. A script answers one question on every device, decodes numbers into words and runs where nothing is installed.
- **Toolbox/Diagnostics** (read-only, draft): `Invoke-IntuneTriage.ps1` (HTML + zip for the ticket), `Get-Win32AppState.ps1` (decoded state and error code), `Get-MdmPolicyState.ps1` (provider vs current), `Get-MdmDiagnosticEvent.ps1` (MDM errors grouped by CSP URI, event 75/76), `Detect-IntuneClientHealth.ps1` (sensor).
- **Sensor:** a remediation package with a detection script only – exit `1` lists the device With issues, output max. 2,048 characters. Read the output per device in Device status; for the whole fleet the Remediation results page loads `deviceRunStates` and turns `key=value` parts into columns – that is why the Sensor builder writes them that way. Keep diagnosis and repair apart (trainer recommendation).
- **Graph for ticket questions:** three IDs and leftover Entra objects; `retrieveDeviceAppInstallationStatusReport` for install state and `HexErrorCode` per device; `deviceRunStates` for the last remediation run and the next expected one; `troubleshootingEvents` for enrollment failures; `deviceActionResults` for remote actions; `auditEvents` for what changed.

Sources: Learn – Remediations · Intune reports available using Graph · enrollmentTroubleshootingEvent · deviceHealthScriptDeviceState · Collect MDM logs · Diagnose MDM enrollment
