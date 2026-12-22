param([string]$OutputFile = 'outputs\Lokal-Windows.zip')
$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskRuntime = Join-Path $taskRoot '.local\runtime\node.exe'
if (-not (Test-Path -LiteralPath $taskRuntime -PathType Leaf)) { throw 'The local runtime required for packaging is missing.' }
$taskRuntimeInfo = & $taskRuntime -p 'JSON.stringify({version:process.version,arch:process.arch,platform:process.platform})' | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $taskRuntimeInfo.platform -ne 'win32' -or $taskRuntimeInfo.arch -ne 'x64') { throw 'A 64-bit Windows runtime is required.' }
$taskLicense = Join-Path $taskRoot ('docs\licenses\Node-' + $taskRuntimeInfo.version + '-LICENSE.txt')
if (-not (Test-Path -LiteralPath $taskLicense -PathType Leaf)) { throw 'The matching license for the runtime is missing.' }
$taskOutput = [IO.Path]::GetFullPath((Join-Path $taskRoot $OutputFile))
if (Test-Path -LiteralPath $taskOutput) { throw 'This package already exists. The original is unchanged.' }
$taskStage = Join-Path $taskRoot ('.local\windows-release-' + [Guid]::NewGuid().ToString('N'))
$taskApp = Join-Path $taskStage 'Lokal'
New-Item -ItemType Directory -Path $taskApp -Force | Out-Null

# Copy only named application files. Never copy the source .local directory,
# credentials, backups, private contexts, Excel workbooks or user documents.
$taskFiles = @(
    'index.html', 'app.css', 'manifest.webmanifest', 'sw.js', 'package.json',
    'server.mjs', 'access-server.mjs', 'windows-access.mjs', 'local-backup-server.mjs', 'local-ai-server.mjs',
    'subscription-ai.mjs', 'finance-workbooks-server.mjs', 'fire-bridge-server.mjs',
    'Start-Lokal.ps1', 'START.cmd', 'Add-DesktopShortcut.ps1', 'ADD-DESKTOP-SHORTCUT.cmd'
)
foreach ($taskName in $taskFiles) {
    Copy-Item -LiteralPath (Join-Path $taskRoot $taskName) -Destination (Join-Path $taskApp $taskName)
}
foreach ($taskName in @('src', 'assets', 'vendor')) {
    Copy-Item -LiteralPath (Join-Path $taskRoot $taskName) -Destination (Join-Path $taskApp $taskName) -Recurse
}
New-Item -ItemType Directory -Path (Join-Path $taskApp 'scripts') -Force | Out-Null
foreach ($taskName in @('version.mjs', 'fire-bridge.mjs', 'radar.mjs', 'Open-FinanceWorkbook.ps1', 'FinanceWorkbookInterop.cs')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $taskName) -Destination (Join-Path $taskApp ('scripts\' + $taskName))
}
New-Item -ItemType Directory -Path (Join-Path $taskApp '.local\runtime') -Force | Out-Null
Copy-Item -LiteralPath $taskRuntime -Destination (Join-Path $taskApp '.local\runtime\node.exe')
if ((Get-FileHash -LiteralPath $taskRuntime).Hash -ne (Get-FileHash -LiteralPath (Join-Path $taskApp '.local\runtime\node.exe')).Hash) { throw 'Could not verify the runtime copy.' }
New-Item -ItemType Directory -Path (Join-Path $taskApp 'LICENSES') -Force | Out-Null
Copy-Item -LiteralPath $taskLicense -Destination (Join-Path $taskApp 'LICENSES\Node-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $taskRoot 'docs\windows.md') -Destination (Join-Path $taskApp 'SETUP.md')
New-Item -ItemType Directory -Path (Join-Path $taskApp 'docs') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $taskRoot 'docs\fire.md') -Destination (Join-Path $taskApp 'docs\fire.md')

foreach ($guide in @('guide.md','connections.md','releases.md','windows.md')) {
    Copy-Item -LiteralPath (Join-Path $taskRoot ('docs\' + $guide)) -Destination (Join-Path $taskApp ('docs\' + $guide))
}

$taskManifest = @(Get-ChildItem -LiteralPath $taskApp -Recurse -File -Force | ForEach-Object {
    [ordered]@{path=$_.FullName.Substring($taskApp.Length + 1).Replace('\','/');bytes=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}
})
[ordered]@{application='Lokal';platform='windows-x64';runtime=$taskRuntimeInfo;personalDataIncluded=$false;files=$taskManifest} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $taskApp 'CONTENTS.json') -Encoding UTF8

New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($taskOutput)) -Force | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($taskStage, $taskOutput, [IO.Compression.CompressionLevel]::Optimal, $false)
Write-Output ('Package saved to ' + $taskOutput)
Write-Output ('Contents include ' + $taskManifest.Count + ' files. Check the archive for private data and account keys before distribution.')
