---
title: 'Morning review – Day 1'
---

# Morning review – Day 1

Think each question through – ideally with your neighbor – before you open the answer. There is rarely one right sentence; the answer shows the reasoning behind it.

<details markdown="1">
<summary><strong>1. A ticket says "Intune is broken – the new policy doesn't arrive". Why do you not open a log file first, and what do you check before you touch the device?</strong></summary>

A log answers a question about one device. The ticket hasn't told you yet whether it is one device. Scope comes first: is it the service (Tenant status → Service health and message center), how many devices and users are affected (deployment and device reports), and only then one user and one device (Troubleshooting + support). If fifty devices fail the same way, the cause is almost never on device number one – it is the assignment, the filter, the service or a change someone made. (Module 1)

</details>

<details markdown="1">
<summary><strong>2. Why does the order identity → enrollment → authority → delivery → execution matter? What happens if you start at the last layer?</strong></summary>

Every layer depends on the one before it. A device without a working join or PRT can't enroll properly; a device that isn't enrolled – or is enrolled twice – gets policies from the wrong place or not at all; if Configuration Manager or Group Policy owns the setting, a perfect Intune policy never wins. If you start at execution, you read IME and CSP logs of a device whose real problem sits two layers lower – and the logs look "almost normal". Checking the lower layers takes minutes; skipping them costs hours. (Module 1)

</details>

<details markdown="1">
<summary><strong>3. In Lab 2.1 you collected logs from a device that had no problem. Why is that worth 30 minutes of a troubleshooting course?</strong></summary>

Most log lines that look like errors are normal on a healthy device. Without a known-good baseline you can't tell a deviation from noise, and you end up chasing warnings that were always there. With the baseline you compare: which lines, keys and events does a healthy CL3 have that the broken device doesn't – or the other way round. Keep the baseline; take a new one after a big change such as a new IME version or a snapshot revert. (Lab 2.1)

</details>

<details markdown="1">
<summary><strong>4. Three ways to get logs: the user exports them, you use Collect diagnostics, or you run mdmdiagnosticstool. When is each one the right choice?</strong></summary>

**Collect diagnostics** needs no user action, but only works on corporate-owned Windows devices that are online – it fails if the device is offline for 24 hours – and the result arrives about 15 minutes after a sync. The **user export** (Settings → Access work or school) works on personal devices too and needs no admin role, but depends on a user who follows instructions. **mdmdiagnosticstool** on the device gives you exactly the areas you choose, right now – useful when you are on the device anyway, for example in a remote session. On iOS/iPadOS and Android there are no readable device logs; start in Troubleshooting + support. (Module 2)

</details>

<details markdown="1">
<summary><strong>5. dsregcmd shows the device is Entra joined. The user still says "the device is not in Intune". How can both be true – and what ties the device-side pieces of the enrollment together?</strong></summary>

Join and enrollment are two different layers. The join registers the device in Entra ID; the MDM enrollment is a separate step that can fail on its own – license, MDM user scope, a platform restriction, the device limit, a network problem. On the device, the enrollment GUID ties everything together: the key under `HKLM\SOFTWARE\Microsoft\Enrollments`, the task folder under Task Scheduler → Microsoft → Windows → EnterpriseMgmt and the provider key under `PolicyManager\providers`. No GUID with an MDM provider – no enrollment. (Lab 3.1)

</details>

<details markdown="1">
<summary><strong>6. Your CL3 has two enrollment GUIDs. Is the device enrolled twice?</strong></summary>

No. One enrollment is MDM (Intune), the other is MMP-C – a second, Microsoft-managed channel that newer Intune features use. Both are expected on a current Windows device. "Enrolled twice" would be two MDM enrollments for the same device, which you see as duplicate device objects or an `0x8018000a`/`0x8007064c` error at enrollment. Knowing what normal looks like (two GUIDs) keeps you from "fixing" a healthy device. (Lab 3.1)

</details>

<details markdown="1">
<summary><strong>7. A delegated admin can't see a policy that clearly exists. Another one can edit a policy they should never have touched. Which RBAC gate explains each case?</strong></summary>

Not seeing an object is gate 1 – **scope tags**: the admin's role assignment has no tag that the policy carries. Editing something they shouldn't is usually trap 2: a policy without a scope tag gets Default, and while it is **unassigned** the scope group check (gate 3) never runs – everyone with Default can change it, and the author later assigns the changed policy. Gate 3 is checked only at assignment time. That is why every policy and template gets a scope tag and why you check the audit log before you assign a policy someone prepared. (Module 3)

</details>

<details markdown="1">
<summary><strong>8. The admin center says a policy is "Succeeded" on a device. The setting is not in effect. Who do you believe, and where do you look?</strong></summary>

The device. The report is a service view: it tells you what the device reported back, not what is in effect now. On the device, `PolicyManager\providers\<GUID>\default\Device\<area>` shows what Intune delivered, and `PolicyManager\current\device\<area>` shows the merged result Windows uses. If the value is in the provider key but not in current, something else wins – another provider or a conflict. If it is in current but the behavior is wrong, look at authority: Group Policy can still win unless MDM Wins Over GP is set. (Lab 4.1)

</details>

<details markdown="1">
<summary><strong>9. You remove a policy from a device and the setting stays. Bug?</strong></summary>

Not necessarily. Whether a removed policy reverts the setting depends on the CSP – some settings are "tattooed" and keep their last value. That is why "remove the assignment" is not a reliable way to roll back a setting: assign a policy with the value you want instead, and test the removal behavior of critical settings in a pilot before you rely on it. (Module 4)

</details>

<details markdown="1">
<summary><strong>10. Someone builds an exclusion with a dynamic device group while the policy is assigned to a user group. Why is that a problem, and what would you use instead?</strong></summary>

Mixing user and device groups across include and exclude is not supported – the result is unpredictable, depending on which side the device or user falls on. Excludes work reliably only within the same group type. To leave certain devices out of a user-targeted policy, use an **assignment filter** (for example on device ownership, model or OS version). Filters are evaluated at check-in on the device and don't depend on how fast a dynamic group updates. (Module 4)

</details>

<details markdown="1">
<summary><strong>11. "Sync was successful" – what has this actually proven?</strong></summary>

Only that the sync request was accepted. It doesn't prove that the device received every policy, that the IME processed its part, or that anything was applied. The counters in the sync status window follow the processing engine, not the object type: "Applications" means offered to the IME, not installed. Proof comes from the next layer down – registry, CSP result in the MDM event log, IME logs. (Module 4)

</details>

<details markdown="1">
<summary><strong>12. A Win32 app fails and you open the MDM event log. Why is that the wrong place – and where do you start instead?</strong></summary>

Win32 apps, platform scripts, remediations and custom compliance don't run through the built-in MDM client but through the Intune Management Extension – a second agent. The MDM event log only shows that the IME itself was installed. Start in `IntuneManagementExtension.log` (did the policy arrive, which component got it) and follow the component it names – `AppWorkload.log` for apps, `AgentExecutor.log` for platform scripts, `HealthScripts.log` for remediations. (Module 5)

</details>
<details markdown="1">
<summary><strong>13. The installer returned exit code 0, yet the app shows "Failed". The installer returned an error, yet the app shows "Installed". How?</strong></summary>

The exit code only tells the IME what the installer said. Whether the app counts as installed is decided by the **detection rule**, which runs again after the install. Exit 0 plus a detection rule that doesn't match (wrong path, wrong version, wrong registry view) = failed. An error code plus a detection rule that matches something already there = installed. When the portal and the log disagree, read the detection lines in `AppWorkload.log` – they are right. (Lab 5.1)

</details>
