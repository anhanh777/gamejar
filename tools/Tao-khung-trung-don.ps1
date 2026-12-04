#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$InputJson,
    [Parameter(Mandatory)][string]$OutputJson,
    [Parameter(Mandatory)][int]$PetId
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$outputPath = $PSCmdlet.GetUnresolvedProviderPathFromPSPath($OutputJson)
if (Test-Path -LiteralPath $outputPath) {
    throw 'Chọn tên JSON đầu ra chưa tồn tại.'
}
$mods = Get-Content -LiteralPath $InputJson -Raw -Encoding UTF8 | ConvertFrom-Json -AsHashtable
$pet = $mods.pets | Where-Object id -EQ $PetId | Select-Object -First 1
if (!$pet -or !$pet.battleAnimations.idle.frames.Count) {
    throw 'Không tìm thấy sủng vật hoặc bộ khung Đứng trong JSON.'
}
$source = $mods.customAssets[$pet.battleAnimations.idle.frames[0]]
if ($source -notmatch '^data:image/png;base64,([A-Za-z0-9+/=]+)$') {
    throw 'Khung Đứng đầu tiên cần là PNG nền trong suốt.'
}
$sourceStream = [IO.MemoryStream]::new([Convert]::FromBase64String($Matches[1]))
try {
    $standing = [Drawing.Bitmap]::new($sourceStream)
    try {
        if ($standing.Width -gt 512 -or $standing.Height -gt 512) {
            throw 'Khung thử cần có chiều rộng và chiều cao tối đa 512 px.'
        }
        $top = $standing.Height
        $foot = -1
        for ($y = 0; $y -lt $standing.Height; $y++) {
            for ($x = 0; $x -lt $standing.Width; $x++) {
                if ($standing.GetPixel($x, $y).A -lt 128) { continue }
                $top = [Math]::Min($top, $y)
                $foot = [Math]::Max($foot, $y)
            }
        }
        if ($foot -le $top) { throw 'Không đo được thân sủng vật trong khung Đứng.' }

        # Shift the upper body farther back on the first frame. Keep every pixel on its original row.
        $recoil = @(11, 8, 4, 1)
        $frames = @()
        for ($frame = 0; $frame -lt $recoil.Length; $frame++) {
            $target = [Drawing.Bitmap]::new($standing.Width + 24, $standing.Height)
            $buffer = [IO.MemoryStream]::new()
            try {
                $tint = if ($frame -lt 2) { 24 - 8 * $frame } else { 0 }
                for ($y = $top; $y -le $foot; $y++) {
                    $shift = [int][Math]::Round($recoil[$frame] * ($foot - $y) / ($foot - $top))
                    for ($x = 0; $x -lt $standing.Width; $x++) {
                        $pixel = $standing.GetPixel($x, $y)
                        if ($pixel.A -eq 0) { continue }
                        if ($tint -and $pixel.R -gt 100 -and $pixel.G -gt 100) {
                            $pixel = [Drawing.Color]::FromArgb($pixel.A, [Math]::Min(255, $pixel.R + $tint),
                                [Math]::Max(0, $pixel.G - $tint), [Math]::Max(0, $pixel.B - 8))
                        }
                        $target.SetPixel($x + 12 - $shift, $y, $pixel)
                    }
                }
                $target.Save($buffer, [Drawing.Imaging.ImageFormat]::Png)
                $base = "pet-$PetId-hit-{0:d2}" -f ($frame + 1)
                $key = $base
                for ($serial = 2; $mods.customAssets.Contains($key); $serial++) {
                    $key = "$base-$serial"
                }
                $frames += $key
                $mods.customAssets[$key] = 'data:image/png;base64,' + [Convert]::ToBase64String($buffer.ToArray())
            } finally {
                $buffer.Dispose()
                $target.Dispose()
            }
        }
        $pet.battleAnimations.hit = @{ frames = $frames; frameMs = 132 }
        $json = $mods | ConvertTo-Json -Depth 70 -Compress
        $file = [IO.File]::Open($outputPath, [IO.FileMode]::CreateNew)
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $file.Write($bytes, 0, $bytes.Length)
        } finally {
            $file.Dispose()
        }
    } finally {
        $standing.Dispose()
    }
} finally {
    $sourceStream.Dispose()
}
Write-Output "Đã tạo JSON thử có 4 khung Trúng đòn cho $($pet.name) tại $outputPath"
