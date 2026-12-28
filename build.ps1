[CmdletBinding(DefaultParameterSetName='Dev')]
param(
    [Parameter(ParameterSetName='Scan')][switch]$ScanOnly,
    [Parameter(ParameterSetName='Test')][switch]$TestUI,
    [Parameter(ParameterSetName='Release')][switch]$Release
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$winmd = "$env:WINDIR\System32\WinMetadata"
$build = "$PSScriptRoot\.build"
New-Item -ItemType Directory -Force $build | Out-Null
$references = @('System.Core','System.Runtime','System.Runtime.InteropServices.WindowsRuntime','System.Runtime.WindowsRuntime','System.Runtime.InteropServices','System.Threading.Tasks','System.Collections') | ForEach-Object { "/r:$framework\$_.dll" }
$references += @('Foundation','Devices','Storage','System') | ForEach-Object { "/r:$winmd\Windows.$_.winmd" }
$compiler = "$framework\csc.exe"
if ($ScanOnly) {
    & $compiler /nologo /target:exe /platform:x64 /out:.build\Scan.exe @references windows\Bluetooth.cs tests\Scan.cs
    if ($LASTEXITCODE) {throw 'Scanner compilation failed'}
    & $compiler /nologo /target:exe /platform:x64 /out:.build\Status.exe @references /r:System.Windows.Forms.dll windows\Bluetooth.cs tests\Status.cs
    if ($LASTEXITCODE) {throw 'Status check compilation failed'}
    return
}
$appVersion = (Get-Content "$PSScriptRoot\package.json" -Raw | ConvertFrom-Json).version
$displayVersion = if ($Release) { $appVersion } else { "$appVersion-dev.$([DateTime]::UtcNow.ToString('yyyyMMddHHmmss'))" }
$metadata = @"
[assembly: System.Reflection.AssemblyFileVersion("$appVersion.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("$displayVersion")]
"@
[IO.File]::WriteAllText("$build\Version.cs", $metadata)
$dir = if ($TestUI) {
    "$build\preview"
} elseif ($Release) {
    "$PSScriptRoot\dist\DroidPub-$appVersion"
} else {
    "$PSScriptRoot\dist\dev"
}
if (Get-Process -Name DroidPub -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$dir\DroidPub.exe" }) {
    throw "Close $dir\DroidPub.exe before rebuilding it. No app files have been updated."
}
$version = '1.0.4402.50'
$file = "$build\WebView2.zip"
if (!(Test-Path $file)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $file
}
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B') {throw 'Invalid WebView2 download'}
$wv = "$build\WebView2"
Expand-Archive $file -DestinationPath $wv -Force
New-Item -ItemType Directory -Force $dir,"$dir\app" | Out-Null
foreach ($component in 'Core','WinForms') {
    $lib = "Microsoft.Web.WebView2.$component.dll"
    Copy-Item "$wv\lib\net462\$lib" $dir -Force
    $references += "/r:$dir\$lib"
}
Copy-Item "$wv\runtimes\win-x64\native\WebView2Loader.dll" $dir -Force
Copy-Item "$wv\LICENSE.txt" "$dir\WebView2-license.txt"
Copy-Item "$wv\NOTICE.txt" "$dir\WebView2-notice.txt"
Copy-Item app\* "$dir\app" -Force -Recurse
$html = "$dir\app\index.html"
[IO.File]::WriteAllText($html, [IO.File]::ReadAllText($html).Replace('__APP_VERSION__', $displayVersion))
# Keep the user's Android effects out of published packages.
$voices = "$build\bb-voice\BB-sounds.json"
if (!$Release -and (Test-Path -LiteralPath $voices)) {
    $json = [IO.File]::ReadAllText($voices)
    $quoted = ConvertTo-Json -InputObject $json -Compress
    [IO.File]::WriteAllText("$dir\app\bb-recordings.js", "export default JSON.parse($quoted)")
    Copy-Item -LiteralPath $voices -Destination "$dir\BB-sounds.json" -Force
}
Get-ChildItem docs\R2-* -File | Copy-Item -Destination $dir -Force
Copy-Item docs\*.txt $dir -Force
Copy-Item docs\BB8-archive.csv $dir -Force
Copy-Item docs\Droid-firmware-sources.* $dir -Force
$references += "/resource:$PSScriptRoot\windows\DroidPub-mark.png,DroidLogo"
$references += "/resource:$PSScriptRoot\windows\FT-Aurebesh.ttf.b64,Aurebesh"
$references += '/r:System.Net.Http.dll'
$references += "/resource:$PSScriptRoot\app\releases.js,Releases"
$references += '/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll'
$options = @('/nologo','/target:winexe','/platform:x64','/optimize+',"/out:$dir\DroidPub.exe",'/win32manifest:windows\app.manifest')
if ($TestUI) {
    $options += '/define:UITEST'
    Copy-Item tests\loss.js "$dir\mock.js" -Force
    (Get-Content tests\simulator.js -Raw).Replace('../app/', './') | Set-Content "$dir\app\simulator.js" -Encoding UTF8
}
& "$PSScriptRoot\windows\Icon.ps1" -Path "$build\app.ico"
Copy-Item "$build\app.ico" "$dir\app\droiddeck.ico" -Force
$options += "/win32icon:$build\app.ico"
& $compiler @options @references "$build\Version.cs" windows\Bluetooth.cs windows\Desktop.cs windows\StartupChart.cs
if ($LASTEXITCODE) { throw 'Droid Pub compilation failed' }
if ($Release) { Compress-Archive -Path $dir -DestinationPath "$dir-Windows-x64.zip" -Force }
Write-Host "Built $displayVersion at $dir\DroidPub.exe"
