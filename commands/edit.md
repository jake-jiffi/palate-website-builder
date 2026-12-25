---
description: Change existing copy in plain language. Finds the right file, edits it, checks only what moved.
argument-hint: "[what to change, e.g. \"the homepage hero should lead with the 20-year guarantee\"]"
---

This is for a project with `palate.project.json`, here or in a parent folder. If that file is broken or unsupported, say so and change nothing. Any other site: follow `references/older-sites/edit.md` in the plugin folder instead of this page.

The plugin folder is `${CLAUDE_PLUGIN_ROOT}`. If that's a name and not a path, it's the nearest folder above this file that holds `scripts/`. Below, `palate` means `node "<plugin folder>/scripts/palate.mjs"`, and every command takes `--project <site>`.

The request is whatever came with this command. If nothing did, ask what to change.

Read the "Always" list in `SKILL.md` first: it covers the facts, sales and test messages.

Make the change where the words or the look really live, and nowhere else. For opening hours, a price, a phone number or any other fact, follow `commands/fact.md` in the plugin folder: `palate fact` changes every place that says it, including what search engines read. For anything beyond words, run `palate system guide` first and use what it lists, keeping to what `everyPage` says the pages share. A colour or size the owner asks for by name ("can the button be red") is theirs to have: if the site has a close one, use it and say so; if they want a new one, add it with `system add` and change it where the style guide sets it, so every button follows. When you finish, run `palate keep --event edit`, tell the owner anything it says to tell them, and fix the rest yourself. Preserve working journeys and normal motion.
