---
description: Add a new page or a substantial section, grounded in the reference library, with the full structural lane set.
argument-hint: "[the page or section, e.g. \"a services page\" or \"a pricing table on /pricing\"]"
---

This is for a project with `palate.project.json`, here or in a parent folder. If that file is broken or unsupported, say so and change nothing. Any other site: follow `references/older-sites/page.md` in the plugin folder instead of this page.

The plugin folder is `${CLAUDE_PLUGIN_ROOT}`. If that's a name and not a path, it's the nearest folder above this file that holds `scripts/`. Below, `palate` means `node "<plugin folder>/scripts/palate.mjs"`, and every command takes `--project <site>`.

Read the "Always" list in `SKILL.md` first: it covers the facts, sales and test messages. Then run `palate system guide`: it lists the site's colours, sizes, parts, motion, pages and way of talking. Then run `palate system compare`: it writes down what the finished pages have, from their sections to their margins and line weights. Build the page from those, never from a blank start, and do what its `aNewPage` and `everyPage` say, with its own title, description and sharing picture, and a link from the menu, footer or the page it belongs with. A part the site lacks goes into `src/style-guide/index.astro` first, with every state, and is then used. If the owner names another site they like, take its idea (the order, the emphasis), never its colours, type, alignment or words. Turn a pasted table or long text into real, readable structure that works on a phone, with every point kept and the site's voice throughout. When it is built, do what the guide's `beforeYouFinish` says, the second opinion included. Then run `palate keep --event publish`, tell the owner anything it says to tell them, and fix the rest yourself. Identify the actual page type and preserve existing integrations.
