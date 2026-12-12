---
title: 'Review – Day 2'
---

# Review – Day 2

For the end of the course and later. Think each question through – ideally with your neighbor – before you open the answer. There is rarely one right sentence; the answer shows the reasoning behind it.

<details markdown="1">
<summary><strong>1. A Win32 app fails and you open the MDM event log. Why is that the wrong place – and where do you start instead?</strong></summary>

Win32 apps, platform scripts, remediations and custom compliance don't run through the built-in MDM client but through the Intune Management Extension – a second agent. The MDM event log only shows that the IME itself was installed. Start in `IntuneManagementExtension.log` (did the policy arrive, which component got it) and follow the component it names – `AppWorkload.log` for apps, `AgentExecutor.log` for platform scripts, `HealthScripts.log` for remediations. (Module 5)

</details>

<details markdown="1">
<summary><strong>2. The installer returned exit code 0, yet the app shows "Failed". The installer returned an error, yet the app shows "Installed". How?</strong></summary>

The exit code only tells the IME what the installer said. Whether the app counts as installed is decided by the **detection rule**, which runs again after the install. Exit 0 plus a detection rule that doesn't match (wrong path, wrong version, wrong registry view) = failed. An error code plus a detection rule that matches something already there = installed. When the portal and the log disagree, read the detection lines in `AppWorkload.log` – they are right. (Lab 5.1)

</details>

<details markdown="1">
<summary><strong>3. A required app failed this morning, you fixed the package, and nothing happens for hours. Why – and why is deleting registry keys by hand on 200 devices not the answer?</strong></summary>

After a failure with a retry code the IME uses the Global Retry Schedule: a few quick retries, then only every 24 hours (community source, confirmed in the lab). There is no "reinstall" button for a required app. Lab 6.2 forces a new evaluation by removing the detection file and the GRS keys with an **on-demand** remediation on one device. Done by hand on many devices, it's unreproducible and undocumented; assigned to a group, the remediation would run again and again. On one device, on demand, logged – that's the controlled lever. (Lab 6.2)

</details>

<details markdown="1">
<summary><strong>4. A platform script says "Succeeded", but the registry value it writes is not there. Name the two most likely reasons.</strong></summary>

**Host:** without "Run script in 64-bit PowerShell host", the script runs in 32-bit PowerShell and `HKLM\SOFTWARE` lands under `WOW6432Node`. **Context:** with "Run this script using the logged-on credentials" the script runs as the user – it can't write to HKLM and sees a different HKCU than you expect. A third suspect is antivirus sandboxing the AgentExecutor. `AgentExecutor.log` shows the command line, which tells you host and context. (Lab 6.1)

</details>

<details markdown="1">
<summary><strong>5. You restarted the IME service to make a remediation run right now. Nothing happened. What did you expect wrongly, and what would have worked?</strong></summary>

An IME restart runs pending platform scripts, not remediations (lab observation). Remediations follow their schedule. To run one now on one device: Devices → device → **Run remediation** (device online, WNS reachable). And remember the logic: the remediation script only runs if the detection script exits with `1` – a detection that exits `0` or writes nothing reports "no issue". (Lab 6.1)

</details>

<details markdown="1">
<summary><strong>6. A user is blocked by Conditional Access. Intune says the device is compliant. Where is the truth – and what is the first place you look?</strong></summary>

Intune evaluates compliance and writes the result to the **Entra device object**; Conditional Access reads it there at sign-in. Start in the Entra sign-in log (filter Conditional Access = Failure): the Conditional Access tab names the policy and what was missing, Device info shows what Entra knew about the device. Empty device info means the device identity never reached Entra – for example a browser that does not pass it – so a "compliant" device looked unknown to Conditional Access. (Lab 7.1)

</details>

<details markdown="1">
<summary><strong>7. Compliance policies assigned to user groups or to device groups – does it matter on a 1:1 Windows laptop?</strong></summary>

