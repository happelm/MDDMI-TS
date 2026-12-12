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

    Status: DRAFT - not yet run in the course environment.
    VERIFY: helper values next to a setting (names ending in _ProviderSet, _WinningProvider, _LastWrite) are
    skipped, and _WinningProvider is shown when present - confirm on CL3.

.PARAMETER Area
    Only this area, for example Start or Experience.

.PARAMETER DifferencesOnly
    Only rows where the provider value and the current value differ.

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
    [switch]$GridView,
    [switch]$PassThru
)

$pm = 'HKLM:\SOFTWARE\Microsoft\PolicyManager'
$helperPattern = '_(ProviderSet|WinningProvider|LastWrite)$'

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

$rows = foreach ($prov in (Get-ChildItem "$pm\providers" -ErrorAction SilentlyContinue)) {
    $guid = $prov.PSChildName
    $devRoot = Join-Path $prov.PSPath 'default\Device'
    if (-not (Test-Path $devRoot)) { continue }
    foreach ($areaKey in (Get-ChildItem $devRoot -ErrorAction SilentlyContinue)) {
        $a = $areaKey.PSChildName
        if ($Area -and $a -ne $Area) { continue }
        $sent = Get-Values $areaKey.PSPath
        $current = Get-Values "$pm\current\device\$a"
        foreach ($name in ($sent.Keys | Where-Object { $_ -notmatch $helperPattern } | Sort-Object)) {
            $s = $sent[$name]; $c = $current[$name]
            $same = ("$s" -eq "$c")
            if ($DifferencesOnly -and $same) { continue }
            [pscustomobject]@{
                Area            = $a
                Setting         = $name
                ProviderValue   = "$s"
                CurrentValue    = "$c"
                Match           = $same
                WinningProvider = "$($current["$($name)_WinningProvider"])"
                ProviderGuid    = $guid
                Enrollment      = $enrollments[$guid.ToUpper()]
            }
        }
    }
}

if (-not $rows) { Write-Host 'No matching Policy CSP values found.'; return }
if ($PassThru) { return $rows }
if ($GridView) { $rows | Out-GridView -Title 'PolicyManager: provider vs current' }
else { $rows | Format-Table Area, Setting, ProviderValue, CurrentValue, Match, Enrollment -AutoSize }
