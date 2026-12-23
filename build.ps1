# Tests the project and builds the Windows and Linux installers into the out folder, to try them here.
# Needs Node.js and the .NET SDK. People who only want to use the app need neither.
#
# GitHub builds the ones people download, the Mac one too, and publishes them as a release when a
# push to main raises the version in package.json: .github/workflows/installers.yml.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Check { if ($LASTEXITCODE) { throw 'Build failed.' } }

if (!(Test-Path node_modules)) { npm ci; Check }
npm test; Check
npm run build; Check

$out = 'windows\out'
if (Test-Path $out) { Remove-Item $out -Recurse }
dotnet build windows\app -c Release -o "$out\app" --nologo -v q; Check
Compress-Archive "$out\app\*" "$out\app.zip"
dotnet build windows\setup -c Release -o "$out\setup" --nologo -v q; Check
New-Item out -ItemType Directory -Force | Out-Null
Copy-Item "$out\setup\ScotoperiodSetup.exe" out -Force
Remove-Item $out -Recurse
node linux\pack.mjs; Check
Get-ChildItem out -File | Select-Object Name, Length
