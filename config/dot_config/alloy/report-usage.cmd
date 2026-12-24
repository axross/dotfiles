@echo off
rem what Codex runs for usage on Windows. it runs mise's Node by its full path,
rem whose "latest" stays the same at every update. a missing Node or script must
rem neither fail the hook nor print anything into the session. the variable is
rem a second guard against a program of the working folder, which is the
rem session's repository: the script starts git and gh by their full paths.
set "NoDefaultCurrentDirectoryInExePath=1"
"%LOCALAPPDATA%\mise\installs\node\latest\node.exe" "%USERPROFILE%\.codex\hooks\report-usage.mjs" >nul 2>&1
exit /b 0
