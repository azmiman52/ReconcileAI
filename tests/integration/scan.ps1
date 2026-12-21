$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$stem=Join-Path (Get-Location) ('.local/scan-'+[guid]::NewGuid().ToString('N'))
$img=New-Object Drawing.Bitmap 1500,240
$canvas=[Drawing.Graphics]::FromImage($img)
$font=New-Object Drawing.Font 'Arial',32
try {
 $canvas.Clear([Drawing.Color]::White)
 $canvas.DrawString("order_id,amount_idr,date`nTEST42, 2000000, 2026-12-01",$font,[Drawing.Brushes]::Black,10,30)
 $img.Save("$stem.png",[Drawing.Imaging.ImageFormat]::Png)
} finally {$canvas.Dispose();$img.Dispose();$font.Dispose()}
& ./tools/scan.ps1 -Image "$stem.png" -Output "$stem.json" -Page 2
$draft=Get-Content -LiteralPath "$stem.json" -Raw | ConvertFrom-Json
if($draft.page -ne 2 -or $draft.lines.Count -ne 2 -or ($draft.lines -join '') -notmatch '2000000'){throw 'OCR test failed'}
Write-Output 'PASS synthetic scan and page attribution'
