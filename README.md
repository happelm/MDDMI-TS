# MDDMI-TS – Troubleshooting Microsoft Intune

Lab instructions for the two-day MDDMI-TS troubleshooting workshop.

- **Read online:** <https://happelm.github.io/MDDMI-TS/>

## Labs

### Day 1 – Method, enroll, configure, apps

Troubleshooting method and service-side tools, log files, registration and enrollment, RBAC, policy processing and conflicts, app deployment and the Intune Management Extension.

| Lab | Title | Time |
|---|---|---|
| 0.1 | [Set up your lab](Instructions/Labs/LAB_00_1_set-up-your-lab.md) | 25 min |
| 2.1 | [Collect and read Intune logs](Instructions/Labs/LAB_02_1_collect-and-read-intune-logs.md) | 30 min |
| 3.1 | [Check the enrollment state](Instructions/Labs/LAB_03_1_check-the-enrollment-state.md) | 25 min |
| 4.1 | [Trace a policy to the registry](Instructions/Labs/LAB_04_1_trace-a-policy-to-the-registry.md) | 30 min |
| 5.1 | [Trace a Win32 app](Instructions/Labs/LAB_05_1_trace-a-win32-app.md) | 45 min |

### Day 2 – Scripts, protect, support

Scripts and remediations, compliance and Conditional Access, SSO and Microsoft Entra Kerberos, legacy management conflicts (demo), support, retire and community tools, troubleshooting at scale with scripts and Graph.

| Lab | Title | Time |
|---|---|---|
| 6.1 | [Trace a platform script and a remediation](Instructions/Labs/LAB_06_1_trace-a-platform-script-and-a-remediation.md) | 40 min |
| 6.2 | [Force the reinstall of a required app](Instructions/Labs/LAB_06_2_force-the-reinstall-of-a-required-app.md) | 25 min |
| 7.1 | [Trace a compliance block](Instructions/Labs/LAB_07_1_trace-a-compliance-block.md) | 30 min |
| 8.1 | [Windows Hello and cloud Kerberos](Instructions/Labs/LAB_08_1_windows-hello-and-cloud-kerberos.md) | 10 min |
| 11.1 | [Script your triage](Instructions/Labs/LAB_11_1_script-your-triage.md) | 45 min |
| 11.2 | [Build a client health sensor](Instructions/Labs/LAB_11_2_build-a-client-health-sensor.md) | 35 min |
| 11.3 | [Troubleshoot with Microsoft Graph](Instructions/Labs/LAB_11_3_troubleshoot-with-microsoft-graph.md) (optional) | 30 min |
| 11.4 | [Final case: partner breaks, you fix](Instructions/Labs/LAB_11_4_final-case-partner-breaks-you-fix.md) (draft, if time permits) | 30 min |

### Review questions

Understanding questions with hidden answers – for the start of the next day and for after the course.

[Day 1 review](Instructions/Review/day-1-review.md) – for the morning of Day 2

[Day 2 review](Instructions/Review/day-2-review.md) – for the end of the course and later

### Day notes

Summary of each day with sources – the slide content in reading form.

| Day | Notes |
|---|---|
| 1 | [Method, enroll, configure, apps](Instructions/Notes/DAY_01_notes.md) |
| 2 | [Scripts, protect, support](Instructions/Notes/DAY_02_notes.md) |

### Toolbox

