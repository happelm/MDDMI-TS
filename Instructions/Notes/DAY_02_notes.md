---
title: 'Day 2 notes – Scripts, protect, support'
---

# Day 2 notes – Scripts, protect, support

> Summary of what was covered on Day 2, with sources – not a transcript. Recommendations marked "trainer recommendation" are field experience, not Microsoft documentation. "Lab observation" means the trainer saw it in the training tenant. Links marked "community" point to non-Microsoft sources.

## Key takeaways

- Intune has no repair action for a required Win32 app. The lever is the detection rule: an on-demand remediation that removes the detection file (Lab 6.2).
- Context and host decide what a script sees: user or System, 32- or 64-bit. A 32-bit host writes `HKLM\SOFTWARE` to `WOW6432Node`.
- A remediation runs only after detection exits with `1`. An IME restart runs pending platform scripts, not remediations.
- Intune evaluates compliance, Entra ID enforces access. The sign-in log names the policy and what was missing.
- No PRT, no SSO: `dsregcmd /status` first, then `klist`.
- A log viewer shows one device; a script answers one question on every device. Build sensors that only detect – keep diagnosis and repair apart.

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

Sources: Learn – [Use PowerShell scripts on Windows devices](https://learn.microsoft.com/intune/device-management/tools/run-powershell-scripts-windows) · [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations)

## 7. Compliance and Conditional Access

- "Mark devices with no compliance policy assigned as" defaults to **Compliant** – set Not compliant when you use Conditional Access.
- Compliance status validity period: default 30 days – silence alone makes a device noncompliant.
- Windows: client-driven evaluation (preview) – a local change can trigger a new check.
- **Software compliance (Windows, preview):** a separate policy type (Compliance → Create policy → Windows 10 and later → **Software compliance**) marks a device noncompliant when restricted software is found – defined by product family name and, for MSI, product code, or imported as JSON. Uninstalling the software triggers a re-evaluation on the device.
- **Users or devices?** Both work on 1:1 Windows devices. User groups follow the user, but without a signed-in user the policy is not re-evaluated (lab observation). Device groups evaluate under System, so the state is current at first sign-in. Shared and kiosk devices need device groups.
- The result is always a device state written to the Entra device object – Conditional Access reads it there.
- **Blocked?** Entra admin center → Sign-in logs, filter Conditional Access = Failure: the Conditional Access tab names the policy and what was missing; Device info shows what Entra knew. Errors: `53000` DeviceNotCompliant, `53001` DeviceNotDomainJoined, `53003` BlockedByConditionalAccess. Empty device info: the browser did not pass the device identity.

Sources: Learn – [Device compliance get started](https://learn.microsoft.com/intune/device-security/compliance/overview) · [Monitor results of your Intune device compliance policies](https://learn.microsoft.com/intune/device-security/compliance/monitor-policy) · [Windows software compliance policy](https://learn.microsoft.com/intune/device-security/compliance/software-compliance-policy-windows) · [Conditional Access sign-in troubleshooting](https://learn.microsoft.com/entra/identity/conditional-access/troubleshoot-conditional-access)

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

Sources: Learn – [Windows Hello for Business cloud Kerberos trust](https://learn.microsoft.com/windows/security/identity-protection/hello-for-business/deploy/hybrid-cloud-kerberos-trust) · [Microsoft Entra Kerberos for Azure Files](https://learn.microsoft.com/azure/storage/files/storage-files-identity-auth-hybrid-identities-enable) · [Hybrid join using Microsoft Entra Kerberos](https://learn.microsoft.com/entra/identity/devices/how-to-hybrid-join-using-microsoft-entra-kerberos) · [Web sign-in](https://learn.microsoft.com/windows/security/identity-protection/web-sign-in/)

## 9. Legacy management conflicts (demo)

- The order of the clients decides the authority: ConfigMgr first → co-management with sliders; Intune first → all workloads stay with Intune until the authority is switched.
- Authority: `HKLM\SOFTWARE\Microsoft\DeviceManageabilityCSP\Provider\MS DM Server`, `ConfigInfo` – `1` Intune, `2` Configuration Manager (community source; the key alone takes effect only after a co-management baseline/compliance trigger).
- Group Policy wins over MDM by default. **MDM Wins Over GP** (Policy CSP ControlPolicyConflict) blocks the GP value – Policy CSP settings only. Proof: `MDMDiagReport.html` → Blocked Group Policies.

Sources: Learn – [Policy CSP ControlPolicyConflict](https://learn.microsoft.com/windows/client-management/mdm/policy-csp-controlpolicyconflict) · community: Microsoft Community Hub – Windows Autopilot with co-management

## 10. Support, retire and community tools

- **Remove apps and configurations** on one device – temporarily; Restore brings it back, otherwise it returns after 8–24 hours. Gets the user working while you fix the cause.
- **Remote Desktop to Entra joined devices:** mstsc → Advanced → use a web account. Conditional Access applies to the app Microsoft Remote Desktop.
- **Not every problem is in your tenant:** the Windows 11 23H2 security baseline issue IT773677 – check Tenant status → Service health first.
- **Use, don't build, a viewer:** Intune Debug Toolkit v3 (community, MSEndpointMgr) – IME diagnostics, Win32 inspector, remediations reader, RSOP, SyncML Viewer, log reader, CMTrace. OneTrace comes with the ConfigMgr Support Center (`SupportCenterInstaller.msi ADDLOCAL=OneTraceApplication`).
- **AI for log analysis:** remove tenant IDs, user and device names first, use the company-approved tool, check every answer against the log.

Sources: Learn – [Remove apps and configuration from devices](https://learn.microsoft.com/intune/device-management/actions/remove-apps-config) · [Connect to remote Microsoft Entra joined device](https://learn.microsoft.com/windows/client-management/client-tools/connect-to-remote-aadj-pc) · [Support Center OneTrace](https://learn.microsoft.com/intune/configmgr/core/support/support-center-onetrace) · community: MSEndpointMgr – Intune Debug Toolkit

## 11. Troubleshooting at scale with scripts and Graph

- A viewer answers for one device, line by line. A script answers one question on every device, decodes numbers into words and runs where nothing is installed.
- **Toolbox/Diagnostics** (read-only, run in Terminal (Admin)): `Invoke-IntuneTriage.ps1` (HTML + zip for the ticket, prints a link to the report), `Get-Win32AppState.ps1` (decoded state and error code), `Get-MdmPolicyState.ps1` (provider vs current), `Get-MdmDiagnosticEvent.ps1` (MDM errors grouped by CSP URI, event 75/76; known noise such as DMClient CertPinning marked), `Get-IntuneClientActivity.ps1` (what arrived, what ran, what failed – MDM and IME), `Detect-IntuneClientHealth.ps1` (sensor).
- **Sensor:** a remediation package with a detection script only – exit `1` lists the device With issues, output max. 2,048 characters. Read the output per device in Device status; for the whole fleet the Remediation results page loads `deviceRunStates` and turns `key=value` parts into columns – that is why the Sensor builder writes them that way. Keep diagnosis and repair apart (trainer recommendation).
- **Device triage page** (help desk, Graph, no access to the device): compliance with failing settings, configuration status, app install state, remediations, remote actions – and an HTML report for the ticket.
- **Graph for ticket questions:** three IDs and leftover Entra objects; `retrieveDeviceAppInstallationStatusReport` for install state and `HexErrorCode` per device; `deviceRunStates` for the last remediation run (per device it can lag more than an hour behind the overview); `troubleshootingEvents` for enrollment failures; `deviceActionResults` for remote actions (a sync only moves `lastSyncDateTime`); `auditEvents` for what changed.

Sources: Learn – [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations) · [Intune reports available using Graph](https://learn.microsoft.com/intune/device-management/reports/export-graph-apis) · [enrollmentTroubleshootingEvent](https://learn.microsoft.com/graph/api/resources/intune-troubleshooting-enrollmenttroubleshootingevent?view=graph-rest-1.0) · [deviceHealthScriptDeviceState](https://learn.microsoft.com/graph/api/intune-devices-devicehealthscriptdevicestate-list?view=graph-rest-beta) · [Collect MDM logs](https://learn.microsoft.com/windows/client-management/mdm-collect-logs) · [Diagnose MDM enrollment](https://learn.microsoft.com/windows/client-management/mdm-diagnose-enrollment)
