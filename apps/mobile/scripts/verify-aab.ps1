# Verifies a locally built IRL Around APK or AAB (adapted from RefOpen's verify-aab.ps1). Run by build-aab-local.cjs, or:
#
#   powershell -File scripts\verify-aab.ps1 -BuildJson <out>\build.json [-ExpectedCertSha256 <upload key>] [-PreviousVersionCode 57]
#
# Hard gates (any failure throws): package, version and version code; embedded runtime (assets/fingerprint) equals the
# fingerprint; updates enabled with the expected URL and channel header; code-signing certificate for self-hosted updates;
# permissions within the allow-list; no cleartext and not debuggable (store builds); App Links host; no sample data or
# development addresses in the JavaScript (store builds); signature verifies and is not the debug key (store builds).
# ASCII only: Windows PowerShell 5.1 reads BOM-less files as ANSI.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$BuildJson,
    [string]$ExpectedCertSha256,
    [int]$PreviousVersionCode = 57,
    [string]$BundleTool
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Package = 'app.vanishr.android'
$AllowedPermissions = @(
    'android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE', 'android.permission.ACCESS_WIFI_STATE', 'android.permission.VIBRATE',
    'android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION', 'android.permission.POST_NOTIFICATIONS',
    'android.permission.RECEIVE_BOOT_COMPLETED', 'android.permission.WAKE_LOCK', 'android.permission.FOREGROUND_SERVICE',
    'android.permission.USE_BIOMETRIC', 'android.permission.USE_FINGERPRINT', 'com.google.android.c2dm.permission.RECEIVE',
    'com.google.android.gms.permission.AD_ID', 'android.permission.ACCESS_ADSERVICES_AD_ID', 'android.permission.ACCESS_ADSERVICES_ATTRIBUTION',
    'android.permission.ACCESS_ADSERVICES_TOPICS', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
    "$Package.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
)
$BundleToolVersion = '1.18.1'
$BundleToolSha256 = '675786493983787ffa11550bdb7c0715679a44e1643f3ff980a529e9c822595c'

function Pass([string]$Message) { Write-Host "  ok  $Message" }
function Fail([string]$Message) { throw "VERIFY FAILED: $Message" }

function Resolve-Jdk17 {
    $candidates = @($env:IRL_JAVA_HOME)
    foreach ($root in @('C:\Program Files\Microsoft', 'C:\Program Files\Eclipse Adoptium', 'C:\Program Files\Java', (Join-Path $env:USERPROFILE '.jdks'))) {
        if (Test-Path $root) { $candidates += @(Get-ChildItem $root -Directory | Where-Object { $_.Name -match '17' } | Sort-Object Name -Descending | ForEach-Object { $_.FullName }) }
    }
    foreach ($c in $candidates) {
        if (-not $c) { continue }
        $release = Join-Path $c 'release'
        if ((Test-Path (Join-Path $c 'bin\java.exe')) -and (Test-Path $release) -and ((Get-Content $release -Raw) -match 'JAVA_VERSION="17[."]')) { return $c }
    }
    Fail 'JDK 17 not found. Set IRL_JAVA_HOME.'
}

