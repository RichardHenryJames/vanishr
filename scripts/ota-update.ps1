# Publishes an over-the-air update of the IRL Around app (runbook: docs/irl/OTA.md). ASCII only (Windows PowerShell 5.1).
#
#   powershell -File scripts\ota-update.ps1 -Environment dev  -Message "Fix the date strip" -EnvFile apps\mobile\.env.preview.local
#   powershell -File scripts\ota-update.ps1 -Environment prod -Message "Faster home feed"   -EnvFile apps\mobile\.env.production.local
#
# Guards: committed tree (the whole tree for prod), the release branch for prod (main, or IRL_RELEASE_BRANCH), the computed
# runtime must be listed in apps\mobile\ota-runtimes.json for the channel, production needs a typed "yes", and success is
# printed only after the update has been read back from the server the way a device reads it. Any failure exits non-zero.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('dev', 'prod')][string]$Environment,
    [Parameter(Mandatory)][string]$Message,
    [ValidateSet('production-play', 'production-apk', 'preview', 'development')][string]$BuildProfile,
    [ValidateSet('self', 'eas')][string]$Provider,
    [string]$EnvFile,
    [string]$Runtime,
    [switch]$AllowEnvChange
)
$ErrorActionPreference = 'Stop'

function Fail([string]$Text) {
    Write-Host "OTA NOT PUBLISHED: $Text" -ForegroundColor Red
    exit 1
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$mobile = Join-Path $repo 'apps\mobile'
$gate = Join-Path $mobile 'scripts\ota-gate.cjs'

# Windows PowerShell 5.1 drops embedded double quotes when calling a program.
function Protect([string]$Value) {
    if ($PSVersionTable.PSVersion.Major -lt 7) { return $Value -replace '"', '\"' }
    return $Value
}
function Invoke-Gate([string[]]$GateArgs) {
    $common = @('--profile', $BuildProfile)
    if ($Provider) { $common += @('--provider', $Provider) }
    if ($EnvFile) { $common += @('--env-file', $EnvFile) }
    & node $gate @GateArgs @common
    if ($LASTEXITCODE -ne 0) { Fail "ota-gate $($GateArgs[0]) failed (exit $LASTEXITCODE)" }
}

if ($Message.Trim().Length -lt 1 -or $Message.Length -gt 500) { Fail 'the message must be 1 to 500 characters' }
if (-not $BuildProfile) { $BuildProfile = if ($Environment -eq 'prod') { 'production-play' } else { 'preview' } }
$isStoreProfile = $BuildProfile -like 'production*'
if (($Environment -eq 'prod') -ne $isStoreProfile) { Fail "profile $BuildProfile does not belong to environment $Environment" }
if ($EnvFile) {
    if (-not (Test-Path $EnvFile)) { Fail "env file not found: $EnvFile" }
    $EnvFile = (Resolve-Path $EnvFile).Path
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail 'node is not on PATH' }
if (-not (Test-Path (Join-Path $mobile 'node_modules\expo'))) { Fail 'apps\mobile\node_modules is missing (npm ci)' }

Push-Location $repo
try {
    $branch = (& git rev-parse --abbrev-ref HEAD).Trim()
    if ($LASTEXITCODE -ne 0) { Fail 'not a git repository' }
    if ($branch -eq 'HEAD') { Fail 'detached HEAD: publish from a branch' }
    if ($Environment -eq 'prod') {
        $release = if ($env:IRL_RELEASE_BRANCH) { $env:IRL_RELEASE_BRANCH } else { 'main' }
        if ($branch -ne $release) { Fail "production publishes come from '$release', not '$branch'" }
        $dirty = @(& git status --porcelain)
    } else {
        $dirty = @(& git status --porcelain -- apps/mobile packages/shared scripts/ota-self)
    }
    if ($dirty.Count) { Fail "uncommitted changes:`n$($dirty -join "`n")" }
    $commit = (& git rev-parse --short HEAD).Trim()
} finally { Pop-Location }

$eas = Get-Content (Join-Path $mobile 'eas.json') -Raw | ConvertFrom-Json
$channel = $eas.build.$BuildProfile.channel
$providerName = if ($Provider) { $Provider } elseif ($env:IRL_UPDATES_PROVIDER) { $env:IRL_UPDATES_PROVIDER } else { 'self' }
if ($providerName -eq 'self' -and -not $env:IRL_OTA_PUBLISH_TOKEN) { Fail 'set IRL_OTA_PUBLISH_TOKEN (publisher token; never commit it)' }

Write-Host "Computing the runtime fingerprint..."
$computed = (Invoke-Gate @('fingerprint') | Select-Object -Last 1).Trim()
if ($Runtime -and $Runtime -ne $computed) { Fail "this tree has runtime $computed, not $Runtime (a native change needs a store build)" }
$known = (Get-Content (Join-Path $mobile 'ota-runtimes.json') -Raw | ConvertFrom-Json).runtimes |
    Where-Object { $_.runtime -eq $computed -and $_.channel -eq $channel -and $_.provider -eq $providerName }
if (-not $known) { Fail "runtime $computed is not in apps\mobile\ota-runtimes.json for channel $channel ($providerName). No installed build could receive it." }

Write-Host ''
Write-Host "  Environment : $Environment"
Write-Host "  Profile     : $BuildProfile (channel $channel, provider $providerName)"
Write-Host "  Binaries    : $(($known | ForEach-Object { "$($_.version) ($($_.versionCode))" }) -join ', ')"
Write-Host "  Runtime     : $computed"
Write-Host "  Commit      : $commit on $branch"
Write-Host "  Message     : $Message"
Write-Host ''
if ($Environment -eq 'prod') {
    $answer = Read-Host "This updates the PRODUCTION app for real people. Type yes to publish"
    if ($answer -cne 'yes') { Fail 'cancelled' }
}

$out = Join-Path $mobile ".irl-local\ota-export\$(Get-Date -Format 'yyyyMMdd-HHmmss')"
Invoke-Gate @('export', $out)
$publishArgs = @('publish', $out, $computed, (Protect $Message))
if ($AllowEnvChange) { $publishArgs += '--allow-env-change' }
Invoke-Gate $publishArgs

Remove-Item -Recurse -Force $out -ErrorAction SilentlyContinue
Write-Host ''
Write-Host "OTA PUBLISHED AND READ BACK: $channel, runtime $computed, commit $commit" -ForegroundColor Green
Write-Host 'Verify on a device: open the app, wait 30 s, close it completely, open it again, then Settings > About and updates.'
Write-Host "To undo: node apps\mobile\scripts\ota-rollback.cjs --profile $BuildProfile --runtime $computed"
