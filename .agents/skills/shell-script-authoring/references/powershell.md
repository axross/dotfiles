# PowerShell

## Native arguments and failure

PowerShell binds parameters for cmdlets and constructs a native invocation for an executable. A cmdlet can emit a non-terminating error. A native program can exit with a nonzero code that a wrapper must explicitly pass back to its own caller. Native argument handling also depends on the PowerShell version, platform and target executable. [PowerShell argument parsing](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_parsing)

**Guidelines:**

- MUST identify whether each call targets a cmdlet, script or native program. When forwarding a variable-length argument list to a native program, preserve each element and splat the array at invocation. Verify values whose representation matters on the supported host.
- MUST capture `$LASTEXITCODE` immediately after a successfully launched native command when the caller needs its numeric status. Handle launch errors separately because a command that never started supplies no exit code.
- MUST trace the configured error behavior. For a cmdlet whose failure should enter a `catch`, check that the error is terminating. For a wrapper process, verify that the parent receives the required exit code after logging or `finally` cleanup.

## Walkthrough of a wrapper change

A caller invokes `wrapper.ps1` with the arguments `'two words'` and `'last'`. Its contract forwards both to a native program and returns that program's exit code. This example assumes `python` starts successfully and a nonzero native exit code does not raise a terminating PowerShell error. Place this `probe.py` beside the wrapper. It prints the received argument vector as JSON and lets the test select a success or failure exit code.

```python
import json
import os
import sys

print(json.dumps(sys.argv[1:]))
sys.exit(int(os.environ["PROBE_EXIT"]))
```

A proposed wrapper splits each input again and finishes with a success exit.

```powershell
$forwarded = $args -split ' '
& python "$PSScriptRoot/probe.py" @forwarded
exit 0
```

Reject this change. The probe would receive `["two", "words", "last"]`, and the parent would receive `0` even when the probe exits with `23`. The corrected wrapper forwards the original arguments and exits with the captured status.

```powershell
& python "$PSScriptRoot/probe.py" @args
$childStatus = $LASTEXITCODE
exit $childStatus
```

**Guidelines:**

- MUST run the check from the parent process with the supported PowerShell launcher. For example, set `$env:PROBE_EXIT = '23'`, run `pwsh -NoProfile -File ./wrapper.ps1 'two words' 'last'`, then inspect `$LASTEXITCODE` in that parent.
- MUST verify both observations before accepting the correction. The probe should print `["two words", "last"]` and the caller should receive `23`. Repeat with `PROBE_EXIT` set to `0` and expect the same two arguments and a successful exit.
