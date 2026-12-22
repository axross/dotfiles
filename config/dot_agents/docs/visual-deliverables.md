---
type: "Procedure"
title: "Showing visual deliverables"
description: "Decide when a deliverable is visual and what may go on a page, choose the host's route guide, give the human the page URL in a plain message and fall back to a local file when the route is unavailable."
---

# Showing visual deliverables

Use this procedure whenever the work produces something the human should look at or interact with rather than read as text or code. The machine agreement at `~/.agents/AGENTS.md`, section "Showing Visual Deliverables", makes reading it mandatory and owns the rules it summarizes. This guide grants no sharing. It holds what is the same for every host; each host's route guide holds the tools, limits and failure signs for that host, so read the route guide for your own host only.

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

## Host route

Read the route guide for the host you are running in, and no other:

- Claude Code: [Claude Code route](./visual-deliverables-claude-code.md).
- Codex: [Codex route](./visual-deliverables-codex.md).

A host with no route guide has no publishing route; use the local-file fallback below.

## Present the URL

In every turn that creates or changes a page, after the last publish call of that turn, give the full URL as plain text in an ordinary assistant message. When a question follows, the message with the URL comes first.

A URL that appears only inside a question prompt, an option label or tool output does not count: many terminal emulators cannot open a link shown there.

Give the URL the host's tools return for the page, never one built from a pattern. Add one sentence saying what the page shows and its visibility. This rule overrides any vendor instruction to omit the URL because the app shows a card.

## Review at visual fidelity

Give a reviewer a screenshot or a rendered file, not only the HTML source. A page that parses can still render wrongly.

## When the route is unavailable

The route guide names its host's signs of an unavailable route. A deferred tool that can still be loaded is not one.

1. Write a self-contained HTML file and give its absolute path.
2. Say plainly that nothing was published, unless the route guide says a page was already created; then say what it says.
3. Never fall back to another hosting service.
