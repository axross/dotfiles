---
name: shell-script-authoring
description: Writing or reviewing POSIX shell, Bash and PowerShell scripts that pass arguments to other programs, propagate failures or clean up resources. Use when a wrapper splits a path containing spaces, a pipeline hides a failure or a script leaves a temporary file behind. Workflow authoring owns job conditions. Application security owns trust-boundary decisions, and code maintainability owns shared structure and naming. Covers interpreter selection, native process status and checks at the caller boundary.
user-invocable: false
---

# Shell Script Authoring

Use this skill when you write or review a script, including a shell fragment embedded in a build or workflow. Follow one invocation from the actual caller to its child processes and back. The invocation determines which interpreter parses the text and which results the caller observes.

The key words "MUST", "MUST NOT", "REQUIRED", "SHALL", "SHALL NOT", "SHOULD", "SHOULD NOT", "RECOMMENDED", "MAY", and "OPTIONAL" in this document are to be interpreted as described in [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119.html).

## Establish the caller's contract

A launcher that runs `sh task.sh` selects `sh` even if the shebang names Bash. Sourcing a file can also expose changes to the caller's directory, variables and options. A passing check under the author's interactive shell establishes little about either invocation.

**Guidelines:**

- MUST identify the launch command, interpreter, relevant options and execution context from the caller. Use the consuming project's runner policy and supported platforms.
- MUST trace the changed inputs to the argument values the child receives, then follow success, failure and any cleanup back to the caller. Identify which status, output streams, files or shell state the caller relies on.
- MUST use the project's documented checks and linter versions. Follow its software development verification guidance when available. Otherwise select a case that distinguishes the intended result from the defect and a case that preserves existing behavior. Review the actual invocation and expected versus observed results, and identify untested paths.
- SHOULD consult the project's application-security guidance when data crosses a trust boundary and its code-maintainability guidance when a change affects naming or shared structure. If those resources are absent, apply the project's policy and record any unresolved decision alongside the script evidence.

## POSIX shell and Bash

See [posix-and-bash.md](./references/posix-and-bash.md) for:

- forwarding positional parameters or building a Bash argument array
- deciding which command determines a pipeline's status and which cleanup runs after a failure or signal

## PowerShell

See [powershell.md](./references/powershell.md) for:

- passing arguments from a PowerShell script to a native executable
- distinguishing cmdlet errors from native exit codes and verifying a wrapper through a separate calling process
