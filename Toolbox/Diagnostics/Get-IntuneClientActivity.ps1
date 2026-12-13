<#
.SYNOPSIS
    What arrived on this device, and did it work? One table per setting, read-only.

.DESCRIPTION
    Read-only. Part 1 - MDM channel (configuration profiles, settings catalog, Policy CSP):

    - Every Policy CSP value an enrollment delivered (HKLM\SOFTWARE\Microsoft\PolicyManager\providers\<GUID>\default\Device\<area>)
      next to the value in effect (PolicyManager\current\device\<area>), with the enrollment behind the GUID
      (HKLM\SOFTWARE\Microsoft\Enrollments, ProviderID and UPN - Lab 3.1).
    - Every CSP URI that the MDM client event logs mention in the last hours, with the newest result. This adds
      CSPs that do not live under PolicyManager (for example BitLocker, Firewall, DMClient) and errors for
      settings that never reached PolicyManager.

    Status per row:
      Applied    - delivered value = value in effect, or current\device holds no value but names this
                   enrollment as _WinningProvider (common for ADMX-backed and many other settings)
      Overridden - current\device names another provider as _WinningProvider (conflict)
      Differs    - delivered value <> value in effect, or no trace in current\device (not applied yet)
      Error     - the newest log entry for this URI is an error (see Detail)
      Logged    - CSP outside PolicyManager, newest log entry is not an error
      Noise     - error on a known-noise URI (see $knownNoise), no action needed

    The device knows CSP URIs, not Intune profile names. To find the profile behind a setting, use the
    admin center (device -> Device configuration) or Graph (Lab 11.3).

    Part 2 - IME channel (not with -Area, off with -SkipIme):
    - Win32 apps from Get-Win32AppState.ps1 (same folder): desired vs actual state, error code.
    - Remediations and custom compliance scripts from IntuneManagementExtension\SideCarPolicies\Scripts
      (Reports\<user>\<policy>_<version>\Result JSON, Execution\...\LastExecution) - layout observed on CL3
      2026-12-13, not documented on Learn. Status: Applied (first detection exit 0), Remediated (detect 1 ->
      remediation -> detect 0), Issue (detect 1, no remediation), Error (error code or remediation failed).
      The device knows only policy IDs; find the name in the admin center URL or with Graph (Lab 11.3).
    - Platform scripts from IntuneManagementExtension\Policies\<user>\<policyId> (Result, ErrorCode, script output
      in ResultDetails) - layout observed on CL3 2026-12-13, not documented on Learn.

    Sources (Microsoft Learn): Diagnose MDM failures in Windows; Collect MDM logs; Policy CSP.
    Message format "CSP URI: (...), Result: (...)": example in "Remote wipe fails when sending doWipe command".
    Only providers that belong to an MDM server enrollment (Enrollments key with ProviderID) are read;
    -AllProviders adds the others (seen on CL3: power 'knobs' written by non-MDM providers).

    Status: DRAFT - first run on CL3 2026-12-13; status logic (_WinningProvider) and localized log parsing
    fixed after that run.
    VERIFY: user-scope values (PolicyManager per user SID) are not read yet.

.PARAMETER Hours
    How far back to read the event logs. Default 72.

.PARAMETER Area
    Only this Policy CSP area, for example Start. Log entries for other areas are skipped too.

.PARAMETER ErrorsOnly
    Only rows with status Error, Issue, Overridden or Differs.

.PARAMETER SkipIme
    Only the MDM channel.

.PARAMETER AllProviders
    Also read PolicyManager providers that are not an MDM server enrollment.

.PARAMETER AdminLogOnly
    Read only the Admin event log (errors and warnings). Default: Admin and Operational.

.PARAMETER ExportCsv
    Folder for a CSV file (delimiter ';', UTF-8).

.PARAMETER GridView
    Show the result in Out-GridView.

.PARAMETER PassThru
    Return the objects instead of a formatted table.

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Get-IntuneClientActivity.ps1 -GridView

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Get-IntuneClientActivity.ps1 -ErrorsOnly -Hours 24
#>
[CmdletBinding()]
param(
    [int]$Hours = 72,
    [string]$Area,
    [switch]$ErrorsOnly,
    [switch]$AdminLogOnly,
    [switch]$AllProviders,
    [switch]$SkipIme,
    [string]$ExportCsv,
    [switch]$GridView,
    [switch]$PassThru
)

$pm = 'HKLM:\SOFTWARE\Microsoft\PolicyManager'
$helperPattern = '_(ProviderSet|WinningProvider|LastWrite|ADMXInstanceData)$'
$logBase = 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider'