Both work, but they behave differently. User groups follow the user, but without a signed-in user the policy isn't re-evaluated (lab observation) – a device that sat in a drawer can arrive with an old state. Device groups evaluate under System, so the state is current at first sign-in. For shared and kiosk devices, device groups are the only sensible choice. And set "Mark devices with no compliance policy assigned as" to Not compliant when you use Conditional Access – the default is Compliant. (Module 7)

</details>

<details markdown="1">
<summary><strong>8. A user signs in with Windows Hello on an Entra joined device and gets prompted for credentials on a file share. What do you check, in which order?</strong></summary>

First `dsregcmd /status` → SSO State: `AzureAdPrt` YES (no PRT, no SSO at all), then `CloudTgt` and `OnPremTgt`. `OnPremTgt` NO with Hello means cloud Kerberos trust isn't working – the Kerberos server object in AD is missing or its keys are stale. Then `klist`: a krbtgt from `KERBEROS.MICROSOFTONLINE.COM` and a service ticket for the file server. For Azure Files, also storage account side: Entra Kerberos enabled, admin consent, share and file permissions. (Lab 8.1)

</details>

<details markdown="1">
<summary><strong>9. An Intune policy and a GPO configure the same setting. Which one wins, and how do you prove it on the device?</strong></summary>

By default Group Policy wins. **MDM Wins Over GP** (Policy CSP ControlPolicyConflict) reverses that – but only for Policy CSP settings, not for everything Intune can configure. Proof on the device: `MDMDiagReport.html` → Blocked Group Policies. On a co-managed device, ask the authority question first: if the workload slider points to Configuration Manager, the Intune policy isn't the one in charge. (Module 9)

</details>

<details markdown="1">
<summary><strong>10. When do you use an existing tool such as OneTrace or the Intune Debug Toolkit – and when is it worth writing a script?</strong></summary>

A viewer is for one device, line by line, while you are on it – and the community has built good ones; don't rebuild them. A script is worth it when the question repeats or needs an answer from many devices: decode numbers into words (Win32 state, hex error codes), compare two places (provider vs current), collect a ticket bundle the same way every time, or report one line per device as a sensor. The rule of thumb from Module 11: viewers for reading, scripts for scale, decoding and evidence. (Modules 10 and 11)

</details>

<details markdown="1">
<summary><strong>11. Why should a client health sensor only detect, and never repair?</strong></summary>

A sensor runs on every device on a schedule. If it also repairs, every bug in the repair hits the whole fleet, and you lose the evidence – the device is "fixed" before anyone knows what was wrong. Detection-only keeps diagnosis and repair apart: the detection output (max. 2,048 characters) tells you which devices have which problem, and you decide on the fix separately – targeted, tested, with its own remediation. Exit `1` only marks the device With issues; nothing on the device changes. (Lab 11.2)

</details>

<details markdown="1">
<summary><strong>12. The triage script ran read-only, collected logs and wrote an HTML report. Why is that better for the ticket than "I had a look at the device"?</strong></summary>

It is reproducible: the next engineer – or the vendor's support – sees the same evidence in the same structure, with timestamps, instead of a summary of what someone remembered. It is safe: read-only, nothing changed, so it can run before anyone touches the device. And it is comparable: run it on a healthy device and you have the baseline idea from Lab 2.1 in a file. Before you share it, remove what doesn't belong outside – user names, device names, tenant IDs. (Lab 11.1)

</details>

<details markdown="1">
<summary><strong>13. The ticket only says "the app doesn't install on some devices". Which Graph question gives you the scope in one call, and why is that better than opening devices one by one?</strong></summary>

The app install status report (`retrieveDeviceAppInstallationStatusReport`) returns install state and hex error code per device for one app. Grouping by error code turns "some devices" into "40 devices with the same error code" – one cause to find, not 40 tickets. The admin center shows the same data, but Graph lets you filter, group and export it, and the same call works tomorrow for the next app. Scope first – the method from Module 1, at scale. (Lab 11.3)

</details>
