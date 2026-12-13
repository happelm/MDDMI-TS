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

    HTML report: status tiles, findings by severity, inline SVG charts (no internet needed).

    Status: DRAFT - not yet run in the course environment.

.PARAMETER Hours
    Time window for log errors and MDM events. Default 24.

.PARAMETER OutputFolder
    Where to write the result. Default C:\Temp.

.PARAMETER IncludeMdmDiagnostics
    Also run mdmdiagnosticstool.exe and add its zip (takes a minute or two).

.PARAMETER NoOpen
    Do not open the HTML summary in Microsoft Edge at the end (for example when the script runs unattended).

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
    [switch]$IncludeMdmDiagnostics,
    [switch]$NoOpen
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

# Findings - simple rules, each one points to the section with the evidence. Level: Critical / Warning / Info
$findingList = New-Object System.Collections.Generic.List[object]
function Add-TriageFinding { param([string]$Level, [string]$Text, [string]$Section) $findingList.Add([pscustomobject]@{ Level = $Level; Text = $Text; Section = $Section }) }
if ($ds['AzureAdJoined'] -ne 'YES') { Add-TriageFinding Critical 'Device is not Microsoft Entra joined (dsregcmd: AzureAdJoined).' join }
if ($ds.Contains('AzureAdPrt') -and $ds['AzureAdPrt'] -ne 'YES') { Add-TriageFinding Warning 'No PRT for the signed-in user (dsregcmd: AzureAdPrt) - no SSO, check the sign-in first.' join }
if (-not ($enrollRows | Where-Object ProviderID -eq 'MS DM Server')) { Add-TriageFinding Critical 'No enrollment with ProviderID "MS DM Server" found - device may not be enrolled in Intune.' mdm }
if ($enroll -and $enroll.Id -eq 76) { Add-TriageFinding Critical ('Newest auto-enrollment event is 76 (failed) at {0:yyyy-MM-dd HH:mm}.' -f $enroll.TimeCreated) mdm }
if (-not $svc) { Add-TriageFinding Info 'Intune Management Extension is not installed - no Win32 app, platform script or remediation has been assigned yet.' ime }
elseif ($svc.State -ne 'Running') { Add-TriageFinding Critical "Intune Management Extension service is $($svc.State)." ime }
$failedApps = @($apps | Where-Object { $_.ComplianceState -like 'Error*' -or $_.EnforcementState -like 'Error*' })
if ($failedApps) { Add-TriageFinding Critical ('{0} Win32 app(s) in error: {1}' -f $failedApps.Count, (($failedApps | ForEach-Object { '{0} {1}' -f ($(if ($_.AppName) { $_.AppName } else { $_.AppId })), $_.ErrorCode }) -join ', ')) apps }
$mdmErrors = @($mdm | Where-Object { $_.LevelId -eq 2 -and -not $_.Note })   # LevelId: Level text is localized
if ($mdmErrors) {
    # Top = most frequent; events without a CSP URI (e.g. DSC/inventory 2451, BitLocker) show event ID and result
    $top = $mdmErrors | Sort-Object Count -Descending | Select-Object -First 1
    $topWhat = if ($top.CspUri) { $top.CspUri } else { "event $($top.Id)" }
    $topText = if ($top.Result) { '{0} ({1}x, {2})' -f $topWhat, $top.Count, $top.Result } else { '{0} ({1}x)' -f $topWhat, $top.Count }
    Add-TriageFinding Warning ('{0} distinct MDM client error(s) in the last {1} h, top: {2}' -f $mdmErrors.Count, $Hours, $topText) events
}
if ($findingList.Count -eq 0) { Add-TriageFinding Info 'No rule matched. Compare with a known-good device and read the logs around the time of the problem.' '' }
$findings = @($findingList | ForEach-Object { '[{0}] {1}' -f $_.Level, $_.Text })

# ---------- HTML report (self-contained: inline CSS and SVG, no internet needed) ----------
function Enc { param($Value) [Net.WebUtility]::HtmlEncode("$Value") }

