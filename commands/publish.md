---
description: Check the change against the contract, heal what is fixable, then commit, deploy, re-baseline and log it.
argument-hint: "[what changed, one line] [--dir <path>] [--yes]"
---

This is for a project with `palate.project.json`, here or in a parent folder. If that file is broken or unsupported, say so and change nothing. Any other site: follow `references/older-sites/publish.md` in the plugin folder instead of this page.

The plugin folder is `${CLAUDE_PLUGIN_ROOT}`. If that's a name and not a path, it's the nearest folder above this file that holds `scripts/`. Below, `palate` means `node "<plugin folder>/scripts/palate.mjs"`, and every command takes `--project <site>`.

Follow `references/release.md` in the plugin folder, in its order. Going live needs the person's yes for this site. A local preview isn't a release, and neither is a new version of the plugin.
