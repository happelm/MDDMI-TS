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

    The device knows CSP URIs, not Intune profile names. To find the profile behind a setting, use the
    admin center (device -> Device configuration) or Graph (Lab 11.3).

    Part 2 - IME channel (Win32 apps, platform scripts, remediations) is planned and will be added after
    validation against real IME logs.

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
    Only rows with status Error, Overridden or Differs.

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
    [string]$ExportCsv,
    [switch]$GridView,
    [switch]$PassThru
)

$pm = 'HKLM:\SOFTWARE\Microsoft\PolicyManager'
$helperPattern = '_(ProviderSet|WinningProvider|LastWrite|ADMXInstanceData)$'
$logBase = 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider'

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
            $uri = $m.TrimEnd('.', ';')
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
        Status     = if ($i.LastIsError) { 'Error' } else { 'Logged' }
        LastLogged = $i.Last
        LogErrors  = $i.Errors
        Detail     = $i.LastResult
        Enrollment = ''
        Uri        = $i.Uri
    })
}

$all = $rows
if ($ErrorsOnly) { $all = @($rows | Where-Object { $_.Status -in 'Error', 'Overridden', 'Differs' }) }

$c = $rows | Group-Object Status | ForEach-Object { '{0}={1}' -f $_.Name, $_.Count }
Write-Host ('MDM channel: {0} rows ({1}); event logs read for the last {2} h.' -f $rows.Count, ($c -join ', '), $Hours)
Write-Host 'IME channel (Win32 apps, scripts, remediations): planned, not part of this draft yet.'

if (-not $all -or $all.Count -eq 0) { Write-Host 'Nothing to show.'; return }

if ($ExportCsv) {
    if (-not (Test-Path $ExportCsv)) { New-Item -Path $ExportCsv -ItemType Directory -Force | Out-Null }
    $file = Join-Path $ExportCsv ('IntuneClientActivity_{0}_{1:yyyyMMdd_HHmm}.csv' -f $env:COMPUTERNAME, (Get-Date))
    $all | Export-Csv -Path $file -Delimiter ';' -Encoding UTF8 -NoTypeInformation
    Write-Host "CSV: $file"
}
if ($PassThru) { return $all }
if ($GridView) { $all | Out-GridView -Title 'Intune client activity - MDM channel' }
else { $all | Sort-Object @{ e = { @{ Error = 0; Overridden = 1; Differs = 2; Applied = 3; Logged = 4 }[$_.Status] } }, Area, Setting | Format-Table Status, Kind, Area, Setting, Delivered, InEffect, LastLogged, Detail -AutoSize }
