@echo off
rem mise's "latest" stays the same path at every update. a missing Node or script
rem must neither fail the hook nor print anything into the session. the variable
rem is a second guard against a program of the working folder, which is the
rem session's repository: the script starts git and gh by their full paths.
set "NoDefaultCurrentDirectoryInExePath=1"
"%LOCALAPPDATA%\mise\installs\node\latest\node.exe" "%USERPROFILE%\.codex\hooks\report-usage.mjs" >nul 2>&1
exit /b 0
