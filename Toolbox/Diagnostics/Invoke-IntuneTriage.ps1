<#
.SYNOPSIS
    The first five minutes of an Intune ticket on a Windows device: one HTML summary plus a zip for the ticket.

.DESCRIPTION
    Read-only on the device (it only writes into the output folder). Runs locally, needs no Graph access and
    no sign-in - it also works when the device cannot reach Intune. Collects:

    - Join and SSO state from dsregcmd /status (as the user who runs the script)
    - MDM enrollments (HKLM\SOFTWARE\Microsoft\Enrollments with a ProviderID) and the EnterpriseMgmt task folders
    - Intune Management Extension: service state, version, newest log activity, errors and warnings per log
    - Win32 app state with decoded errors (Get-Win32AppState.ps1, same folder)
    - MDM client errors grouped by CSP URI (Get-MdmDiagnosticEvent.ps1, same folder)
    - Optional: the MDM diagnostics package (mdmdiagnosticstool.exe, as in Lab 2.1)

    Open the IME logs themselves with OneTrace, CMTrace or the Intune Debug Toolkit - this script summarizes,
    it does not replace a log viewer.

    Status: DRAFT - not yet run in the course environment.

.PARAMETER Hours
    Time window for log errors and MDM events. Default 24.

.PARAMETER OutputFolder
    Where to write the result. Default C:\Temp.

.PARAMETER IncludeMdmDiagnostics
    Also run mdmdiagnosticstool.exe and add its zip (takes a minute or two).

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Invoke-IntuneTriage.ps1 -IncludeMdmDiagnostics

.NOTES
    Run in an elevated Windows PowerShell 5.1. The IME logs and the Win32Apps registry key need admin rights.
    The bundle contains device name, user names and IDs - treat it like any support log.
#>
[CmdletBinding()]
param(
    [int]$Hours = 24,
    [string]$OutputFolder = 'C:\Temp',
    [switch]$IncludeMdmDiagnostics
)

$ErrorActionPreference = 'Continue'
$imeLogs = 'C:\ProgramData\Microsoft\IntuneManagementExtension\Logs'
$since = (Get-Date).AddHours(-$Hours)
$stamp = Get-Date -Format 'yyyyMMdd_HHmm'
$work = Join-Path $OutputFolder ("IntuneTriage_{0}_{1}" -f $env:COMPUTERNAME, $stamp)
New-Item -Path $work -ItemType Directory -Force | Out-Null

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Warning 'Not elevated - IME logs, Win32 app state and parts of the event log will be missing.' }

function ConvertFrom-CMLog {
    # Parses the Configuration Manager (CMTrace) log format used by the IME logs into objects.
    param([string]$Path)
    $text = Get-Content -Path $Path -Raw -ErrorAction SilentlyContinue
    if (-not $text) { return }
    $pattern = '<!\[LOG\[(?<msg>.*?)\]LOG\]!><time="(?<time>[\d:.]+)[^"]*" date="(?<date>[\d-]+)" component="(?<comp>[^"]*)"[^>]*?type="(?<type>\d)"'
    foreach ($m in [regex]::Matches($text, $pattern, 'Singleline')) {
        $t = [datetime]::MinValue
        $stampText = '{0} {1}' -f $m.Groups['date'].Value, ($m.Groups['time'].Value -split '\.')[0]
        if (-not [datetime]::TryParseExact($stampText, 'M-d-yyyy H:mm:ss', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$t)) { $t = $null }
        [pscustomobject]@{
            Time      = $t
            Log       = [IO.Path]::GetFileName($Path)
            Component = $m.Groups['comp'].Value
            Type      = switch ($m.Groups['type'].Value) { '3' { 'Error' } '2' { 'Warning' } default { 'Info' } }
            Message   = $m.Groups['msg'].Value.Trim()
        }
    }
}

function ConvertTo-HtmlTable {
    param($Rows, [string[]]$Properties)
    if (-not $Rows) { return '<p class="muted">Nothing found.</p>' }
    ($Rows | Select-Object $Properties | ConvertTo-Html -Fragment) -join "`n"
}

# 1. dsregcmd
Write-Host 'Reading join state (dsregcmd /status) ...'
$dsreg = & dsregcmd.exe /status 2>&1
$dsreg | Out-File (Join-Path $work 'dsregcmd.txt') -Encoding UTF8
$ds = [ordered]@{}
foreach ($line in $dsreg) { if ($line -match '^\s*([A-Za-z]+)\s*:\s*(.*)$') { if (-not $ds.Contains($Matches[1])) { $ds[$Matches[1]] = $Matches[2].Trim() } } }
$joinRows = foreach ($k in 'AzureAdJoined', 'DomainJoined', 'EnterpriseJoined', 'DeviceId', 'TenantName', 'AzureAdPrt', 'AzureAdPrtUpdateTime', 'CloudTgt', 'OnPremTgt', 'NgcSet') {
    [pscustomobject]@{ Field = $k; Value = $ds[$k] }
}

