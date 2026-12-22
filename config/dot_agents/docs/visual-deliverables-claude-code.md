---
type: "Procedure"
title: "Showing visual deliverables in Claude Code"
description: "Publish a visual deliverable from Claude Code as a private artifact page through the claude-artifacts MCP server, choosing between the Design type and a plain page, and recognize an unavailable route."
---

# Showing visual deliverables in Claude Code

Use this procedure in Claude Code when [Showing visual deliverables](./visual-deliverables.md) says a deliverable is visual and may go on a page. That guide owns when this applies, what may go on a page, how to present the URL and the local-file fallback.

The route was observed with Claude Code 2.1.351 on 2026-12-21. The plain-page route was exercised: a page was published, then opened in a signed-in browser, where HTML, CSS, JavaScript and images rendered. The Design type (`create_from_type`) was not exercised; follow its route as `mcp__claude-artifacts__guide` and `describe_type` direct, and say plainly if it fails. Recheck the route after upgrading Claude Code.

## Publish a page

Publish through the `claude-artifacts` MCP server, `mcp__claude-artifacts__*`. Claude Code's built-in `Artifact` tool and Claude Docs are not routes.

When these tools are deferred, load their schemas with ToolSearch. A deferred tool is not an unavailable route.

Call `mcp__claude-artifacts__guide` before writing a page, and follow what it says about pages. Intent and topic are separate calls:

- with `intent`, before each new artifact: `design` for a UI design option, including a mockup of a dashboard, `other` for everything else;
- with `topic: pages`, before the first publish;
- with `topic: design`, before designing or restyling a page;
- with `topic: diagrams`, before drawing a diagram.

Choose the kind of page:

- **UI design option or mockup.** A design or mockup of a screen, including a dashboard layout, is a UI design option. Use the Design type. Create it with `create_from_type`, following the `mcp__claude-artifacts__guide` answer for the Design type, which may name the type's slug directly. Call `list_types` or `describe_type` only when that answer or `create_from_type` says to. Edit its content files with `publish_files`, or with `edit_version` and `path`, and read them with `read_file`. Its instructions may also call `list_artifacts`, `upload_asset`, `copy_file`, `copy_asset` and `read_asset`.
- **Everything else.** Use a plain page, including for a working chart, dashboard or data page, diagrams and reports. When the `intent` answer names any other type (Data, Whiteboard, Docs, Sheets, Slides or another), publish a plain page instead and do not use that type.

For a plain page, write the page files in a working or scratch folder. Publish them with `publish_files`, or with `publish_version` for a single document. A page has one HTML entry point, plus any files it loads by relative path (CSS, JavaScript and images all worked). Scripts come only from the server's CDN allowlist, and a page makes no external fetch.

A plain page is self-contained. Read `describe_capabilities` only to learn what a page cannot do. Never declare capabilities (`read_declaration`, `declare_capabilities`) or use `db_*`; tell the human what is unavailable instead.

## Update a page

To change a page, use `edit_version`, or republish with `slug` and `base_version`. The URL stays the same. Update only an artifact this session created, or one that `get_artifact` shows as `read: "owner"`. Any other artifact needs the human's request. Read the page's comments with `read_comments`.

## URL and visibility

Visibility starts owner-only, and only the owner can share a page from claude.ai. Give the page's own URL as the artifact tools return it for the page you published. It was observed as `https://claude.ai/artifact/<id>`.

## When the route is unavailable

The route is unavailable when no `mcp__claude-artifacts__*` tool is loaded and ToolSearch finds none, when the session was started with `claude -p` and the tools are denied, or when a publish fails. Then follow the fallback in [Showing visual deliverables](./visual-deliverables.md#when-the-route-is-unavailable).
