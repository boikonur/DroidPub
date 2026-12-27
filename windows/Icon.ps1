param([string]$Path)
Add-Type -AssemblyName System.Drawing
$bitmap=[Drawing.Bitmap]::new(256,256)
$g=[Drawing.Graphics]::FromImage($bitmap)
$blue=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(34,98,246))
$png=[IO.MemoryStream]::new()
$out=[IO.BinaryWriter]::new([IO.File]::Create($Path))
try {
  $g.SmoothingMode='AntiAlias'
  $g.FillEllipse($blue,0,0,256,256)
  $g.FillEllipse([Drawing.Brushes]::White,56,52,152,152)
  $g.FillRectangle([Drawing.Brushes]::White,64,52,72,152)
  $g.FillEllipse($blue,92,88,80,80)
  $g.FillRectangle($blue,98,88,34,80)
  $bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
  $out.Write([byte[]]@(0,0,1,0,1,0,0,0,0,0,1,0,32,0))
  $out.Write([int]$png.Length)
  $out.Write([int]22)
  $out.Write($png.ToArray())
} finally {
  $out.Dispose()
  $png.Dispose()
  $blue.Dispose()
  $g.Dispose()
  $bitmap.Dispose()
}
