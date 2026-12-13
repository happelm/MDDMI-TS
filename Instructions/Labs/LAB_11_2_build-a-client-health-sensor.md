---
title: 'Lab 11.2 – Build a client health sensor'
lab:
    title: 'Lab 11.2 – Build a client health sensor'
    module: 'Day 2 – Scripts, protect, support'
---

# Lab 11.2 – Build a client health sensor

**Estimated time:** 35 minutes

**Goal:** Turn a diagnostic check into a sensor that runs on every device: a remediation package with a detection script only, whose one-line output you read in the admin center. Then build your own sensor and evaluate its results for many devices at once.

**Why:** The triage in Lab 11.1 answers for one device after someone called. A detection-only remediation asks the same question on all devices every day and lists the ones with issues – before the call. It changes nothing, so it is safe to assign broadly.

1. Open `Detect-IntuneClientHealth.ps1` from `C:\Toolbox\Diagnostics` (or from the [Toolbox](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox/Diagnostics)) and read what it checks: Intune enrollment, IME service and version, Win32 apps in error, MDM client errors in the last 24 hours, IME log errors today, free disk space. Which exit code lists a device as **With issues**?
2. The trainer has already deployed this script for the whole class: script package `Sensor-ClientHealth`, detection script only, assigned to the student device groups, schedule **Daily** – so it has results for every CL3 by now. Intune admin center → Devices → Scripts and remediations → Remediations → `Sensor-ClientHealth` → **Properties**: check the settings.

   | Setting | Value |
   |---|---|
   | Remediation script | none |
   | Run this script using the logged-on credentials | No |
   | Enforce script signature check | No |
   | Run script in 64-bit PowerShell | Yes |

3. Do not wait for the schedule: Intune admin center → Devices → All devices → `CL3-yourname` → … → **Run remediation** → `Sensor-ClientHealth`.
4. CL3: follow the run in `HealthScripts.log` in `C:\ProgramData\Microsoft\IntuneManagementExtension\Logs`. Only the detection runs – there is nothing to remediate.
5. Open the [Remediation results](../../Toolbox/Builders/remediation-results.html) page with a script that finds tenant ID and client ID for you. CL3, right-click **Start** → **Terminal** (not elevated, Windows PowerShell tab):

   ```powershell
   PowerShell.exe -ExecutionPolicy Bypass -File C:\Toolbox\Graph\Open-RemediationResults.ps1
   ```

   Sign in with your `etcX` account if asked. The script prints both IDs and opens the page with **Tenant ID** and **Client ID** filled in (if `C:\Toolbox\Graph` is missing, copy it as in Lab 11.1). On the page, **Sign in** with your `etcX` account. In **Script package**, pick `Sensor-ClientHealth` and **Load results**: one row per CL3 in the class. Find the `key=value` parts of the output as columns – `FreeC`, `ImeLogErrToday`, and for devices with issues `Win32Err` or `MdmErr24h` – and the red tile for each finding. Which devices of the class have the same finding as yours?
6. Build your own sensor. Open the [Sensor builder](../../Toolbox/Builders/sensor-builder.html):

   | Setting | Value |
   |---|---|
   | Name | `etcX-Sensor2` |
   | Join type | On |
   | Not restarted for N days | On, finding after **1** day |
   | Free space on the system drive | Finding below **95** % |

   The low limits are on purpose: CL3 should show findings. Check the example output line, then **Download detection script**. Create a script package `etcX-Sensor2` with this script, no remediation script and the settings of `Sensor-ClientHealth`, assign it to `studentXdevices`, schedule **Daily**, then **Run remediation** → `etcX-Sensor2` on `CL3-yourname`.
7. Read the result of `etcX-Sensor2`: Remediations → `etcX-Sensor2` → **Device status**, add the column for the pre-remediation detection output. The per-device results reach the admin center and Graph only after a delay – if the list is still empty, come back to it later, or load `etcX-Sensor2` in Remediation results at the end of the day.
8. Practice the filters on many devices: **Show sample data** replaces your results with 24 sample devices. Find, using the tiles and the column filters:

   - all devices with `LowDisk`
   - all devices with less than 30 % free – column filter `<30` on `FreeC`
   - the devices where the script itself failed

   Then **Export CSV** – this is the list you hand to the team that fixes the devices.
9. Discuss with your neighbor: which one check would you add for your own environment? Keep the output short – it is what the helpdesk reads, and every `key=value` becomes a column.

### Checkpoint

- [ ] Settings of `Sensor-ClientHealth` checked: detection script only
- [ ] Run on demand of `Sensor-ClientHealth` found in `HealthScripts.log`
- [ ] Results of `Sensor-ClientHealth` for the class loaded in Remediation results, findings shown as columns and tiles
- [ ] `etcX-Sensor2` built with the Sensor builder, assigned and run on CL3
- [ ] Output of `etcX-Sensor2` read in the device status (or later)
- [ ] Sample data filtered by `LowDisk`, `FreeC` below 30 and failed scripts, CSV exported

**Note:** A remediation package may contain a detection script only. Only exit code `1` counts as an issue, and the output is limited to 2,048 characters – source: [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations) on Microsoft Learn.

**Note:** The device status of a remediation can lag behind the overview – in the training tenant on 2026-12-13 by more than two hours, while the overview counts were already updated. That is why the class sensor `Sensor-ClientHealth` runs before the course: its results are there when you need them.

**Why detection only:** A sensor that also fixes things is a remediation with a bigger blast radius. Keep diagnosis and repair apart: the sensor finds the devices, a targeted remediation – like the on-demand one in Lab 6.2 – fixes them.

**Remediation results:** The page signs you in with your own account (delegated `DeviceManagementScripts.Read.All`) and reads `deviceRunStates` directly from Graph in your browser – with paging for large fleets. Tenant ID and client ID stay in your browser only. The trainer creates the app registration once per tenant; the steps are in the [Toolbox README](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox#app-registration-for-remediation-results). [Lab 11.3](LAB_11_3_troubleshoot-with-microsoft-graph.html) (optional) shows the raw call in Graph Explorer.

**Why key=value:** The Sensor builder writes every finding and fact as `key=value`. That is what lets the Remediation results page split one output line into columns you can filter and sort – keep that pattern when you write your own checks.

**Clean up:** Delete `etcX-Sensor2` at the end of the course, together with your other `etcX-` objects.
