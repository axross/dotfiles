# Codex SessionStart and SubagentStart hook. it sends the local Alloy the event
# kind, the thread ID, the session it belongs to, the repository name and, for a
# subagent, its type, so that Codex records can be counted by repository.
# nothing else is sent.
#
# a hook must not disturb the session: it prints nothing and always exits 0.
# it runs under Windows PowerShell 5.1 and PowerShell 7, so keep it ASCII.

# git writes to stderr when there is no origin; that is not a failure here.
$ErrorActionPreference = 'SilentlyContinue'

# the lowercased last segment of a remote URL, without ".git". empty for a local
# path, which names a directory on this machine.
function Get-RepositoryName([string] $Url) {
    $Url = $Url.TrimEnd('/')
    if (-not $Url -or $Url -match '^(?:[\\/.~]|file:)') { return '' }
    if ($Url -match '://') {
        if ($Url -notmatch '://[^/]*/') { return '' }
    }
    elseif ($Url -notmatch '^[^/\\:]{2,}:') {
        # not the scp form, host:path. one letter before the colon is a drive.
        return ''
    }
    $name = ($Url -split '[/:]')[-1].ToLowerInvariant() -replace '\.git$', ''
    if ($name -cnotmatch '^[a-z0-9_.-]{1,100}$' -or $name -notmatch '[a-z0-9]') { return '' }
    return $name
}

try {
    # Codex writes UTF-8, which [Console]::In would read in the console code page.
    $reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
    $payload = $reader.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
    $hookEvent = [string] $payload.hook_event_name
    if ($hookEvent -cne 'SessionStart' -and $hookEvent -cne 'SubagentStart') { exit 0 }
    # agent_id is the subagent's own thread; session_id stays the parent's there.
    $isSubagent = $hookEvent -ceq 'SubagentStart'
    $session = [string] $payload.session_id
    $thread = if ($isSubagent) { [string] $payload.agent_id } else { [string] $payload.session_id }
    $kind = if ($isSubagent) { [string] $payload.agent_type } else { '' }
    $name = ''
    if ($payload.cwd -and (Test-Path -LiteralPath $payload.cwd -PathType Container)) {
        $env:GIT_OPTIONAL_LOCKS = '0'
        $origin = & git -C $payload.cwd remote get-url origin 2>$null
        if ($LASTEXITCODE -eq 0) { $name = Get-RepositoryName ([string] $origin) }
    }

    if ($thread -and ($name -or $kind)) {
        $attributes = @(
            @{ key = 'event.name'; value = @{ stringValue = $hookEvent } }
            @{ key = 'conversation.id'; value = @{ stringValue = $thread } }
            if ($session) { @{ key = 'session.id'; value = @{ stringValue = $session } } }
            if ($name) { @{ key = 'repository'; value = @{ stringValue = $name } } }
            if ($kind) { @{ key = 'agent_type'; value = @{ stringValue = $kind } } }
        )
        $record = @{
            timeUnixNano = '{0}000000' -f [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            attributes   = $attributes
        }
        $body = @{ resourceLogs = @(@{ scopeLogs = @(@{ logRecords = @($record) }) }) } |
            ConvertTo-Json -Depth 10 -Compress
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)

        # the override exists for tests. the destination stays on loopback.
        $port = 43180
        if ($env:AGENT_USAGE_PORT -match '^[0-9]+$') { $port = [int] $env:AGENT_USAGE_PORT }
        $request = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$port/v1/logs")
        $request.Method = 'POST'
        $request.ContentType = 'application/json'
        $request.Proxy = $null
        $request.Timeout = 2000
        $request.ReadWriteTimeout = 2000
        $stream = $request.GetRequestStream()
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Close()
        $request.GetResponse().Close()
    }
}
catch {
    # Alloy being stopped is normal. there is nothing to tell the session.
}
exit 0
