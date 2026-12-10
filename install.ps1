#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

# Guards exit with status 1 rather than throw, so callers can test $LASTEXITCODE.
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    [Console]::Error.WriteLine('error: install.ps1 requires Windows.')
    exit 1
}
$marker = Join-Path $HOME '.dotfiles-profile'
if (-not (Test-Path -LiteralPath $marker -PathType Leaf) -or
    # [string] turns an empty file's missing output into '', which the match rejects.
    [string](Get-Content -LiteralPath $marker -Raw) -cnotmatch '^axpc(?:\r?\n)?\z') {
    [Console]::Error.WriteLine("error: write axpc to $marker with Set-Content -Encoding ascii.")
    exit 1
}
# Run python rather than only finding it: the Microsoft Store alias is on PATH
# but exits 9009 instead of starting Python.
$pythonWorks = $false
if (Get-Command python -CommandType Application -ErrorAction SilentlyContinue) {
    # Windows PowerShell 5.1 turns redirected native stderr into errors, which Stop would throw.
    $ErrorActionPreference = 'Continue'
    try {
        & python -c 'import sys' 2>$null
        $pythonWorks = $LASTEXITCODE -eq 0
    } catch {
        $pythonWorks = $false
    } finally {
        $ErrorActionPreference = 'Stop'
    }
}
if (-not $pythonWorks) {
    [Console]::Error.WriteLine('error: a working python is not on PATH; see the Windows setup in docs/setting-up-a-machine.md.')
    exit 1
}

$previousDotfilesProfile = $env:DOTFILES_PROFILE
Push-Location -LiteralPath $PSScriptRoot
try {
    & git submodule sync --quiet --recursive -- dotbot
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & git submodule update --init --recursive -- dotbot
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $env:DOTFILES_PROFILE = 'axpc'
    $plugins = @(
        '--disable-built-in-plugins'
        '--plugin', 'dotbot-plugins/conditions'
        '--plugin', 'dotbot-plugins/if_platform'
        '--plugin', 'dotbot-plugins/if_profile'
    )
    & python -B dotbot/bin/dotbot @plugins -d $PSScriptRoot -c install.conf.yaml --exit-on-failure @args
    exit $LASTEXITCODE
} finally {
    $env:DOTFILES_PROFILE = $previousDotfilesProfile
    Pop-Location
}
