# Run from the repository root with locally cached images and Maven dependencies.
param([string]$Maven = 'mvn', [string]$Context = 'desktop-linux', [switch]$ColdRestart)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$project = 'rai-resilience'
$file = (Resolve-Path "$PSScriptRoot/compose.yml").Path
$docker = @('--context', $Context)
$endpoint = docker @docker context inspect $Context --format '{{.Endpoints.docker.Host}}'
if ($endpoint -notmatch '^(unix|npipe)://') { throw 'Local Docker required' }
foreach ($resource in 'container','volume','network') {
    $options = @('ls','-q','--filter',"label=com.docker.compose.project=$project")
    if ($resource -eq 'container') { $options += '-a' }
    $existing = docker @docker $resource @options
    if ($existing) { throw "Existing $project resources detected" }
}
$compose = $docker + @('compose','-p',$project,'-f',$file)
$original = $env:RECONCILE_DB_PASSWORD
# Compose interpolates the unused worker stanza when resolving extends.
$env:RECONCILE_DB_PASSWORD = [guid]::NewGuid().ToString()
try {
    docker @compose config --quiet
    $started = $true
    docker @compose up --pull never --wait --wait-timeout 150
    & $Maven -o -B -f "$PSScriptRoot/../../services/core-api/pom.xml" '-Dtest=ResilienceTest' "-Ddrill.file=$file" "-Ddrill.context=$Context" "-Ddrill.cold=$($ColdRestart.IsPresent)" test
    if ($LASTEXITCODE) { throw 'Resilience test failed' }
} finally {
    try { if ($started) { docker @compose down --volumes --timeout 20 } }
    finally { $env:RECONCILE_DB_PASSWORD = $original }
}