# 2. Enrollments + EnterpriseMgmt tasks
Write-Host 'Reading MDM enrollments ...'
$enrollRows = foreach ($e in (Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue)) {
    $p = Get-ItemProperty -Path $e.PSPath -ErrorAction SilentlyContinue
    if ($p.ProviderID) {
        [pscustomobject]@{ Guid = $e.PSChildName; ProviderID = $p.ProviderID; UPN = $p.UPN; EnrollmentType = $p.EnrollmentType; EnrollmentState = $p.EnrollmentState }
    }
}
$taskFolders = Get-ScheduledTask -TaskPath '\Microsoft\Windows\EnterpriseMgmt\*' -ErrorAction SilentlyContinue |
    Group-Object TaskPath | ForEach-Object { [pscustomobject]@{ TaskFolder = $_.Name; Tasks = $_.Count } }

# 3. IME
Write-Host 'Reading Intune Management Extension ...'
$svc = Get-CimInstance -ClassName Win32_Service -Filter "Name='IntuneManagementExtension'" -ErrorAction SilentlyContinue
$imeVersion = ''
if ($svc -and $svc.PathName) {
    $exe = ($svc.PathName -replace '^"([^"]+)".*$', '$1')
    if (Test-Path $exe) { $imeVersion = (Get-Item $exe).VersionInfo.FileVersion }
}
$imeRows = @([pscustomobject]@{ Item = 'Service state'; Value = if ($svc) { '{0} ({1})' -f $svc.State, $svc.StartMode } else { 'not installed' } }
    [pscustomobject]@{ Item = 'Version'; Value = $imeVersion })

$logSummary = @(); $logErrors = @()
if (Test-Path $imeLogs) {
    Copy-Item -Path (Join-Path $imeLogs '*.log') -Destination (New-Item (Join-Path $work 'IMELogs') -ItemType Directory -Force) -ErrorAction SilentlyContinue
    foreach ($log in (Get-ChildItem $imeLogs -Filter '*.log' | Where-Object { $_.Name -notlike '_*' })) {
        $entries = @(ConvertFrom-CMLog -Path $log.FullName)
        if (-not $entries) { continue }
        $recent = @($entries | Where-Object { $_.Time -and $_.Time -ge $since })
        $logSummary += [pscustomobject]@{
            Log         = $log.Name
            NewestEntry = ($entries | Where-Object Time | Sort-Object Time | Select-Object -Last 1).Time
            Errors      = @($recent | Where-Object Type -eq 'Error').Count
            Warnings    = @($recent | Where-Object Type -eq 'Warning').Count
        }
        $logErrors += $recent | Where-Object Type -eq 'Error'
    }
    $logErrors | Export-Csv (Join-Path $work 'IMELogErrors.csv') -Delimiter ';' -Encoding UTF8 -NoTypeInformation
}

# 4. Win32 app state, 5. MDM events (companion scripts)
$apps = $null; $mdm = $null
$appScript = Join-Path $PSScriptRoot 'Get-Win32AppState.ps1'
$mdmScript = Join-Path $PSScriptRoot 'Get-MdmDiagnosticEvent.ps1'
if (Test-Path $appScript) {
    Write-Host 'Reading Win32 app state ...'
    $apps = & $appScript -PassThru
    $apps | Export-Csv (Join-Path $work 'Win32AppState.csv') -Delimiter ';' -Encoding UTF8 -NoTypeInformation
} else { Write-Warning 'Get-Win32AppState.ps1 not found next to this script - section skipped.' }
if (Test-Path $mdmScript) {
    Write-Host 'Reading MDM client events ...'
    $mdm = & $mdmScript -Hours $Hours -IncludeWarnings -PassThru
    $mdm | Export-Csv (Join-Path $work 'MdmEvents.csv') -Delimiter ';' -Encoding UTF8 -NoTypeInformation
} else { Write-Warning 'Get-MdmDiagnosticEvent.ps1 not found next to this script - section skipped.' }
$enroll = Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin'; Id = 75, 76 } -MaxEvents 1 -ErrorAction SilentlyContinue

# 6. Optional MDM diagnostics package
if ($IncludeMdmDiagnostics) {
    Write-Host 'Running mdmdiagnosticstool.exe ...'
    & mdmdiagnosticstool.exe -area 'DeviceEnrollment;DeviceProvisioning;Autopilot' -zip (Join-Path $work 'MDMDiagReport.zip') | Out-Null
}

