<#
.SYNOPSIS
    Loads OpenStreetMap hangout places into an IRL Around database, optionally downloading fresh datasets first.

.DESCRIPTION
    With -Fetch, scripts\import-places-fetch.mjs first downloads data\places\<city>.jsonl.gz from the Overpass API (Node 18+).
    The Java importer then cleans, scores, caps and upserts the places. It can be run again at any time and never overwrites
    admin edits. It needs a reachable PostGIS database, JDK 21 and Maven.

    The database is IRL_DATABASE_URL / IRL_DATABASE_USER / IRL_DATABASE_PASSWORD, or by default the scripts\irl-dev.ps1
    database (localhost:55432, password in .irl-local\db-password). Pending migrations are applied when the importer starts.
    Do not run it while Maven tests run in the same working tree. See docs\irl\PLACES.md.

.EXAMPLE
    .\scripts\import-places.ps1 -City blr -DryRun            # report only, nothing written
.EXAMPLE
    .\scripts\import-places.ps1 -City all                    # load the committed datasets
.EXAMPLE
    .\scripts\import-places.ps1 -City all -Fetch -Refresh    # refresh: download again, then load
.EXAMPLE
    .\scripts\import-places.ps1 -City goi -Fetch -Latitude 15.4909 -Longitude 73.8278 -RadiusKm 30
    # A new city. It must already exist in irl.cities with the same slug.

.NOTES
    Works in Windows PowerShell 5.1 and PowerShell 7. Place data: (c) OpenStreetMap contributors, ODbL 1.0.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string[]]$City,
    [switch]$Fetch,
    [switch]$Refresh,
    [switch]$FetchOnly,
    [switch]$DryRun,
    [string]$DataDir,
    [double]$Latitude,
    [double]$Longitude,
    [double]$RadiusKm
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$slugs = @($City | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ })
if (-not $slugs -or ($slugs | Where-Object { $_ -notmatch '^[a-z0-9-]+$' })) { throw '-City takes city slugs (blr, bom ...) or all.' }
if ($slugs -contains 'all') { $slugs = @('all') }

$area = @('Latitude', 'Longitude', 'RadiusKm' | Where-Object { $PSBoundParameters.ContainsKey($_) })
if ($area.Count -and ($area.Count -ne 3 -or $slugs.Count -ne 1 -or $slugs[0] -eq 'all')) {
    throw 'A custom area needs -Latitude, -Longitude, -RadiusKm and exactly one city.'
}
if ($Refresh -or $FetchOnly -or $area.Count) { $Fetch = $true }

if (-not $DataDir) { $DataDir = Join-Path $root 'data\places' }
$DataDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($DataDir)

if ($Fetch) {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 18 or newer is required for -Fetch.' }
    foreach ($slug in $slugs) {
        $arguments = @((Join-Path $PSScriptRoot 'import-places-fetch.mjs'), "--city=$slug", "--out=$DataDir")
        if ($Refresh) { $arguments += '--refresh' }
        if ($area.Count) { $arguments += "--lat=$Latitude", "--lng=$Longitude", "--radius-km=$RadiusKm" }
        & node @arguments
        if ($LASTEXITCODE -ne 0) { throw "Downloading $slug failed; nothing was imported." }
    }
    if ($FetchOnly) { return }
}

if ($slugs[0] -eq 'all') {
    if (-not (Get-ChildItem $DataDir -Filter *.jsonl.gz -ErrorAction SilentlyContinue)) { throw "No datasets in $DataDir. Use -Fetch." }
} else {
    foreach ($slug in $slugs) {
        if (-not (Test-Path (Join-Path $DataDir "$slug.jsonl.gz"))) { throw "No dataset for $slug in $DataDir. Use -Fetch." }
    }
}

function Find-JavaHome {
    $candidates = @(Join-Path $root '.tools\jdk21')
    $gitDirectory = & git -C $root rev-parse --path-format=absolute --git-common-dir 2>$null
    if ($gitDirectory) { $candidates += Join-Path (Split-Path -Parent $gitDirectory) '.tools\jdk21' }
    if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
    foreach ($candidate in $candidates) {
        $release = Join-Path $candidate 'release'
        if ((Test-Path (Join-Path $candidate 'bin\java.exe')) -and (Test-Path $release) -and
            ((Get-Content $release -Raw) -match 'JAVA_VERSION="(\d+)') -and ([int]$Matches[1] -ge 21)) { return $candidate }
    }
    throw 'JDK 21 not found: expected .tools\jdk21 in the main working tree, or set JAVA_HOME to a JDK 21.'
}

$databaseUrl = $env:IRL_DATABASE_URL
$databasePassword = $env:IRL_DATABASE_PASSWORD
if (-not $databaseUrl) {
    $databaseUrl = 'jdbc:postgresql://localhost:55432/irl'
    $passwordFile = Join-Path $root '.irl-local\db-password'
    if (-not $databasePassword) {
        if (-not (Test-Path $passwordFile)) { throw 'Start the dev database (.\scripts\irl-dev.ps1 -Start) or set IRL_DATABASE_URL and IRL_DATABASE_PASSWORD.' }
        $databasePassword = [IO.File]::ReadAllText($passwordFile).Trim()
    }
}
$databaseUser = $env:IRL_DATABASE_USER
if (-not $databaseUser) { $databaseUser = 'irl' }
# The importer issues no tokens; the application only needs some secret in order to start.
$secret = $env:IRL_JWT_SECRET
if (-not $secret) { $secret = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }

$javaHome = Find-JavaHome
# Environment variables, not arguments: nothing secret appears on a command line and paths may contain spaces.
$settings = @{
    JAVA_HOME             = $javaHome
    PATH                  = "$javaHome\bin;$env:PATH"
    IRL_DATABASE_URL      = $databaseUrl
    IRL_DATABASE_USER     = $databaseUser
    IRL_DATABASE_PASSWORD = $databasePassword
    IRL_JWT_SECRET        = $secret
    IRL_DEMO_DATA         = 'false'
    IRL_PLACES_IMPORT     = $slugs -join ','
    IRL_PLACES_DATA_DIR   = $DataDir
    IRL_PLACES_DRY_RUN    = "$([bool]$DryRun)".ToLowerInvariant()
    IRL_PLACES_EXIT       = 'true'
    PORT                  = '0'
    SERVER_ADDRESS        = '127.0.0.1'
}
$before = @{}
Push-Location $root
try {
    foreach ($name in $settings.Keys) {
        $before[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $settings[$name])
    }
    & mvn -q -B -pl irl-api spring-boot:run
    if ($LASTEXITCODE -ne 0) { throw 'The places import failed; see the log above.' }
} finally {
    foreach ($name in $before.Keys) { [Environment]::SetEnvironmentVariable($name, $before[$name]) }
    Pop-Location
}
