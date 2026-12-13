<#
.SYNOPSIS
    Errors and warnings of the Windows MDM client, grouped by the CSP URI that failed.

.DESCRIPTION
    Read-only. Reads the event log Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin
    (the MDM client log that Learn names as the first place to look), extracts the CSP URI and the result
    from each message and groups the events, so that one broken setting does not drown in hundreds of lines.
    It also reports the newest automatic enrollment event: 75 = succeeded, 76 = failed.

    Sources (Microsoft Learn):
    - Collect MDM logs: https://learn.microsoft.com/windows/client-management/mdm-collect-logs
    - Diagnose MDM enrollment (event IDs 75 and 76): https://learn.microsoft.com/windows/client-management/mdm-diagnose-enrollment
    - Message format "CSP URI: (...), Result: (...)" (localized, e.g. German "CSP-URI: (...), Ergebnis: (...)"): example in
      https://learn.microsoft.com/troubleshoot/mem/intune/device-management/remotewipe-fails-sending-dowipe-command

    Status: DRAFT - first run on a German CL3 2026-12-13; localized message parsing fixed after that run.

.PARAMETER Hours
    How far back to read. Default 24.

.PARAMETER IncludeWarnings
    Also read warnings (level 3). Default: errors only (level 2).

.PARAMETER Raw
    Return one object per event instead of the grouped view.

.PARAMETER PassThru
    Return the objects instead of a formatted table (used by Invoke-IntuneTriage.ps1).

.PARAMETER GridView
    Show the result in Out-GridView.

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Get-MdmDiagnosticEvent.ps1 -Hours 48 -IncludeWarnings -GridView
#>
[CmdletBinding()]
param(
    [int]$Hours = 24,
    [switch]$IncludeWarnings,
    [switch]$Raw,
    [switch]$GridView,
    [switch]$PassThru
)

$logName = 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin'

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
$levels = if ($IncludeWarnings) { @(2, 3) } else { @(2) }

# Newest enrollment result (event 75 / 76), no time limit
$enroll = Get-WinEvent -FilterHashtable @{ LogName = $logName; Id = 75, 76 } -MaxEvents 1 -ErrorAction SilentlyContinue
if ($enroll) {
    $state = if ($enroll.Id -eq 75) { 'succeeded' } else { 'FAILED' }
    Write-Host ('Newest auto-enrollment event: {0} ({1}) at {2:yyyy-MM-dd HH:mm}' -f $enroll.Id, $state, $enroll.TimeCreated)
}
else {
    Write-Host 'No auto-enrollment event (75/76) in the log - the log may have rolled over, or enrollment did not use the auto-enrollment task.'
}

$events = Get-WinEvent -FilterHashtable @{ LogName = $logName; Level = $levels; StartTime = (Get-Date).AddHours(-$Hours) } -ErrorAction SilentlyContinue
if (-not $events) { Write-Host "No errors$(if ($IncludeWarnings) { ' or warnings' }) in the last $Hours hours."; return }

$rows = foreach ($ev in $events) {
    $msg = $ev.Message
    $uri = ''; $res = ''
    # Message text is localized (German: 'CSP-URI: (...)', 'Ergebnis: (...)'), so match the URI by its
    # shape and the result by the last '(...)' after a label, then fall back to the first hex code.
    if ($msg -match 'CSP[- ]?URI\s*:\s*\(([^)]*)\)') { $uri = $Matches[1] }
    elseif ($msg -match '(\./(?:Device|User|Vendor)/[^\s,()"'']+)') { $uri = $Matches[1].TrimEnd('.', ';') }
    if ($msg -match '(?:Result|Ergebnis)\s*:\s*\((.*?)\)\.?\s*$') { $res = $Matches[1] }
    elseif ($msg -match '(?:Result|Ergebnis)\s*:\s*\(([^)]*)\)') { $res = $Matches[1] }
    elseif ($msg -match '(0x[0-9A-Fa-f]{1,8})\b') { $res = $Matches[1] }
    [pscustomobject]@{
        Time    = $ev.TimeCreated
        Id      = $ev.Id
        Level   = $ev.LevelDisplayName
        LevelId = $ev.Level   # 2 = error, 3 = warning (LevelDisplayName is localized)
        CspUri  = $uri
        Result  = $res
        Note    = Get-NoiseNote $uri
        Message = ($msg -replace '\s+', ' ')
    }
}

if ($Raw) { $out = $rows }
else {
    $out = $rows | Group-Object Id, CspUri, Result | ForEach-Object {
        $first = $_.Group | Sort-Object Time | Select-Object -First 1
        $last = $_.Group | Sort-Object Time | Select-Object -Last 1
        [pscustomobject]@{
            Count   = $_.Count
            Id      = $first.Id
            Level   = $first.Level
            LevelId = $first.LevelId
            CspUri  = $first.CspUri
            Result  = $first.Result
            Note    = $first.Note
            First   = $first.Time
            Last    = $last.Time
            Example = $last.Message
        }
    } | Sort-Object @{ e = { [bool]$_.Note } }, @{ e = { $_.Count }; Descending = $true }
}

if ($PassThru) { return $out }
if ($GridView) { $out | Out-GridView -Title "MDM client events - last $Hours hours" -Wait }
elseif ($Raw) { $out | Format-Table Time, Id, Level, CspUri, Result, Note -AutoSize }
else { $out | Format-Table Count, Id, Level, CspUri, Result, Last, Note -AutoSize }
