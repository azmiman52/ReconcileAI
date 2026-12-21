# PowerShell 7, Windows x64. No existing cluster, credentials or Compose project are used.
$ErrorActionPreference = 'Stop'
$base = (Resolve-Path "$PSScriptRoot/../..").Path
$bin = Join-Path $base '.local/node_modules/@embedded-postgres/windows-x64/native/bin'
foreach ($tool in 'postgres.exe','initdb.exe','pg_ctl.exe','libpq.dll') {
    if (!(Test-Path -LiteralPath (Join-Path $bin $tool))) { throw "Missing embedded tool $tool" }
}
function Assert-DrPortsFree {
    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners | Where-Object { $_.Port -in 18770,18771 }) { throw 'Required DR port occupied' }
}
Assert-DrPortsFree
$work = Join-Path $base ('.local/v3-dr-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$originalPath = $env:PATH
$env:PATH = "$bin;$originalPath"
$secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$pwfile = Join-Path $work 'init-secret'
$log = Join-Path $work 'verification.log'
if (!('DrNative' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DrNative {
    [DllImport("libpq.dll")] static extern IntPtr PQconnectdb(string conn);
    [DllImport("libpq.dll")] static extern int PQstatus(IntPtr c);
    [DllImport("libpq.dll")] static extern IntPtr PQexec(IntPtr c, string query);
    [DllImport("libpq.dll")] static extern int PQresultStatus(IntPtr r);
    [DllImport("libpq.dll")] static extern int PQntuples(IntPtr r);
    [DllImport("libpq.dll")] static extern IntPtr PQgetvalue(IntPtr r,int row,int col);
    [DllImport("libpq.dll")] static extern void PQclear(IntPtr r);
    [DllImport("libpq.dll")] static extern void PQfinish(IntPtr c);
    public static string Query(int port,string secret,string query) {
        if (port != 18770 && port != 18771) throw new Exception("Wrong port");
        var c=PQconnectdb("host=127.0.0.1 hostaddr=127.0.0.1 sslmode=disable connect_timeout=5 user=dr_test dbname=postgres port="+port+" password="+secret);
        try {
            if (c==IntPtr.Zero || PQstatus(c)!=0) throw new Exception("Isolated connection failed");
            var r=PQexec(c,query);
            try {
                if (r==IntPtr.Zero || PQresultStatus(r)!=2 || PQntuples(r)!=1) throw new Exception("Expected one verification row");
                return Marshal.PtrToStringAnsi(PQgetvalue(r,0,0));
            } finally { if(r!=IntPtr.Zero) PQclear(r); }
        } finally { if(c!=IntPtr.Zero) PQfinish(c); }
    }
}
'@
}
function Invoke-DrControl([string]$cluster,[string]$operation) {
    $port = switch ($cluster) { 'source' {18770} 'restored' {18771} default { throw 'Bad cluster name' } }
    $options = @('-D',$cluster,'-w','-t','30')
    if ($operation -eq 'start') {
        Assert-DrPortsFree
        $options += @('-l',"$cluster.log",'-o',"-h 127.0.0.1 -p $port -c shared_buffers=16MB -c max_connections=10",'start')
    } elseif ($operation -eq 'stop') {
        $options += @('-m','fast','stop')
    } else { throw 'Bad operation' }
    # Wait only for pg_ctl. A redirected PowerShell pipe may remain open in the child server.
    $start = [Diagnostics.ProcessStartInfo]::new("$bin/pg_ctl.exe")
    $start.WorkingDirectory = $work
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    foreach ($option in $options) { $start.ArgumentList.Add($option) }
    $process = [Diagnostics.Process]::Start($start)
    try {
        $process.WaitForExit()
        if ($process.ExitCode) { throw "Failed to $operation $cluster. Check the local cluster log." }
    } finally { $process.Dispose() }
}
Push-Location -LiteralPath $work
try {
    [IO.File]::WriteAllText($pwfile,$secret)
    try {
        & "$bin/initdb.exe" -D source --auth=scram-sha-256 --username=dr_test --pwfile=init-secret --locale=C --encoding=UTF8 *>> $log
        if ($LASTEXITCODE) { throw 'initdb failed. Check local verification.log.' }
    } finally { Remove-Item -LiteralPath $pwfile }
    $sentinel = [guid]::NewGuid().ToString('N')
    $check = "SELECT token || ':' || expected || ':' || received || ':' || (expected-received) FROM sentinel"
    Invoke-DrControl source start
    $first = [DrNative]::Query(18770,$secret,"CREATE TABLE sentinel(token text PRIMARY KEY,expected bigint,received bigint);INSERT INTO sentinel VALUES('$sentinel',2000000,1970000);$check")
    if ($first -ne ($sentinel + ':2000000:1970000:30000')) { throw 'Source sentinel mismatch' }
    Invoke-DrControl source stop
    if (Test-Path -LiteralPath 'source/postmaster.pid') { throw 'Source is still active' }
    $timer = [Diagnostics.Stopwatch]::StartNew()
    Copy-Item -LiteralPath 'source' -Destination 'snapshot' -Recurse -Force
    Copy-Item -LiteralPath 'snapshot' -Destination 'restored' -Recurse -Force
    Invoke-DrControl restored start
    if ([DrNative]::Query(18771,$secret,$check) -ne $first) { throw 'Restored sentinel mismatch' }
    $timer.Stop()
    Invoke-DrControl restored stop
    Assert-DrPortsFree
    $version = Get-Content -LiteralPath 'source/PG_VERSION' -Raw
    "PASS PostgreSQL $($version.Trim()) offline snapshot, distinct ports, one exact sentinel, IDR 30000 difference, both stopped. Copy through verification $($timer.ElapsedMilliseconds) ms." | Tee-Object -FilePath result.txt
} finally {
    try {
        foreach ($name in 'source','restored') {
            if (Test-Path -LiteralPath "$name/postmaster.pid") { Invoke-DrControl $name stop }
        }
    } finally {
        $env:PATH = $originalPath
        $secret = $null
        Pop-Location
    }
}
