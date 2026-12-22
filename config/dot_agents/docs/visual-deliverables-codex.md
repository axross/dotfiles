---
type: "Procedure"
title: "Showing visual deliverables in Codex"
description: "Publish a visual deliverable from Codex as a private ChatGPT Space Page, create it in the personal scope with one HTML fragment, and recognize an unavailable route or a half-created page."
---

# Showing visual deliverables in Codex

Use this procedure in Codex when [Showing visual deliverables](./visual-deliverables.md) says a deliverable is visual and may go on a page. That guide owns when this applies, what may go on a page, how to present the URL and the local-file fallback.

The route was observed with codex-cli 0.178.0 and the Pages plugin 0.1.50 on 2026-12-21, and it was exercised: a page was published, then opened in a signed-in browser, where HTML, CSS, JavaScript and images rendered. Recheck the route after upgrading Codex or the plugin.

## Publish a page

Publish a ChatGPT Space Page. Load the Pages plugin's `pages:write-page` skill and the Visualize skill it defers to for the HTML rules before the first page.

A Pages tool that has not been loaded yet (deferred tool discovery) is not an unavailable route. Discover and load it before falling back.

1. Call `mcp__codex_apps__chatgpt_space_create_page` with no parent page and no Space. Confirm the result reports `drive_scope=personal`. If it does not report `drive_scope=personal`, the page already exists: add no content to it, tell the human in an ordinary message that an empty page was created, giving its URL as returned, and build a local file instead.
2. Call `mcp__codex_apps__chatgpt_space_create_page_visualization` with one HTML fragment of at most 256 KiB, as the Page-delivery workflow in `write-page` directs:
   - no `<!doctype>`, `<html>`, `<head>` or `<body>`;
   - CSS and JavaScript inline, because the embed takes one HTML string and a relative file does not load;
   - images as inline SVG or `data:` URIs;
   - scripts only from the Visualize CDN allowlist, and no `fetch`.

## URL and visibility

Give the page's own URL as the Pages tools return it for the page that `chatgpt_space_create_page` created. It was observed as `https://chatgpt.com/space/page_<hex>`. A new page is private to the account, with no shares.

Changing an existing page was not exercised in the trials. To change a page, create a new page through the same steps (no parent, no Space, `drive_scope=personal` confirmed) and give its URL. This rule overrides the `pages:write-page` skill's in-place block replacement (`create_page_visualization` with `page_id` and `replace_block`), so do not use that. Update only a page this session created. Any other page needs the human's request. Never call a tool that changes a page's sharing.

## Routes not to use

Never use Sites, Visualize's inline-chat output or the `artifact` feature flag (`--enable artifact`) for this purpose. Sites deploys every change to production, and its hosting billing is planned from 2027-02-01. The other two returned no URL.

## When the route is unavailable

The route is unavailable when no Pages tool is found after discovery, when the plugin is missing, or when a call fails. Then follow the fallback in [Showing visual deliverables](./visual-deliverables.md#when-the-route-is-unavailable).

A failure after `chatgpt_space_create_page` returned means an empty page already exists, so do not say that nothing was published. Say that an empty page exists and give its URL as returned, in an ordinary message; add no content to it.
