<#
.SYNOPSIS
    Runs the IRL Around backend locally: PostgreSQL with PostGIS in Docker (irl-dev-db, 127.0.0.1:55432) and the standalone
    development application on http://localhost:8080, with demo data and codes readable from /v1/dev/last-email-code.

.EXAMPLE
    .\scripts\irl-dev.ps1 -Start            # build this tree, start, wait until it answers
    .\scripts\irl-dev.ps1 -Start -Places    # the same, and import the OpenStreetMap places in data\places (restarts a running API)
    .\scripts\irl-dev.ps1 -Start -Places -NoDemo   # what production shows: real places and suggestions, no sample data (separate database)
    .\scripts\irl-dev.ps1 -Status
    .\scripts\irl-dev.ps1 -Stop             # stops the API and the database; data is kept
    .\scripts\irl-dev.ps1 -Reset            # stops both and deletes the database volume and uploaded media

.NOTES
    Works in Windows PowerShell 5.1 and PowerShell 7, from the main tree or any worktree. State lives in .irl-local (git-ignored).
    -Start runs "mvn clean compile" for irl-api in this tree (skip with -NoBuild); do not run it while tests run in the same tree.
    -Lan makes the API reachable from a phone on your network. Anyone there can then read sign-in codes: use it on a trusted
    network only, together with -ApiBaseUrl http://<your-ip>:8080 so that image links work.
#>
[CmdletBinding(DefaultParameterSetName = 'Status')]
param(
    [Parameter(ParameterSetName = 'Start', Mandatory = $true)] [switch]$Start,
    [Parameter(ParameterSetName = 'Stop', Mandatory = $true)] [switch]$Stop,
    [Parameter(ParameterSetName = 'Reset', Mandatory = $true)] [switch]$Reset,
    [Parameter(ParameterSetName = 'Status')] [switch]$Status,
    [Parameter(ParameterSetName = 'Start')] [switch]$Places,
    [Parameter(ParameterSetName = 'Start')] [switch]$NoDemo,
    [Parameter(ParameterSetName = 'Start')] [switch]$NoBuild,
    [Parameter(ParameterSetName = 'Start')] [switch]$Lan,
    [Parameter(ParameterSetName = 'Start')] [int]$Port = 8080,
    [Parameter(ParameterSetName = 'Start')] [string]$ApiBaseUrl
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$state = Join-Path $root '.irl-local'
$container = 'irl-dev-db'
$volume = 'irl-dev-db-data'
$image = 'postgis/postgis:17-3.5-alpine'
$databasePort = 55432
$pidFile = Join-Path $state 'irl-dev.pid'
$logFile = Join-Path $state 'irl-dev.log'
$classes = Join-Path $state 'app'
$classpathFile = Join-Path $state 'classpath.txt'
$argumentFile = Join-Path $state 'java.args'

# Native tools report progress on stderr; with 'Stop', Windows PowerShell would treat that as a failure. Judge by exit code.
function Invoke-Native([scriptblock]$Command, [string]$What) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $output = & $Command 2>&1 | ForEach-Object { "$_" } } finally { $ErrorActionPreference = $previous }
    if ($LASTEXITCODE -ne 0) { throw "$What failed:`n$($output -join "`n")" }
    $output
}

function Assert-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker is required (install Docker Desktop).' }
    Invoke-Native { docker info --format '{{.ServerVersion}}' } 'Docker (is Docker Desktop running?)' | Out-Null
}

function Get-DatabaseState {
    (Invoke-Native { docker ps -a --filter "name=^/$container$" --format '{{.State}}' } 'docker ps') -join ''
}

# A random secret created once per tree and reused.
function Get-LocalSecret([string]$Name) {
    $path = Join-Path $state $Name
    if (-not (Test-Path $path)) {
        $bytes = New-Object byte[] 32
        $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $random.GetBytes($bytes) } finally { $random.Dispose() }
        [IO.File]::WriteAllText($path, (($bytes | ForEach-Object { $_.ToString('x2') }) -join ''))
    }
    [IO.File]::ReadAllText($path).Trim()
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

# The API process recorded by -Start, or nothing. The start time guards against a reused process id.
function Get-AppRecord {
    if (-not (Test-Path $pidFile)) { return $null }
    $lines = @(Get-Content $pidFile)
    $process = Get-Process -Id ([int]$lines[0]) -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.Ticks -eq [long]$lines[1]) { return @{ Process = $process; Url = $lines[2] } }
    Remove-Item $pidFile
    return $null
}

function Stop-App {
    $app = Get-AppRecord
    if ($app) {
        Stop-Process -Id $app.Process.Id -Force
        $app.Process.WaitForExit(20000) | Out-Null
        Write-Host "Stopped the API (PID $($app.Process.Id))."
    }
    if (Test-Path $pidFile) { Remove-Item $pidFile }
}

function Test-PortInUse([int]$Number) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { $client.Connect('127.0.0.1', $Number); return $true } catch { return $false } finally { $client.Close() }
}

function Start-Database([string]$Password) {
    $current = Get-DatabaseState
    if (-not $current) {
        Write-Host "Creating $container ($image)..."
        # The password reaches Docker through the environment, never the command line.
        $env:POSTGRES_PASSWORD = $Password
        try {
            Invoke-Native {
                docker run -d --name $container -p "127.0.0.1:${databasePort}:5432" -v "${volume}:/var/lib/postgresql/data" `
                    -e POSTGRES_USER=irl -e POSTGRES_DB=irl -e POSTGRES_PASSWORD $image
            } 'docker run' | Out-Null
        } finally { Remove-Item Env:POSTGRES_PASSWORD }
    } elseif ($current -ne 'running') {
        Invoke-Native { docker start $container } 'docker start' | Out-Null
    }
    $deadline = (Get-Date).AddMinutes(3)
    while ($true) {
        # Over TCP: during first initialisation PostgreSQL only listens on its socket.
        try { Invoke-Native { docker exec $container pg_isready -q -h 127.0.0.1 -U irl -d irl } 'pg_isready' | Out-Null; break } catch {
            if ((Get-Date) -gt $deadline) { throw "The database did not become ready. See: docker logs $container" }
            Start-Sleep -Seconds 1
        }
    }
    # The volume keeps the password it was created with; align it with this tree's file (local socket connections are trusted).
    Invoke-Native { "ALTER ROLE irl PASSWORD '$Password';" | docker exec -i $container psql -q -v ON_ERROR_STOP=1 -U irl -d irl } 'Setting the database password' | Out-Null
}

