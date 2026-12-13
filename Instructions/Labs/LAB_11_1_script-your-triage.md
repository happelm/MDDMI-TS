---
title: 'Lab 11.1 – Script your triage'
lab:
    title: 'Lab 11.1 – Script your triage'
    module: 'Day 2 – Scripts, protect, support'
---

# Lab 11.1 – Script your triage

**Estimated time:** 45 minutes

> **Draft:** This lab is new and has not been run in this environment yet. If a step behaves differently, tell the trainer.

**Goal:** Collect the first five minutes of a ticket on CL3 with one script, and let scripts decode what you searched by hand on Day 1 and Day 2: the Win32 app state, the policy values per provider and the MDM client errors.

**Why:** A log viewer – OneTrace, CMTrace, the Intune Debug Toolkit – shows you one device, line by line. A script answers one question the same way on every device, decodes numbers into words and runs where no tool is installed. This lab uses the scripts from the [Toolbox](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox/Diagnostics) on the objects you built in Labs 4.1, 5.1 and 6.2.

All scripts are read-only. They change nothing on CL3.

### Part A – Get the toolbox

1. CL3, right-click **Start** → **Terminal (Admin)** (Windows PowerShell tab): download the course repository and copy the toolbox scripts to `C:\Toolbox` (`Diagnostics` for this lab, `Graph` for Lab 11.2).

   ```powershell
   Invoke-WebRequest -Uri 'https://github.com/happelm/MDDMI-TS/archive/refs/heads/main.zip' -OutFile "$env:TEMP\mddmi-ts.zip" -UseBasicParsing
   Expand-Archive -Path "$env:TEMP\mddmi-ts.zip" -DestinationPath "$env:TEMP\mddmi-ts" -Force
   New-Item -Path 'C:\Toolbox' -ItemType Directory -Force | Out-Null
   Copy-Item -Path "$env:TEMP\mddmi-ts\MDDMI-TS-main\Toolbox\Diagnostics", "$env:TEMP\mddmi-ts\MDDMI-TS-main\Toolbox\Graph" -Destination 'C:\Toolbox' -Recurse -Force
   Get-ChildItem -Path 'C:\Toolbox\Diagnostics'
   ```

### Part B – The triage bundle

2. Run the triage with the MDM diagnostics package. It takes one to two minutes.

   ```powershell
   PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Diagnostics\Invoke-IntuneTriage.ps1 -IncludeMdmDiagnostics
   ```

3. Open `IntuneTriage.html` with the `file:///` link the script prints at the end (**Ctrl**+click in Terminal). Read **Findings** first, then compare each section with what you found by hand:

   | Section | You saw it by hand in |
   |---|---|
   | Join and SSO | Lab 3.1 and Lab 8.1 (`dsregcmd /status`) |
   | MDM enrollments, EnterpriseMgmt task folders | Lab 3.1 (registry, Task Scheduler) |
   | IME logs | Lab 2.1 and Lab 5.1 |
   | Win32 apps | Lab 5.1 and Lab 6.2 |

4. Look at the zip next to the folder: this is what you attach to a ticket or to a Microsoft support case.

### Part C – Decode the Win32 app state

5. Show the state of every Win32 app the IME has processed on CL3:

   ```powershell
   PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Diagnostics\Get-Win32AppState.ps1 -GridView
   ```

6. Find `etcX-CMTrace` (the app ID from Lab 5.1). Read `TargetType`, `ComplianceState`, `EnforcementState`, `ErrorCode` and `GrsEntry`. The key behind each row is the one you opened in `regedit` in Lab 5.1 – the script only decodes the JSON in it.

7. Open `AppWorkload.log` in a log viewer and highlight the same app ID. The script tells you **what** the state is; the log tells you **why** and **when**.

### Part D – Policy values per provider

8. Compare what Intune sent with what is in effect, for the Start area from Lab 4.1:

   ```powershell
   PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Diagnostics\Get-MdmPolicyState.ps1 -Area Start
   ```

9. Find `HideRecentlyAddedApps`. Is `ProviderGuid` one of your two enrollment GUIDs from Lab 3.1? Does `State` say `Applied`? For many settings `current` keeps no value, only `<setting>_WinningProvider` – then `CurrentValue` reads `(not mirrored)` and the winning provider decides.

10. Run the script once more without `-Area` and with `-DifferencesOnly`. Every row is a setting where another provider wins (`Overridden`) or the value in effect is not the value this provider sent (`Differs`).

### Part E – MDM client errors

11. Read the MDM client event log of the last two days, grouped by the setting that failed:

    ```powershell
    PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Diagnostics\Get-MdmDiagnosticEvent.ps1 -Hours 48 -IncludeWarnings -GridView
    ```

    The first line names the newest automatic enrollment event: `75` succeeded, `76` failed. On a healthy CL3 the error list can be short or empty – that is your baseline.

12. Open one of the scripts in Notepad and find the registry key or event log it reads. Every section of the triage is a check you already know – nothing is hidden.

### Checkpoint

- [ ] `IntuneTriage.html` and the zip created on CL3
- [ ] Each triage section matched to the lab where you found it by hand
- [ ] `etcX-CMTrace` found with its decoded state, and the matching lines in `AppWorkload.log`
- [ ] `HideRecentlyAddedApps` found with the provider GUID from Lab 3.1
- [ ] Newest enrollment event (75 or 76) named

**Note:** The Win32 state values are not documented on Microsoft Learn. The decoding follows the community article [Win32 app state messages demystified](https://msendpointmgr.com/2023/08/28/win32-app-state-messages-demystified/) (MSEndpointMgr). Error codes link to the Learn [app installation error reference](https://learn.microsoft.com/troubleshoot/mem/intune/app-management/app-install-error-codes). To look up any code you find – in the report, a log or the admin center – use the [Error code decoder](../../Toolbox/Builders/error-code-decoder.html).

**Note:** The bundle contains device names, user names and IDs. Remove them before you paste anything into an AI tool – and use only the AI tool your company approved.

**Why not one more log viewer:** Good viewers exist. Scripts pay off where a viewer cannot help: the same question on many devices, a decoded answer for the helpdesk, and a device where you cannot install anything. Lab 11.2 takes the next step and runs a check on every device.
