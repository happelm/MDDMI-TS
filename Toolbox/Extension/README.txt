Browser extension built with the Intune monitor builder. It only reads.

What it shows
Tabs for apps, policies, devices, security, service and changes. "New in the last 24 hours" is what the number on the icon counts,
"Open for longer" is everything that still exists. A finding with a number of devices comes back when it grows,
even if you dismissed it. Click the device names to see all of them with the reason.
Next to a failed app, policy or script you see who changed it in the 7 days before (Intune audit log). This is only the
order in time and no proof of the cause. It needs DeviceManagementApps.Read.All, which the app check already uses.
Admin tasks: waiting Multi Admin Approval and EPM elevation requests, and Defender security tasks that are not accepted or not completed.
The extension only shows them. Approve or accept them in the admin center.
The tab Changes shows patterns that one line of the Intune audit log does not show: one account deletes many things in a
short time, something new goes to All devices without a group first, something was assigned only for a short time, something
new is not assigned after a day, two accounts change the same object, someone repeats the same device action.
A pattern is a hint to look at, not a mistake. It leaves the list after 7 days.
Right-click a finding or a device (or select the three dots): open, copy, search the error code, copy a PowerShell script
that syncs the devices. On a conflict, "Compare the policies" opens a window with the setting and its value in each policy.
It only reads, and "Copy as PowerShell" there gives you the same queries as a script. The extension never runs it. Read it and run it in your own session.
In the admin center: select a device or app name, right-click, "Show findings for ...". The panel
also offers the actions for this device, even if it has no finding.
New findings with the level Important also show as a card or a bar in the admin center while the side panel is closed.
Choose it in the settings: card, bar or off. "Close" hides the message only, the finding stays in the panel.
Links open in the tab with the Intune admin center. Ctrl+click opens a new tab. Reload the admin center once after you
installed or updated the extension.

Install
1. Extract the ZIP to a folder that stays there. The browser runs the extension from it.
2. Edge: open edge://extensions (Chrome: chrome://extensions) and turn on Developer mode.
3. Select "Load unpacked" and choose the folder with manifest.json. The settings open.
4. Pin the icon to the toolbar. A click or Alt+Shift+M opens and closes the side panel.
   The settings can open it with your first click in the Intune admin center.
   "Try it with demo data" in the panel works without a tenant.

Connect
1. In a new PowerShell window: .\New-MonitorApp.ps1 -TenantId <tenant ID>
   It creates one app registration with delegated read permissions, for your account only.
2. Enter tenant ID and client ID in the settings and select "Save and sign in".

Change the checks
The settings of the extension have the same list as the builder: choose a level per check, then "Save and check".
Or right-click a finding, "Change this check...". Changes stay in this browser. "Save as rule file" writes them to monitor-rules.json,
for another computer or a colleague.
If a check needs a permission that the app registration does not have, the settings show it and all other checks go on.
Accept it there in the sign-in window, or download New-MonitorApp.ps1 from the settings and run it with -Update.

Update the extension
Extract the new package over the old folder and select Reload on the extensions page. IDs and findings stay.
Checks that you changed in the settings stay active until you select "Built-in rules" and save. "Undo last change" in the settings, or "Undo" in the side panel, takes back the last changes of the checks (up to 10). After "Dismiss" and "Dismiss all" the side panel also shows "Undo"; right-click a dismissed finding > "Show again" works later, too.

Windows notifications
Off by default. The settings of the extension have a switch: off, important only, important and normal.

Limits
- The browser must be running. The extension uses the Microsoft session of the browser and signs in without a window,
  also after a restart. If there is no session, the icon shows "!" until you open the Intune admin center or sign in.
- The Intune audit log can lag by a few minutes. Assignments are checked every 5 minutes,
  failures, connectors and tokens every hour. "Check now" reads everything.
- Intune reports can be hours behind the device. Most of them are Graph beta and can change.
- LAPS and BitLocker checks need an Entra role of your account, for example Global Reader. They read dates and IDs, no passwords or keys.
- Conflicts: Intune names the setting per policy. The extension finds the other policy by the same setting ID on the same device
  (it asks for three devices per policy). If Intune names no setting, it lists the policies that conflict on the same devices.
- Patterns: scripts have no target and no name in the audit log, so an assignment of a script to All devices is not seen.
- For alerts while no browser runs, use Azure Monitor or another service.

Remove
Delete the app registration and remove the extension.