[Toolbox](https://github.com/happelm/MDDMI-TS/tree/main/Toolbox) – read-only diagnostics scripts from Module 11 to take home

**Builders**

[Sensor builder](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/sensor-builder.html) – pick checks for Windows devices; builds the detection script of a sensor: a remediation package without remediation script that reports one line per device.

[Intune monitor builder](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/intune-monitor-builder.html) – shows failures that you would have to look up: failed apps, policies and scripts, conflicts, Autopilot, LAPS, BitLocker, Defender, connectors and everything that waits under Admin tasks (approvals, EPM elevation requests, Defender security tasks), plus optional audit and assignment rules. Builds a read-only browser extension for Edge and Chrome that lists them in the side panel next to the Intune admin center (needs an app registration, the script is in the package). The checks can be changed later in the extension.

**Tools**

[Remediation results](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/remediation-results.html) – signs in with your account and shows the results of a remediation or sensor for every device from Microsoft Graph; outputs written as key=value become columns you can filter and count (needs an app registration – see the Toolbox README).

[Device triage](https://happelm.github.io/MDDMI-TS/Toolbox/Builders/device-triage.html) – signs in with your account and triages one device from Microsoft Graph for the help desk: compliance with failing settings, configuration profile status, app install status, remediations and remote actions, with findings and a downloadable HTML report (same app registration as Remediation results – see the Toolbox README).


### Appendix

[Log map, collecting logs](Instructions/Appendix.md)

### Demos

[Overview](Instructions/Demos/README.md) – all trainer demos, where they run and what they need

[Hybrid join and Microsoft Entra Kerberos](Instructions/Demos/hybrid-join-entra-kerberos.md) – setup checklist for the CL1/CL2 demo in the trainer pod

[Azure Files share and Microsoft Entra Kerberos](Instructions/Demos/azure-files-entra-kerberos.md) – setup checklist for the SSO demo with the Azure Files lab share

[MDM wins over GP demo](Instructions/Demos/mdm-wins-over-gp-demo.md) – GPO-01 / Intune conflict on CL1 in the trainer pod

### Resources

[MDDMI-TS link collection](https://github.com/happelm/Intune-Resources/blob/main/Intune3Links.md) – Learn articles, blogs and tools for this workshop.

## About this guide

This is not a break-and-fix course. You first look at how a healthy device behaves and logs – a deviation then shows you where to look. Each lab lists its goal, the steps at task level (not every click) and a checkpoint you confirm before moving on.

- **Steps** say what to do and where. Menu paths use → between levels.
- **Checkpoint** items are the definition of done. If one fails, tell the trainer before you continue – later labs build on your enrolled CL3 and CL4.
- **Notes** explain what to expect and where it typically goes wrong.

### Your lab environment

One shared training tenant – your objects carry your number, nobody touches another participant's objects. Your clients join Microsoft Entra ID natively and enroll in Intune – no domain join, no Configuration Manager.

| System | Role | Note |
|---|---|---|
| Tenant | Shared training tenant of the trainer | You are user `etcX`; your groups are `studentXdevices` and `studentXusers` |
| CL3, CL4 | Windows 11 – your clients | Start at OOBE; renamed to `CL3-yourname` / `CL4-yourname`, Entra joined and enrolled by you in Lab 0.1 |
| DC1 | AD DS, DNS – domain `smart.etc` (trainer's pod) | On-premises resources for Microsoft Entra Kerberos (Lab 8.1) |
| SRV1 | Member server in `smart.etc` (trainer's pod) | On-premises resources for the SSO tests |
| Classroom LAN | DHCP (trainer's pod) | Connects your clients to `smart.etc` |

X is your participant number from `course.txt`. Passwords are handed out by the trainer.

### Naming

Every policy, profile, app and script you create starts with `etcX-` (for example `etc3-CMTrace`), so every object is unique and you find your own.

### Your permissions

All roles are assigned to your group `studentXusers`, never to you directly.

| Where | Role | You can |
|---|---|---|
| Entra ID | User Administrator, Authentication Administrator – admin unit *Lab-Student Group Administrators* | Manage the student device groups, e.g. add CL3 and CL4 to `studentXdevices` |
| Entra ID | Cloud Device Administrator – admin unit *Lab-Student Device Administrators* | Enable, disable and delete lab devices |
| Intune | Lab-Reader for Students | See everything, change nothing |
| Intune | Lab-Administrator for Students | Create, change, assign and delete objects tagged *Lab-Students*, assign to the student groups only |

Not for you: roles, scope tags, tenant settings, Conditional Access. Assignment filters are read only. Your roles reach the lab groups and lab devices of every participant – touch only your own.

### Tools

- CMTrace for all .log files – from `\\dc1\labfiles` in Lab 2.1, deployed by Intune in Lab 5.1. Intune Management Extension logs in `C:\ProgramData\Microsoft\IntuneManagementExtension\Logs`
- Intune admin center: intune.microsoft.com · Entra admin center: entra.microsoft.com
- Lab files: [Labfiles folder in this repository](https://github.com/happelm/MDDMI-TS/tree/main/Labfiles)

## Known issues and feedback

Known issues, workarounds and corrections are tracked in the [Issues](https://github.com/happelm/MDDMI-TS/issues) tab. If something in a lab does not work as described, check the open issues first, then open a new one with the lab number and the step.

## Contributing

Trainers and participants may fork this repository. Pull requests are welcome and are merged after review.

(c) Enterprise Training Center
