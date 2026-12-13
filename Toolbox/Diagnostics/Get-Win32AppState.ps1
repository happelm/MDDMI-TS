<#
.SYNOPSIS
    Reads the Win32 app state that the Intune Management Extension (IME) keeps in the registry and decodes it.

.DESCRIPTION
    Read-only. Lists every Win32 app the IME has processed on this device, for the device (all-zeros GUID)
    and for each user (Entra object ID), with the decoded compliance and enforcement state messages,
    the error code as hex plus its Windows message, and whether a re-evaluation (GRS) entry exists.

    The state values and their meaning are not documented on Microsoft Learn. The decoding follows the
    community article "Win32 app state messages demystified" (MSEndpointMgr, 2023-08-28):
    https://msendpointmgr.com/2023/08/28/win32-app-state-messages-demystified/
    App error codes: Microsoft Learn - Intune app installation error reference
    https://learn.microsoft.com/troubleshoot/mem/intune/app-management/app-install-error-codes

    To force a re-evaluation use the on-demand remediation from Lab 6.2 - this script never changes anything.

    TargetType (User/Device) comes from the state message and is the assignment target. StoredUnder only says
    under which registry key the IME keeps the state: on CL3 with a signed-in user, device-assigned apps were
    kept under the user's key as well (observation 2026-12-13).

    Status: DRAFT - first run on CL3 2026-12-13 (decoding OK; Scope column replaced by StoredUnder/TargetType).

.PARAMETER AppId
    Only show this Intune app ID (the GUID at the end of the app's URL in the Intune admin center).

.PARAMETER ErrorsOnly
    Only show apps whose compliance state is Error or whose enforcement state is an error.

.PARAMETER ExportCsv
    Also write Win32AppState_<computer>_<timestamp>.csv to the current folder (delimiter ';', UTF-8).

.PARAMETER PassThru
    Return the objects instead of a formatted table (used by Invoke-IntuneTriage.ps1).

.PARAMETER GridView
    Show the result in Out-GridView instead of the console.

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Get-Win32AppState.ps1 -GridView

.NOTES
    Run elevated (the Win32Apps key is readable for administrators). Windows PowerShell 5.1.
#>
[CmdletBinding()]
param(
    [string]$AppId,
    [switch]$ErrorsOnly,
    [switch]$ExportCsv,
    [switch]$GridView,
    [switch]$PassThru
)

$root = 'HKLM:\SOFTWARE\Microsoft\IntuneManagementExtension\Win32Apps'
$deviceGuid = '00000000-0000-0000-0000-000000000000'
$guidPattern = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
$appKeyPattern = '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})_(\d+)$'
$imeLogs = 'C:\ProgramData\Microsoft\IntuneManagementExtension\Logs'

# Decoding tables - source: MSEndpointMgr (community), see help
$applicability = @{ 0 = 'Applicable'; 1 = 'RequirementsNotMet'; 3 = 'HostPlatformNotApplicable' }
$complianceState = @{ 1 = 'Installed'; 2 = 'NotInstalled'; 4 = 'Error'; 5 = 'Unknown'; 100 = 'Cleanup' }
$desiredState = @{ 0 = 'None'; 1 = 'NotPresent'; 2 = 'Present'; 3 = 'Unknown'; 4 = 'Available' }
$installContext = @{ 1 = 'User'; 2 = 'System' }
$targetType = @{ 0 = 'None'; 1 = 'User'; 2 = 'Device'; 3 = 'DeviceAndUser' }

# Error codes from the Learn app installation error reference (Windows-relevant subset)
$learnCodes = @{
    '0x87D1041C' = 'Installation succeeded but the app is not detected (detection rule does not match, or the app was removed afterwards)'
    '0x8000FFFF' = 'Unexpected error during installation - check the installation logs'
}

function Get-Label {
    param($Table, $Value)
    if ($null -eq $Value -or "$Value" -eq '') { return '' }
    $v = [int]$Value
    if ($Table.ContainsKey($v)) { return '{0} ({1})' -f $Table[$v], $v }
    return "$v"
}

function Get-EnforcementLabel {
    param($Value)
    if ($null -eq $Value -or "$Value" -eq '') { return '' }
    $v = [int]$Value
    # Ranges per MSEndpointMgr; single values are not decoded
    if ($v -ge 1000 -and $v -lt 2000) { return "Success ($v)" }
    if ($v -ge 2000 -and $v -lt 3000) { return "InProgress ($v)" }
    if ($v -eq 3000) { return "RequirementsNotMet ($v)" }
    if ($v -eq 4000) { return "Unknown ($v)" }
    if ($v -ge 5000 -and $v -lt 6000) { return "Error ($v)" }
    if ($v -ge 6000 -and $v -lt 7000) { return "NotAttempted ($v)" }
    return "$v"
}

function ConvertTo-HexCode {
    param($Value)
    if ($null -eq $Value -or "$Value" -eq '' -or "$Value" -eq '0') { return '' }
    $n = [int64]$Value
    if ($n -lt 0) { $n = $n + 4294967296 }
    return ('0x{0:X8}' -f $n)
}

function Get-ErrorText {
    param([string]$Hex)
    if (-not $Hex) { return '' }
    if ($learnCodes.ContainsKey($Hex)) { return $learnCodes[$Hex] }
    $n = [Convert]::ToInt64($Hex.Substring(2), 16)
    if ($n -gt [int32]::MaxValue) { $n = $n - 4294967296 }
    $msg = ([ComponentModel.Win32Exception][int]$n).Message
    if ($msg -match '^Unknown error') { return '' }
    return $msg
}

function Read-StateMessage {
    param([string]$AppKey, [string]$Name)
    # Value <Name> under the subkey <Name>, JSON (MSEndpointMgr)
    $sub = Join-Path $AppKey $Name
    if (-not (Test-Path $sub)) { return $null }
    $raw = (Get-ItemProperty -Path $sub -ErrorAction SilentlyContinue).$Name
    if (-not $raw) { return $null }
    try { return $raw | ConvertFrom-Json } catch { return $null }
}

# App names: best effort from the IME logs (policy JSON contains "Id":"<guid>","Name":"<name>")
$appNames = @{}
foreach ($log in (Get-ChildItem -Path $imeLogs -Filter '*.log' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'AppWorkload|IntuneManagementExtension' })) {
    $text = Get-Content -Path $log.FullName -Raw -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    foreach ($m in [regex]::Matches($text, '"Id"\s*:\s*"([0-9a-fA-F-]{36})"\s*,\s*"Name"\s*:\s*"([^"]+)"')) {
        $appNames[$m.Groups[1].Value.ToLower()] = $m.Groups[2].Value
    }
}

