if (Get-Command starship -ErrorAction Ignore) {
  Invoke-Expression (&starship init powershell)
}
if (Get-Command mise -ErrorAction Ignore) {
  if ($PSVersionTable.PSVersion.Major -lt 7) {
    $env:MISE_PWSH_CHPWD_WARNING = '0'
  }
  (&mise activate pwsh) | Out-String | Invoke-Expression
}
