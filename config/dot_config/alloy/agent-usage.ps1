#Requires -Version 7

<#
.SYNOPSIS
owner commands for agent usage telemetry on Windows.

.DESCRIPTION
register     start Alloy now and at every logon, without elevation
start        start a registered Alloy again
stop         stop it until the next start or logon
status       say whether it is registered and running, whether the task's
             executable still exists and whether the package's own service
             is disabled
unregister   stop it and remove the logon task
hook-add     add the Codex hooks to hooks.json
hook-remove  remove those hooks again
run          what the logon task calls: check the credential, then run Alloy.
             a refusal and what Alloy writes to stderr go to
             %LOCALAPPDATA%\agent-usage-alloy\alloy.log, new at each start.
             a refusal exits 0, so that the task does not start it again; an
             Alloy that fails passes its exit code on

hook-add and hook-remove take another hooks.json as an optional argument.
#>

param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('register', 'start', 'stop', 'status', 'unregister', 'run', 'hook-add', 'hook-remove')]
    [string] $Command,

    [Parameter(Position = 1)]
    [string] $Path
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$taskName = 'agent-usage-alloy'
$config = Join-Path $HOME '.config' 'alloy' 'config.alloy'
$credential = Join-Path $HOME '.config' 'alloy' 'grafana-cloud.json'
# what Codex runs for usage; it runs mise's Node.
$usageHook = Join-Path $HOME '.config' 'alloy' 'report-usage.cmd'

function Assert-Credential {
    if (-not (Test-Path -LiteralPath $credential -PathType Leaf)) { throw "$credential does not exist" }
    # ConvertFrom-Json takes comments, trailing commas, single quotes and a byte
    # order mark, all of which Alloy refuses. these bytes are read as Alloy does.
    $content = [System.Collections.Hashtable]::new([System.StringComparer]::Ordinal)
    try {
        $bytes = [System.IO.File]::ReadAllBytes($credential)
        $root = [System.Text.Json.JsonDocument]::Parse([System.ReadOnlyMemory[byte]] $bytes).RootElement
        foreach ($property in $root.EnumerateObject()) {
            if ($property.Value.ValueKind -eq 'String') { $content[$property.Name] = $property.Value.GetString() }
            else { $content[$property.Name] = $null }
        }
    }
    catch {
        # the parser's message can quote the file.
        throw "$credential is not a JSON object in UTF-8 without a byte order mark"
    }
    foreach ($key in 'endpoint', 'instance_id', 'token') {
        if (-not $content[$key]) {
            throw "$credential needs a non-empty $key string"
        }
    }
    if ($content['endpoint'] -cnotmatch '^https://') {
        throw "the endpoint in $credential does not start with https://"
    }
    $mine = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    # the current user, SYSTEM and Administrators.
    $allowed = $mine, 'S-1-5-18', 'S-1-5-32-544'
    $others = (Get-Acl -LiteralPath $credential).GetAccessRules(
        $true, $true, [System.Security.Principal.SecurityIdentifier]) |
        Where-Object { $_.IdentityReference.Value -notin $allowed }
    if ($others) { throw "$credential is readable by others; limit it to your account" }
}

function Get-AlloyPath {
    $alloy = Join-Path $env:ProgramFiles 'GrafanaLabs' 'Alloy' 'alloy-windows-amd64.exe'
    if (-not (Test-Path -LiteralPath $alloy)) {
        throw "$alloy is missing; install GrafanaLabs.Alloy with WinGet"
    }
    return $alloy
}

# only the processes that run this configuration, never the package's service.
function Get-OwnProcess {
    Get-CimInstance Win32_Process -Filter "Name = 'alloy-windows-amd64.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($config) }
}

function Stop-Alloy {
    if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $taskName
    }
    foreach ($process in @(Get-OwnProcess)) {
        $id = $process.ProcessId
        # the task stopping can end the process before this reaches it.
        Stop-Process -Id $id -ErrorAction SilentlyContinue
        Wait-Process -Id $id -Timeout 10 -ErrorAction SilentlyContinue
        if (Get-Process -Id $id -ErrorAction SilentlyContinue) { throw "Alloy process $id did not stop" }
    }
}

function Get-LogPath {
    Join-Path $env:LOCALAPPDATA $taskName 'alloy.log'
}

