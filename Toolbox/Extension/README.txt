Browser extension built with the Intune monitor builder. It only reads.

Install
1. Extract the ZIP to a folder that stays there. The browser runs the extension from it.
2. Edge: open edge://extensions (Chrome: chrome://extensions) and turn on Developer mode.
3. Select "Load unpacked" and choose the folder with manifest.json. The settings open.
   "Show sample findings" works without a tenant.

Connect
1. In a new PowerShell window: .\New-MonitorApp.ps1 -TenantId <tenant ID>
   It creates one app registration with delegated read permissions, for your account only.
2. Enter tenant ID and client ID in the settings and select "Save and sign in".

Change the rules
Build them again in the builder and load monitor-rules.json in the settings. If the builder shows other permissions
than before, run New-MonitorApp.ps1 of the new package with -Update first.

Limits
- The browser must be running. After a restart or after 24 hours the extension signs in silently if it can;
  otherwise the icon shows "!".
- The Intune audit log can lag by a few minutes. Assignments are checked every 5 minutes.

Remove
Delete the app registration and remove the extension.
