$ErrorActionPreference="Stop"
$base="apps/web/dist/edition"
$libs=(Get-ChildItem "$HOME/.m2/repository/com/fasterxml/jackson/core" -Recurse -Filter "*.jar" | Where-Object Name -match '^jackson-(databind|annotations|core)-2\.\d+\.\d+\.jar$' | ForEach-Object FullName) -join ';'
& "$env:JAVA_HOME/bin/javac.exe" -cp $libs -d .local/public-java services/core-api/src/main/java/dev/reconcile/Matching.java "$base/Snapshot.java"
if($LASTEXITCODE){throw "Compile failed"}
& "$env:JAVA_HOME/bin/java.exe" -cp ".local/public-java;$libs" dev.reconcile.Snapshot "$base/groups.json"
if($LASTEXITCODE){throw "Snapshot failed"}
& $env:DEMO_PYTHON "$base/evidence.py"
if($LASTEXITCODE){throw "Evidence failed"}
