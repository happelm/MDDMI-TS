# Toolbox

Scripts you use in Module 11 and can take home. All of them are **read-only** and run in Windows PowerShell 5.1. The Diagnostics scripts run locally without a Graph sign-in; the Graph script signs in as you. Status: **draft** – not yet run in the course environment.

They do not replace a log viewer. Read logs with OneTrace, CMTrace or the Intune Debug Toolkit; use these scripts where a viewer does not help: the same question on many devices, a decoded answer, a device where you cannot install a tool.

## Diagnostics

| File | Lab | Purpose | Example |
|---|---|---|---|
| `Diagnostics/Invoke-IntuneTriage.ps1` | 11.1 | First five minutes of a ticket: join and SSO state (`dsregcmd`), MDM enrollments and EnterpriseMgmt tasks, IME service, version and log errors, Win32 app state, MDM client errors, optional MDM diagnostics package. One HTML summary with findings plus a zip for the ticket in `C:\Temp`. Uses the two scripts below when they sit in the same folder. | `.\Invoke-IntuneTriage.ps1 -IncludeMdmDiagnostics` |
| `Diagnostics/Get-Win32AppState.ps1` | 11.1 | Decodes the IME's Win32 app state under `HKLM\SOFTWARE\Microsoft\IntuneManagementExtension\Win32Apps`: device and user scope, compliance and enforcement state, error code as hex with its meaning, GRS entry yes/no. App names from the IME logs. | `.\Get-Win32AppState.ps1 -ErrorsOnly -GridView` |
| `Diagnostics/Get-MdmPolicyState.ps1` | 11.1 | Policy CSP values per provider (`PolicyManager\providers\<GUID>`) next to the value in effect (`PolicyManager\current`), with the enrollment behind the GUID. Shows conflicts and values not applied. | `.\Get-MdmPolicyState.ps1 -DifferencesOnly` |
| `Diagnostics/Get-MdmDiagnosticEvent.ps1` | 11.1 | Errors and warnings of the MDM client event log, grouped by CSP URI and result; newest auto-enrollment event (75 succeeded / 76 failed). | `.\Get-MdmDiagnosticEvent.ps1 -Hours 48 -IncludeWarnings` |
| `Diagnostics/Get-IntuneClientActivity.ps1` | – | What arrived and did it work: every Policy CSP value delivered vs in effect, plus every CSP URI from the MDM event logs (also CSPs outside PolicyManager, such as BitLocker) with the newest result (Applied / Overridden / Differs / Error / Logged). IME channel: Win32 apps (desired vs actual, error code), platform scripts (result, output) and remediations / compliance scripts (Applied / Remediated / Issue / Error, with output). The device knows CSP URIs and policy IDs, not profile names. | `.\Get-IntuneClientActivity.ps1 -ErrorsOnly -GridView` |
| `Diagnostics/Detect-IntuneClientHealth.ps1` | 11.2 | Detection script for a remediation package without remediation script: one line per device (enrollment, IME, Win32 apps in error, MDM errors, IME log errors today, free disk), exit 1 when something is wrong. | Remediation `etcX-Sensor` |

## Graph

| File | Lab | Purpose | Example |
|---|---|---|---|
| `Graph/Open-RemediationResults.ps1` | 11.2 | Finds tenant ID and client ID for the Remediation results page (tenant from your sign-in, client ID of the app registration with the page as SPA redirect URI – any name; `-AppName` to pick one by name), prints both and opens the page filled in. Delegated `Application.Read.All`. | `.\Open-RemediationResults.ps1` |
| `Graph/Get-RemediationResults.ps1` | – | Last result of one or more remediations or sensors for every device (`deviceRunStates`), with the `key=value` parts of the detection output as columns (numbers filterable), finding counts and CSV. Signs in with your own account through Microsoft Graph PowerShell (`Connect-MgGraph`, delegated `DeviceManagementScripts.Read.All`) – no app registration. Installs `Microsoft.Graph.Authentication` for the current user if missing. | `.\Get-RemediationResults.ps1 -Name 'etc*-Sensor2' -ExportCsv` |

The first sign-in may ask for consent to `Application.Read.All` / `DeviceManagementScripts.Read.All` for the app **Microsoft Graph Command Line Tools**; without admin consent for the tenant, users without admin rights are blocked there.

## Builders

Web pages in the lab guide that generate something for you – they sign in nowhere and send nothing.