# Known noise: errors that show up on healthy course devices and need no action. Extend as you learn.
# CertPinning: node listed for Windows Insider Preview only, audit mode (Learn: DMClient CSP); Intune's Add
# fails on every sync on Insider builds (CL3 26300, 2026-12-13). FakePolicy: ADMXInstall probe seen on every
# healthy course device (lab observation).
$knownNoise = @(
    @{ Pattern = '/DMClient/Provider/[^/]+/CertPinning'; Note = 'Known noise: CertPinning (Insider-only node, audit mode)' }
    @{ Pattern = '/ADMXInstall/Receiver/Properties/Policy/FakePolicy/'; Note = 'Known noise: ADMXInstall FakePolicy probe' }
)
function Get-NoiseNote {
    param([string]$Uri)
    foreach ($k in $knownNoise) { if ($Uri -match $k.Pattern) { return $k.Note } }
    return ''
}

function Get-RegValues {
    param([string]$Path)
    $h = @{}
    if (-not (Test-Path $Path)) { return $h }
    $item = Get-Item -Path $Path
    foreach ($n in $item.GetValueNames()) { $h[$n] = $item.GetValue($n) }
    return $h
}

function ConvertTo-PolicyKey {
    # ./Device/Vendor/MSFT/Policy/Config/Start/HideRecentlyAddedApps -> Start/HideRecentlyAddedApps
    param([string]$Uri)
    if ($Uri -match '^\./(?:Device/|User/)?Vendor/MSFT/Policy/Config/([^/]+)/([^/?]+)') { return ('{0}/{1}' -f $Matches[1], $Matches[2]) }
    return $null
}

# ---------- Enrollments ----------
$enrollments = @{}
foreach ($e in (Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue)) {
    $p = Get-ItemProperty -Path $e.PSPath -ErrorAction SilentlyContinue
    if ($p.ProviderID) { $enrollments[$e.PSChildName.ToUpper()] = ('{0} {1}' -f $p.ProviderID, $p.UPN).Trim() }
}

# ---------- Event logs: newest entry per CSP URI ----------
$logs = @("$logBase/Admin")
if (-not $AdminLogOnly) { $logs += "$logBase/Operational" }
$since = (Get-Date).AddHours(-$Hours)
$uriInfo = @{}
foreach ($log in $logs) {
    $events = Get-WinEvent -FilterHashtable @{ LogName = $log; StartTime = $since } -ErrorAction SilentlyContinue
    foreach ($ev in $events) {
        $msg = $ev.Message
        if (-not $msg) { continue }
        # Prefer the labelled 'CSP URI: (...)' (localized: 'CSP-URI'), because URIs can contain spaces
        # (./Vendor/MSFT/DMClient/Provider/MS DM Server/...); fall back to the URI shape.
        $found = @([regex]::Matches($msg, 'CSP[- ]?URI\s*:\s*\(([^)]*)\)') | ForEach-Object { $_.Groups[1].Value })
        if (-not $found) { $found = @([regex]::Matches($msg, '\./(?:Device|User|Vendor)/[^\s,()"'']+') | ForEach-Object { $_.Value }) }
        foreach ($m in $found) {
            $uri = [uri]::UnescapeDataString($m.TrimEnd('.', ';'))   # %7b...%7d -> {...}, one row per URI
            $result = ''
            if ($msg -match '(?:Result|Ergebnis)\s*:\s*\((.*?)\)\.?\s*$') { $result = $Matches[1] }
            elseif ($msg -match '(?:Result|Ergebnis)\s*:\s*\(([^)]*)\)') { $result = $Matches[1] }
            $isError = ($ev.Level -eq 2)
            $info = $uriInfo[$uri]
            if (-not $info) {
                $info = [pscustomobject]@{ Uri = $uri; Last = $ev.TimeCreated; LastIsError = $isError; LastResult = $result; Events = 0; Errors = 0; LastEventId = $ev.Id }
                $uriInfo[$uri] = $info
            }
            elseif ($ev.TimeCreated -gt $info.Last) {
                $info.Last = $ev.TimeCreated; $info.LastIsError = $isError; $info.LastResult = $result; $info.LastEventId = $ev.Id
            }
            $info.Events++
            if ($isError) { $info.Errors++ }
        }
    }
}
$byPolicyKey = @{}
foreach ($i in $uriInfo.Values) {
    $k = ConvertTo-PolicyKey $i.Uri
    if ($k) {
        $old = $byPolicyKey[$k]
        if (-not $old -or $i.Last -gt $old.Last) { $byPolicyKey[$k] = $i }
    }
}

