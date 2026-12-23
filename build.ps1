# Builds the page, the Windows app, ScotoperiodSetup.exe, and the zip to share.
# Needs Node.js and the .NET SDK. People who only want to use the app need neither.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Check { if ($LASTEXITCODE) { throw 'Build failed.' } }

if (!(Test-Path node_modules)) { npm install; Check }
npm test; Check
npm run build; Check

$out = 'windows\out'
if (Test-Path $out) { Remove-Item $out -Recurse }
dotnet build windows\app -c Release -o "$out\app" --nologo -v q; Check
Compress-Archive "$out\app\*" "$out\app.zip"
dotnet build windows\setup -c Release -o "$out\setup" --nologo -v q; Check
Copy-Item "$out\setup\ScotoperiodSetup.exe" . -Force

# Everything someone needs, plus the source, and none of the build leftovers.
$share = "$out\share\Scotoperiod"
New-Item $share -ItemType Directory | Out-Null
Copy-Item ScotoperiodSetup.exe, README.md, build.ps1, index.html, package.json, package-lock.json, tsconfig.json, vite.config.ts, .gitignore, src $share -Recurse
New-Item "$share\windows" -ItemType Directory | Out-Null
Copy-Item windows\* "$share\windows" -Recurse -Exclude out
Get-ChildItem $share -Recurse -Directory -Include bin, obj | Remove-Item -Recurse
Compress-Archive $share Scotoperiod.zip -Force
Remove-Item $out -Recurse
Get-Item ScotoperiodSetup.exe, Scotoperiod.zip | Select-Object Name, Length
