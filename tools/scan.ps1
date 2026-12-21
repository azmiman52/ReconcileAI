# Run in Windows PowerShell 5.1. No network, no provider, no automatic import.
param(
 [Parameter(Mandatory=$true)][string]$Image,
 [Parameter(Mandatory=$true)][string]$Output,
 [ValidateRange(1,9999)][int]$Page=1
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.FileAccessMode,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
$bridge=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
 $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Receive-OcrResult($operation,[Type]$type) {
 $task=$bridge.MakeGenericMethod($type).Invoke($null,@($operation))
 if(!$task.Wait(30000)){throw 'OCR timed out'}
 $task.Result
}
$inputFile=Get-Item -LiteralPath $Image
if($inputFile.Extension -notin '.png','.jpg','.jpeg' -or $inputFile.Length -gt 5242880){throw 'Use one PNG or JPEG under 5 MiB.'}
if([IO.Path]::GetExtension($Output) -ne '.json' -or (Test-Path -LiteralPath $Output)){throw 'Choose a new JSON output path.'}
$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if(!$engine){throw 'An installed Windows OCR language is required.'}
$file=Receive-OcrResult ([Windows.Storage.StorageFile]::GetFileFromPathAsync($inputFile.FullName)) ([Windows.Storage.StorageFile])
$stream=Receive-OcrResult ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
 $decoder=Receive-OcrResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
 if([Math]::Max($decoder.PixelWidth,$decoder.PixelHeight) -gt 4096){throw 'Use an image up to 4096 pixels on each side.'}
 $bitmap=Receive-OcrResult ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
 try {
   $result=Receive-OcrResult ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
   $lines=@($result.Lines|ForEach-Object {$_.Text})
   if(!$lines.Count){throw 'No visible text detected.'}
   $draft=@{format='reconcile-scan-v1';page=$Page;lines=$lines} | ConvertTo-Json
   $path=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
   $out=[IO.File]::Open($path,[IO.FileMode]::CreateNew)
   try{$bytes=[Text.Encoding]::UTF8.GetBytes($draft);$out.Write($bytes,0,$bytes.Length)}finally{$out.Dispose()}
   Write-Output "Page $Page - $($lines.Count) lines. Verify every field against the original."
 } finally {$bitmap.Dispose()}
} finally {$stream.Dispose()}
