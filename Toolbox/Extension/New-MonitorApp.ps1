<#
.SYNOPSIS
    Creates the app registration for the browser extension built with the Intune monitor builder. Read permissions only, no secret.

.DESCRIPTION
    Draft. Creates one single-tenant app with the redirect URI of the extension (type single-page application) and
    grants the delegated permissions for ONE user only: the account that runs this script.
    Other users get no assignment and no consent, so they can't use the app.
    The permission list below was written by the builder and matches the rules you built.
    Needs the module Microsoft.Graph.Authentication and an account that may create app registrations and grant
    admin consent (for example Global Administrator). Use a new PowerShell window.
    Undo: delete the app registration.

.PARAMETER RedirectUri
    The settings of the extension show the right value. The default belongs to the ZIP of the builder.

.PARAMETER Update
    The app registration already exists: set the name and the permissions of this script on it and add the redirect URI if it is missing.
    Use it after you changed the rules, or when the extension got another ID (store version instead of an unpacked folder).

.EXAMPLE
    .\New-MonitorApp.ps1 -TenantId <tenant ID>
#>
param(
    [Parameter(Mandatory = $true)][string]$TenantId,
    [string]$DisplayName = 'Tenant Monitor for Microsoft Intune',
    [string]$RedirectUri = 'https://mhhaglllabgkjpcdhengalcfhhlolnmj.chromiumapp.org/',
    [switch]$Update
)
$ErrorActionPreference = 'Stop'
$scopes = @(
    # SCOPES
    'openid', 'profile', 'offline_access'
)
$graphAppId = '00000003-0000-0000-c000-000000000000'

Connect-MgGraph -TenantId $TenantId -Scopes 'Application.ReadWrite.All', 'DelegatedPermissionGrant.ReadWrite.All', 'AppRoleAssignment.ReadWrite.All' -NoWelcome

function Send-Graph {
    param([string]$Method, [string]$Path, $Body)
    $p = @{ Method = $Method; Uri = 'v1.0/' + $Path }
    if ($Body) { $p.Body = $Body | ConvertTo-Json -Depth 10; $p.ContentType = 'application/json' }
    Invoke-MgGraphRequest @p
}
# A new object can take a few seconds until every Graph server knows it
function Send-GraphRetry {
    param([string]$Method, [string]$Path, $Body)
    for ($i = 1; ; $i++) {
        try { return Send-Graph $Method $Path $Body }
        catch { if ($i -ge 6) { throw }; Start-Sleep -Seconds 5 }
    }
}

$me = Send-Graph GET 'me?$select=id,userPrincipalName'
# Versions before 0.4 used the second name
$filter = "displayName eq '{0}' or displayName eq 'Intune Browser Monitor'" -f $DisplayName.Replace("'", "''")
$existing = @((Send-Graph GET ('applications?$filter=' + [uri]::EscapeDataString($filter))).value)
if ($existing.Count -gt 1) { throw "There are $($existing.Count) app registrations of the monitor: $($existing.displayName -join ', '). Delete the wrong ones first." }
if ($existing.Count -and -not $Update) { throw "'$($existing[0].displayName)' already exists (client ID $($existing[0].appId)). Run the script with -Update to set its name and permissions." }
if (-not $existing.Count -and $Update) { throw "'$DisplayName' was not found. Run the script without -Update." }

$graph = @((Send-Graph GET ('servicePrincipals?$filter=' + [uri]::EscapeDataString("appId eq '$graphAppId'"))).value)[0]
$access = foreach ($s in $scopes) {
    $def = $graph.oauth2PermissionScopes | Where-Object { $_.value -eq $s }
    if (-not $def) { throw "Permission $s not found in Microsoft Graph." }
    @{ id = $def.id; type = 'Scope' }
}
$required = @(@{ resourceAppId = $graphAppId; resourceAccess = @($access) })

if ($Update) {
    $app = $existing[0]
    $uris = @(@($app.spa.redirectUris) + $RedirectUri | Where-Object { $_ } | Select-Object -Unique)
    Send-Graph PATCH "applications/$($app.id)" @{ displayName = $DisplayName; requiredResourceAccess = $required; spa = @{ redirectUris = $uris } } | Out-Null
    $sp = @((Send-Graph GET ('servicePrincipals?$filter=' + [uri]::EscapeDataString("appId eq '$($app.appId)'"))).value)[0]
    if (-not $sp) { throw 'The enterprise application is missing. Delete the app registration and run the script without -Update.' }
}
else {
    $app = Send-Graph POST 'applications' @{
        displayName            = $DisplayName
        signInAudience         = 'AzureADMyOrg'
        spa                    = @{ redirectUris = @($RedirectUri) }
        requiredResourceAccess = $required
    }
    # Only assigned users may use the app, and only this account is assigned (default role)
    $sp = Send-GraphRetry POST 'servicePrincipals' @{ appId = $app.appId; appRoleAssignmentRequired = $true }
    Send-GraphRetry POST "servicePrincipals/$($sp.id)/appRoleAssignedTo" @{ principalId = $me.id; resourceId = $sp.id; appRoleId = '00000000-0000-0000-0000-000000000000' } | Out-Null
}

# Consent for this account only
$scopeText = $scopes -join ' '
$grants = @((Send-GraphRetry GET "servicePrincipals/$($sp.id)/oauth2PermissionGrants").value)
$grant = $grants | Where-Object { $_.resourceId -eq $graph.id -and $_.principalId -eq $me.id } | Select-Object -First 1
if ($grant) { Send-Graph PATCH "oauth2PermissionGrants/$($grant.id)" @{ scope = $scopeText } | Out-Null }
else { Send-GraphRetry POST 'oauth2PermissionGrants' @{ clientId = $sp.id; consentType = 'Principal'; principalId = $me.id; resourceId = $graph.id; scope = $scopeText } | Out-Null }

Write-Host "`nReady for $($me.userPrincipalName). Enter these values in the settings of the extension:"
[pscustomobject]@{ 'Tenant ID' = $TenantId; 'Client ID' = $app.appId } | Format-List
