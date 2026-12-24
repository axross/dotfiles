# Build and CI

Diagnose and maintain the repository's one workflow, the Claude CI review. The repository has no other CI, no build pipeline and no self-hosted runner.

- [Claude CI review adapter](./claude-review-adapter.md) — Check the trusted target, the prepared diffs, the reviewer's assignment and tools, credential exposure, usage records and local regression checks, or diagnose a missing review.
- [Secrets](./secrets.md) — The repository secrets and variables the workflow reads, what is verified about their setup and what to check when no review appears.
