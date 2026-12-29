#requires -Version 5.1
<#
.SYNOPSIS
  Creates (or updates) the IRL Around web app on Azure Container Apps at near-zero cost, inside the owner's subscription.
  NOTHING RUNS UNLESS -Apply IS PASSED. Without it the script only prints what it would do.

.DESCRIPTION
  Cost guardrails baked in (see docs/irl/AZURE.md):
    * Container Apps environment with logs destination NONE (the default creates a billed Log Analytics workspace).
    * Consumption plan, minReplicas 0 (scale to zero), maxReplicas 2, 0.25 vCPU / 0.5 GiB.
    * Public GitHub Container Registry image (no Azure Container Registry).
    * A new resource group irl-web-rg only; nothing in other groups is read or modified.
    * Budget alerts on the subscription at 63%, 78% and 90% of the monthly credit (INR 8000 / 10000 / 11500).
  The default hostname (<app>.<env-unique-id>.centralindia.azurecontainerapps.io) is printed at the end. Android App Links and iOS
  associated domains are baked into the mobile binary from this hostname: confirm it with the owner BEFORE the first store build.

.EXAMPLE
  ./scripts/deploy-irl-web.ps1 -Image ghcr.io/richardhenryjames/irl-web:1.0.0            # plan only
  ./scripts/deploy-irl-web.ps1 -Image ghcr.io/richardhenryjames/irl-web:1.0.0 -Apply    # creates resources
#>
param(
    [Parameter(Mandatory)] [string]$Image,
    [string]$SubscriptionName = 'Visual Studio Enterprise Subscription',
    [string]$ResourceGroup = 'irl-web-rg',
    [string]$Location = 'centralindia',
    [string]$Environment = 'irl-env',
    [string]$AppName = 'irl-web',
    [string]$ApiBaseUrl,
    [string]$SiteUrl,
    [string]$GoogleClientId,
    [string]$AppleClientId,
    # Play Console > App integrity > App signing key certificate SHA-256 (colon separated). Enables Android App Links.
    [string]$AndroidCertSha256,
    [string]$AppleTeamId,
    # The API's IRL_PROXY_SECRET (32+ characters). Stored as a Container Apps secret, never printed.
    [string]$ProxySecret = $env:IRL_PROXY_SECRET,
    [switch]$Apply
)
$ErrorActionPreference = 'Stop'

function Step([string]$text, [scriptblock]$action) {
    Write-Host "-> $text" -ForegroundColor Cyan
    if ($Apply) { & $action } else { Write-Host '   (plan only, pass -Apply to run)' -ForegroundColor DarkGray }
}

$subscription = az account list --query "[?name=='$SubscriptionName'].id | [0]" -o tsv
if (-not $subscription) { throw "Subscription '$SubscriptionName' not found. Run az login." }
Write-Host "Subscription: $SubscriptionName ($subscription)"
Write-Host "Image:        $Image"
Write-Host "Group:        $ResourceGroup ($Location), environment $Environment, app $AppName"
if ($Image -notmatch '^ghcr\.io/[a-z0-9._/-]+:[A-Za-z0-9._-]+$') { throw 'Use a public ghcr.io image with an explicit tag (no :latest).' }
if ($Image -match ':latest$') { throw 'Use an explicit version tag.' }

Step "Create resource group $ResourceGroup" {
    az group create --subscription $subscription -n $ResourceGroup -l $Location --tags application=irl-around managedBy=irl-web-deploy | Out-Null
}
Step 'Register providers (idempotent)' {
    az provider register --subscription $subscription --namespace Microsoft.App --wait | Out-Null
}
Step "Create Container Apps environment $Environment with logs destination none (no Log Analytics bill)" {
    az containerapp env create --subscription $subscription -g $ResourceGroup -n $Environment -l $Location --logs-destination none | Out-Null
}

$env = @(
    "NODE_ENV=production",
    "NEXT_PUBLIC_SITE_URL=$SiteUrl",
    "NEXT_PUBLIC_API_URL=$ApiBaseUrl",
    "API_INTERNAL_URL=$ApiBaseUrl",
    "NEXT_PUBLIC_GOOGLE_CLIENT_ID=$GoogleClientId",
    "NEXT_PUBLIC_APPLE_CLIENT_ID=$AppleClientId",
    "IRL_ANDROID_CERT_SHA256=$AndroidCertSha256",
    "IRL_APPLE_TEAM_ID=$AppleTeamId",
    "API_PROXY_SECRET=secretref:api-proxy-secret",
    "NODE_OPTIONS=--max-old-space-size=192"
) | Where-Object { $_ -notmatch '=$' }
if ($Apply -and $ProxySecret.Length -lt 32) { throw 'Pass -ProxySecret (or set IRL_PROXY_SECRET): the same 32+ characters the API has.' }

Step "Create or update container app $AppName (scale to zero, 0.25 vCPU, 0.5 GiB, external ingress on 3000)" {
    $exists = az containerapp show --subscription $subscription -g $ResourceGroup -n $AppName --query name -o tsv 2>$null
    if ($exists) {
        az containerapp secret set --subscription $subscription -g $ResourceGroup -n $AppName --secrets "api-proxy-secret=$ProxySecret" | Out-Null
        az containerapp update --subscription $subscription -g $ResourceGroup -n $AppName --image $Image --set-env-vars @env `
            --min-replicas 0 --max-replicas 2 --cpu 0.25 --memory 0.5Gi | Out-Null
    } else {
        az containerapp create --subscription $subscription -g $ResourceGroup -n $AppName --environment $Environment --image $Image `
            --ingress external --target-port 3000 --min-replicas 0 --max-replicas 2 --cpu 0.25 --memory 0.5Gi `
            --secrets "api-proxy-secret=$ProxySecret" --env-vars @env `
            --revision-suffix ("r" + (Get-Date -Format 'yyyyMMddHHmm')) | Out-Null
    }
}
Step 'Probe /healthz' {
    $fqdn = az containerapp show --subscription $subscription -g $ResourceGroup -n $AppName --query properties.configuration.ingress.fqdn -o tsv
    Write-Host "   https://$fqdn/healthz"
    curl.exe -s -o NUL -w "   HTTP %{http_code}`n" "https://$fqdn/healthz"
}
Step 'Show the permanent hostname the mobile app links will use' {
    $fqdn = az containerapp show --subscription $subscription -g $ResourceGroup -n $AppName --query properties.configuration.ingress.fqdn -o tsv
    Write-Host "   IRL_WEB_HOST=$fqdn   (confirm before the first store build: it is baked into Android App Links)" -ForegroundColor Yellow
}

# Budget alerts: the Visual Studio credit (about INR 12,750) is a hard cap that would also stop RefOpen production.
foreach ($alert in @(@{ n = 'irl-credit-63'; a = 8000 }, @{ n = 'irl-credit-78'; a = 10000 }, @{ n = 'irl-credit-90'; a = 11500 })) {
    Step "Budget alert $($alert.n) at INR $($alert.a) a month (email only)" {
        $mail = az account show --subscription $subscription --query user.name -o tsv
        az consumption budget create --subscription $subscription --budget-name $alert.n --amount $alert.a --category cost --time-grain monthly `
            --start-date (Get-Date -Format 'yyyy-MM-01') --end-date '2030-12-31' --notifications "actual-100={enabled:true,operator:GreaterThan,threshold:100,contactEmails:[$mail]}" 2>$null | Out-Null
    }
}
if (-not $Apply) { Write-Host "`nPlan printed. Review docs/irl/AZURE.md section 5 and pass -Apply when the owner approves." -ForegroundColor Yellow }