function Write-ServiceState {
    $service = Get-Service -Name 'Alloy' -ErrorAction SilentlyContinue
    if (-not $service) {
        'package service: not installed'
        return
    }
    "package service: startup $($service.StartType), $($service.Status)"
    if ($service.StartType -ne 'Disabled' -or $service.Status -ne 'Stopped') {
        'It runs as SYSTEM and is not used here. Disable it from an administrator PowerShell:'
        '  Set-Service -Name Alloy -StartupType Disabled; Stop-Service -Name Alloy'
    }
}

# the task has no window, so what goes wrong here is kept in a log.
function Invoke-Alloy {
    $storage = Join-Path $env:LOCALAPPDATA $taskName
    $log = Get-LogPath
    $null = New-Item -ItemType Directory -Force -Path $storage
    Set-Content -LiteralPath $log -Value $null
    try {
        Assert-Credential
        $alloy = Get-AlloyPath
    }
    catch {
        $refusal = "not starting Alloy: $($_.Exception.Message)"
        Add-Content -LiteralPath $log -Value $refusal
        [Console]::Error.WriteLine("agent-usage: $refusal")
        # exit 0 so that the task is not started again and again.
        exit 0
    }
    # PowerShell 7.0 and 7.1 stop on a redirected stderr line under 'Stop'.
    $ErrorActionPreference = 'Continue'
    & $alloy run $config --disable-reporting "--storage.path=$storage" --server.http.listen-addr=127.0.0.1:43181 2>> $log
    exit $LASTEXITCODE
}

function Register-Alloy {
    Assert-Credential
    $null = Get-AlloyPath
    if (-not (Test-Path -LiteralPath $config)) { throw "$config is missing; apply the dotfiles first" }
    # the task goes through "run", so the credential is checked at every start.
    $pwsh = Join-Path $PSHOME 'pwsh.exe'
    $script = Join-Path $HOME '.config' 'alloy' 'agent-usage.ps1'
    $arguments = '--headless "{0}" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "{1}" run' -f $pwsh, $script
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    # conhost --headless keeps a console window from opening at logon.
    $registration = @{
        TaskName  = $taskName
        Action    = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32' 'conhost.exe') -Argument $arguments
        Trigger   = New-ScheduledTaskTrigger -AtLogOn -User $user
        Principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
        Settings  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
            -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
        Force     = $true
    }
    Stop-Alloy
    Register-ScheduledTask @registration | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Write-ServiceState
}

function Write-Status {
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($task) { "registered: yes (task $taskName, $($task.State))" } else { 'registered: no' }
    # the task names the pwsh.exe that registered it, which an upgrade can move.
    if ($task -and $task.Actions[0].Arguments -match '"([^"]+)"' -and -not (Test-Path -LiteralPath $Matches[1])) {
        "the task starts $($Matches[1]), which no longer exists; run register again"
    }
    if (@(Get-OwnProcess).Count -gt 0) { 'running: yes' } else { "running: no (log: $(Get-LogPath))" }
    Write-ServiceState
}

