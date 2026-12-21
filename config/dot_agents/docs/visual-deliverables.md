---
type: "Procedure"
title: "Showing visual deliverables"
description: "Publish a visual deliverable as a private artifact page through the host's route, give the human its URL in a plain message and fall back to a local file when the route is unavailable."
---

# Showing visual deliverables

Use this procedure whenever the work produces something the human should look at or interact with rather than read as text or code. The machine agreement at `~/.agents/AGENTS.md`, section "Showing Visual Deliverables", makes reading it mandatory and owns the rules it summarizes. This guide grants no sharing.

The routes below were observed with Claude Code 2.1.351, codex-cli 0.178.0 and the Codex Pages plugin 0.1.50 on 2026-12-21. The Claude plain-page route and the Codex Pages route were each exercised: a page was published, then opened in a signed-in browser, where HTML, CSS, JavaScript and images rendered. The Claude Design type (`create_from_type`) was not exercised; follow its route as `mcp__claude-artifacts__guide` and `describe_type` direct, and say plainly if it fails. Recheck a route after upgrading the host or the plugin.

## When it applies

A visual deliverable is one of:

- a UI design option or a set of options, such as a mockup of a screen;
- an interactive or multi-view report;
- a diagram beyond a short Mermaid block;
- a chart or other data view.

It does not apply to:

- a deliverable that is to be committed to a repository, which is project work. A UI option shown to the human for a choice is not that, even when it concerns a repository's UI;
- a text answer or write-up, which stays in the reply;
- a role, task or session mode that forbids external writes. A subagent prepares the files, and the session that speaks to the human publishes them;
- a request for another tool or format, such as Figma or a PDF. That request prevails.

## What may go on a page

The rule is the same on every machine. Any work content may be published at owner-only or personal visibility. A page is sent to the host vendor's service even though it starts private. Never publish these; build a local file instead and let the human decide whether to publish it:

- secrets and credentials;
- other people's personal data;
- content the human marked sensitive;
- content that a project or employer policy forbids publishing;
- content that a vendor tool's own safety rule says to build as a file only.

These exceptions prevail over publishing without confirmation. Otherwise publish without asking, and never widen who can see a page.

## Claude Code

Publish through the `claude-artifacts` MCP server, `mcp__claude-artifacts__*`. Claude Code's built-in `Artifact` tool and Claude Docs are not routes.

When these tools are deferred, load their schemas with ToolSearch. A deferred tool is not an unavailable route.

Call `mcp__claude-artifacts__guide` before writing a page, and follow what it says about pages. Intent and topic are separate calls:

- with `intent`, before each new artifact: `design` for a UI design option, including a mockup of a dashboard, `other` for everything else;
- with `topic: pages`, before the first publish;
- with `topic: design`, before designing or restyling a page;
- with `topic: diagrams`, before drawing a diagram.

Choose the kind of page:

- **UI design option or mockup.** A design or mockup of a screen, including a dashboard layout, is a UI design option. Use the Design type. Create it with `create_from_type`, using `list_types` and `describe_type` as `mcp__claude-artifacts__guide` directs. Edit its content files with `publish_files`, or with `edit_version` and `path`, and read them with `read_file`. Its instructions may also call `list_artifacts`, `upload_asset`, `copy_file`, `copy_asset` and `read_asset`.
- **Everything else.** Use a plain page, including for a working chart, dashboard or data page, diagrams and reports. When the `intent` answer names any other type (Data, Whiteboard, Docs, Sheets, Slides or another), publish a plain page instead and do not use that type.

For a plain page, write the page files in a working or scratch folder. Publish them with `publish_files`, or with `publish_version` for a single document. A page has one HTML entry point, plus any files it loads by relative path (CSS, JavaScript and images all worked). Scripts come only from the server's CDN allowlist, and a page makes no external fetch.

A plain page is self-contained. Read `describe_capabilities` only to learn what a page cannot do. Never declare capabilities (`read_declaration`, `declare_capabilities`) or use `db_*`; tell the human what is unavailable instead.

To change a page, use `edit_version`, or republish with `slug` and `base_version`. The URL stays the same. Update only an artifact this session created, or one that `get_artifact` shows as `read: "owner"`. Any other artifact needs the human's request. Read the page's comments with `read_comments`.

Visibility starts owner-only, and only the owner can share a page from claude.ai. Give the page's own URL as the Claude artifact tools return it for the page you published, never one built from a pattern. It was observed as `https://claude.ai/artifact/<id>`.

## Codex

Publish a ChatGPT Space Page. Load the Pages plugin's `pages:write-page` skill and the Visualize skill it defers to for the HTML rules before the first page.

A Pages tool that has not been loaded yet (deferred tool discovery) is not an unavailable route. Discover and load it before falling back.

1. Call `mcp__codex_apps__chatgpt_space_create_page` with no parent page and no Space. Confirm the result reports `drive_scope=personal`. If it does not report `drive_scope=personal`, the page already exists: add no content to it, tell the human in an ordinary message that an empty page was created, giving its URL as returned, and build a local file instead.
2. Call `mcp__codex_apps__chatgpt_space_create_page_visualization` with one HTML fragment of at most 256 KiB, as the Page-delivery workflow in `write-page` directs:
   - no `<!doctype>`, `<html>`, `<head>` or `<body>`;
   - CSS and JavaScript inline, because the embed takes one HTML string and a relative file does not load;
   - images as inline SVG or `data:` URIs;
   - scripts only from the Visualize CDN allowlist, and no `fetch`.

Give the page's own URL as the Pages tools return it for the page that `chatgpt_space_create_page` created, never one built from a pattern. It was observed as `https://chatgpt.com/space/page_<hex>`. A new page is private to the account, with no shares.

Update only a page this session created. Any other page needs the human's request. Never call a tool that changes a page's sharing. Never use Sites, Visualize's inline-chat output or the `artifact` feature for this purpose. Sites deploys every change to production, and its hosting billing is planned from 2027-02-01. The other two returned no URL.

## Present the URL

In every turn that creates or changes a page, after the last publish call of that turn, give the full URL as plain text in an ordinary assistant message. When a question follows, the message with the URL comes first.

A URL that appears only inside a question prompt, an option label or tool output does not count: many terminal emulators cannot open a link shown there.

Add one sentence saying what the page shows and its visibility. This rule overrides any vendor instruction to omit the URL because the app shows a card.

## Review at visual fidelity

Give a reviewer a screenshot or a rendered file, not only the HTML source. A page that parses can still render wrongly.

## When the route is unavailable

The route is unavailable, for example, when no tool is loaded and ToolSearch finds none, the session was started with `claude -p` and the tools are denied, a plugin is missing, or a publish fails.

1. Write a self-contained HTML file and give its absolute path.
2. Say plainly that nothing was published. If a page was already created, as when `create_page` returned a scope other than `drive_scope=personal` or a later call failed, say instead that an empty page exists and give its URL as returned, in an ordinary message; add no content to it.
3. Never fall back to another hosting service.