function Build-App([string]$JavaHome) {
    Write-Host 'Building irl-api...'
    $javaBefore = $env:JAVA_HOME
    $pathBefore = $env:PATH
    Push-Location $root
    try {
        $env:JAVA_HOME = $JavaHome
        $env:PATH = "$JavaHome\bin;$env:PATH"
        Invoke-Native {
            mvn -q -B -pl irl-api clean compile org.apache.maven.plugins:maven-dependency-plugin:3.8.1:build-classpath `
                "-Dmdep.includeScope=runtime" "-Dmdep.outputFile=$classpathFile"
        } 'Maven build' | Out-Null
    } finally {
        Pop-Location
        $env:JAVA_HOME = $javaBefore
        $env:PATH = $pathBefore
    }
    # Run from a copy, so that later builds and tests in this tree do not change a running API.
    if (Test-Path $classes) { Remove-Item $classes -Recurse -Force }
    Copy-Item (Join-Path $root 'irl-api\target\classes') $classes -Recurse
}

function Wait-ForApp($Process, [scriptblock]$Ready, [string]$What, [int]$Minutes) {
    $deadline = (Get-Date).AddMinutes($Minutes)
    while (-not (& $Ready)) {
        $failure = $null
        if ($Process.HasExited) { $failure = 'The API stopped' } elseif ((Get-Date) -gt $deadline) { $failure = "Timed out waiting for $What" }
        if ($failure) {
            if (Test-Path $logFile) { Get-Content $logFile -Tail 40 | Write-Host }
            Stop-App
            throw "$failure. Log: $logFile"
        }
        Start-Sleep -Seconds 2
    }
}

function Test-LogLine([string]$Text) {
    (Test-Path $logFile) -and [bool](Get-Content $logFile | Select-String -SimpleMatch -Quiet $Text)
}

function Start-App {
    $app = Get-AppRecord
    if ($app -and -not $Places) {
        Write-Host "The API is already running at $($app.Url) (PID $($app.Process.Id)). Use -Stop first to rebuild."
        return
    }
    if ($app) { Stop-App }
    if (Test-PortInUse $Port) { throw "Port $Port is in use by another process. Stop it (another tree's irl-dev.ps1 -Stop?) or pass -Port." }

    New-Item -ItemType Directory -Force $state | Out-Null
    $javaHome = Find-JavaHome
    Assert-Docker
    $password = Get-LocalSecret 'db-password'
    Start-Database $password
    if (-not $NoBuild -or -not (Test-Path $classes) -or -not (Test-Path $classpathFile)) { Build-App $javaHome }

    $importPlaces = $false
    if ($Places) {
        $data = Join-Path $root 'data\places'
        if (-not (Test-Path (Join-Path $classes 'app\irlaround\api\places\osm\PlacesImportRunner.class'))) {
            Write-Warning 'This tree has no places importer yet (merge the places branch first). Starting without places.'
        } elseif (-not (Get-ChildItem $data -Filter *.jsonl.gz -ErrorAction SilentlyContinue)) {
            Write-Warning "No datasets in $data. Starting without places."
        } else { $importPlaces = $true }
    }

    $javaArguments = @('-Xmx512m', '-cp', ($classes + ';' + [IO.File]::ReadAllText($classpathFile).Trim()), 'app.irlaround.dev.IrlDevApplication',
        "--logging.file.name=$logFile")
    if ($importPlaces) { $javaArguments += @('--irl.places.import=all', "--irl.places.data-dir=$data") }
    # A Java argument file avoids the Windows command-line length limit.
    [IO.File]::WriteAllLines($argumentFile, [string[]]($javaArguments | ForEach-Object { '"' + $_.Replace('\', '\\') + '"' }))

    $base = $ApiBaseUrl
    if (-not $base) { $base = $env:IRL_API_BASE_URL }
    if (-not $base) { $base = "http://localhost:$Port" }
    $address = '127.0.0.1'
    if ($Lan) { $address = '0.0.0.0' }
    $database = 'irl'
    $media = 'media'
    if ($NoDemo) {
        $database = 'irl_nodemo'
        $media = 'media-nodemo'
        if (-not (Invoke-Native { docker exec $container psql -U irl -d irl -Atc "SELECT 1 FROM pg_database WHERE datname = 'irl_nodemo'" } 'psql')) {
            Invoke-Native { docker exec $container createdb -U irl irl_nodemo } 'createdb' | Out-Null
        }
    }
    $settings = @{
        IRL_DATABASE_URL = "jdbc:postgresql://localhost:$databasePort/$database"
        IRL_DATABASE_USER = 'irl'
        IRL_DATABASE_PASSWORD = $password
        IRL_DEMO_DATA = "$(-not $NoDemo)".ToLower()
        IRL_CURATED_AUTOLOAD = "$([bool]$NoDemo)".ToLower()
        IRL_JWT_SECRET = Get-LocalSecret 'jwt-secret'
        IRL_MAIL_PROVIDER = 'console'
        IRL_MEDIA_DIR = (Join-Path $state $media)
        IRL_API_BASE_URL = $base
        PORT = "$Port"
        SERVER_ADDRESS = $address
    }
    $before = @{}
    if (Test-Path $logFile) { Remove-Item $logFile }
    try {
        foreach ($name in $settings.Keys) {
            $before[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $settings[$name])
        }
        # No stream redirection: the API must not hold on to this console's handles. It writes its own log file.
        $process = Start-Process -FilePath (Join-Path $javaHome 'bin\java.exe') -ArgumentList "`"@$argumentFile`"" `
            -WorkingDirectory $root -WindowStyle Hidden -PassThru
    } finally {
        foreach ($name in $before.Keys) { [Environment]::SetEnvironmentVariable($name, $before[$name]) }
    }
    [IO.File]::WriteAllLines($pidFile, [string[]]@("$($process.Id)", "$($process.StartTime.Ticks)", $base))

    Write-Host "Starting the API (PID $($process.Id))..."
    Wait-ForApp $process {
        # A long timeout: giving up on a first, slow request makes the API log an error for the dropped connection.
        try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 "http://127.0.0.1:$Port/v1/meta" | Out-Null; $true } catch { $false }
    } '/v1/meta' 6
    if ($importPlaces) {
        Write-Host 'Importing places (a few minutes on a busy machine)...'
        Wait-ForApp $process { Test-LogLine 'Places import finished' } 'the places import' 20
        Get-Content $logFile | Select-String -SimpleMatch 'Places import' | ForEach-Object { Write-Host $_.Line }
    }
    if (-not $NoDemo) { Wait-ForApp $process { Test-LogLine 'Demo data ready' } 'the demo data' 10 }

    Write-Host ''
    Write-Host "IRL Around API: $base   (try $base/v1/meta)"
    Write-Host "Sign in:        POST $base/v1/auth/email/start  {`"email`":`"demo.aanya@demo.irlaround.invalid`"}"
    Write-Host "Code:           GET  $base/v1/dev/last-email-code?email=demo.aanya@demo.irlaround.invalid"
    Write-Host "Log:            $logFile"
}

if ($Start) {
    Start-App
} elseif ($Stop) {
    Stop-App
    Assert-Docker
    if ((Get-DatabaseState) -eq 'running') {
        Invoke-Native { docker stop $container } 'docker stop' | Out-Null
        Write-Host "Stopped $container (data kept)."
    }
} elseif ($Reset) {
    Stop-App
    Assert-Docker
    if (Get-DatabaseState) { Invoke-Native { docker rm -f $container } 'docker rm' | Out-Null }
    if ((Invoke-Native { docker volume ls -q } 'docker volume ls') -contains $volume) {
        Invoke-Native { docker volume rm $volume } 'docker volume rm' | Out-Null
    }
    $media = Join-Path $state 'media'
    if (Test-Path $media) { Remove-Item $media -Recurse -Force }
    Write-Host 'Reset: database volume and uploaded media deleted.'
} else {
    $app = Get-AppRecord
    if ($app) { Write-Host "API:      running at $($app.Url) (PID $($app.Process.Id)), log $logFile" }
    else { Write-Host 'API:      stopped' }
    Assert-Docker
    $current = Get-DatabaseState
    if (-not $current) { $current = 'not created' }
    Write-Host "Database: $container $current (127.0.0.1:$databasePort)"
}
