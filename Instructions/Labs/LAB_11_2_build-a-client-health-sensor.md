---
title: 'Lab 11.2 – Build a client health sensor'
lab:
    title: 'Lab 11.2 – Build a client health sensor'
    module: 'Day 2 – Apps, protect, support'
---

# Lab 11.2 – Build a client health sensor

**Estimated time:** 40 minutes

> **Draft:** This lab is new and has not been run in this environment yet. If a step behaves differently, tell the trainer.

**Goal:** Turn a diagnostic check into a sensor that runs on every device: a remediation package with a detection script only, whose one-line output you read in the admin center and in Graph. Then build your own sensor and evaluate its results for many devices at once.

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
6. Read the same line through Graph – the way you would collect it for hundreds of devices. In Graph Explorer, method **GET**, find the ID of `etcX-Sensor`:

   ```text
   https://graph.microsoft.com/beta/deviceManagement/deviceHealthScripts?$filter=startswith(displayName,'etcX-Sensor')&$select=id,displayName
   ```

   Then method **GET** – the output per device:

   ```text
   https://graph.microsoft.com/beta/deviceManagement/deviceHealthScripts/{sensor id}/deviceRunStates?$select=detectionState,lastStateUpdateDateTime,preRemediationDetectionScriptOutput&$expand=managedDevice($select=deviceName)
   ```

7. Build your own sensor. Open the [Sensor builder](../../Toolbox/Builders/sensor-builder.html):

   | Setting | Value |
   |---|---|
   | Name | `etcX-Sensor2` |
   | Join type | On |
   | Not restarted for N days | On, finding after **1** day |
   | Free space on the system drive | Finding below **95** % |

   The low limits are on purpose: CL3 should show findings. Check the example output line, then **Download detection script**. Create a second script package `etcX-Sensor2` with this script and the same settings and assignment as in step 2, then **Run remediation** → `etcX-Sensor2` on `CL3-yourname`.
8. Open the [Remediation results](../../Toolbox/Builders/remediation-results.html) page. Enter the **Tenant ID** and **Client ID** from the trainer, **Sign in** with your `etcX` account and accept the consent prompt if one appears. In **Script package**, pick `etcX-Sensor2` and **Load results** (wait until the device status from step 7 is filled in). Find the `key=value` parts of the output as columns – `Join`, `Uptime`, `LowDisk` – and the red tile for each finding.
9. Practice the filters on many devices: **Show sample data** replaces your results with 24 sample devices. Find, using the tiles and the column filters:

   - all devices with `LowDisk`
   - all devices with less than 30 % free – column filter `<30` on `FreeC`
   - the devices where the script itself failed

   Then **Export CSV** – this is the list you hand to the team that fixes the devices.
10. Discuss with your neighbor: which one check would you add for your own environment? Keep the output short – it is what the helpdesk reads, and every `key=value` becomes a column.

### Checkpoint

- [ ] `etcX-Sensor` created with a detection script only, assigned to `studentXdevices`
- [ ] Run on demand found in `HealthScripts.log`
- [ ] Output line of CL3 read in the device status
- [ ] Same line read from `deviceRunStates` in Graph Explorer
- [ ] `etcX-Sensor2` built with the Sensor builder and run on CL3
- [ ] Results of `etcX-Sensor2` loaded in Remediation results, findings shown as columns and tiles
- [ ] Sample data filtered by `LowDisk`, `FreeC` below 30 and failed scripts, CSV exported

**Note:** A remediation package may contain a detection script only. Only exit code `1` counts as an issue, and the output is limited to 2,048 characters – source: [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations) on Microsoft Learn.

**Note:** The device status of a remediation can lag a few minutes behind the overview. If the column is still empty, wait and refresh.

**Why detection only:** A sensor that also fixes things is a remediation with a bigger blast radius. Keep diagnosis and repair apart: the sensor finds the devices, a targeted remediation – like the on-demand one in Lab 6.2 – fixes them.

**Remediation results:** The page signs you in with your own account (delegated `DeviceManagementScripts.Read.All`) and reads `deviceRunStates` directly from Graph in your browser – the same call as in step 6, with paging for large fleets. Tenant ID and client ID stay in your browser only. The trainer creates the app registration once per tenant; the steps are in the [Toolbox README](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox#app-registration-for-remediation-results). If loading fails with an access error, your Intune role cannot read remediations – tell the trainer.

**Why key=value:** The Sensor builder writes every finding and fact as `key=value`. That is what lets the Remediation results page split one output line into columns you can filter and sort – keep that pattern when you write your own checks.

**Clean up:** Delete `etcX-Sensor` and `etcX-Sensor2` at the end of the course, together with your other `etcX-` objects.
