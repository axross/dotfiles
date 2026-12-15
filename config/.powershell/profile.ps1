# These lines come first, so that an error in a tool activation below cannot skip them.
# Rex (REX_BLOCK is set in every terminal it opens) gets Claude Code's classic TUI,
# which the managed settings' "tui": "fullscreen" would otherwise override.
if ($env:REX_BLOCK) { $env:CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN = '1' }
# Repaint every cell on every frame, so that fullscreen Claude Code leaves no stale text
# fragments in Windows Terminal and other ConPTY hosts.
$env:CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT = '1'

if (Get-Command starship -ErrorAction Ignore) {
  Invoke-Expression (&starship init powershell)
}
if (Get-Command mise -ErrorAction Ignore) {
  if ($PSVersionTable.PSVersion.Major -lt 7) {
    $env:MISE_PWSH_CHPWD_WARNING = '0'
  }
  (&mise activate pwsh) | Out-String | Invoke-Expression
}
