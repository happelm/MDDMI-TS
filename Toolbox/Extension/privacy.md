---
layout: default
title: 'Privacy policy: Tenant Monitor for Microsoft Intune'
---

# Privacy policy: Tenant Monitor for Microsoft Intune

This policy applies to the Microsoft Edge extension "Tenant Monitor for Microsoft Intune" and to the unpacked version from the Intune monitor builder. The extension is not a Microsoft product.

## What the extension reads

After you sign in, the extension reads Microsoft Graph with your account and with the read permissions that you or your admin granted. Depending on your rules, this includes names of users and devices, group members, policies, apps, assignments, audit log entries, connector and token status, waiting requests (Multi Admin Approval, Endpoint Privilege Management, Defender security tasks), app installation results, results and output of scripts and remediations, Autopilot deployments, Defender status and malware names. For Windows LAPS it reads only the dates, for BitLocker only the IDs of keys and devices. It has no permission to read local administrator passwords or recovery keys. It never writes to your tenant. It does not read the content of web pages, browsing history or passwords. A small script in the Intune admin center only tells the extension that the page was opened, so that it can sign in with the existing session of the browser, notices your first click, to open the side panel if you turned that on, and goes to the app or device when you click a finding. If you turn on the message in the admin center, the script also shows new important findings there, with their title and text, so names of devices and users can appear on that page. It does not read tokens of the admin center. If you select text there and choose "Show findings for …" from the right-click menu, the extension uses this text as filter in the side panel. It does not send it anywhere.

The right-click menu in the side panel copies text to the clipboard only when you choose an entry. "Search … on Microsoft Learn" opens learn.microsoft.com with the error code. "Compare the policies" reads the values of the policies in a conflict and shows them in a window. They are not stored. A copied PowerShell script runs only if you run it yourself.

## Where the data goes

- The extension talks only to `login.microsoftonline.com` (sign-in) and `graph.microsoft.com` (data). Both belong to Microsoft.
- The publisher receives nothing. There is no server of the publisher, no analytics, no advertising and no sale or transfer of data to others.
- The demo mode uses made-up data and sends no requests.

## What is stored

- In the browser profile on your computer: tenant ID, client ID, your rules (also those you change in the extension), the permissions that were granted or are missing, the last 10 versions of your rules with the findings that a change removed, so that you can undo it, the findings, who created, changed, assigned or deleted an app, policy or script or started a device action in the last 9 days, the name of the last account you signed in with, and names and primary users of devices, so that a finding can name a device that was wiped. Findings can contain error texts and the last output line of a script.
- In memory only, until the browser closes: the sign-in tokens.
- A rule file, only if you save one. It contains your rules and notes.
- A CSV file, only if you export the findings. It contains names of users and devices.

## Your control

- **Sign out** in the settings removes the tokens and the account name and stops the checks.
- **Clear findings and check again** in the settings deletes the stored findings and reads them again. Device names stay, because Graph no longer returns them after a wipe.
- Removing the extension deletes everything it stored.
- Deleting the app registration in Microsoft Entra ends its access to the tenant.

## Contact

Questions and requests: [open an issue on GitHub](https://github.com/happelm/MDDMI-TS/issues). Do not post tenant data there.

Last change: 2026-12-31
