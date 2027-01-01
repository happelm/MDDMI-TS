---
title: 'Day 1 notes – Method, enroll, configure, apps'
---

# Day 1 notes – Method, enroll, configure, apps

> Summary of what was covered on Day 1, with sources – not a transcript. Recommendations marked "trainer recommendation" are field experience, not Microsoft documentation. "Lab observation" means the trainer saw it in the training tenant. Links marked "community" point to non-Microsoft sources.

## Key takeaways

- Scope first: is it the service, how many are affected, then one user and one device. Only then open a log.
- Five layers in a fixed order: identity → enrollment → authority → delivery → execution. Most time is lost by starting at layer 5.
- This is not a break-and-fix course: you learn what a healthy device logs, so that a deviation stands out. Keep your Lab 2.1 baseline.
- Join and enrollment are separate layers. The enrollment GUID ties registry, scheduled tasks and policy storage together.
- RBAC has three gates: scope tags (see), role permissions (do), scope groups (assign). Never put All users or All devices into scope groups; unassigned policies skip the scope group check.
- Sync status is a service view. The registry under `PolicyManager` is the truth on the device.
- Never mix user and device groups in include and exclude. Removing a policy does not always revert the setting – it depends on the CSP.
- Apps and scripts fail in the IME, not in the MDM channel. Start with `IntuneManagementExtension.log` and follow the component it names.
- The detection rule decides Installed – not the exit code alone. When the portal and the log disagree, the log is right.

## 0. Kickoff and lab orientation

- Shared training tenant: you are `etcX`, your groups are `studentXdevices` and `studentXusers`, every object you create starts with `etcX-`.
- Your Intune roles let you read everything and change only objects with the Lab-Students scope tag. In Entra ID your roles reach only lab groups and lab devices.
- Out of scope: Autopilot and ESP (own course), Windows Update and Autopatch, security baselines in depth.

## 1. Troubleshooting method and service-side tools

### Scope first

| Question | Where |
|---|---|
| Is it the service? | Intune admin center → Tenant administration → Tenant status → Service health and message center |
| How many are affected? | Deployment and device reports – one device, one group, the whole tenant |
| Isolate one target | Troubleshooting + support → Troubleshoot → select a user |

### Five layers

| Layer | Question | First check |
|---|---|---|
| Identity | Joined the way you think? PRT? | `dsregcmd /status` |
| Enrollment | In Intune – once? | MDM enrollment, device ID |
| Authority | Who owns the setting? | Intune, co-management workload, Group Policy |
| Delivery | Did it arrive? | Assignment, filter, sync, report |
| Execution | Did it run correctly? | CSP result, IME logs, event log |

### Service-side tools

- **Troubleshooting + support:** one user, all signals – summary, devices, groups, policies, applications, app protection, updates, enrollment restrictions. The Diagnostics tab needs the Collect diagnostics permission.
- **Tenant status:** tenant details, connector status, service health and message center.
- **Help and support** in the admin center: find solutions, contact support, service requests (case history visible to all admins). Open a case early when the scope check points to the service.
- **User-side logs:** Windows Settings → Accounts → Access work or school → Export your management log files (`C:\Users\Public\Documents\MDMDiagnostics`); Company Portal upload on Windows, iOS/iPadOS and Android. Mobile uploads create an incident ID – ask the user for it.
- **Mobile:** iOS/iPadOS and Android keep no logs you can read on the device – start in Troubleshooting + support. Lab observation: the downloadable Company Portal log format is undocumented – a hint, not evidence.
- **Log Analytics:** Reports → Diagnostics settings streams AuditLogs, OperationalLogs, DeviceComplianceOrg and IntuneDevices. KQL examples: noncompliant devices since when; who changed what (`IntuneAuditLogs`).
- **Case study (field case, anonymized):** remediations on Cloud PCs ran only in the morning. The IME logs showed an agent shutdown by the system – the Cloud PCs were powered off outside active hours. The logs, not the documentation, told what happened.

