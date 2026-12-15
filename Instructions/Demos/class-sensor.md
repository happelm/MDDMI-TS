---
title: 'Setup – Class sensor Sensor-ClientHealth'
---

# Setup – class sensor `Sensor-ClientHealth` (Lab 11.2)

Lab 11.2 loads the results of one sensor for the whole class in Remediation results. Per-device remediation results reach the admin center and Graph only after a delay (more than two hours observed in the training tenant on 2026-12-13), so the class sensor runs before the course.

**Before each course: nothing to do.** The package stays in the tenant between courses. Use this page only when it is missing.

## Setup checklist

1. Intune admin center → Devices → Scripts and remediations → Remediations → **Create script package**: name `Sensor-ClientHealth`, detection script [`Detect-IntuneClientHealth.ps1`](https://github.com/happelm/MDDMI-TS/blob/main/Toolbox/Diagnostics/Detect-IntuneClientHealth.ps1), **no remediation script**.

   | Setting | Value |
   |---|---|
   | Run this script using the logged-on credentials | No |
   | Enforce script signature check | No |
   | Run script in 64-bit PowerShell | Yes |

2. Assign it to the student device groups (`studentXdevices` of every participant, or a group that nests them), schedule **Daily**.
3. Check before the course: Remediations → `Sensor-ClientHealth` → **Device status** lists the CL3 devices of the last run. Participants only read the package; they do not change it.
