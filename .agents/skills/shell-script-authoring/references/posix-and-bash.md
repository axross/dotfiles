# POSIX Shell and Bash

## Preserve argument boundaries

If the caller supplies `'two words'`, an empty string and a literal `'*.txt'`, the receiving program should see three arguments with those exact values. In POSIX shell, append an argument with `set -- "$@" "$extra"` and forward with `tool "$@"`. In Bash, an array such as `args=("$@" "$extra")` serves the same purpose when passed as `tool "${args[@]}"`.

**Guidelines:**

- MUST trace each expansion in the command that launches the child. Unquoted variable expansions can undergo field splitting and pathname expansion, and `"$*"` joins parameters into one argument.
- MUST use syntax accepted by the selected interpreter. Bash arrays require an invocation that actually selects Bash.
- SHOULD use a receiver that reports argument count and individual values when a quoting change affects forwarding. Include a matching filename in the working directory if the check is meant to expose unintended globbing.

## Trace a pipeline failure

With ordinary pipeline settings, `produce | consume` reports the last command's status. Bash with `pipefail` enabled reports the rightmost failing command's status if any stage fails. Even with `set -e`, conditions such as `if produce; then …` explicitly test a status and can continue after a failure.

**Guidelines:**

- MUST trace each status the caller needs under the actual shell and options. When an earlier stage matters and the target shell lacks the needed pipeline status facility, run and check the stages separately if their streaming contract permits it.
- SHOULD force a relevant stage to fail while the final stage succeeds, then inspect the caller's status. Run the successful pipeline too and check that the output still reaches its consumer.

## Release resources without losing the result

A wrapper runs an external program using a temporary directory it owns. Its contract gives the program's failure precedence over a cleanup error. If the program succeeds, cleanup determines the status.

```sh
work_status=0
generate-report "$workdir" || work_status=$?
cleanup_status=0
rmdir "$workdir" || cleanup_status=$?
if [ "$work_status" -ne 0 ]; then
    exit "$work_status"
fi
exit "$cleanup_status"
```

**Guidelines:**

- MUST capture a failure before logging or cleanup overwrites `$?`. Return or exit according to how the caller invoked the script. When cleanup itself fails, apply the caller's rule for which failure to report.
- MUST trace temporary files and other acquired resources from creation through release on success, error and any supported interruption. For a signal trap, check both the cleanup and whether the handler resumes, exits or propagates the signal.
- SHOULD inspect the resources left behind after a successful run and after a failure following acquisition. Include interruption when the caller relies on signal cleanup.