function Get-CellClass {
    # Colors a table cell by its value (status words, YES/NO, hex error codes)
    param([string]$Name, [string]$Value)
    if ($Value -match '^(YES|Running|Installed|Success|Applied)\b') { return 'ok' }
    if ($Name -in 'AzureAdJoined', 'AzureAdPrt' -and $Value -eq 'NO') { return 'bad' }
    if ($Value -match '^(Error|Failed|NotInstalled|Stopped)\b') { return 'bad' }
    if ($Name -eq 'ErrorCode' -and $Value) { return 'bad' }
    if ($Name -eq 'Note' -and $Value) { return 'muted' }
    if ($Name -eq 'Level' -and $Value) { return 'warn' }
    return ''
}

function ConvertTo-HtmlTable {
    param($Rows, [string[]]$Properties)
    $Rows = @($Rows | Where-Object { $_ })
    if (-not $Rows) { return '<p class="muted">Nothing found.</p>' }
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append('<div class="tw"><table><thead><tr>')
    foreach ($p in $Properties) { [void]$sb.Append("<th>$(Enc $p)</th>") }
    [void]$sb.Append('</tr></thead><tbody>')
    foreach ($r in $Rows) {
        [void]$sb.Append('<tr>')
        foreach ($p in $Properties) {
            $v = $r.$p
            if ($v -is [datetime]) { $v = $v.ToString('yyyy-MM-dd HH:mm:ss') }
            $c = Get-CellClass -Name $p -Value "$v"
            [void]$sb.Append($(if ($c) { "<td class=""$c"">" } else { '<td>' }) + (Enc $v) + '</td>')
        }
        [void]$sb.Append('</tr>')
    }
    [void]$sb.Append('</tbody></table></div>')
    $sb.ToString()
}

function New-HBarChart {
    # Horizontal bars, one series, value label at the bar end, native SVG tooltip (<title>)
    param([object[]]$Items, [string]$Color = '#0078D4', [int]$Width = 520)
    $Items = @($Items | Where-Object { $_ })
    if (-not $Items) { return '<p class="muted">No data.</p>' }
    $max = [double](($Items | Measure-Object Value -Maximum).Maximum); if ($max -le 0) { $max = 1 }
    $labelW = 210; $barMax = $Width - $labelW - 50; $rowH = 26
    $h = $Items.Count * $rowH + 4
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append("<svg class=""chart"" viewBox=""0 0 $Width $h"" width=""$Width"" height=""$h"" role=""img"">")
    $i = 0
    foreach ($it in $Items) {
        $y = $i * $rowH + 4
        $w = [math]::Max(2, [math]::Round(([double]$it.Value / $max) * $barMax))
        $fill = if ($it.Color) { $it.Color } else { $Color }
        $label = "$($it.Label)"; if ($label.Length -gt 32) { $label = $label.Substring(0, 31) + '...' }
        [void]$sb.Append("<g><title>$(Enc $it.Label): $($it.Value)$(if ($it.Tip) { ' - ' + (Enc $it.Tip) })</title>")
        [void]$sb.Append("<text x=""$($labelW - 8)"" y=""$($y + 13)"" text-anchor=""end"" class=""cl"">$(Enc $label)</text>")
        [void]$sb.Append("<rect x=""$labelW"" y=""$y"" width=""$w"" height=""16"" rx=""4"" fill=""$fill""/>")
        [void]$sb.Append("<text x=""$($labelW + $w + 6)"" y=""$($y + 13)"" class=""cv"">$($it.Value)</text></g>")
        $i++
    }
    [void]$sb.Append('</svg>')
    $sb.ToString()
}

