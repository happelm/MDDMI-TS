---
title: 'Demo – Hybrid join and Entra Kerberos'
---

# Demo – Hybrid join and Microsoft Entra Kerberos (CL1/CL2 demo)

The trainer pod shows Microsoft Entra hybrid join and Windows Hello for Business cloud Kerberos trust on CL1 and CL2 in `smart.etc`. Participants' CL3/CL4 are Microsoft Entra joined only; this setup is a trainer demo.

CL1 and CL2 join with **Microsoft Entra hybrid join using Microsoft Entra Kerberos (preview)**. The device gets its Entra ID object directly during the join, without AD FS and without Microsoft Entra Connect syncing the computer object. See [Microsoft Entra hybrid join using Microsoft Entra Kerberos](https://learn.microsoft.com/entra/identity/devices/how-to-hybrid-join-using-microsoft-entra-kerberos).

**Before each course: check only.** SCP, the Kerberos server object, the trusted domain object and the service principal settings stay in place. Use the checklist after a rebuild of the trainer pod.

## 1. Requirements

| Component | Requirement |
|---|---|
| Domain controller | At least one DC with Windows Server 2025 build 26100.6905 or later in `smart.etc` |
| CL1, CL2 | Windows 11 build 26100.6584 or later, domain joined, line of sight to that DC during the join |
| AD account | Domain Admins and Enterprise Admins |
| Entra roles | Hybrid Identity Administrator (Kerberos objects), Application Administrator (service principal) |

Check the build with `winver` on DC1, CL1 and CL2.

## 2. Service connection point (SCP) on SRV1

Run [`ConfigureSCP.ps1`](https://github.com/happelm/MDDMI-TS/tree/main/Labfiles/Demos) on SRV1, signed in as Enterprise Admin. The script writes to AD over LDAP, so any domain member works. Use the tenant's `*.onmicrosoft.com` domain (no federation) and the tenant ID from Entra admin center → Overview.

```powershell
.\ConfigureSCP.ps1 -Domain <tenant>.onmicrosoft.com -TenantId <tenant ID>
```

The SCP is forest-wide: `CN=62a0ff2e-97b9-4513-943f-0d221bd30080` under `CN=Device Registration Configuration,CN=Services` in the configuration partition. Check it in ADSI Edit (Configuration partition) → attribute `keywords` holds `azureADName:` and `azureADId:`.

## 3. Microsoft Entra Kerberos server object and trusted domain object

Run sections 3 and 4 on SRV1, signed in as a Domain Admin and Enterprise Admin. In an elevated Windows PowerShell, install the module ([Learn](https://learn.microsoft.com/entra/identity/authentication/howto-authentication-passwordless-security-key-on-premises#install-the-azureadhybridauthenticationmanagement-module)):

```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
Install-Module -Name AzureADHybridAuthenticationManagement -RequiredVersion 2.4.71.0 -AllowClobber
```

> **Use version 2.4.71.0.** Version 2.6.269.0 (published 2026-12-08) installs the VC++ runtime and then fails in `Set-AzureADKerberosServer` with *Could not load file or assembly 'Microsoft.Identity.Client.Broker, Version=4.83.3.0'*: the package doesn't contain `Microsoft.Identity.Client.Broker.dll` (trainer pod, 2026-12-15). If 2.6.269.0 is already installed, remove it or load the older version explicitly in a new session:
>
> ```powershell
> Uninstall-Module AzureADHybridAuthenticationManagement -RequiredVersion 2.6.269.0
> Import-Module AzureADHybridAuthenticationManagement -RequiredVersion 2.4.71.0
> ```
>
> Check for a fixed version with `Find-Module AzureADHybridAuthenticationManagement -AllVersions` before the next rebuild.

Create the Kerberos server object and the trusted domain object in one step with `-SetupCloudTrust` ([Learn](https://learn.microsoft.com/azure/azure-sql/managed-instance/winauth-azuread-setup-incoming-trust-based-flow#create-and-configure-the-microsoft-entra-kerberos-trusted-domain-object)). If the Kerberos server object already exists, the same command adds only the trusted domain object. Use the UPN of a Hybrid Identity Administrator; sign in with MFA when prompted. The commands use your current domain sign-in, so `-DomainCredential` isn't needed.

```powershell
$domain     = 'smart.etc'
$upn        = '<admin UPN>'
Set-AzureADKerberosServer -Domain $domain -UserPrincipalName $upn -SetupCloudTrust
Get-AzureADKerberosServer -Domain $domain -UserPrincipalName $upn
```

`Get-AzureADKerberosServer` shows the object with a `KeyVersion`, and `CloudTrustDisplay` shows `Microsoft.AzureAD.Kdc.Service.TrustDisplay`. An empty `CloudTrustDisplay` means the trusted domain object is missing. The same Kerberos server object serves Windows Hello for Business cloud Kerberos trust (section 7).

## 4. Device Registration Service principal

The Microsoft Entra Device Registration Service principal needs the SPN `adrs/enterpriseregistration.windows.net` and the tag `KerberosPolicy:ExchangeForJwt`. Use **PowerShell 7** (`pwsh`) for this step, not Windows PowerShell 5.1; Learn recommends PowerShell 7 for Microsoft Entra PowerShell.

If PowerShell 7 is missing on SRV1, install the MSI package ([Learn](https://learn.microsoft.com/powershell/scripting/install/install-powershell-on-windows)). On Windows Server 2025 with Desktop Experience, run in an elevated prompt:

```powershell
winget install --id Microsoft.PowerShell --source winget --installer-type wix
```

Without winget, download the current `PowerShell-7.x.x-win-x64.msi` from the Learn page and run it. Then open **PowerShell 7** as administrator and install [Microsoft Entra PowerShell](https://learn.microsoft.com/powershell/entra-powershell/installation):

```powershell
Install-Module -Name Microsoft.Entra -Repository PSGallery -Scope AllUsers -Force -AllowClobber
```

Then run the script from [Learn](https://learn.microsoft.com/entra/identity/devices/how-to-hybrid-join-using-microsoft-entra-kerberos#configure-microsoft-entra-device-registration-service-principal) and sign in as Application Administrator. It adds only what is missing and shows the result.

Open a new PowerShell 7 window first. The script signs in with `Connect-MgGraph` instead of `Connect-Entra`: `Connect-Entra` in Microsoft.Entra 1.3.0 fails with a known bug ([entra-powershell #1614](https://github.com/microsoftgraph/entra-powershell/issues/1614)). `Connect-Entra` is a wrapper for `Connect-MgGraph`, and the Entra cmdlets use the same session.

```powershell
Connect-MgGraph -Scopes 'Application.ReadWrite.All'

$drsSP = Get-EntraServicePrincipal -Filter "AppId eq '01cb2876-7ebd-4aa4-9cc9-d28bd4d359a9'"

$needsUpdate = $false
$spns = [System.Collections.Generic.List[string]]::new($drsSP.ServicePrincipalNames)
$tags = [System.Collections.Generic.List[string]]::new($drsSP.Tags)

$kerbSpn = 'adrs/enterpriseregistration.windows.net'
if ($drsSP.ServicePrincipalNames -notcontains $kerbSpn) {
    Write-Host 'Kerberos SPN needs to be added'
    $spns.Add($kerbSpn)
    $needsUpdate = $true
}

$kerberosTag = 'KerberosPolicy:ExchangeForJwt'
if ($drsSP.Tags -notcontains $kerberosTag) {
    Write-Host 'Kerberos policy tag needs to be added'
    $tags.Add($kerberosTag)
    $needsUpdate = $true
}

if ($needsUpdate) {
    Set-EntraServicePrincipal -ObjectId $drsSP.Id -ServicePrincipalNames $spns -Tags $tags
    Write-Host 'Service principal configuration updated'
} else {
    Write-Host 'Service principal already configured'
}

$drsSP = Get-EntraServicePrincipal -Filter "AppId eq '01cb2876-7ebd-4aa4-9cc9-d28bd4d359a9'"
$drsSP.ServicePrincipalNames
$drsSP.Tags
```

**KDC proxy GPO:** only needed if CL1/CL2 already get the policy **Administrative Templates\System\Kerberos\Specify KDC proxy servers for Kerberos clients**. In that case add the mapping from [Learn](https://learn.microsoft.com/entra/identity/devices/how-to-hybrid-join-using-microsoft-entra-kerberos#configure-the-kdc-proxy-server-gpo). Otherwise skip it.

## 5. Hybrid join CL1 and CL2

CL1 and CL2 are domain joined. After a restart, the join runs on its own. To start it right away, run in an elevated prompt:

```powershell
Start-ScheduledTask -TaskPath '\Microsoft\Windows\Workplace Join\' -TaskName 'Automatic-Device-Join'
```

Or run `dsregcmd /join`. The device appears in Entra ID right after the join; the computer OU doesn't need to be in the sync scope. Check with `dsregcmd /status`: `AzureAdJoined : YES` and `DomainJoined : YES`. Sign out and in again, then `AzureAdPrt : YES`.

> **Side note – Microsoft Defender for Endpoint:** For CL1/CL2 to show up as onboarded in the Defender portal, also enable **Device Sync** in the Microsoft Entra Cloud Sync configuration (CL1/CL2 are in `OU=Cloud`, the sync scope) and restart the clients. Without it, they stay in the device inventory as **Can be onboarded**, even though the sensor is running. The device sync works alongside the Kerberos join; the hybrid join itself doesn't need it.

## 6. Co-management on SCCM – before Windows Hello

CL1 and CL2 run the Configuration Manager client. After the hybrid join they're co-managed, and Intune policies apply only to workloads that are switched to Intune. Settings catalog policies follow the **Device Configuration** workload ([Learn](https://learn.microsoft.com/intune/configmgr/comanage/workloads#device-configuration)).

No Group Policy for MDM auto-enrollment is needed: the Configuration Manager client enrolls the device with its Microsoft Entra device token, without a user sign-in. Learn recommends the Group Policy method only for hybrid joined devices that aren't managed with Configuration Manager ([Learn](https://learn.microsoft.com/intune/device-enrollment/enroll-devices#enrollment-for-windows)). The **MDM user scope** in Entra ID → Mobility (MDM and MAM) → Microsoft Intune must still include the users ([Learn](https://learn.microsoft.com/intune/configmgr/comanage/tutorial-co-manage-clients#configure-auto-enrollment-of-devices-to-intune)).

1. On SCCM, in the Configuration Manager console, go to **Administration** > **Cloud Services** > **Cloud Attach**. If no co-management object exists yet, select **Configure Cloud Attach** and enable automatic enrollment in Intune for **All** ([Learn](https://learn.microsoft.com/intune/configmgr/cloud-attach/enable)).
2. Select the co-management object > **Properties** > **Workloads**. Move all sliders to **Intune** ([Learn](https://learn.microsoft.com/intune/configmgr/comanage/how-to-switch-workloads#switch-workloads)).
3. If CL1/CL2 sit in the classroom network for the course, add that subnet as a boundary to the boundary group with site assignment and SCCM as management point and distribution point. Policy reaches already assigned clients without it (fallback to the default site boundary group, [Learn](https://learn.microsoft.com/intune/configmgr/core/servers/deploy/configure/boundary-groups#the-default-site-boundary-group)), but content and the site assignment of new clients need it.
4. Enroll now instead of waiting. Configuration Manager randomizes the Intune enrollment ([Learn](https://learn.microsoft.com/intune/configmgr/comanage/how-to-enable)); `C:\Windows\CCM\Logs\CoManagementHandler.log` shows `EnrollPending=1, UseRandomization=1` and `Queuing enrollment timer to fire at <date>` – on the trainer pod that was the next day. `Could not check enrollment url` and `Device is not enrolled` in the same log only mean the device isn't enrolled yet. On CL1 and CL2, start the enrollment with the device token as SYSTEM (Terminal (Admin); `deviceenroller.exe` is community knowledge, not documented on Learn; tested on the trainer pod 2026-12-15):

   ```powershell
   $a = New-ScheduledTaskAction -Execute "$env:windir\System32\deviceenroller.exe" -Argument '/c /AutoEnrollMDMUsingAADDeviceCredential'
   Register-ScheduledTask -TaskName 'MdmEnrollNow' -Action $a -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
   Start-ScheduledTask -TaskName 'MdmEnrollNow'
   Start-Sleep 30
   Get-WinEvent -LogName 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostic-Provider/Admin' -MaxEvents 10 |
     Where-Object Id -in 75,76 | Select-Object TimeCreated, Id, Message
   Unregister-ScheduledTask -TaskName 'MdmEnrollNow' -Confirm:$false
   ```

   Event 75 = enrolled, event 76 = failed with an error code.
5. In the Intune admin center, check that CL1 and CL2 appear as co-managed and that the Windows Hello policy from section 7 shows **Succeeded** for both devices.

## 7. Windows Hello for Business with cloud Kerberos trust

Settings catalog policy for the devices or users of CL1/CL2 ([Learn](https://learn.microsoft.com/windows/security/identity-protection/hello-for-business/deploy/hybrid-cloud-kerberos-trust#configure-windows-hello-for-business-policy-settings)). CL1/CL2 must be enrolled in Intune.

| Setting | Value |
|---|---|
| Windows Hello for Business → Use Windows Hello For Business | true |
| Windows Hello for Business → Use Cloud Trust For On Prem Auth | Enabled |
| Windows Hello for Business → Require Security Device | true |

- CL1/CL2 must not get **Use certificate for on-premises authentication**, and no Windows Hello GPO from DC1 – Group Policy wins over Intune for Windows Hello.
- Use a `etcX` user. Members of privileged built-in groups (for example Domain Admins) can't use cloud Kerberos trust.
- **Set up the PIN only after the policy has arrived** (section 6, step 3). A PIN set up right after the hybrid join, before the Intune policy applies, doesn't use cloud Kerberos trust. In that case remove the container as the user (`certutil -deletehellocontainer` in an elevated prompt of that user; temporarily add the user to local Administrators), sign out and set up the PIN again.
- The user sets up the PIN with MFA. The first PIN sign-in needs line of sight to DC1.

## Quick check

On CL1, signed in with a Windows Hello PIN as a `etcX` user:

```console
dsregcmd /status
klist cloud_debug
dir \\dc1\labfiles
```

`dsregcmd /status` shows `CloudTgt : YES` and `OnPremTgt : YES`; access to `\\dc1\labfiles` works without a prompt.
