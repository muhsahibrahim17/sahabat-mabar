Add-Type -AssemblyName System.Drawing

$root = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Get-Location).Path }
$publicDir = Join-Path $root "public"
if (-not (Test-Path $publicDir)) {
  New-Item -ItemType Directory -Force -Path $publicDir | Out-Null
}

$masterLogo = Join-Path (Split-Path $publicDir -Parent) "scripts\logo-master.png"
$logoPath = if (Test-Path -LiteralPath $masterLogo) { $masterLogo } else { Join-Path $publicDir "logo.png" }

function New-AppIcon {
  param(
    [int]$Size,
    [string]$OutputName,
    [string]$SourceLogo,
    [switch]$Transparent,
    [float]$FillRatio = 0.96
  )

  $outPath = Join-Path $publicDir $OutputName
  $bmp = $null
  $g = $null
  $srcImg = $null
  $bgBrush = $null
  $accentBrush = $null
  $textBrush = $null
  $path = $null
  $font = $null
  $sf = $null

  try {
    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

    if ($Transparent) {
      $g.Clear([System.Drawing.Color]::Transparent)
    } else {
      $bgColor = [System.Drawing.ColorTranslator]::FromHtml("#0b0f17")
      $bgBrush = New-Object System.Drawing.SolidBrush($bgColor)
      $g.FillRectangle($bgBrush, 0, 0, $Size, $Size)
    }

    $usedLogo = $false
    if ((Test-Path $SourceLogo) -and ((Get-Item $SourceLogo).Length -gt 0)) {
      try {
        $srcImg = [System.Drawing.Image]::FromFile($SourceLogo)
        $maxSide = [float]($Size * $FillRatio)
        $scale = [Math]::Min($maxSide / $srcImg.Width, $maxSide / $srcImg.Height)
        $drawW = [int][Math]::Round($srcImg.Width * $scale)
        $drawH = [int][Math]::Round($srcImg.Height * $scale)
        $drawX = [int][Math]::Round(($Size - $drawW) / 2)
        $drawY = [int][Math]::Round(($Size - $drawH) / 2)
        $g.DrawImage($srcImg, $drawX, $drawY, $drawW, $drawH)
        $usedLogo = $true
      } catch {
        $usedLogo = $false
      }
    }

    if (-not $usedLogo) {
      $pad = [float]($Size * 0.08)
      $inner = [float]($Size * 0.84)
      $r = [float]($inner * 0.22)
      $d = [float]($r * 2)

      $path = New-Object System.Drawing.Drawing2D.GraphicsPath
      $path.AddArc($pad, $pad, $d, $d, 180, 90)
      $path.AddArc(($pad + $inner - $d), $pad, $d, $d, 270, 90)
      $path.AddArc(($pad + $inner - $d), ($pad + $inner - $d), $d, $d, 0, 90)
      $path.AddArc($pad, ($pad + $inner - $d), $d, $d, 90, 90)
      $path.CloseFigure()

      $orangeColor = [System.Drawing.ColorTranslator]::FromHtml("#f97316")
      $accentBrush = New-Object System.Drawing.SolidBrush($orangeColor)
      $g.FillPath($accentBrush, $path)

      $fontSize = [float]($Size * 0.36)
      $font = New-Object System.Drawing.Font("Segoe UI", $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
      $textBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
      $sf = New-Object System.Drawing.StringFormat
      $sf.Alignment = [System.Drawing.StringAlignment]::Center
      $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

      $textRect = New-Object System.Drawing.RectangleF(0, [float]($Size * 0.02), [float]$Size, [float]$Size)
      $g.DrawString("SM", $font, $textBrush, $textRect, $sf)
    }

    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bgLabel = if ($Transparent) { "transparan" } else { "bg #0b0f17" }
    $srcLabel = if ($usedLogo) { "dari public\logo.png" } else { "ikon cadangan SM" }
    Write-Host "[OK] public\$OutputName (${Size}x${Size}, $bgLabel - $srcLabel)" -ForegroundColor Green
  } finally {
    if ($null -ne $sf) { $sf.Dispose() }
    if ($null -ne $font) { $font.Dispose() }
    if ($null -ne $path) { $path.Dispose() }
    if ($null -ne $textBrush) { $textBrush.Dispose() }
    if ($null -ne $accentBrush) { $accentBrush.Dispose() }
    if ($null -ne $bgBrush) { $bgBrush.Dispose() }
    if ($null -ne $srcImg) { $srcImg.Dispose() }
    if ($null -ne $g) { $g.Dispose() }
    if ($null -ne $bmp) { $bmp.Dispose() }
  }
}

New-AppIcon -Size 64  -OutputName "favicon.png"              -SourceLogo $logoPath -Transparent -FillRatio 1.0
New-AppIcon -Size 192 -OutputName "pwa-192x192.png"          -SourceLogo $logoPath -Transparent -FillRatio 0.96
New-AppIcon -Size 512 -OutputName "pwa-512x512.png"          -SourceLogo $logoPath -Transparent -FillRatio 0.96
New-AppIcon -Size 180 -OutputName "apple-touch-icon.png"     -SourceLogo $logoPath -FillRatio 0.84
New-AppIcon -Size 512 -OutputName "pwa-maskable-512x512.png" -SourceLogo $logoPath -FillRatio 0.78