# ---------- PolicyManager: delivered vs in effect ----------
$rows = New-Object System.Collections.Generic.List[object]
$seenKeys = @{}
if (Test-Path "$pm\providers") {
    foreach ($prov in (Get-ChildItem "$pm\providers" -ErrorAction SilentlyContinue)) {
        $guid = $prov.PSChildName
        # Only MDM server enrollments (ProviderID set, e.g. 'MS DM Server' for Intune). Other providers
        # (provisioning packages, OEM power 'knobs') are not Intune and are skipped unless -AllProviders.
        if (-not $AllProviders -and -not $enrollments[$guid.ToUpper()]) { continue }
        $devRoot = Join-Path $prov.PSPath 'default\Device'
        if (-not (Test-Path $devRoot)) { continue }
        foreach ($areaKey in (Get-ChildItem $devRoot -ErrorAction SilentlyContinue)) {
            $a = $areaKey.PSChildName
            if ($Area -and $a -ne $Area) { continue }
            $sent = Get-RegValues $areaKey.PSPath
            $current = Get-RegValues "$pm\current\device\$a"
            $currentHas = @{}
            foreach ($n in $current.Keys) { $currentHas[$n] = $true }
            foreach ($name in ($sent.Keys | Where-Object { $_ -notmatch $helperPattern } | Sort-Object)) {
                $key = "$a/$name"
                $seenKeys[$key] = $true
                $s = "$($sent[$name])"; $c = "$($current[$name])"
                $winner = "$($current[$name + '_WinningProvider'])"
                $log = $byPolicyKey[$key]
                # CL3 2026-12-13: for many settings (ADMX-backed, Kerberos, SecureBoot, AllowTelemetry ...)
                # current\device holds only _ProviderSet/_WinningProvider and no value. Then the winning
                # provider tells whether this delivery is the one in effect.
                $note = ''
                if ($log -and $log.LastIsError) { $status = 'Error' }
                elseif ($currentHas[$name]) { $status = if ($s -eq $c) { 'Applied' } else { 'Differs' } }
                elseif ($winner -and $winner -eq $guid) { $status = 'Applied'; $c = '(not mirrored)'; $note = 'winning provider' }
                elseif ($winner) { $status = 'Overridden'; $c = '(other provider)'; $note = "winning provider $winner" }
                else { $status = 'Differs'; $note = 'not in current' }
                $rows.Add([pscustomobject]@{
                    Channel    = 'MDM'
                    Kind       = 'Policy CSP'
                    Area       = $a
                    Setting    = $name
                    Delivered  = $s
                    InEffect   = $c
                    Status     = $status
                    LastLogged = if ($log) { $log.Last } else { $null }
                    LogErrors  = if ($log) { $log.Errors } else { 0 }
                    Detail     = (@($note, $(if ($log) { $log.LastResult })) | Where-Object { $_ }) -join '; '
                    Enrollment = $enrollments[$guid.ToUpper()]
                    Uri        = if ($log) { $log.Uri } else { "./Device/Vendor/MSFT/Policy/Config/$a/$name" }
                })
            }
        }
    }
}
else {
    Write-Warning 'PolicyManager\providers not found - run elevated on an MDM-enrolled device.'
}

# ---------- CSP URIs from the logs that are not in PolicyManager ----------
foreach ($i in ($uriInfo.Values | Sort-Object Uri)) {
    $k = ConvertTo-PolicyKey $i.Uri
    if ($k -and $seenKeys[$k]) { continue }
    if ($k) { $parts = $k.Split('/'); $a = $parts[0]; $name = $parts[1]; $kind = 'Policy CSP (log only)' }
    else {
        $rest = $i.Uri -replace '^\./(?:Device/|User/)?(?:Vendor/MSFT/)?', ''
        $seg = $rest.Split('/')
        $a = $seg[0]; $name = ($seg | Select-Object -Skip 1) -join '/'; $kind = 'Other CSP'
    }
    if ($Area -and $a -ne $Area) { continue }
    $rows.Add([pscustomobject]@{
        Channel    = 'MDM'
        Kind       = $kind
        Area       = $a
        Setting    = $name
        Delivered  = ''
        InEffect   = ''
        Status     = if ($i.LastIsError -and (Get-NoiseNote $i.Uri)) { 'Noise' } elseif ($i.LastIsError) { 'Error' } else { 'Logged' }
        LastLogged = $i.Last
        LogErrors  = $i.Errors
        Detail     = (@((Get-NoiseNote $i.Uri), $i.LastResult) | Where-Object { $_ }) -join '; '
        Enrollment = ''
        Uri        = $i.Uri
    })
}

