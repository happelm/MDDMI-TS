<#
.SYNOPSIS
    Compares what an MDM provider sent (PolicyManager\providers) with what is in effect (PolicyManager\current).

.DESCRIPTION
    Read-only. For every Policy CSP area, lists each value that an enrollment (provider GUID) wrote under
    HKLM\SOFTWARE\Microsoft\PolicyManager\providers\<GUID>\default\Device\<area> and the value under
    HKLM\SOFTWARE\Microsoft\PolicyManager\current\device\<area>. A difference points to a conflict, another
    provider, or a value that has not been applied yet. The provider GUID is matched to its enrollment under
    HKLM\SOFTWARE\Microsoft\Enrollments (ProviderID, UPN) - the same GUIDs you found in Lab 3.1.

    Only Policy CSP settings live under PolicyManager. Settings of other CSPs (for example Config Refresh in
    the DMClient CSP, BitLocker, Firewall) are not shown - see Lab 4.1.

    State per row:
      Applied    - current value = provider value, or current\device holds no value for the setting but names
                   this provider as <setting>_WinningProvider (seen on CL3 for ADMX-backed settings, Kerberos,
                   SecureBoot, AllowTelemetry and more: current then holds only _ProviderSet/_WinningProvider)
      Overridden - another provider is <setting>_WinningProvider
      Differs    - current value differs, or the setting has no trace in current\device yet

    Only providers that belong to an MDM server enrollment (Enrollments key with ProviderID) are listed;
    -AllProviders adds the others (on CL3: power 'knobs' written by non-MDM providers).

    Status: DRAFT - first run on CL3 2026-12-13; State logic added after that run.

.PARAMETER Area
    Only this area, for example Start or Experience.

.PARAMETER DifferencesOnly
    Only rows whose State is not Applied.

.PARAMETER AllProviders
    Also list PolicyManager providers that are not an MDM server enrollment.

.PARAMETER PassThru
    Return the objects instead of a formatted table (used by Invoke-IntuneTriage.ps1).

.PARAMETER GridView
    Show the result in Out-GridView.

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Get-MdmPolicyState.ps1 -Area Start
#>
[CmdletBinding()]
param(
    [string]$Area,
    [switch]$DifferencesOnly,
    [switch]$AllProviders,
    [switch]$GridView,
    [switch]$PassThru
)

$pm = 'HKLM:\SOFTWARE\Microsoft\PolicyManager'
$helperPattern = '_(ProviderSet|WinningProvider|LastWrite|ADMXInstanceData)$'

function Get-Values {
    param([string]$Path)
    $h = @{}
    if (-not (Test-Path $Path)) { return $h }
    $item = Get-Item -Path $Path
    foreach ($n in $item.GetValueNames()) { $h[$n] = $item.GetValue($n) }
    return $h
}

# Enrollment GUID -> ProviderID / UPN
$enrollments = @{}
foreach ($e in (Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue)) {
    $p = Get-ItemProperty -Path $e.PSPath -ErrorAction SilentlyContinue
    if ($p.ProviderID) { $enrollments[$e.PSChildName.ToUpper()] = '{0} {1}' -f $p.ProviderID, $p.UPN }
}

if (-not (Test-Path "$pm\providers")) { Write-Warning 'PolicyManager\providers not found - run elevated on an MDM-enrolled device.'; return }

$appliedSkipped = 0
$rows = foreach ($prov in (Get-ChildItem "$pm\providers" -ErrorAction SilentlyContinue)) {
    $guid = $prov.PSChildName
    if (-not $AllProviders -and -not $enrollments[$guid.ToUpper()]) { continue }
    $devRoot = Join-Path $prov.PSPath 'default\Device'
    if (-not (Test-Path $devRoot)) { continue }
    foreach ($areaKey in (Get-ChildItem $devRoot -ErrorAction SilentlyContinue)) {
        $a = $areaKey.PSChildName
        if ($Area -and $a -ne $Area) { continue }
        $sent = Get-Values $areaKey.PSPath
        $current = Get-Values "$pm\current\device\$a"
        foreach ($name in ($sent.Keys | Where-Object { $_ -notmatch $helperPattern } | Sort-Object)) {
            $s = "$($sent[$name])"; $c = "$($current[$name])"
            $winner = "$($current["$($name)_WinningProvider"])"
            if ($current.ContainsKey($name)) { $state = if ($s -eq $c) { 'Applied' } else { 'Differs' } }
            elseif ($winner -and $winner -eq $guid) { $state = 'Applied'; $c = '(not mirrored)' }
            elseif ($winner) { $state = 'Overridden'; $c = '(other provider)' }
            else { $state = 'Differs' }
            if ($DifferencesOnly -and $state -eq 'Applied') { $appliedSkipped++; continue }
            [pscustomobject]@{
                Area            = $a
                Setting         = $name
                ProviderValue   = $s
                CurrentValue    = $c
                State           = $state
                WinningProvider = $winner
                ProviderGuid    = $guid
                Enrollment      = $enrollments[$guid.ToUpper()]
            }
        }
    }
}

if (-not $rows) {
    if ($appliedSkipped) { Write-Host "No differences: all $appliedSkipped Policy CSP values are Applied." }
    else { Write-Host 'No matching Policy CSP values found.' }
    return
}
if ($PassThru) { return $rows }
if ($GridView) { $rows | Out-GridView -Title 'PolicyManager: provider vs current' -Wait }
else { $rows | Format-Table State, Area, Setting, ProviderValue, CurrentValue, Enrollment -AutoSize }