if (-not (Test-Path $root)) {
    Write-Warning "$root not found - no Win32 app has been processed on this device, or the script is not elevated."
    return
}

$result = foreach ($target in (Get-ChildItem -Path $root -ErrorAction Stop | Where-Object { $_.PSChildName -match $guidPattern })) {
    $targetId = $target.PSChildName
    # Key owner, not the assignment: on CL3 (2026-12-13) device-assigned apps sat under the signed-in
    # user's key too. The assignment target is TargetType in the state message.
    $storedUnder = if ($targetId -eq $deviceGuid) { 'Device key' } else { 'User key' }
    $grsKey = Join-Path $target.PSPath 'GRS'
    $grsText = ''
    if (Test-Path $grsKey) {
        # Collect names and values below GRS to look for the app ID (structure undocumented)
        $grsText = (Get-ChildItem -Path $grsKey -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
            $_.PSChildName
            $_.GetValueNames() | ForEach-Object { $_ }
        }) -join ' '
        $grsText += ' ' + ((Get-Item $grsKey).GetValueNames() -join ' ')
    }

    foreach ($app in (Get-ChildItem -Path $target.PSPath -ErrorAction SilentlyContinue)) {
        if ($app.PSChildName -notmatch $appKeyPattern) { continue }
        $id = $Matches[1].ToLower(); $rev = $Matches[2]
        if ($AppId -and $id -ne $AppId.ToLower()) { continue }

        $c = Read-StateMessage -AppKey $app.PSPath -Name 'ComplianceStateMessage'
        $e = Read-StateMessage -AppKey $app.PSPath -Name 'EnforcementStateMessage'
        $errRaw = $null
        if ($e) { $errRaw = $e.ErrorCode }
        if ((-not $errRaw) -and $c) { $errRaw = $c.ErrorCode }
        $hex = ConvertTo-HexCode $errRaw

        $row = [pscustomobject]@{
            StoredUnder      = $storedUnder
            TargetId         = $targetId
            AppId            = $id
            AppName          = $appNames[$id]
            KeySuffix        = $rev
            Applicability    = if ($c) { Get-Label $applicability $c.Applicability } else { '' }
            ComplianceState  = if ($c) { Get-Label $complianceState $c.ComplianceState } else { '' }
            DesiredState     = if ($c) { Get-Label $desiredState $c.DesiredState } else { '' }
            EnforcementState = if ($e) { Get-EnforcementLabel $e.EnforcementState } else { '' }
            InstallContext   = if ($c) { Get-Label $installContext $c.InstallContext } else { '' }
            TargetType       = if ($c) { Get-Label $targetType $c.TargetType } else { '' }
            ErrorCode        = $hex
            ErrorText        = Get-ErrorText $hex
            GrsEntry         = [bool]($grsText -match [regex]::Escape($id))
            RegistryKey      = $app.Name
        }
        if ($ErrorsOnly -and -not ($row.ComplianceState -like 'Error*' -or $row.EnforcementState -like 'Error*' -or $row.ErrorCode)) { continue }
        $row
    }
}

if (-not $result) { Write-Host 'No matching Win32 app state found.'; return }

if ($ExportCsv) {
    $csv = Join-Path (Get-Location) ('Win32AppState_{0}_{1:yyyyMMdd_HHmm}.csv' -f $env:COMPUTERNAME, (Get-Date))
    $result | Export-Csv -Path $csv -Delimiter ';' -Encoding UTF8 -NoTypeInformation
    Write-Host "CSV: $csv"
}
if ($PassThru) { return $result }
if ($GridView) { $result | Out-GridView -Title 'Win32 app state (IME registry)' -Wait }
else { $result | Format-Table TargetType, AppName, AppId, ComplianceState, EnforcementState, ErrorCode, GrsEntry -AutoSize }