# ---------- IME channel: Win32 apps and remediation-type scripts ----------
$imeRows = New-Object System.Collections.Generic.List[object]
if (-not $SkipIme -and -not $Area) {
    # Win32 apps: decoded by Get-Win32AppState.ps1 (same folder) from IntuneManagementExtension\Win32Apps
    $w32 = Join-Path $PSScriptRoot 'Get-Win32AppState.ps1'
    if (Test-Path $w32) {
        foreach ($app in @(& $w32 -PassThru 6>$null)) {
            if (-not $app -or -not $app.AppId) { continue }
            $isErr = ($app.ComplianceState -like 'Error*' -or $app.EnforcementState -like 'Error*' -or $app.ErrorCode)
            $status = if ($isErr) { 'Error' }
                      elseif ($app.ComplianceState -like 'Installed*' -and $app.DesiredState -like 'Present*') { 'Applied' }
                      elseif ($app.ComplianceState -like 'NotInstalled*' -and $app.DesiredState -like 'NotPresent*') { 'Applied' }
                      else { 'Differs' }
            $imeRows.Add([pscustomobject]@{
                Channel    = 'IME'
                Kind       = 'Win32 app'
                Area       = $app.TargetType
                Setting    = if ($app.AppName) { $app.AppName } else { $app.AppId }
                Delivered  = $app.DesiredState
                InEffect   = $app.ComplianceState
                Status     = $status
                LastLogged = $null
                LogErrors  = if ($isErr) { 1 } else { 0 }
                Detail     = (@($app.EnforcementState, $app.ErrorCode, $app.ErrorText) | Where-Object { $_ }) -join '; '
                Enrollment = ''
                Uri        = $app.AppId
            })
        }
    }

    # Platform scripts: IntuneManagementExtension\Policies\<user>\<policyId> with Result (Success/Failed),
    # ErrorCode, LastUpdatedTimeUtc, TargetType, RunAsAccount and ResultDetails JSON (ExecutionMsg = script
    # output). Layout observed on CL3 2026-12-13 (Lab 6.1 script), not documented on Learn.
    foreach ($userKey in (Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\IntuneManagementExtension\Policies' -ErrorAction SilentlyContinue)) {
        foreach ($polKey in (Get-ChildItem $userKey.PSPath -ErrorAction SilentlyContinue)) {
            $p = Get-ItemProperty -Path $polKey.PSPath -ErrorAction SilentlyContinue
            if (-not $p -or -not $p.Result) { continue }
            $msg = ''
            if ($p.ResultDetails) {
                try {
                    $d = $p.ResultDetails | ConvertFrom-Json
                    $parts = @()
                    foreach ($prop in $d.PSObject.Properties) { if ($prop.Name -match 'Error' -and "$($prop.Value)".Trim()) { $parts += "$($prop.Name): $("$($prop.Value)".Trim())" } }
                    if ("$($d.ExecutionMsg)".Trim()) { $parts += ("$($d.ExecutionMsg)" -replace '\s+', ' ').Trim() }
                    $msg = $parts -join ' | '
                    if ($msg.Length -gt 300) { $msg = $msg.Substring(0, 300) + '...' }
                } catch { $msg = '' }
            }
            $failed = ($p.Result -ne 'Success') -or ($p.ErrorCode -and $p.ErrorCode -ne 0)
            $imeRows.Add([pscustomobject]@{
                Channel    = 'IME'
                Kind       = 'Platform script'
                Area       = "$($p.TargetType)"
                Setting    = $polKey.PSChildName
                Delivered  = ('version {0}, run as {1}' -f $p.InternalVersion, $p.RunAsAccount)
                InEffect   = "$($p.Result)"
                Status     = if ($failed) { 'Error' } else { 'Applied' }
                LastLogged = $p.LastUpdatedTimeUtc
                LogErrors  = if ($failed) { 1 } else { 0 }
                Detail     = (@($(if ($p.ErrorCode) { 'ErrorCode {0}' -f $p.ErrorCode }), $msg) | Where-Object { $_ }) -join '; '
                Enrollment = ''
                Uri        = $polKey.PSChildName
            })
        }
    }

    # Remediations, custom compliance discovery and IME-delivered scripts such as the managed installer policy:
    # IntuneManagementExtension\SideCarPolicies\Scripts\Reports\<user>\<policy>_<version>\Result (JSON).
    # Observed on CL3 2026-12-13 (undocumented): ResultType 1 = remediation (managed installer policy),
    # ResultType 3 = custom compliance discovery script (JSON output).
    $side = 'HKLM:\SOFTWARE\Microsoft\IntuneManagementExtension\SideCarPolicies\Scripts'
    $resultKind = @{ 1 = 'Remediation'; 3 = 'Compliance script' }
    foreach ($userKey in (Get-ChildItem "$side\Reports" -ErrorAction SilentlyContinue)) {
        foreach ($polKey in (Get-ChildItem $userKey.PSPath -ErrorAction SilentlyContinue)) {
            $raw = (Get-ItemProperty -Path (Join-Path $polKey.PSPath 'Result') -Name Result -ErrorAction SilentlyContinue).Result
            if (-not $raw) { continue }
            try { $r = $raw | ConvertFrom-Json } catch { continue }
            $exec = (Get-ItemProperty -Path ("$side\Execution\{0}\{1}" -f $userKey.PSChildName, $polKey.PSChildName) -Name LastExecution -ErrorAction SilentlyContinue).LastExecution
            $first = $r.Info.FirstDetectExitCode; $lastDetect = $r.Info.LastDetectExitCode; $remExit = $r.Info.RemediationExitCode
            $status = if ($r.ErrorCode -and $r.ErrorCode -ne 0) { 'Error' }
                      elseif ($first -eq 0) { 'Applied' }
                      elseif ($null -ne $lastDetect -and $lastDetect -eq 0) { 'Remediated' }
                      elseif ($null -ne $remExit -and $remExit -ne 0) { 'Error' }
                      else { 'Issue' }
            $out = if ($r.PostRemediationDetectScriptOutput) { $r.PostRemediationDetectScriptOutput } else { $r.PreRemediationDetectScriptOutput }
            $kind = if ($resultKind.ContainsKey([int]$r.ResultType)) { $resultKind[[int]$r.ResultType] } else { "Script (ResultType $($r.ResultType))" }
            $imeRows.Add([pscustomobject]@{
                Channel    = 'IME'
                Kind       = $kind
                Area       = 'Script'
                Setting    = $r.PolicyId
                Delivered  = "version $($r.InternalVersion)"
                InEffect   = ('detect {0}{1}' -f $first, $(if ($null -ne $lastDetect) { " -> remediate $remExit -> detect $lastDetect" }))
                Status     = $status
                LastLogged = $exec
                LogErrors  = if ($status -eq 'Error') { 1 } else { 0 }
                Detail     = (@("$out".Trim(), "$($r.PreRemediationDetectScriptError)".Trim()) | Where-Object { $_ }) -join ' | '
                Enrollment = ''
                Uri        = $r.PolicyId
            })
        }
    }
}

$mdmCount = $rows.Count
foreach ($r in $imeRows) { $rows.Add($r) }
$all = $rows
if ($ErrorsOnly) { $all = @($rows | Where-Object { $_.Status -in 'Error', 'Overridden', 'Differs', 'Issue' }) }

$c = $rows | Where-Object Channel -eq 'MDM' | Group-Object Status | ForEach-Object { '{0}={1}' -f $_.Name, $_.Count }
Write-Host ('MDM channel: {0} rows ({1}); event logs read for the last {2} h.' -f $mdmCount, ($c -join ', '), $Hours)
$c = $imeRows | Group-Object Status | ForEach-Object { '{0}={1}' -f $_.Name, $_.Count }
if ($SkipIme -or $Area) { Write-Host 'IME channel: skipped.' }
else { Write-Host ('IME channel: {0} rows ({1}) - Win32 apps, platform scripts, remediations, compliance scripts.' -f $imeRows.Count, ($c -join ', ')) }

if (-not $all -or $all.Count -eq 0) { Write-Host 'Nothing to show.'; return }

if ($ExportCsv) {
    if (-not (Test-Path $ExportCsv)) { New-Item -Path $ExportCsv -ItemType Directory -Force | Out-Null }
    $file = Join-Path $ExportCsv ('IntuneClientActivity_{0}_{1:yyyyMMdd_HHmm}.csv' -f $env:COMPUTERNAME, (Get-Date))
    $all | Export-Csv -Path $file -Delimiter ';' -Encoding UTF8 -NoTypeInformation
    Write-Host "CSV: $file"
}
if ($PassThru) { return $all }
if ($GridView) { $all | Out-GridView -Title 'Intune client activity - MDM and IME' -Wait }
else { $all | Sort-Object Channel, @{ e = { @{ Error = 0; Issue = 1; Overridden = 2; Differs = 3; Remediated = 4; Applied = 5; Logged = 6; Noise = 7 }[$_.Status] } }, Area, Setting | Format-Table Status, Kind, Area, Setting, Delivered, InEffect, LastLogged, Detail -AutoSize }
