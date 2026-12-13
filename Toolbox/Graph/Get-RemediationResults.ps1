<#
.SYNOPSIS
    Shows the last result of one or more remediations or sensors for every device, with the key=value
    parts of the detection output as columns.

.DESCRIPTION
    Read-only. Signs in with your own account through Microsoft Graph PowerShell (Connect-MgGraph,
    delegated DeviceManagementScripts.Read.All) - no app registration, no tenant or client ID to type.
    Your Intune role and scope tags decide which packages and devices you see.

    For each script package it reads deviceRunStates (beta) with the managed device, follows paging, and
    splits output lines like
        ISSUES LowDisk=7%; IME=Stopped | FreeC=7%; Uptime=3d
    into columns: findings (after ISSUES) and facts (after |). The Issues column lists the finding keys.
    Numbers (also with %, d or h at the end) become numbers, so Out-GridView can filter them with
    "is less than" / "is greater than". Output that is not in this format stays in the Output column.

    Same data as the Remediation results page (Toolbox/Builders/remediation-results.html).
    Source: Microsoft Learn - List deviceHealthScriptDeviceStates (Graph beta):
    https://learn.microsoft.com/graph/api/intune-devices-devicehealthscriptdevicestate-list?view=graph-rest-beta

    Status: DRAFT - not yet run in the course environment.

.PARAMETER Name
    Script package name, wildcards allowed, e.g. 'etc*-Sensor2' for the sensors of the whole class.
    Without -Name you pick the packages in a grid view.

.PARAMETER IssuesOnly
    Only devices whose detection ended with issues (detectionState fail) or whose script failed.

.PARAMETER ExportCsv
    Also write RemediationResults_<timestamp>.csv to the current folder (delimiter ';', UTF-8).

.PARAMETER PassThru
    Return the objects instead of showing Out-GridView.

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Get-RemediationResults.ps1 -Name 'etc*-Sensor2'

.NOTES
    Windows PowerShell 5.1. Installs Microsoft.Graph.Authentication for the current user if it is missing.
    The first sign-in may ask for consent to DeviceManagementScripts.Read.All for the app
    "Microsoft Graph Command Line Tools" - an admin can grant it once for the tenant.
#>
[CmdletBinding()]
param(
    [string]$Name,
    [switch]$IssuesOnly,
    [switch]$ExportCsv,
    [switch]$PassThru
)

$ErrorActionPreference = 'Stop'
$Scope = 'DeviceManagementScripts.Read.All'

#region Sign-in
if (-not (Get-Module -ListAvailable -Name Microsoft.Graph.Authentication)) {
    Write-Host 'Installing Microsoft.Graph.Authentication for the current user ...'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Install-Module Microsoft.Graph.Authentication -Scope CurrentUser -Force -AllowClobber
}
Import-Module Microsoft.Graph.Authentication
$ctx = Get-MgContext
if (-not $ctx -or $ctx.Scopes -notcontains $Scope) {
    Connect-MgGraph -Scopes $Scope -NoWelcome
    $ctx = Get-MgContext
}
Write-Host ('Signed in as {0}' -f $ctx.Account)
#endregion

#region Graph helpers
function Get-GraphPaged {
    param([string]$Uri)
    $items = New-Object System.Collections.Generic.List[object]
    $next = $Uri
    while ($next) {
        $page = Invoke-MgGraphRequest -Method GET -Uri $next
        foreach ($v in $page.value) { $items.Add($v) }
        $next = $page.'@odata.nextLink'
    }
    return $items
}

function ConvertTo-CellValue {
    param([string]$Text)
    $t = $Text.Trim()
    if ($t -match '^-?\d+(\.\d+)?\s*(%|d|h)?$') {
        return [double]($t -replace '[^\d\.\-]', '')
    }
    return $t
}

function ConvertFrom-SensorOutput {
    # Same rules as the Remediation results page: ISSUES <findings> | <facts>, or OK | <facts>.
    param([string]$Text)
    $kv = [ordered]@{}
    $finds = New-Object System.Collections.Generic.List[string]
    if (-not $Text) { return @{ Values = $kv; Findings = $finds } }
    $s = $Text.Trim()
    $issues = ''
    $facts = ''
    if ($s -match '^(ISSUES?|ISSUE:|Issue:)\s*(.*)$') {
        $rest = $Matches[2]
        $p = $rest.IndexOf(' | ')
        if ($p -ge 0) { $issues = $rest.Substring(0, $p); $facts = $rest.Substring($p + 3) } else { $issues = $rest }
    }
    elseif ($s -match '^OK\b') {
        $p = $s.IndexOf(' | ')
        if ($p -ge 0) { $facts = $s.Substring($p + 3) }
    }
    else { $facts = $s }
    foreach ($part in @(@{ Text = $issues; Find = $true }, @{ Text = $facts; Find = $false })) {
        foreach ($tok in ($part.Text -split '\s*;\s*')) {
            $tok = $tok.Trim()
            if (-not $tok) { continue }
            $i = $tok.IndexOfAny([char[]]'=<>')
            if ($i -gt 0) {
                $k = $tok.Substring(0, $i).Trim()
                $v = if ($tok[$i] -eq '=') { $tok.Substring($i + 1) } else { $tok.Substring($i) }
            }
            else { $k = $tok; $v = 'yes' }
            if ($k -notmatch '^[A-Za-z][\w\.\-]{0,40}$') { continue }
            if (-not $part.Find -and $finds.Contains($k)) { continue }
            $kv[$k] = $v
            if ($part.Find -and -not $finds.Contains($k)) { $finds.Add($k) }
        }
    }
    return @{ Values = $kv; Findings = $finds }
}

