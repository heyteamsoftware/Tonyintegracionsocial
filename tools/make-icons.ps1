# Genera los iconos PNG de la PWA a partir del mismo diseño que assets/icons/icon.svg.
# Uso (Windows PowerShell): powershell -ExecutionPolicy Bypass -File tools/make-icons.ps1
Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot '..\assets\icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-Icon {
    param([int]$Size, [string]$Name, [bool]$Rounded, [double]$ContentScale)

    $bmp = New-Object System.Drawing.Bitmap $Size, $Size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $brand = [System.Drawing.ColorTranslator]::FromHtml('#16A34A')
    $teal = [System.Drawing.ColorTranslator]::FromHtml('#86EFAC')
    $mint = [System.Drawing.ColorTranslator]::FromHtml('#DCFCE7')
    $unit = $Size / 48.0

    # Fondo (redondeado o a sangre para iconos "maskable")
    $bg = New-Object System.Drawing.Drawing2D.GraphicsPath
    if ($Rounded) {
        $r = 13 * $unit * 2
        $bg.AddArc(0, 0, $r, $r, 180, 90)
        $bg.AddArc($Size - $r, 0, $r, $r, 270, 90)
        $bg.AddArc($Size - $r, $Size - $r, $r, $r, 0, 90)
        $bg.AddArc(0, $Size - $r, $r, $r, 90, 90)
        $bg.CloseFigure()
    } else {
        $bg.AddRectangle((New-Object System.Drawing.RectangleF 0, 0, $Size, $Size))
    }
    $g.FillPath((New-Object System.Drawing.SolidBrush $brand), $bg)
    $g.SetClip($bg)

    # Ola inferior a todo el ancho
    $wave = New-Object System.Drawing.Drawing2D.GraphicsPath
    $wave.AddBezier([single](0), [single](34 * $unit), [single](14 * $unit), [single](28 * $unit), [single](30 * $unit), [single](40 * $unit), [single]$Size, [single](30 * $unit))
    $wave.AddLine([single]$Size, [single](30 * $unit), [single]$Size, [single]$Size)
    $wave.AddLine([single]$Size, [single]$Size, [single]0, [single]$Size)
    $wave.CloseFigure()
    $g.FillPath((New-Object System.Drawing.SolidBrush $teal), $wave)

    # Figuras centradas y escaladas
    $s = $unit * $ContentScale
    $offset = ($Size - 48 * $s) / 2
    $g.TranslateTransform([single]$offset, [single]$offset)
    $g.ScaleTransform([single]$s, [single]$s)

    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)), 12.8, 10.8, 10.4, 10.4)
    $g.FillEllipse((New-Object System.Drawing.SolidBrush $mint), 26.6, 14.1, 8.8, 8.8)

    $penW = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 3.4
    $penW.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $penW.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawArc($penW, 8.5, 23.9, 19, 21.2, 180, 180)

    $penM = New-Object System.Drawing.Pen $mint, 3
    $penM.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $penM.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawArc($penM, 23.5, 26.6, 15, 16.8, 180, 180)

    $g.Dispose()
    $bmp.Save((Join-Path $out $Name), [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output "Creado $Name"
}

New-Icon -Size 192 -Name 'icon-192.png' -Rounded $true -ContentScale 1.0
New-Icon -Size 512 -Name 'icon-512.png' -Rounded $true -ContentScale 1.0
New-Icon -Size 512 -Name 'maskable-512.png' -Rounded $false -ContentScale 0.72
New-Icon -Size 180 -Name 'apple-touch-icon.png' -Rounded $false -ContentScale 0.86