| Page | Purpose |
|---|---|
| [Sensor builder](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/sensor-builder.html) | Pick checks and limits; builds your own detection script for a sensor (remediation package without remediation script), like `Detect-IntuneClientHealth.ps1`. |

## Tools

Web pages in the lab guide that look things up. They live in the `Builders` folder too, so their URLs (and the app registration's redirect URI) stay stable.

| Page | Purpose |
|---|---|
| [Remediation results](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/remediation-results.html) | Signs in (delegated) and loads `deviceRunStates` of one remediation for all devices. Splits `key=value` outputs into columns, counts findings, filters, CSV export. Sample data without sign-in. Needs the app registration below. |
| [Device triage](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/device-triage.html) | Signs in (delegated) and triages one device by name or user from the service side: compliance policy states with the failing settings and error codes, configuration profile status, app install status, remediation states, remote actions, device facts. Findings, tiles, charts, **Download HTML report** for the ticket. Sample data without sign-in. Same app registration as Remediation results, plus two permissions. |
| [Error code decoder](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/error-code-decoder.html) | Hex/decimal conversion, HRESULT facility and code, lookup in the Learn tables for app installation, Windows enrollment, device registration and Conditional Access; Win32 app state numbers. |

### App registration for Remediation results

Once per tenant, by an admin who can grant consent:

1. Entra admin center → **App registrations** → **New registration**: name `Intune remediation results`, accounts in this organizational directory only.
2. Redirect URI: platform **Single-page application**, `https://happelm.github.io/MDDMI-TS/Toolbox/Builders/remediation-results.html`.
3. API permissions → Microsoft Graph → **Delegated** → `DeviceManagementScripts.Read.All` → **Grant admin consent**.
4. Nothing to hand out: users run `Graph/Open-RemediationResults.ps1`, which takes the tenant ID from their sign-in, finds the client ID by the redirect URI (any app name) and opens the page with both filled in. For remote users without the script: open the page, enter both IDs, **Share connection** → **Copy link** and post the link. The page stores the IDs only in the user's browser.

**Device triage** uses the same app registration (and the IDs the browser already stored for Remediation results):

5. Authentication → add a second **Single-page application** redirect URI: `https://happelm.github.io/MDDMI-TS/Toolbox/Builders/device-triage.html`.
6. API permissions → Microsoft Graph → **Delegated** → add `DeviceManagementManagedDevices.Read.All` and `DeviceManagementConfiguration.Read.All` → **Grant admin consent**.

The pages sign in as the user: their Intune role and scope tags still decide which remediations and devices they see.
Permission source: Microsoft Learn – [List deviceHealthScriptDeviceStates](https://learn.microsoft.com/graph/api/intune-devices-devicehealthscriptdevicestate-list?view=graph-rest-beta). Device triage: [Get managedDevice](https://learn.microsoft.com/graph/api/intune-devices-manageddevice-get?view=graph-rest-beta), [List mobileAppIntentAndStates](https://learn.microsoft.com/graph/api/intune-troubleshooting-mobileappintentandstate-list?view=graph-rest-beta); `getConfigurationPoliciesReportForDevice` is not documented on Learn (same call as the admin center's device configuration page, tested in the course tenant).

## Run a script

1. Copy the folder to `C:\Toolbox\Diagnostics` (Lab 11.1 shows how).
2. Right-click **Start** → **Terminal (Admin)** – the IME logs and the Win32Apps key need admin rights. Terminal makes the links the scripts print clickable (**Ctrl**+click).
3. Run the script with its full path:

```powershell
PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Diagnostics\Invoke-IntuneTriage.ps1
```

Every script has help with all parameters: `Get-Help C:\Toolbox\Diagnostics\Get-Win32AppState.ps1 -Full`. CSV files use the delimiter `;` and UTF-8.

## Sources

- Event log and enrollment events 75/76: [Collect MDM logs](https://learn.microsoft.com/windows/client-management/mdm-collect-logs), [Diagnose MDM enrollment](https://learn.microsoft.com/windows/client-management/mdm-diagnose-enrollment)
- IME log files: [Troubleshoot Win32 app issues](https://learn.microsoft.com/intune/app-management/deployment/troubleshoot-win32)
- App error codes: [Intune app installation error reference](https://learn.microsoft.com/troubleshoot/mem/intune/app-management/app-install-error-codes)
- Remediation output limit and detection-only packages: [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations)
- Win32 app state values (community, not on Learn): [Win32 app state messages demystified](https://msendpointmgr.com/2023/08/28/win32-app-state-messages-demystified/) – MSEndpointMgr
