param([Parameter(Mandatory=$true)][string]$WorkbookPath)
$ErrorActionPreference='Stop'
$taskPath=(Resolve-Path -LiteralPath $WorkbookPath).ProviderPath
if ([IO.Path]::GetExtension($taskPath) -ne '.xlsx') { throw 'Only Excel workbook documents can be opened.' }
Add-Type -Path (Join-Path $PSScriptRoot 'FinanceWorkbookInterop.cs')
$taskRunningBook = [LokalRunningWorkbook]::Find($taskPath)
if ($taskRunningBook) {
    try {
        # Never reopen, save, close, or replace an existing editing session.
        $taskRunningBook.Activate()
        $taskApplication = $taskRunningBook.Application
        $taskApplication.Visible = $true
        $taskBookWindow = $taskRunningBook.Windows.Item(1)
        $taskBookWindow.Visible = $true
        if ($taskBookWindow.WindowState -eq -4140) { $taskBookWindow.WindowState = -4143 }
        $taskBookWindow.Activate()
    } catch {
        # Excel rejects automation while a cell is being edited or a modal is open.
        [Console]::Error.WriteLine('LOKAL_EXCEL_BUSY')
        exit 24
    } finally {
        if ($taskBookWindow) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($taskBookWindow) }
        if ($taskApplication) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($taskApplication) }
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($taskRunningBook)
    }
    exit 0
}
$taskOwnerFile = Join-Path ([IO.Path]::GetDirectoryName($taskPath)) ('~$' + [IO.Path]::GetFileName($taskPath))
if (Test-Path -LiteralPath $taskOwnerFile) {
    # An active or stale Excel owner file must never be deleted automatically.
    [Console]::Error.WriteLine('LOKAL_WORKBOOK_IN_USE')
    exit 23
}
$taskExcelPath = $null
$taskRegistryKeys = @(
    'Registry::HKEY_LOCAL_MACHINE\Software\Microsoft\Windows\CurrentVersion\App Paths\excel.exe',
    'Registry::HKEY_LOCAL_MACHINE\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\excel.exe',
    'Registry::HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\App Paths\excel.exe'
)
foreach ($taskRegistryKey in $taskRegistryKeys) {
    try {
        $taskCandidate = (Get-Item -LiteralPath $taskRegistryKey -ErrorAction Stop).GetValue('')
        if ($taskCandidate -and (Test-Path -LiteralPath $taskCandidate -PathType Leaf)) {
            $taskExcelPath = $taskCandidate
            break
        }
    } catch { }
}
if ($taskExcelPath) {
    # The document window is intentionally visible; the calling helper stays hidden.
    Start-Process -FilePath $taskExcelPath -ArgumentList @('/e', ('"{0}"' -f $taskPath))
} else {
    Start-Process -FilePath $taskPath
}
# Hold the request until Excel has claimed the file, avoiding a rapid second launch.
$taskDeadline = [DateTime]::UtcNow.AddSeconds(5)
while ([DateTime]::UtcNow -lt $taskDeadline -and -not (Test-Path -LiteralPath $taskOwnerFile)) {
    Start-Sleep -Milliseconds 200
}