$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
function Get-BuildTool([string]$Name) {
    $dir = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object { [version]($_.Name -replace '[^\d.].*$', '') } -Descending |
        Where-Object { Test-Path (Join-Path $_.FullName $Name) } | Select-Object -First 1
    if (-not $dir) { Fail "$Name not found in the Android SDK build-tools" }
    Join-Path $dir.FullName $Name
}
function Resolve-BundleTool {
    if ($BundleTool) { return (Resolve-Path $BundleTool).Path }
    if ($env:BUNDLETOOL_JAR) { return $env:BUNDLETOOL_JAR }
    $dir = Join-Path $env:USERPROFILE '.irl-tools'
    $jar = Join-Path $dir "bundletool-all-$BundleToolVersion.jar"
    if (-not (Test-Path $jar)) {
        New-Item -ItemType Directory -Force $dir | Out-Null
        Invoke-WebRequest "https://github.com/google/bundletool/releases/download/$BundleToolVersion/bundletool-all-$BundleToolVersion.jar" -OutFile "$jar.download" -UseBasicParsing
        if ((Get-FileHash "$jar.download" -Algorithm SHA256).Hash.ToLower() -ne $BundleToolSha256) { Remove-Item "$jar.download"; Fail 'bundletool checksum mismatch' }
        Move-Item "$jar.download" $jar
    }
    $jar
}
function Read-EntryText($Zip, [string]$Name, [string]$Encoding = 'utf8') {
    $entry = $Zip.GetEntry($Name)
    if (-not $entry) { return $null }
    $reader = [IO.StreamReader]::new($entry.Open(), [Text.Encoding]::GetEncoding($(if ($Encoding -eq 'latin1') { 28591 } else { 65001 })))
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

$build = Get-Content $BuildJson -Raw | ConvertFrom-Json
$artifact = $build.file
if (-not (Test-Path $artifact)) { Fail "artifact not found: $artifact" }
$isAab = $artifact.ToLower().EndsWith('.aab')
$store = $build.profile -like 'production*'
$jdk = Resolve-Jdk17
$env:JAVA_HOME = $jdk
$env:Path = "$(Join-Path $jdk 'bin');$env:Path"
Write-Host "Verifying $artifact ($($build.profile), $($build.provider))"

# manifest as XML
if ($isAab) {
    $jar = Resolve-BundleTool
    $manifestText = (& java -jar $jar dump manifest "--bundle=$artifact" --module=base) -join "`n"
    if ($LASTEXITCODE -ne 0) { Fail 'bundletool could not read the manifest' }
} else {
    $analyzer = Join-Path $sdk 'cmdline-tools\latest\bin\apkanalyzer.bat'
    if (-not (Test-Path $analyzer)) { Fail "apkanalyzer not found: $analyzer" }
    $manifestText = (& $analyzer manifest print $artifact) -join "`n"
    if ($LASTEXITCODE -ne 0) { Fail 'apkanalyzer could not read the manifest' }
}
# Neither tool escapes quotes inside values, and the update headers and code-signing metadata are JSON.
$manifestText = [regex]::Replace($manifestText, '(?m)^(\s*[\w:.\-]+=")(.*)("\s*(?:/>|>)?\s*)$',
    { param($m) $m.Groups[1].Value + $m.Groups[2].Value.Replace('"', '&quot;') + $m.Groups[3].Value })
[xml]$manifest = $manifestText
$ns = 'http://schemas.android.com/apk/res/android'
$root = $manifest.manifest
$app = $root.application

# identity
if ($root.package -ne $Package) { Fail "package is $($root.package)" }
$versionName = $root.GetAttribute('versionName', $ns)
$versionCode = [int]$root.GetAttribute('versionCode', $ns)
if ($versionName -ne $build.version) { Fail "versionName $versionName, expected $($build.version)" }
if ($versionCode -ne [int]$build.versionCode) { Fail "versionCode $versionCode, expected $($build.versionCode)" }
if ($versionCode -le $PreviousVersionCode) { Fail "versionCode $versionCode must be above $PreviousVersionCode (the last release on this listing)" }
Pass "$Package $versionName ($versionCode)"

# permissions
$permissions = @($root.'uses-permission' | ForEach-Object { if ($_) { $_.GetAttribute('name', $ns) } }) + @($root.'uses-permission-sdk-23' | ForEach-Object { if ($_) { $_.GetAttribute('name', $ns) } })
$unexpected = @($permissions | Where-Object { $_ -and ($AllowedPermissions -notcontains $_) })
if ($unexpected.Count) { Fail "unexpected permissions: $($unexpected -join ', ')" }
Pass "$($permissions.Count) permissions, all expected"

# updates
$meta = @{}
foreach ($m in @($app.'meta-data')) { if ($m) { $meta[$m.GetAttribute('name', $ns)] = $m.GetAttribute('value', $ns) } }
if ($meta['expo.modules.updates.ENABLED'] -eq 'false') { Fail 'expo-updates is disabled' }
if ($meta['expo.modules.updates.EXPO_UPDATE_URL'] -ne $build.updateUrl) { Fail "update URL is '$($meta['expo.modules.updates.EXPO_UPDATE_URL'])', expected '$($build.updateUrl)'" }
$headers = $meta['expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY']
if (-not $headers -or (($headers | ConvertFrom-Json).'expo-channel-name' -ne $build.channel)) { Fail "channel header missing or wrong (expected $($build.channel)): the app would never get updates" }
Pass "updates from $($build.updateUrl) on channel $($build.channel)"
if ($build.provider -eq 'self') {
    $pem = $meta['expo.modules.updates.CODE_SIGNING_CERTIFICATE']
    if ($pem) {
        $base64 = ($pem -replace '-----[A-Z ]+-----', '') -replace '(\\[rn]|\s)', ''
        $sha = [Security.Cryptography.SHA256]::Create()
        $hash = ([BitConverter]::ToString($sha.ComputeHash([Convert]::FromBase64String($base64))) -replace '-', '')
        if ($build.otaCertificateSha256 -and $hash -ne $build.otaCertificateSha256) { Fail 'the embedded code-signing certificate differs from the one used to build' }
        if ($meta['expo.modules.updates.CODE_SIGNING_METADATA'] -notmatch 'main') { Fail 'code-signing metadata (keyid main) is missing' }
        Pass "code-signing certificate $($hash.Substring(0, 16))..."
    } elseif ($store) { Fail 'self-hosted updates without a code-signing certificate' }
    else { Write-Host '  !!  no code-signing certificate (test build only)' }
}

# transport and debugging
if ($app.GetAttribute('debuggable', $ns) -eq 'true') { Fail 'the build is debuggable' }
if ($store) {
    if ($app.GetAttribute('usesCleartextTraffic', $ns) -eq 'true') { Fail 'cleartext traffic is allowed' }
    if ($app.GetAttribute('networkSecurityConfig', $ns)) { Fail 'a network security config is present (development builds only)' }
}
Pass 'not debuggable, no cleartext allowance in a store build'

# App Links
$hosts = @()
foreach ($activity in @($app.activity)) {
    foreach ($filter in @($activity.'intent-filter')) {
        if ($filter -and $filter.GetAttribute('autoVerify', $ns) -eq 'true') {
            $hosts += @($filter.data | ForEach-Object { if ($_) { $_.GetAttribute('host', $ns) } } | Where-Object { $_ })
        }
    }
}
if ($build.webHost) {
    if ($hosts -notcontains $build.webHost) { Fail "App Links for $($build.webHost) are missing" }
    Pass "App Links verified for $($build.webHost)"
} elseif ($store) { Fail 'no App Links host in a store build' }

# contents
$zip = [IO.Compression.ZipFile]::OpenRead($artifact)
try {
    $prefix = if ($isAab) { 'base/' } else { '' }
    $embedded = Read-EntryText $zip "${prefix}assets/fingerprint"
    if (-not $embedded -or $embedded.Trim() -ne $build.runtime) { Fail "embedded runtime '$embedded' differs from the fingerprint $($build.runtime): updates would never arrive" }
    Pass "embedded runtime $($build.runtime)"
    $js = Read-EntryText $zip "${prefix}assets/index.android.bundle" 'latin1'
    if (-not $js) { Fail 'no embedded JavaScript bundle' }
    if ($store) {
        if ($js.Contains('irl-fixture')) { Fail 'sample fixtures are in the shipped JavaScript' }
        if ($js.Contains('http://10.0.2.2')) { Fail 'a development API address is in the shipped JavaScript' }
    }
    Pass 'JavaScript bundle embedded'
    $abis = @($zip.Entries | Where-Object { $_.FullName -match "^${prefix}lib/([^/]+)/" } | ForEach-Object { ($_.FullName -replace "^${prefix}lib/", '').Split('/')[0] } | Sort-Object -Unique)
    if ($store -and ($abis -notcontains 'arm64-v8a' -or $abis -notcontains 'armeabi-v7a')) { Fail "store build without both ARM ABIs: $($abis -join ',')" }
    Pass "ABIs $($abis -join ', ')"
} finally { $zip.Dispose() }

# signature
if ($isAab) {
    $out = (& jarsigner -verify $artifact 2>&1) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $out -notmatch 'jar verified') { Fail 'the AAB signature does not verify' }
    $cert = (& keytool -printcert -jarfile $artifact) -join "`n"
    $sha = [regex]::Match($cert, 'SHA256:\s*([A-F0-9:]+)').Groups[1].Value -replace ':', ''
    & java -jar $jar validate "--bundle=$artifact" | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail 'bundletool validate failed' }
} else {
    $cert = (& (Get-BuildTool 'apksigner.bat') verify --print-certs $artifact) -join "`n"
    if ($LASTEXITCODE -ne 0) { Fail 'the APK signature does not verify' }
    $sha = [regex]::Match($cert, 'certificate SHA-256 digest:\s*([0-9a-f]+)').Groups[1].Value.ToUpper()
}
$debugKey = $cert -match 'CN=Android Debug'
if ($store -and $debugKey) { Fail 'a store build signed with the debug key' }
if ($ExpectedCertSha256 -and $sha -ne ($ExpectedCertSha256 -replace ':', '').ToUpper()) { Fail "signed with $sha, not the expected upload key" }
Pass "signature verifies$(if ($debugKey) { ' (debug key: test only)' }), SHA-256 $sha"

$report = [ordered]@{ verifiedAt = [DateTime]::UtcNow.ToString('o'); artifact = $artifact; package = $Package; version = $versionName; versionCode = $versionCode
    runtime = $build.runtime; channel = $build.channel; provider = $build.provider; certificateSha256 = $sha; abis = $abis; permissions = $permissions }
$report | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path (Split-Path $artifact -Parent) 'verify.json') -Encoding UTF8
Write-Host "ALL GATES PASSED"
