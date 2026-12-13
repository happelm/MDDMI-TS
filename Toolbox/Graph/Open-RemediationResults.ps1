<#
.SYNOPSIS
    Finds the tenant ID and the client ID for the Remediation results page and opens the page with both filled in.

.DESCRIPTION
    Read-only. Signs in with your own account through Microsoft Graph PowerShell (Connect-MgGraph,
    delegated Application.Read.All), takes the tenant ID from the sign-in and looks up the application
    (client) ID of the app registration by its display name. If no app has that name, it looks for an
    app whose single-page application redirect URI is the page URL.

    Prints both IDs and opens
        https://happelm.github.io/MDDMI-TS/Toolbox/Builders/remediation-results.html#tenant=...&client=...
    in the default browser - the page fills in both fields from the part after '#'. Nothing to type.

    The app registration itself is created once per tenant - see the Toolbox README.

    Status: DRAFT - not yet run in the course environment.

.PARAMETER AppName
    Display name of the app registration. Default: Intune remediation results (as in the Toolbox README).

.PARAMETER NoBrowser
    Only print the IDs and the link, do not open the browser.

.EXAMPLE
    PowerShell.exe -ExecutionPolicy Bypass -File .\Open-RemediationResults.ps1

.NOTES
    Windows PowerShell 5.1. Installs Microsoft.Graph.Authentication for the current user if it is missing.
#>
[CmdletBinding()]
param(
    [string]$AppName = 'Intune remediation results',
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$PageUrl = 'https://happelm.github.io/MDDMI-TS/Toolbox/Builders/remediation-results.html'
$Scope = 'Application.Read.All'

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
$tenantId = $ctx.TenantId

# 1. By display name
$filter = "displayName eq '{0}'" -f ($AppName -replace "'", "''")
$uri = 'https://graph.microsoft.com/v1.0/applications?$filter={0}&$select=appId,displayName' -f [uri]::EscapeDataString($filter)
$apps = @((Invoke-MgGraphRequest -Method GET -Uri $uri).value)

# 2. Fallback: an app with the page as SPA redirect URI
if ($apps.Count -eq 0) {
    Write-Host ("No app registration named '{0}' - looking for the page URL as redirect URI ..." -f $AppName)
    $next = 'https://graph.microsoft.com/v1.0/applications?$select=appId,displayName,spa&$top=999'
    $apps = @()
    while ($next) {
        $page = Invoke-MgGraphRequest -Method GET -Uri $next
        $apps += @($page.value | Where-Object { $_.spa -and ($_.spa.redirectUris -contains $PageUrl) })
        $next = $page.'@odata.nextLink'
    }
}

if ($apps.Count -eq 0) {
    Write-Warning 'No app registration for the Remediation results page found in this tenant. Ask the trainer - setup steps are in the Toolbox README.'
    return
}
if ($apps.Count -gt 1) {
    Write-Warning ('{0} app registrations match - using the first one: {1}' -f $apps.Count, $apps[0].displayName)
}
$clientId = $apps[0].appId

$link = '{0}#tenant={1}&client={2}' -f $PageUrl, $tenantId, $clientId
Write-Host ''
Write-Host ('Signed in as : {0}' -f $ctx.Account)
Write-Host ('Tenant ID    : {0}' -f $tenantId)
Write-Host ('Client ID    : {0}  ({1})' -f $clientId, $apps[0].displayName)
Write-Host ('Link         : {0}' -f $link)

if (-not $NoBrowser) {
    Start-Process $link
}