# the handlers that hook-add appends, in order, each with its event.
function Get-HookEntry {
    $script = Join-Path $HOME '.codex' 'hooks' 'report-repository.ps1'
    $systemRoot = $env:SystemRoot ?? 'C:\Windows'
    $repository = "$systemRoot\System32\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File `"$script`""

    foreach ($name in 'SessionStart', 'SubagentStart') {
        @{ Event = $name; Handler = [ordered] @{ type = 'command'; command = $repository; timeout = 5 } }
    }
    foreach ($name in 'Stop', 'SubagentStop', 'SessionStart') {
        @{ Event = $name; Handler = [ordered] @{ type = 'command'; command = $usageHook; async = $true } }
    }
    foreach ($name in 'Interrupt', 'SessionEnd') {
        @{ Event = $name; Handler = [ordered] @{ type = 'command'; command = $usageHook; timeout = 3 } }
    }
}

# add our handlers to hooks.json, or remove them. other entries stay as they are,
# and the previous file is kept next to it. appending after existing entries
# keeps the positions that Codex's hook trust is keyed by.
function Edit-Hooks([switch] $Remove) {
    $file = if ($Path) { $Path } else {
        Join-Path ($env:CODEX_HOME ?? (Join-Path $HOME '.codex')) 'hooks.json'
    }
    $file = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($file)
    # Codex runs a hook under PowerShell or cmd, and only an unquoted path reads
    # the same in both.
    if (-not $Remove -and $usageHook -match '[\s&()^%!"''`$;,{}@=]') {
        throw "$usageHook would need quoting, which Codex's hook shells do not share; not editing $file"
    }

    $options = [System.Text.Json.JsonSerializerOptions]::new()
    $options.WriteIndented = $true
    $options.Encoder = [System.Text.Encodings.Web.JavaScriptEncoder]::UnsafeRelaxedJsonEscaping

    $isExisting = Test-Path -LiteralPath $file
    if ($isExisting) {
        if ((Get-Item -LiteralPath $file -Force).LinkType) { throw "$file is a link; not editing it" }
        try {
            $root = [System.Text.Json.Nodes.JsonNode]::Parse([System.IO.File]::ReadAllText($file))
            $before = $root.ToJsonString($options)
        }
        catch { throw "$file is not valid JSON; not editing it" }
    }
    else {
        if ($Remove) { "$file does not exist"; return }
        $root = [System.Text.Json.Nodes.JsonObject]::new()
        $before = ''
    }
    if ($root -isnot [System.Text.Json.Nodes.JsonObject]) { throw "$file is not a JSON object; not editing it" }

    if ($null -eq $root['hooks'] -and -not $Remove) {
        $root['hooks'] = [System.Text.Json.Nodes.JsonObject]::new()
    }
    $hooks = $root['hooks']
    if ($null -ne $hooks -and $hooks -isnot [System.Text.Json.Nodes.JsonObject]) {
        throw "$file does not have the expected shape; not editing it"
    }

    foreach ($entry in Get-HookEntry) {
        $name = $entry.Event
        $hook = $entry.Handler.command
        if ($null -eq $hooks) { break }
        if ($null -eq $hooks[$name]) {
            if ($Remove) { continue }
            $hooks[$name] = [System.Text.Json.Nodes.JsonArray]::new()
        }
        $groups = $hooks[$name]
        if ($groups -isnot [System.Text.Json.Nodes.JsonArray]) {
            throw "$file does not have the expected shape; not editing it"
        }

        $isFound = $false
        for ($group = $groups.Count - 1; $group -ge 0; $group--) {
            if ($groups[$group] -isnot [System.Text.Json.Nodes.JsonObject]) { continue }
            $handlers = $groups[$group]['hooks']
            if ($handlers -isnot [System.Text.Json.Nodes.JsonArray]) { continue }
            for ($index = $handlers.Count - 1; $index -ge 0; $index--) {
                $handler = $handlers[$index]
                if ($handler -isnot [System.Text.Json.Nodes.JsonObject]) { continue }
                if ("$($handler['type'])" -cne 'command' -or "$($handler['command'])" -cne $hook) { continue }
                $isFound = $true
                if ($Remove) {
                    $handlers.RemoveAt($index)
                    if ($handlers.Count -eq 0) { $groups.RemoveAt($group) }
                }
            }
        }

        if ($Remove) {
            if ($isFound -and $groups.Count -eq 0) { $null = $hooks.Remove($name) }
        }
        elseif (-not $isFound) {
            $addedGroup = @{ hooks = @($entry.Handler) } | ConvertTo-Json -Depth 5 -Compress
            $groups.Add([System.Text.Json.Nodes.JsonNode]::Parse($addedGroup))
        }
    }

    $after = $root.ToJsonString($options)
    if ($after -ceq $before) { "$file already is as wanted"; return }

    $directory = Split-Path -Parent $file
    $null = New-Item -ItemType Directory -Force -Path $directory
    $temporary = Join-Path $directory ([System.IO.Path]::GetRandomFileName())
    try {
        [System.IO.File]::WriteAllText($temporary, $after + "`n")
        # Replace keeps the file's access rules and writes the backup.
        if ($isExisting) { [System.IO.File]::Replace($temporary, $file, "$file.agent-usage.bak") }
        else { [System.IO.File]::Move($temporary, $file) }
    }
    finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
    "updated $file"
}

switch ($Command) {
    'register' { Register-Alloy }
    'start' {
        Assert-Credential
        Start-ScheduledTask -TaskName $taskName
    }
    'stop' { Stop-Alloy }
    'status' { Write-Status }
    'run' { Invoke-Alloy }
    'unregister' {
        Stop-Alloy
        if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
            Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
        }
    }
    'hook-add' {
        Edit-Hooks
        'Codex asks you to trust the new hooks the next time it starts.'
    }
    'hook-remove' { Edit-Hooks -Remove }
}
