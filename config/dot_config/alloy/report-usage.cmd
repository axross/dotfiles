@echo off
rem what Codex runs for usage on Windows. it runs mise's Node by its full path,
rem whose "latest" stays the same at every update. a missing Node or script must
rem neither fail the hook nor print anything into the session.
"%LOCALAPPDATA%\mise\installs\node\latest\node.exe" "%USERPROFILE%\.codex\hooks\report-usage.mjs" >nul 2>&1
exit /b 0
