---
title: 'Lab 11.3 – Troubleshoot with Microsoft Graph'
redirect_from:
  - /Instructions/Labs/LAB_10_1_troubleshoot-with-microsoft-graph.html
lab:
    title: 'Lab 11.3 – Troubleshoot with Microsoft Graph'
    module: 'Day 2 – Scripts, protect, support'
---

# Lab 11.3 – Troubleshoot with Microsoft Graph

**Estimated time:** 30 minutes – optional

> **Draft:** Parts B and C are new and have not been run in this environment yet. If a step behaves differently, tell the trainer.

**Goal:** Answer the service-side questions of a support ticket for CL3 in Graph Explorer – which device and which objects, what Intune knows about the app, the remediation and the enrollment, which remote action arrived, and what changed.

**Why:** You know Graph Explorer and the script pattern from MDDMI-Adv. This lab is not about Graph, it is about the questions of a ticket that the admin center answers slowly or not at all: leftover Entra objects, the hex error code of an app per device, the output of the last remediation run and when the next one is due, enrollment failures of a user, the state of a remote action.

Open Graph Explorer (`https://aka.ms/ge`) and sign in with your user `etcX`. The method (GET, POST, …) is a drop-down left of the URL box: set it there, clear the URL box and paste only the URL from the code blocks below. Replace each placeholder in `{braces}` **including the braces**: `{app id}` becomes `0b1c…`, not `{0b1c…}`. Inside quotes (filters, request bodies) a leftover brace becomes part of the value and nothing matches; in the path Graph happens to accept a GUID in braces, so a leftover brace there goes unnoticed. Switch the version drop-down to **beta** where the URL starts with `/beta`.

### Part A – Which device, which objects

One device has three IDs. Most failed Graph calls in support use the wrong one:

| ID | Where you see it | Graph property |
|---|---|---|
| Intune device ID | Intune admin center (device URL), Intune reports | `id` on `managedDevices` |
| Entra device ID | `dsregcmd /status` (DeviceId), Entra admin center, device certificate | `azureADDeviceId` on `managedDevices`, `deviceId` on `devices` |
| Entra object ID | Entra admin center (Object ID), group members | `id` on `devices` |

`/devices/{id}/…` needs the Entra **object** ID. With the Entra device ID, the form is `/devices(deviceId='{deviceId}')/…`.

1. Method **GET** – find CL3 in Intune. Note `id` (Intune device ID) and `azureADDeviceId`:

   ```text
   https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$filter=deviceName eq 'CL3-yourname'&$select=id,deviceName,userPrincipalName,azureADDeviceId,deviceEnrollmentType,managementAgent,complianceState,enrolledDateTime,lastSyncDateTime
   ```

   `managementAgent` tells you who manages the device: `mdm` is Intune only, `configurationManagerClientMdm` is co-managed.

2. Method **GET** – find the Entra ID object with the `azureADDeviceId`. Note its `id` – the Entra object ID is a different ID than the Intune device ID and the device ID:

   ```text
   https://graph.microsoft.com/v1.0/devices?$filter=deviceId eq '{azureADDeviceId}'&$select=id,deviceId,displayName,trustType,accountEnabled,registrationDateTime,approximateLastSignInDateTime
   ```

3. Method **GET** – are there more Entra objects with the same name? Every object beyond the first is a leftover from an earlier enrollment or join:

   ```text
   https://graph.microsoft.com/v1.0/devices?$filter=displayName eq 'CL3-yourname'&$select=id,deviceId,trustType,accountEnabled,registrationDateTime
   ```

4. Method **GET** – all groups CL3 is a member of, including nested groups. Use the Entra **object** ID (`id` from the `devices` query, not `deviceId` – that one fails here):

   ```text
   https://graph.microsoft.com/v1.0/devices/{Entra object id}/transitiveMemberOf?$select=displayName
   ```

   Is `studentXdevices` in the list? A policy or app assigned to a group that is missing here never reaches the device.

### Part B – What Intune knows about the app, the remediation and the enrollment

5. Method **POST** – install state of `etcX-CMTrace` on every device, with the hex error code. Use the app ID from Lab 5.1 – the GUID at the end of the app's URL in the admin center. URL:

   ```text
   https://graph.microsoft.com/beta/deviceManagement/reports/retrieveDeviceAppInstallationStatusReport
   ```

   Request body:

   ```json
   {
     "filter": "(ApplicationId eq '{app id}')",
     "select": ["DeviceName", "UserPrincipalName", "InstallState", "InstallStateDetail", "HexErrorCode", "LastModifiedDateTime"],
     "top": 50
   }
   ```

   Graph Explorer does not show this response ("This response contains content that may not be viewable on this editor"): select **Click to download file** and open the file in Notepad. The response has a `Schema` (column names) and `Values` (one array per device). Find the row of `CL3-yourname`. A failed install shows the same `HexErrorCode` as `Get-Win32AppState.ps1` in Lab 11.1 – the service view and the device view of one error.

