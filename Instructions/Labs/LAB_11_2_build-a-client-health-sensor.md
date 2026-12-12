---
title: 'Lab 11.2 – Build a client health sensor'
lab:
    title: 'Lab 11.2 – Build a client health sensor'
    module: 'Day 2 – Apps, protect, support'
---

# Lab 11.2 – Build a client health sensor

**Estimated time:** 25 minutes

> **Draft:** This lab is new and has not been run in this environment yet. If a step behaves differently, tell the trainer.

**Goal:** Turn a diagnostic check into a sensor that runs on every device: a remediation package with a detection script only, whose one-line output you read in the admin center and in Graph.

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

7. Discuss with your neighbor: which one check would you add for your own environment? Keep the output short – it is what the helpdesk reads.

### Checkpoint

- [ ] `etcX-Sensor` created with a detection script only, assigned to `studentXdevices`
- [ ] Run on demand found in `HealthScripts.log`
- [ ] Output line of CL3 read in the device status
- [ ] Same line read from `deviceRunStates` in Graph Explorer

**Note:** A remediation package may contain a detection script only. Only exit code `1` counts as an issue, and the output is limited to 2,048 characters – source: [Remediations](https://learn.microsoft.com/intune/device-management/tools/deploy-remediations) on Microsoft Learn.

**Note:** The device status of a remediation can lag a few minutes behind the overview. If the column is still empty, wait and refresh.

**Why detection only:** A sensor that also fixes things is a remediation with a bigger blast radius. Keep diagnosis and repair apart: the sensor finds the devices, a targeted remediation – like the on-demand one in Lab 6.2 – fixes them.

**Your own sensor:** The [Sensor builder](../../Toolbox/Builders/sensor-builder.html) builds a detection script with the checks and limits you pick – for example join type, Defender signatures or days since the last restart. Same package settings as above.

**For the whole fleet:** The [Remediation results](../../Toolbox/Builders/remediation-results.html) page loads the same `deviceRunStates` for every device and turns the `key=value` parts of the output into columns – for example all devices with `LowDisk`. It needs an app registration in the tenant; the trainer shows it.

**Clean up:** Delete `etcX-Sensor` at the end of the course, together with your other `etcX-` objects.