function New-StackBar {
    # One segmented bar (parts of a whole) with a legend that names every segment and its count
    param([object[]]$Parts, [int]$Width = 520)
    $Parts = @($Parts | Where-Object { $_.Value -gt 0 })
    $total = [double](($Parts | Measure-Object Value -Sum).Sum)
    if ($total -le 0) { return '<p class="muted">No data.</p>' }
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append("<svg class=""chart"" viewBox=""0 0 $Width 22"" width=""$Width"" height=""22"" role=""img"">")
    $x = 0.0
    foreach ($p in $Parts) {
        $w = ($p.Value / $total) * $Width
        [void]$sb.Append("<g><title>$(Enc $p.Label): $($p.Value)</title><rect x=""$([math]::Round($x,1))"" y=""0"" width=""$([math]::Max(1,[math]::Round($w - 2,1)))"" height=""22"" rx=""4"" fill=""$($p.Color)""/></g>")
        $x += $w
    }
    [void]$sb.Append('</svg><div class="legend">')
    foreach ($p in $Parts) { [void]$sb.Append("<span><i style=""background:$($p.Color)""></i>$(Enc $p.Label) <b>$($p.Value)</b></span>") }
    [void]$sb.Append('</div>')
    $sb.ToString()
}

# Status palette (reserved for state) and accent
$cOk = '#107C10'; $cWarn = '#C27B00'; $cBad = '#C50F1F'; $cNeutral = '#8A8886'; $cAccent = '#0078D4'

# Tiles: one per area, status color + icon + text (never color alone)
function New-Tile {
    param([string]$Title, [string]$Value, [string]$State, [string]$Sub, [string]$Target)
    $icon = @{ ok = '&#10004;'; warn = '&#9888;'; bad = '&#10006;'; info = '&#8505;' }[$State]
    "<a class=""tile $State"" href=""#$Target""><div class=""tt"">$(Enc $Title)</div><div class=""tv""><span class=""ic"">$icon</span>$(Enc $Value)</div><div class=""ts"">$(Enc $Sub)</div></a>"
}
$joined = $ds['AzureAdJoined'] -eq 'YES'
$prt = $ds['AzureAdPrt']
$mdmEnroll = @($enrollRows | Where-Object ProviderID -eq 'MS DM Server')
$appsOk = @($apps | Where-Object { $_.ComplianceState -like 'Installed*' }).Count
$appsErr = $failedApps.Count
$appsOther = @($apps).Count - $appsOk - $appsErr
$noise = @($mdm | Where-Object { $_.Note })
$imeErrCount = [int](($logSummary | Measure-Object Errors -Sum).Sum)
$tiles = @(
    (New-Tile 'Entra join' $(if ($joined) { 'Joined' } else { 'Not joined' }) $(if ($joined) { 'ok' } else { 'bad' }) ("PRT: $(if ($prt) { $prt } else { 'n/a' })") 'join')
    (New-Tile 'Intune enrollment' $(if ($mdmEnroll) { 'Enrolled' } else { 'Not found' }) $(if ($mdmEnroll) { 'ok' } else { 'bad' }) ("$(@($enrollRows).Count) enrollment key(s)") 'mdm')
    (New-Tile 'IME service' $(if ($svc) { "$($svc.State)" } else { 'Not installed' }) $(if (-not $svc) { 'info' } elseif ($svc.State -eq 'Running') { 'ok' } else { 'bad' }) ("Version $imeVersion") 'ime')
    (New-Tile 'Win32 apps' ("{0} of {1} installed" -f $appsOk, @($apps).Count) $(if ($appsErr) { 'bad' } elseif (@($apps).Count) { 'ok' } else { 'info' }) ("$appsErr in error") 'apps')
    (New-Tile 'MDM client errors' ("$($mdmErrors.Count) distinct") $(if ($mdmErrors.Count) { 'warn' } else { 'ok' }) ("+ $($noise.Count) known noise") 'events')
    (New-Tile 'IME log errors' ("$imeErrCount") $(if ($imeErrCount) { 'warn' } else { 'ok' }) ("last $Hours h, all logs") 'ime')
)

# Charts
$appChart = New-StackBar @(
    [pscustomobject]@{ Label = 'Installed'; Value = $appsOk; Color = $cOk }
    [pscustomobject]@{ Label = 'Error'; Value = $appsErr; Color = $cBad }
    [pscustomobject]@{ Label = 'Other (not installed, pending, not applicable)'; Value = $appsOther; Color = $cNeutral })
$logChart = New-HBarChart -Items @($logSummary | Where-Object { $_.Errors -gt 0 } | Sort-Object Errors -Descending | Select-Object -First 10 |
    ForEach-Object { [pscustomobject]@{ Label = $_.Log; Value = $_.Errors; Tip = "$($_.Warnings) warning(s)" } }) -Color $cAccent