6. Method **GET** – find the ID of your remediation `etcX-Reg` from Lab 6.1 (and `etcX-Sensor` from Lab 11.2, if you built it):

   ```text
   https://graph.microsoft.com/beta/deviceManagement/deviceHealthScripts?$filter=startswith(displayName,'etcX-')&$select=id,displayName
   ```

7. Method **GET** – the last run of that remediation on every device: detection and remediation state, the output before and after, and errors:

   ```text
   https://graph.microsoft.com/beta/deviceManagement/deviceHealthScripts/{remediation id}/deviceRunStates?$select=detectionState,remediationState,lastStateUpdateDateTime,preRemediationDetectionScriptOutput,postRemediationDetectionScriptOutput,remediationScriptError&$expand=managedDevice($select=deviceName)
   ```

   The per-device status can lag behind the overview in the admin center by a few minutes.

8. Method **GET** – enrollment failures in the tenant, with category and reason:

   ```text
   https://graph.microsoft.com/v1.0/deviceManagement/troubleshootingEvents
   ```

   An empty list is a good result. For a real ticket, look for the `userId` of the user and read `failureCategory` and `failureReason`.

### Part C – Act, check that it arrived, and what changed

9. Method **POST**, request body empty – sync CL3:

   ```text
   https://graph.microsoft.com/v1.0/deviceManagement/managedDevices/{id}/syncDevice
   ```

10. Method **GET** – did the sync arrive, and which remote actions were sent to CL3? Run it a minute after the sync:

    ```text
    https://graph.microsoft.com/beta/deviceManagement/managedDevices/{id}?$select=deviceName,lastSyncDateTime,deviceActionResults
    ```

    `lastSyncDateTime` jumps to the time of your sync – a sync does **not** appear in `deviceActionResults` (tested in the training tenant). That list holds the other remote actions, for example **Run remediation** on the device page (`initiateOnDemandProactiveRemediation`), restart, wipe or retire – each with `actionName`, `actionState` and the start and update time. It answers "did my remote action reach the device?".

11. Method **GET** – every change to apps since this morning: who, when, which object. Replace the date with today:

    ```text
    https://graph.microsoft.com/v1.0/deviceManagement/auditEvents?$filter=activityDateTime ge 2026-12-14T00:00:00Z and componentName eq 'MobileApp'&$select=activityDateTime,activityType,actor,resources&$top=20
    ```

    Run it again with `componentName eq 'DeviceConfiguration'`. Find your own changes from Labs 5.1 and 6.1.

### Checkpoint

- [ ] Intune device ID, device ID and Entra object ID of CL3 noted – three different IDs
- [ ] Number of Entra objects named `CL3-yourname` checked
- [ ] Install state and `HexErrorCode` of `etcX-CMTrace` on CL3 read from the report
- [ ] Output of the last `etcX-Reg` run on CL3 read from `deviceRunStates`
- [ ] `lastSyncDateTime` updated by your sync; remote actions in `deviceActionResults` read
- [ ] Your own changes from today found in the audit events

**Note:** In Graph Explorer, **Code snippets** next to the response shows the PowerShell command for the same request – the step from a query to a script, as in MDDMI-Adv.

**Note:** Graph Explorer asks for permissions when you sign in; in this tenant the trainer has granted them in advance. If a request returns 403, open **Modify permissions** and tell the trainer which permission is listed. Your Intune role still decides what you see: you only see the devices and objects your role covers.

**Why three IDs:** Intune, Entra ID and the device each have their own: `id` in Intune, `deviceId` (written to the device at join or registration, shown by `dsregcmd /status`) and `id` in Entra ID. Support tools, logs and portals use different ones – mixing them up is a classic dead end.

<!-- VERIFY (2026-12-12, checked with an app-only read in a test tenant): retrieveDeviceAppInstallationStatusReport, deviceRunStates with $expand, deviceActionResults with $select and troubleshootingEvents answered 200; not yet run as etcX in the training tenant (delegated permissions, role scope). 2026-12-13 training tenant: syncDevice updates lastSyncDateTime but is NOT listed in deviceActionResults; Run remediation is (initiateOnDemandProactiveRemediation). -->
