param(
    [switch]$NoBrowser,
    [switch]$App,
    [ValidateRange(1024,65535)][int]$Port = 4173
)
$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$localDirectory = Join-Path $projectRoot '.local'
$url = 'http://127.0.0.1:' + $Port
$familyInstall = Test-Path -LiteralPath (Join-Path $projectRoot 'Lokal-Windows.base') -PathType Leaf

function Test-LokalService {
    try {
        $manifest = Invoke-RestMethod -Uri ($url + '/manifest.webmanifest') -TimeoutSec 2
        return $manifest.short_name -eq 'Lokal'
    } catch { return $false }
}

function Test-NodeRuntime([string]$Executable) {
    if (-not $Executable -or -not (Test-Path -LiteralPath $Executable -PathType Leaf)) { return $false }
    try {
        $versionOutput = & $Executable --version 2>$null
        return ($LASTEXITCODE -eq 0 -and [string]$versionOutput -match '^v(\d+)\.' -and [int]$Matches[1] -ge 22)
    } catch { return $false }
}

function Find-LokalRuntime {
    $portableDirectory = Join-Path $localDirectory 'runtime'
    $portableNode = Join-Path $portableDirectory 'node.exe'
    if (Test-NodeRuntime $portableNode) { return $portableNode }
    $candidates = New-Object 'System.Collections.Generic.List[string]'
    $pathNode = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue
    if ($pathNode) { $candidates.Add($pathNode.Source) }
    $runtimeFile = Join-Path $localDirectory 'runtime.json'
    if (Test-Path -LiteralPath $runtimeFile) {
        try { $runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json; if ($runtime.node) { $candidates.Add($runtime.node) } } catch { }
    }
    foreach ($base in @([Environment]::GetFolderPath('ProgramFiles'), $env:LOCALAPPDATA)) {
        if ($base) { $candidates.Add((Join-Path $base 'nodejs\node.exe')); $candidates.Add((Join-Path $base 'Programs\nodejs\node.exe')) }
    }
    try {
        $packages = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue | Sort-Object Version -Descending
        foreach ($package in $packages) { if ($package.InstallLocation) { $candidates.Add((Join-Path $package.InstallLocation 'dependencies\node\bin\node.exe')) } }
    } catch { }
    foreach ($candidate in $candidates) {
        if (Test-NodeRuntime $candidate) {
            New-Item -ItemType Directory -Path $portableDirectory -Force | Out-Null
            Copy-Item -LiteralPath $candidate -Destination $portableNode -Force
            if ((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $portableNode -Algorithm SHA256).Hash) { throw 'Could not verify the runtime copy.' }
            if (-not (Test-NodeRuntime $portableNode)) { throw 'Could not start the application runtime.' }
            @{ node = $portableNode } | ConvertTo-Json | Set-Content -LiteralPath $runtimeFile -Encoding UTF8
            return $portableNode
        }
    }
    return $null
}

try {
    if ($familyInstall -and (Test-Path -LiteralPath (Join-Path $projectRoot 'INSTALL.cmd'))) {
        throw 'This is the installer folder. Run INSTALL.cmd and open Lokal from the desktop.'
    }
    New-Item -ItemType Directory -Path $localDirectory -Force | Out-Null
    $alreadyRunning = Test-LokalService
    $portableNode = Join-Path $localDirectory 'runtime\node.exe'
    $nodeExecutable = $null
    if (Test-NodeRuntime $portableNode) { $nodeExecutable = $portableNode }
    elseif (-not $alreadyRunning) { $nodeExecutable = Find-LokalRuntime }
    if ($nodeExecutable -and -not $familyInstall) {
        & $nodeExecutable (Join-Path $projectRoot 'scripts\version.mjs') | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Could not prepare the application files. Check the launcher log.' }
    }
    if (-not $alreadyRunning) {
        if (-not $nodeExecutable) { throw 'Install Node.js 22 or later to start Lokal. Your records are intact.' }
        $suffix = if ($Port -eq 4173) { '' } else { '-' + $Port }
        $env:PORT = [string]$Port
        $env:HOST = '127.0.0.1'
        $env:LOKAL_TEST = '0'
        $serverPath = if ($familyInstall) { Join-Path $projectRoot 'scripts\windows-host.mjs' } else { Join-Path $projectRoot 'server.mjs' }
        $process = Start-Process -FilePath $nodeExecutable -ArgumentList ('"' + $serverPath + '"') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $localDirectory ('server' + $suffix + '.log')) -RedirectStandardError (Join-Path $localDirectory ('server-error' + $suffix + '.log')) -PassThru
        for ($attempt = 0; $attempt -lt 60; $attempt++) {
            Start-Sleep -Milliseconds 200
            if (Test-LokalService) { $alreadyRunning = $true; break }
            $process.Refresh()
            if ($process.HasExited) { break }
        }
        if (-not $alreadyRunning) { throw 'Could not start Lokal. See the launcher and service logs for details.' }
        $process.Refresh()
        if (-not $process.HasExited) {
            @{ pid = $process.Id; script = $serverPath; url = $url } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $localDirectory ('server' + $suffix + '.json')) -Encoding UTF8
        }
    }
    if ($familyInstall) {
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes($projectRoot.ToLowerInvariant())
            $installId = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()
        } finally { $sha.Dispose() }
        $probe = Invoke-WebRequest -UseBasicParsing -Uri ($url + '/manifest.webmanifest') -TimeoutSec 3
        if ($probe.Headers['X-Lokal-Install'] -ne $installId) {
            throw 'Another installation of Lokal is already running. Use the original installation for this Windows account.'
        }
    }
    Write-Output ('Lokal is ready at ' + $url)
    if (-not $NoBrowser) {
        $edgeCandidates = @(
            (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
        )
        $edgeExecutable = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
        if ($App -and $edgeExecutable) { Start-Process -FilePath $edgeExecutable -ArgumentList @('--new-window', ('--app=' + $url)) -WindowStyle Normal }
        else { Start-Process -FilePath $url }
        Add-Content -LiteralPath (Join-Path $localDirectory 'launcher.log') -Value ((Get-Date -Format o) + ' Application window opened.') -Encoding UTF8
    }
} catch {
    $message = $_.Exception.Message
    try { New-Item -ItemType Directory -Path $localDirectory -Force | Out-Null; Add-Content -LiteralPath (Join-Path $localDirectory 'launcher-error.log') -Value ((Get-Date -Format o) + ' ' + $message) -Encoding UTF8 } catch { }
    if (-not $NoBrowser) {
        try { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show(('Could not open Lokal.' + [Environment]::NewLine + [Environment]::NewLine + $message), 'Lokal', 'OK', 'Error') | Out-Null } catch { }
    }
    Write-Error $message -ErrorAction Continue
    exit 1
}