$mdmChart = New-HBarChart -Items @($mdm | Sort-Object @{ e = { [bool]$_.Note } }, @{ e = { $_.Count }; Descending = $true } | Select-Object -First 10 |
    ForEach-Object {
        $lbl = if ($_.CspUri) { ($_.CspUri -split '/')[-1] + '  (' + $_.Id + ')' } else { "event $($_.Id)" }
        [pscustomobject]@{ Label = $lbl; Value = $_.Count; Tip = "$($_.CspUri) $($_.Result) $($_.Note)".Trim()
            Color = if ($_.Note) { $cNeutral } elseif ($_.LevelId -eq 2) { $cBad } else { $cWarn } }
    })

$findingHtml = ($findingList | ForEach-Object {
    $cls = @{ Critical = 'bad'; Warning = 'warn'; Info = 'info' }[$_.Level]
    $icon = @{ Critical = '&#10006;'; Warning = '&#9888;'; Info = '&#8505;' }[$_.Level]
    $link = if ($_.Section) { " <a href=""#$($_.Section)"">evidence &rarr;</a>" } else { '' }
    "<div class=""finding $cls""><span class=""ic"">$icon</span><b>$($_.Level)</b> $(Enc $_.Text)$link</div>"
}) -join ''

$css = @'
:root{--navy:#243A5E;--blue:#0078D4;--ok:#107C10;--warn:#C27B00;--bad:#C50F1F;--info:#0078D4;--bg:#F5F6F8;--card:#fff;--line:#E1E3E6;--ink:#1F2328;--muted:#6B7280}
*{box-sizing:border-box}body{font-family:"Segoe UI",Arial,sans-serif;margin:0;background:var(--bg);color:var(--ink);font-size:14px}
header{background:var(--navy);color:#fff;padding:20px 28px}header h1{margin:0;font-size:22px;font-weight:600}header p{margin:6px 0 0;opacity:.8;font-size:13px}
main{max-width:1200px;margin:0 auto;padding:20px 28px 40px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:18px}
.tile{display:block;background:var(--card);border-radius:8px;padding:12px 14px;border-left:5px solid var(--muted);text-decoration:none;color:inherit;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.tile:hover{box-shadow:0 2px 8px rgba(0,0,0,.12)}.tt{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.tv{font-size:19px;font-weight:600;margin:4px 0}.ts{font-size:12px;color:var(--muted)}.ic{margin-right:6px}
.tile.ok{border-color:var(--ok)}.tile.ok .ic{color:var(--ok)}.tile.warn{border-color:var(--warn)}.tile.warn .ic{color:var(--warn)}
.tile.bad{border-color:var(--bad)}.tile.bad .ic{color:var(--bad)}.tile.info{border-color:var(--info)}.tile.info .ic{color:var(--info)}
.card{background:var(--card);border-radius:8px;padding:16px 18px;margin-bottom:16px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
h2{font-size:17px;margin:0 0 12px;color:var(--navy)}h3{font-size:14px;margin:16px 0 8px;color:var(--navy)}
.finding{padding:8px 12px;border-radius:6px;margin:6px 0;border-left:4px solid}.finding .ic{margin-right:6px}
.finding.bad{background:#FDE7E9;border-color:var(--bad)}.finding.bad .ic{color:var(--bad)}
.finding.warn{background:#FFF4CE;border-color:var(--warn)}.finding.warn .ic{color:var(--warn)}
.finding.info{background:#EFF6FC;border-color:var(--info)}.finding.info .ic{color:var(--info)}
.finding a{color:var(--blue);margin-left:6px;font-size:12px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(460px,1fr));gap:16px}
.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}
th{background:#F0F2F5;color:var(--navy);text-align:left;padding:6px 8px;border-bottom:2px solid var(--blue);position:sticky;top:0}
td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top;word-break:break-word}tbody tr:nth-child(even){background:#FAFBFC}
td.ok{color:var(--ok);font-weight:600}td.bad{color:var(--bad);font-weight:600}td.warn{color:var(--warn)}td.muted{color:var(--muted);font-style:italic}
.muted{color:var(--muted)}.chart{max-width:100%;height:auto}.cl{font-size:12px;fill:#1F2328}.cv{font-size:12px;fill:#1F2328;font-weight:600}
.legend{display:flex;flex-wrap:wrap;gap:14px;margin-top:8px;font-size:12px}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
details>summary{cursor:pointer;color:var(--navy);font-weight:600;margin:8px 0}
footer{color:var(--muted);font-size:12px;text-align:center;margin-top:20px}
@media print{body{background:#fff}.card,.tile{box-shadow:none;border:1px solid var(--line)}}
'@

$html = @"
<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Intune triage $env:COMPUTERNAME</title><style>$css</style></head><body>
<header><h1>Intune triage &ndash; $(Enc $env:COMPUTERNAME)</h1><p>Created $(Get-Date -Format 'yyyy-MM-dd HH:mm') as $(Enc "$env:USERDOMAIN\$env:USERNAME") &middot; time window $Hours h &middot; read-only summary, the files in this folder are the evidence</p></header>
<main>
<div class="tiles">$($tiles -join '')</div>
<section class="card"><h2>Findings</h2>$findingHtml</section>
<div class="grid2">
<section class="card"><h2>Win32 apps</h2>$appChart</section>
<section class="card"><h2>IME log errors by log (last $Hours h)</h2>$logChart</section>
</div>
<section class="card" id="events"><h2>MDM client events (last $Hours h)</h2><p class="muted">Red = error, amber = warning, gray = known noise. Hover a bar for the CSP URI and result.</p>$mdmChart
<details><summary>All MDM client events</summary>$(ConvertTo-HtmlTable $mdm Count, Id, Level, CspUri, Result, Last, Note)</details></section>
<section class="card" id="join"><h2>Join and SSO (dsregcmd)</h2>$(ConvertTo-HtmlTable $joinRows Field, Value)</section>
<section class="card" id="mdm"><h2>MDM enrollments</h2>$(ConvertTo-HtmlTable $enrollRows Guid, ProviderID, UPN, EnrollmentType, EnrollmentState)
<h3>EnterpriseMgmt task folders</h3>$(ConvertTo-HtmlTable $taskFolders TaskFolder, Tasks)</section>
<section class="card" id="ime"><h2>Intune Management Extension</h2>$(ConvertTo-HtmlTable $imeRows Item, Value)
<h3>IME logs (last $Hours h)</h3>$(ConvertTo-HtmlTable $logSummary Log, NewestEntry, Errors, Warnings)
<details><summary>Newest 25 IME errors</summary>$(ConvertTo-HtmlTable ($logErrors | Sort-Object Time -Descending | Select-Object -First 25) Time, Log, Component, Message)</details></section>
<section class="card" id="apps"><h2>Win32 apps &ndash; details</h2>$(ConvertTo-HtmlTable $apps TargetType, AppName, AppId, ComplianceState, EnforcementState, ErrorCode, ErrorText, GrsEntry)</section>
<footer>Invoke-IntuneTriage.ps1 &middot; MDDMI-TS Toolbox</footer>
</main></body></html>
"@
$htmlPath = Join-Path $work 'IntuneTriage.html'
$html | Out-File -FilePath $htmlPath -Encoding UTF8

$zip = "$work.zip"
Compress-Archive -Path (Join-Path $work '*') -DestinationPath $zip -Force
Write-Host ''
Write-Host "Summary: $htmlPath"
Write-Host "Bundle:  $zip"
$findings | ForEach-Object { Write-Host "- $_" }

# Open the summary in Edge; fall back to the default app for .html
if (-not $NoOpen -and [Environment]::UserInteractive) {
    try { Start-Process -FilePath 'msedge.exe' -ArgumentList ('"{0}"' -f $htmlPath) -ErrorAction Stop }
    catch {
        try { Invoke-Item -Path $htmlPath -ErrorAction Stop }
        catch { Write-Warning "Could not open the summary: $($_.Exception.Message)" }
    }
}