Sources: Learn – [Use the troubleshooting pane](https://learn.microsoft.com/intune/fundamentals/it-pro-support/help-desk-operators) · [Tenant status](https://learn.microsoft.com/intune/governance/tenant-status) · [Get support](https://learn.microsoft.com/intune/fundamentals/it-pro-support/get-support-admin-center) · [Send Intune log data to Azure Storage, Event Hubs or Log Analytics](https://learn.microsoft.com/intune/governance/integrate-azure-monitor)

## 2. Reading Intune log files

### Log map – Windows

| Layer | Where to look |
|---|---|
| Identity | `dsregcmd /status` · Event Viewer → Microsoft → Windows → User Device Registration → Admin |
| Enrollment | Settings → Accounts → Access work or school → Info · `HKLM\SOFTWARE\Microsoft\Enrollments` |
| Delivery | Event Viewer → Microsoft → Windows → DeviceManagement-Enterprise-Diagnostics-Provider → Admin |
| Execution – policies | `MDMDiagReport.html` · `HKLM\SOFTWARE\Microsoft\PolicyManager\current\device` |
| Execution – apps, scripts | `C:\ProgramData\Microsoft\IntuneManagementExtension\Logs` |
| On the wire | SyncML Viewer (community) |

- The IME is installed only once a platform script, Win32 app, remediation or custom compliance policy targets the device or user.

### Three ways to collect

- **User:** Settings export (above).
- **Admin:** Devices → device → **Collect diagnostics**. Arrives about 15 minutes after a sync, kept 28 days, up to 10 per device, corporate-owned Windows 10 1909 or later / Windows 11. Role Help Desk Operator or Remote tasks → Collect diagnostics. Device offline for 24 hours → the collection fails. The upload needs its own URLs per tenant region (`*lmsas.blob.core.windows.net`, exact list on Learn; region under Tenant administration → Tenant status) – check the firewall if no package ever arrives. Download under Monitor → Device diagnostics.
- **Command line:** `mdmdiagnosticstool.exe -area "DeviceEnrollment;DeviceProvisioning;Autopilot" -zip "C:\Users\Public\Documents\MDMDiagReport.zip"` – contains `MDMDiagHtmlReport.html`, `MDMDiagReport.xml`, a registry dump and the MDM Admin event log. Available areas: `HKLM\SOFTWARE\Microsoft\MdmDiagnostics\Area`.
- **App protection (iOS/iPadOS, Android):** Troubleshooting + support → user → Summary → tile **App protection** (not App protection policy) → Checked-in → Collect diagnostics. No MDM enrollment needed; Device diagnostics must be enabled in Tenant administration.

Lab 2.1 built the known-good baseline of CL3.

Sources: Learn – [Diagnose MDM failures in Windows](https://learn.microsoft.com/windows/client-management/mdm-collect-logs) · [Collect diagnostics from a Windows device](https://learn.microsoft.com/intune/device-management/actions/collect-diagnostics) · [Intune management extension](https://learn.microsoft.com/intune/device-management/tools/management-extension-windows)

## 3. Registration, enrollment and RBAC

### Enrollment – check in this order

| Check | Where |
|---|---|
| License and MDM user scope | Entra admin center → Mobility (MDM) → Microsoft Intune (not Microsoft Intune Enrollment) |
| Restrictions | Platform restrictions (personal devices), device limit |
| Discovery and network | enterpriseenrollment CNAME, TLS inspection, required endpoints, client clock |
| Co-existence | ConfigMgr agent, Group Policy auto-enrollment (user vs device credential) |
| On the device | `dsregcmd /status`, `HKLM\SOFTWARE\Microsoft\Enrollments`, Task Scheduler → Microsoft → Windows → EnterpriseMgmt |

- Event 75 = auto-enrollment succeeded, 76 = failed (documented for Group Policy auto-enrollment).
- Errors you will see: `0x80180014` platform restriction blocks Windows; `0x8018002b` non-routable UPN suffix or MDM user scope None; `0x8018000a` already enrolled by another user; `0x8007064c` previously enrolled, cloned image or stale certificate.
- Joined but not enrolled, and no error? If the MDM user scope was changed shortly before the join, the old scope may still have applied. Windows then never sends an enrollment request, so restrictions aren't evaluated either.
- Block personal Windows devices: MDM user scope All plus a platform restriction that blocks personally owned Windows. Entra join and Intune enrollment are linked – the rejected enrollment rolls back the join.
- Conditional Access for join and enrollment (trainer recommendation): user action "Register or join devices" with MFA; app "Microsoft Intune Enrollment" with MFA **or** hybrid joined – an MFA-only policy breaks silent hybrid enrollment.
- CL3 has two enrollment GUIDs – MDM and MMP-C – visible in Task Scheduler and under `Enrollments` (Lab 3.1).

### RBAC – three gates, three traps

| Gate | Question |
|---|---|
| 1 Scope tags | Can I see the object? |
| 2 Role permissions | May I do this action? |
| 3 Scope (groups) | May I target this group? – checked only when assigning |

- **Trap 1:** scope groups contain All devices → a new policy for All devices lands everywhere; device scope tags are ignored at assignment.
- **Trap 2:** a forgotten scope tag means Default. An unassigned policy skips gate 3 – every delegated admin with Default can edit or delete it; the author later assigns the modified policy.
- **Trap 3:** two role assignments in the same permission category merge. **Scoped permissions** (Tenant administration → Roles → Settings, preview, one-time, cannot be undone) fixes trap 3, not trap 2.
- Protect: real target groups, a scope tag on every policy and template, check the audit log before assigning a prepared policy.

Field experience (trainer), tested in the training tenant. Sources: Learn – [Diagnose MDM enrollment](https://learn.microsoft.com/windows/client-management/mdm-diagnose-enrollment) · [Windows automatic enrollment](https://learn.microsoft.com/intune/device-enrollment/windows/enable-automatic-mdm) · [Troubleshoot Windows enrollment errors](https://learn.microsoft.com/troubleshoot/mem/intune/device-enrollment/troubleshoot-windows-enrollment-errors) · [Role-based access control](https://learn.microsoft.com/intune/fundamentals/role-based-access-control/overview) · [Scope tags](https://learn.microsoft.com/intune/fundamentals/role-based-access-control/scope-tags)

## 4. Policy processing and conflicts

- **Check-in (Learn):** a new Windows device every 3 min for 15 min, then every 15 min for 2 hours, then about every 8 hours. Assigned, changed or removed policies notify online devices.
- **Sync wakes both agents (Learn):** a sync from the admin center or the Company Portal starts an MDM check-in and an IME check-in.
- **Faster in 2026 (community, Rudy Ooms):** WNS fast lane, IC3 push for the IME, hourly custom compliance, live sync status. Platform PowerShell scripts keep their timer unless a sync triggers them.
- **Sync status window (community):** counters follow the processing engine, not the object type – Policies = everything Windows MDM processes (incl. MSI/LOB apps), Applications = what the IME was offered (offered ≠ installed), Scripts = remediations and custom compliance. A successful sync request proves only that it was accepted.
- **Include and exclude:** exclude wins within the same group type. Mixing user and device groups across include and exclude is not supported. Use assignment filters instead of dynamic device groups as exclusions.
- **Scope:** (User) settings write to HKCU, others to HKLM. A user-scope setting assigned to a device group applies to all users of the device; in both scopes, user scope wins.
- **Conflicts:** configuration vs configuration = conflict, resolve by hand; compliance vs compliance and app protection vs app protection = most restrictive wins.
- **Status:** Not applicable (edition, OS, filter), Conflict, Error (CSP rejected the value – MDM Admin event log), Removed assignment (CSP-dependent – some tattoo).
- **On the device:** values per provider under `PolicyManager\providers\<GUID>\default\Device\<area>`, merged result under `PolicyManager\current\device`. The GUID is your enrollment GUID from Lab 3.1.
- **Config Refresh** (DMClient CSP): reapplies MDM policies on its own, also offline – cadence default 90 minutes (30–1440), pause for troubleshooting up to 1440 minutes. Not stored under PolicyManager.

Lab 4.1 traced one user and one device setting through SyncML Viewer into the registry.

Sources: Learn – [Troubleshoot device profiles](https://learn.microsoft.com/troubleshoot/mem/intune/device-configuration/troubleshoot-policies-in-microsoft-intune) · [Assign device profiles](https://learn.microsoft.com/intune/device-configuration/assign-device-profile) · [Filter device properties](https://learn.microsoft.com/intune/fundamentals/filters/ref-device-properties) · [Device scope vs user scope settings](https://learn.microsoft.com/intune/device-configuration/settings-catalog/#device-scope-vs-user-scope-settings) · [DMClient CSP](https://learn.microsoft.com/windows/client-management/mdm/dmclient-csp) · [Intune management extension (sync)](https://learn.microsoft.com/intune/device-management/tools/management-extension-windows) · community: Rudy Ooms (Patch My PC)

## 5. App deployment and the Intune Management Extension

- The IME is a second agent next to the built-in MDM client: PowerShell scripts, remediations, Win32 and Store apps, custom compliance. Installed as an MSI when the first such workload targets the device or user; new versions roll out automatically.
- **When it acts:** a change or sync (IC3 push, within minutes), the required-app timer every 60 minutes as safety net, a full check-in about every 8 hours, service start, Company Portal sync. Failed scripts are retried at the next three check-ins.
- **Client health:** a scheduled task checks the IME against `HealthCheck.xml` and repairs it – `ClientHealth.log`.
- **The IME gets no token – check the tenant, not the device:** the IME signs in through the enterprise app **Microsoft Intune Windows Agent**. When that app is disabled, user-targeted payloads stop; Learn's [possible resolution](https://learn.microsoft.com/intune/device-management/tools/management-extension-windows#common-issues-and-resolutions) is to delete its service principal through Microsoft Graph, because re-enabling may not last. Community (Rudy Ooms): `Failed to get AAD token` with errorCode `3399614476` (`0xCAA2000C`) in the IME log; in one tenant the service principal was missing and had to be created.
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
- **Slow downloads, Delivery Optimization (community, Maurice Daly / MSEndpointMgr):** the PowerShell module **DoctorDO** (PowerShell Gallery, `New-DoctorDODeviceReport`) shows per device where the bytes came from and why peers or Connected Cache weren't used; `Test-DOConnectivity` checks endpoints, port 7680 and proxy. Read-only, needs elevation, not code-signed yet.
- **Checklist:** requirements → status (Apps → Monitor → App install status) → assignment → error code (AppWorkload.log, Learn error reference) → download → install command, return codes, detection rule → pilot.
- App protection and app configuration: APP targets **user groups**; app configuration for managed apps uses the MAM channel (user groups), for managed devices the OS MDM channel (user or device groups). Configure each setting in one channel only.
- Apple accounts on iPhone/iPad: the sign-in decides App Store access and Activation Lock risk – Managed Apple Accounts browse only, apps come as VPP device licenses.

Sources: Learn – [Intune management extension](https://learn.microsoft.com/intune/device-management/tools/management-extension-windows) · [Troubleshoot Win32 app issues](https://learn.microsoft.com/intune/app-management/deployment/troubleshoot-win32) · [Intune app installation error reference](https://learn.microsoft.com/troubleshoot/mem/intune/app-management/app-install-error-codes) · community: [MSEndpointMgr – Win32 app state messages demystified](https://msendpointmgr.com/2023/08/28/win32-app-state-messages-demystified/) · [Patch My PC – Failed to get AAD token](https://patchmypc.com/blog/failed-to-get-aad-token-errorcode-3399614476/)