function Format-GraphDate {
    param($Value)
    if (-not $Value) { return $null }
    $d = [datetime]$Value
    if ($d.Year -lt 2000) { return $null }
    return $d.ToLocalTime()
}
#endregion

#region Pick packages
$all = Get-GraphPaged -Uri 'https://graph.microsoft.com/beta/deviceManagement/deviceHealthScripts?$select=id,displayName,publisher,lastModifiedDateTime'
$pkgs = $all | ForEach-Object { [pscustomobject]@{ Name = $_.displayName; Publisher = $_.publisher; Modified = Format-GraphDate $_.lastModifiedDateTime; Id = $_.id } } | Sort-Object Name
if ($Name) {
    $pkgs = @($pkgs | Where-Object { $_.Name -like $Name })
}
else {
    $pkgs = @($pkgs | Out-GridView -Title 'Pick one or more script packages (Ctrl+click), then OK' -PassThru)
}
if (-not $pkgs) { Write-Warning 'No script package selected or found.'; return }
#endregion

#region Load run states
$select = 'id,detectionState,remediationState,lastStateUpdateDateTime,expectedStateUpdateDateTime,lastSyncDateTime,preRemediationDetectionScriptOutput,preRemediationDetectionScriptError,remediationScriptError,postRemediationDetectionScriptOutput'
$rows = New-Object System.Collections.Generic.List[object]
foreach ($pkg in $pkgs) {
    Write-Host ('Loading {0} ...' -f $pkg.Name)
    $base = 'https://graph.microsoft.com/beta/deviceManagement/deviceHealthScripts/{0}/deviceRunStates?$select={1}' -f $pkg.Id, $select
    try { $states = Get-GraphPaged -Uri ($base + '&$expand=managedDevice($select=deviceName,userPrincipalName,osVersion)') }
    catch { $states = Get-GraphPaged -Uri ($base + '&$expand=managedDevice($select=deviceName)') }
    foreach ($st in $states) {
        $parsed = ConvertFrom-SensorOutput -Text $st.preRemediationDetectionScriptOutput
        $rows.Add([pscustomobject]@{
            Package     = $pkg.Name
            Device      = $st.managedDevice.deviceName
            User        = $st.managedDevice.userPrincipalName
            Detection   = $st.detectionState
            Remediation = $st.remediationState
            LastRun     = Format-GraphDate $st.lastStateUpdateDateTime
            NextRun     = Format-GraphDate $st.expectedStateUpdateDateTime
            Issues      = ($parsed.Findings -join ', ')
            Values      = $parsed.Values
            Output      = $st.preRemediationDetectionScriptOutput
            Error       = (@($st.preRemediationDetectionScriptError, $st.remediationScriptError) | Where-Object { $_ }) -join ' / '
        })
    }
}
if ($IssuesOnly) {
    $rows = @($rows | Where-Object { $_.Detection -eq 'fail' -or $_.Detection -eq 'scriptError' -or $_.Remediation -eq 'scriptError' -or $_.Remediation -eq 'remediationFailed' })
}
if (-not $rows) { Write-Warning 'No device results (yet). The device status can lag a few minutes behind the overview.'; return }
#endregion

#region One column per key, same columns on every row
$keys = New-Object System.Collections.Generic.List[string]
foreach ($r in $rows) { foreach ($k in $r.Values.Keys) { if (-not $keys.Contains($k)) { $keys.Add($k) } } }
$result = foreach ($r in $rows) {
    $o = [ordered]@{ Package = $r.Package; Device = $r.Device; User = $r.User; Detection = $r.Detection; Remediation = $r.Remediation; Issues = $r.Issues }
    foreach ($k in $keys) {
        $col = if (@('Package', 'Device', 'User', 'Detection', 'Remediation', 'Issues', 'LastRun', 'NextRun', 'Output', 'Error') -contains $k) { "$k (output)" } else { $k }
        $o[$col] = if ($r.Values.Contains($k)) { ConvertTo-CellValue $r.Values[$k] } else { $null }
    }
    $o.LastRun = $r.LastRun
    $o.NextRun = $r.NextRun
    $o.Output = $r.Output
    $o.Error = $r.Error
    [pscustomobject]$o
}
#endregion

#region Summary
Write-Host ''
Write-Host ('{0} device results' -f @($result).Count)
$result | Group-Object Detection | Sort-Object Count -Descending | ForEach-Object { Write-Host ('  Detection {0,-12} {1}' -f $_.Name, $_.Count) }
$findCount = @{}
foreach ($r in $rows) { foreach ($f in ($r.Issues -split ',\s*' | Where-Object { $_ })) { $findCount[$f] = 1 + [int]$findCount[$f] } }
foreach ($f in ($findCount.Keys | Sort-Object)) { Write-Host ('  Finding   {0,-12} {1}' -f $f, $findCount[$f]) }
#endregion

if ($ExportCsv) {
    $file = Join-Path (Get-Location) ('RemediationResults_{0:yyyyMMdd_HHmmss}.csv' -f (Get-Date))
    $result | Export-Csv -Path $file -Delimiter ';' -Encoding UTF8 -NoTypeInformation
    Write-Host ('CSV: {0}' -f $file)
}
if ($PassThru) { return $result }
$result | Out-GridView -Wait -Title ('Remediation results - {0}' -f (($pkgs | ForEach-Object { $_.Name }) -join ', '))
