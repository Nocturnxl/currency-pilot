# Compile the armillary emblem into a Windows icon. Each size has its own PNG entry.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$source = Join-Path $PSScriptRoot '..\ui\art\armillary.png'
$destination = Join-Path $PSScriptRoot '..\desktop\icons\icon.ico'
$emblem = [System.Drawing.Image]::FromFile($source)
$sizes = @(16,24,32,48,64,128,256)
$images = [System.Collections.Generic.List[byte[]]]::new()
try {
  foreach ($size in $sizes) {
    $image = [System.Drawing.Bitmap]::new($size,$size,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $canvas = [System.Drawing.Graphics]::FromImage($image)
    $buffer = [System.IO.MemoryStream]::new()
    try {
      $canvas.InterpolationMode = 'HighQualityBicubic'
      $canvas.PixelOffsetMode = 'HighQuality'
      $canvas.DrawImage($emblem,[System.Drawing.Rectangle]::new(0,0,$size,$size))
      $image.Save($buffer,[System.Drawing.Imaging.ImageFormat]::Png)
      $images.Add($buffer.ToArray())
    } finally {
      $canvas.Dispose()
      $image.Dispose()
      $buffer.Dispose()
    }
  }
} finally {
  $emblem.Dispose()
}
$writer = [System.IO.BinaryWriter]::new([System.IO.File]::Create($destination))
try {
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]$sizes.Length)
  $offset = 6 + 16 * $sizes.Length
  for ($i = 0; $i -lt $sizes.Length; $i++) {
    $writer.Write([byte]($sizes[$i] % 256))
    $writer.Write([byte]($sizes[$i] % 256))
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]$images[$i].Length)
    $writer.Write([uint32]$offset)
    $offset += $images[$i].Length
  }
  foreach ($bytes in $images) { $writer.Write($bytes) }
} finally {
  $writer.Dispose()
}
