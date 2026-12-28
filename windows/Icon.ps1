param([string]$Path,[string]$MobilePath)
Add-Type -AssemblyName System.Drawing
# Package the supplied 1024 px logo with its original transparent corners.
$source=Join-Path $PSScriptRoot 'DroidDeck-1024.png'
$logo=[System.Drawing.Image]::FromFile($source)
function New-PubTile([int]$Size) {
  $tile=[System.Drawing.Bitmap]::new($Size,$Size)
  $g=[System.Drawing.Graphics]::FromImage($tile)
  try {
    $g.InterpolationMode='HighQualityBicubic'
    $g.PixelOffsetMode='HighQuality'
    $g.DrawImage($logo,[Drawing.Rectangle]::new(0,0,$Size,$Size))
    return $tile
  } finally {$g.Dispose()}
}
try {
  if($MobilePath -and [IO.Path]::GetFullPath($MobilePath) -ne $source){
    Copy-Item -LiteralPath $source -Destination $MobilePath -Force
  }
  $sizes=16,20,24,32,40,48,64,96,128,256
  $out=[IO.BinaryWriter]::new([IO.File]::Create($Path))
  try {
    $out.Write([int16]0);$out.Write([int16]1);$out.Write([int16]$sizes.Count)
    $pos=6+16*$sizes.Count
    foreach($size in $sizes){
      $tile=New-PubTile $size
      $png=[IO.MemoryStream]::new()
      try {
        $tile.Save($png,[Drawing.Imaging.ImageFormat]::Png)
        $out.Write([byte]($size%256));$out.Write([byte]($size%256))
        $out.Write([int16]0);$out.Write([int16]1);$out.Write([int16]32)
        $out.Write([int]$png.Length);$out.Write([int]$pos)
        $next=$out.BaseStream.Position
        $out.BaseStream.Position=$pos
        $out.Write($png.ToArray())
        $pos+=$png.Length
        $out.BaseStream.Position=$next
      } finally {$png.Dispose();$tile.Dispose()}
    }
  } finally {$out.Dispose()}
} finally {$logo.Dispose()}