# Findings - simple rules, each one points to the section with the evidence
$findings = @()
if ($ds['AzureAdJoined'] -ne 'YES') { $findings += 'Device is not Microsoft Entra joined (dsregcmd: AzureAdJoined).' }
if ($ds.Contains('AzureAdPrt') -and $ds['AzureAdPrt'] -ne 'YES') { $findings += 'No PRT for the signed-in user (dsregcmd: AzureAdPrt) - no SSO, check the sign-in first.' }
if (-not ($enrollRows | Where-Object ProviderID -eq 'MS DM Server')) { $findings += 'No enrollment with ProviderID "MS DM Server" found - device may not be enrolled in Intune.' }
if ($enroll -and $enroll.Id -eq 76) { $findings += ('Newest auto-enrollment event is 76 (failed) at {0:yyyy-MM-dd HH:mm}.' -f $enroll.TimeCreated) }
if (-not $svc) { $findings += 'Intune Management Extension is not installed - no Win32 app, platform script or remediation has been assigned yet.' }
elseif ($svc.State -ne 'Running') { $findings += "Intune Management Extension service is $($svc.State)." }
$failedApps = @($apps | Where-Object { $_.ComplianceState -like 'Error*' -or $_.EnforcementState -like 'Error*' })
if ($failedApps) { $findings += ('{0} Win32 app(s) in error: {1}' -f $failedApps.Count, (($failedApps | ForEach-Object { '{0} {1}' -f ($(if ($_.AppName) { $_.AppName } else { $_.AppId })), $_.ErrorCode }) -join ', ')) }
$mdmErrors = @($mdm | Where-Object { $_.LevelId -eq 2 -and -not $_.Note })   # LevelId: Level text is localized
if ($mdmErrors) {
    # Top = most frequent; events without a CSP URI (e.g. DSC/inventory 2451, BitLocker) show event ID and result
    $top = $mdmErrors | Sort-Object Count -Descending | Select-Object -First 1
    $topText = if ($top.CspUri) { '{0} ({1}x, {2})' -f $top.CspUri, $top.Count, $top.Result } else { 'event {0} ({1}x, {2})' -f $top.Id, $top.Count, $top.Result }
    $findings += ('{0} distinct MDM client error(s) in the last {1} h, top: {2}' -f $mdmErrors.Count, $Hours, $topText)
}
if (-not $findings) { $findings = @('No rule matched. Compare with a known-good device and read the logs around the time of the problem.') }

# HTML
$css = 'body{font-family:Segoe UI,Arial,sans-serif;margin:24px;color:#222}h1{font-size:22px}h2{font-size:17px;margin-top:28px;border-bottom:1px solid #ccc}table{border-collapse:collapse;font-size:13px}td,th{border:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top}th{background:#f2f2f2}.muted{color:#777}li{margin:4px 0}'
$html = @"
<!DOCTYPE html><html><head><meta charset="utf-8"><title>Intune triage $env:COMPUTERNAME</title><style>$css</style></head><body>
<h1>Intune triage - $env:COMPUTERNAME</h1>
<p class="muted">Created $(Get-Date -Format 'yyyy-MM-dd HH:mm') as $env:USERDOMAIN\$env:USERNAME, time window $Hours h. Read-only summary - the logs in this folder are the evidence.</p>
<h2>Findings</h2><ul>$(($findings | ForEach-Object { "<li>$([Net.WebUtility]::HtmlEncode($_))</li>" }) -join '')</ul>
<h2>Join and SSO (dsregcmd)</h2>$(ConvertTo-HtmlTable $joinRows Field, Value)
<h2>MDM enrollments</h2>$(ConvertTo-HtmlTable $enrollRows Guid, ProviderID, UPN, EnrollmentType, EnrollmentState)
<h3>EnterpriseMgmt task folders</h3>$(ConvertTo-HtmlTable $taskFolders TaskFolder, Tasks)
<h2>Intune Management Extension</h2>$(ConvertTo-HtmlTable $imeRows Item, Value)
<h3>IME logs (last $Hours h)</h3>$(ConvertTo-HtmlTable $logSummary Log, NewestEntry, Errors, Warnings)
<h3>Newest IME errors</h3>$(ConvertTo-HtmlTable ($logErrors | Sort-Object Time -Descending | Select-Object -First 25) Time, Log, Component, Message)
<h2>Win32 apps</h2>$(ConvertTo-HtmlTable $apps TargetType, AppName, AppId, ComplianceState, EnforcementState, ErrorCode, ErrorText, GrsEntry)
<h2>MDM client events (last $Hours h)</h2>$(ConvertTo-HtmlTable $mdm Count, Id, Level, CspUri, Result, Last, Note)
</body></html>
"@
$htmlPath = Join-Path $work 'IntuneTriage.html'
$html | Out-File -FilePath $htmlPath -Encoding UTF8

$zip = "$work.zip"
Compress-Archive -Path (Join-Path $work '*') -DestinationPath $zip -Force
Write-Host ''
Write-Host "Summary: $htmlPath"
Write-Host "Bundle:  $zip"
$findings | ForEach-Object { Write-Host "- $_" }
