---
description: Run the contribution contract over what changed, heal what is mechanically fixable, and return one verdict.
argument-hint: "[files...] (defaults to the working tree diff)"
---

This is for a project with `palate.project.json`, here or in a parent folder. If that file is broken or unsupported, say so and change nothing. Any other site: follow `references/older-sites/check.md` in the plugin folder instead of this page.

The plugin folder is `${CLAUDE_PLUGIN_ROOT}`. If that's a name and not a path, it's the nearest folder above this file that holds `scripts/`. Below, `palate` means `node "<plugin folder>/scripts/palate.mjs"`, and every command takes `--project <site>`.

1. In the project, run `npm run build`, then `palate audit details` and `palate system check`. That's the plugin's copy, because the site's own only knows the rules it was made with.
2. Fix what stops the site going live, at its cause. Build and run both again until nothing does.
3. What the audit lists as new since the site was made doesn't stop it. If the person asked you to fix what the check finds, fix those too. Otherwise say what they are and offer.
4. Tell the person what was wrong, why it mattered and what you changed, in the audit's own words and without the names it lists for exceptions.

An exception is only for something the person has agreed to. Add it to `.palate/audit-exceptions.json` as `{"exceptions":[{"check":"<name>","page":"/thanks/","reason":"<their reason>","expires":"YYYY-MM-DD"}]}`. For a phone number or email, add `"about":"<that number>"`, so it excuses that one only. It lasts a year at most, and nothing that hides the site can be excused.

In the project, `node scripts/palate.mjs verify --check` only says whether a full verification is on record.
