---
title: 'Lab 11.2 – Build a client health sensor'
lab:
    title: 'Lab 11.2 – Build a client health sensor'
    module: 'Day 2 – Scripts, protect, support'
---

# Lab 11.2 – Build a client health sensor

**Estimated time:** 35 minutes

> **Draft:** This lab is new and has not been run in this environment yet. If a step behaves differently, tell the trainer.

**Goal:** Turn a diagnostic check into a sensor that runs on every device: a remediation package with a detection script only, whose one-line output you read in the admin center. Then build your own sensor and evaluate its results for many devices at once.

**Why:** The triage in Lab 11.1 answers for one device after someone called. A detection-only remediation asks the same question on all devices every day and lists the ones with issues – before the call. It changes nothing, so it is safe to assign broadly.

1. Open `Detect-IntuneClientHealth.ps1` from `C:\Toolbox\Diagnostics` (or from the [Toolbox](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox/Diagnostics)) and read what it checks: Intune enrollment, IME service and version, Win32 apps in error, MDM client errors in the last 24 hours, IME log errors today, free disk space. Which exit code lists a device as **With issues**?
2. Intune admin center → Devices → Scripts and remediations → Remediations → **Create script package**: `etcX-Sensor`, detection script `Detect-IntuneClientHealth.ps1`, **no remediation script**.

   | Setting | Value |
   |---|---|
   | Run this script using the logged-on credentials | No |
   | Enforce script signature check | No |
   | Run script in 64-bit PowerShell | Yes |

   Assign it to `studentXdevices`, schedule **Daily**.

3. Do not wait for the schedule: Intune admin center → Devices → All devices → `CL3-yourname` → … → **Run remediation** → `etcX-Sensor`.
4. CL3: follow the run in `HealthScripts.log` in `C:\ProgramData\Microsoft\IntuneManagementExtension\Logs`. Only the detection runs – there is nothing to remediate.
5. Intune admin center → Remediations → `etcX-Sensor` → **Device status**: add the column for the pre-remediation detection output and read the line for CL3.
6. Build your own sensor. Open the [Sensor builder](../../Toolbox/Builders/sensor-builder.html):

   | Setting | Value |
   |---|---|
   | Name | `etcX-Sensor2` |
   | Join type | On |
   | Not restarted for N days | On, finding after **1** day |
   | Free space on the system drive | Finding below **95** % |

   The low limits are on purpose: CL3 should show findings. Check the example output line, then **Download detection script**. Create a second script package `etcX-Sensor2` with this script and the same package settings and assignment as `etcX-Sensor`, then **Run remediation** → `etcX-Sensor2` on `CL3-yourname`.
7. Read the results with a script – signed in as you, no app registration needed. CL3, Windows PowerShell (not elevated). Wait until the device status of `etcX-Sensor2` in the admin center is filled in, then:

   ```powershell
   PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Graph\Get-RemediationResults.ps1 -Name 'etcX-Sensor2'
   ```

   Sign in with your `etcX` account if asked. The script turns the `key=value` parts of the output into columns – `Issues`, `Join`, `Uptime`, `LowDisk`, `FreeC` – and prints how many devices have which finding. If `C:\Toolbox\Graph` is missing, copy it as in Lab 11.1.
8. Now the whole class – the sensors of all participants at once:

   ```powershell
   PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Graph\Get-RemediationResults.ps1 -Name 'etc*-Sensor2' -ExportCsv
   ```

   In the grid view, use **Add criteria** to find:

   - all devices with `LowDisk`
   - all devices with less than 30 % free – `FreeC` **is less than** `30`
   - the devices where the script itself failed – `Detection` **contains** `scriptError`

   The CSV in the current folder is the list you hand to the team that fixes the devices.
9. Discuss with your neighbor: which one check would you add for your own environment? Keep the output short – it is what the helpdesk reads, and every `key=value` becomes a column.

### Checkpoint

- [ ] `etcX-Sensor` created with a detection script only, assigned to `studentXdevices`
- [ ] Run on demand found in `HealthScripts.log`
- [ ] Output line of CL3 read in the device status
- [ ] `etcX-Sensor2` built with the Sensor builder and run on CL3
- [ ] Results of `etcX-Sensor2` read with `Get-RemediationResults.ps1`, findings shown as columns
- [ ] Sensors of the whole class filtered by `LowDisk`, `FreeC` below 30 and failed scripts, CSV exported

**Note:** A remediation package may contain a detection script only. Only exit code `1` counts as an issue, and the output is limited to 2,048 characters – source: [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations) on Microsoft Learn.

**Note:** The device status of a remediation can lag a few minutes behind the overview. If the column is still empty, wait and refresh.

**Why detection only:** A sensor that also fixes things is a remediation with a bigger blast radius. Keep diagnosis and repair apart: the sensor finds the devices, a targeted remediation – like the on-demand one in Lab 6.2 – fixes them.

**Get-RemediationResults.ps1:** signs in with your own account through Microsoft Graph PowerShell (delegated `DeviceManagementScripts.Read.All`) and reads `deviceRunStates` for every device, with paging for large fleets. Your Intune role decides which devices you see; if loading fails with an access error, tell the trainer. [Lab 11.3](LAB_11_3_troubleshoot-with-microsoft-graph.html) (optional) shows the raw call in Graph Explorer. The same view in the browser, with tiles and column filters: the [Remediation results](../../Toolbox/Builders/remediation-results.html) page – it needs an app registration in the tenant (see the [Toolbox README](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox#app-registration-for-remediation-results)).

**Why key=value:** The Sensor builder writes every finding and fact as `key=value`. That is what lets the script and the Remediation results page split one output line into columns you can filter and sort – keep that pattern when you write your own checks.

**Clean up:** Delete `etcX-Sensor` and `etcX-Sensor2` at the end of the course, together with your other `etcX-` objects.
