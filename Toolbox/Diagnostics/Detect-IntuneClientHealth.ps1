<#
    Detect-IntuneClientHealth.ps1 - detection script for a remediation package WITHOUT remediation script
    (Lab 11.2). It changes nothing. It writes one short line that the Intune admin center shows in the
    device status column "Pre-remediation detection output" and that Graph returns in deviceRunStates.

    Exit 1 = at least one finding -> the device is listed "With issues". Exit 0 = no finding.
    Learn: a package may contain a detection script only; only exit 1 counts as "issue detected";
    output is limited to 2,048 characters.
    https://learn.microsoft.com/intune/device-management/tools/deploy-remediations

    Package settings: run as System (logged-on credentials: No), 64-bit PowerShell: Yes, signature check: No.

    Win32 app state decoding: community source (MSEndpointMgr, "Win32 app state messages demystified", 2023).
    Status: Tested on CL3 in the training tenant, 2026-12-13.
#>

$hours = 24
$since = (Get-Date).AddHours(-$hours)
$findings = New-Object System.Collections.Generic.List[string]
$facts = New-Object System.Collections.Generic.List[string]

# Intune MDM enrollment present?
$mdm = Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue |
    Where-Object { (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).ProviderID -eq 'MS DM Server' }
if (-not $mdm) { $findings.Add('NoIntuneEnrollment') }

# IME service and version
$svc = Get-CimInstance -ClassName Win32_Service -Filter "Name='IntuneManagementExtension'" -ErrorAction SilentlyContinue
if ($svc) {
    $exe = ($svc.PathName -replace '^"([^"]+)".*$', '$1')
    $ver = if (Test-Path $exe) { (Get-Item $exe).VersionInfo.FileVersion } else { '?' }
    $facts.Add("IME=$ver")
    if ($svc.State -ne 'Running') { $findings.Add("IME=$($svc.State)") }
}
else { $findings.Add('IME=missing') }

# Win32 apps in error (registry state of the IME)
$failed = @()
foreach ($target in (Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\IntuneManagementExtension\Win32Apps' -ErrorAction SilentlyContinue)) {
    foreach ($app in (Get-ChildItem $target.PSPath -ErrorAction SilentlyContinue)) {
        if ($app.PSChildName -notmatch '^([0-9a-fA-F-]{36})_\d+$') { continue }
        $id = $Matches[1]
        $sub = Join-Path $app.PSPath 'EnforcementStateMessage'
        $raw = (Get-ItemProperty $sub -ErrorAction SilentlyContinue).EnforcementStateMessage
        if (-not $raw) { continue }
        try { $e = $raw | ConvertFrom-Json } catch { continue }
        $state = [int]$e.EnforcementState
        if ($state -ge 5000 -and $state -lt 6000) {
            $code = [int64]$e.ErrorCode; if ($code -lt 0) { $code += 4294967296 }
            $failed += ('{0}:0x{1:X8}' -f $id.Substring(0, 8), $code)
        }
    }
}
if ($failed) { $findings.Add(('Win32Err={0}[{1}]' -f $failed.Count, ($failed -join ','))) }

# MDM client errors
$mdmErr = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin'; Level = 2; StartTime = $since } -ErrorAction SilentlyContinue |
    Where-Object { $_.Message -notmatch '/CertPinning|/FakePolicy/' })   # known noise, see Get-MdmDiagnosticEvent.ps1
if ($mdmErr.Count -gt 0) { $findings.Add("MdmErr${hours}h=$($mdmErr.Count)") }

# Errors in the IME logs today (CMTrace format, type="3"; the log has dates per line)
$imeErr = 0
foreach ($log in (Get-ChildItem 'C:\ProgramData\Microsoft\IntuneManagementExtension\Logs' -Filter '*.log' -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -ge (Get-Date).Date -and $_.Name -notlike '_*' })) {
    $text = Get-Content $log.FullName -Raw -ErrorAction SilentlyContinue
    foreach ($m in [regex]::Matches($text, 'date="(\d+)-(\d+)-(\d+)"[^>]*?type="3"')) {
        $d = Get-Date -Year $m.Groups[3].Value -Month $m.Groups[1].Value -Day $m.Groups[2].Value
        if ($d.Date -eq (Get-Date).Date) { $imeErr++ }
    }
}
$facts.Add("ImeLogErrToday=$imeErr")

# Free disk space on the system drive
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'" -ErrorAction SilentlyContinue
if ($disk -and $disk.Size) {
    $pct = [math]::Round(100 * $disk.FreeSpace / $disk.Size)
    $facts.Add("FreeC=$pct%")
    if ($pct -lt 10) { $findings.Add("LowDisk=$pct%") }
}

$status = if ($findings.Count) { 'ISSUES ' + ($findings -join '; ') } else { 'OK' }
$line = '{0} | {1}' -f $status, ($facts -join '; ')
if ($line.Length -gt 2000) { $line = $line.Substring(0, 2000) + '...' }
Write-Output $line
if ($findings.Count) { exit 1 } else { exit 0 }
