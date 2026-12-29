# Add to a finished site

Read [site-system.md](site-system.md) first: every rule in it holds here too.

Run these as `node <package>/scripts/palate.mjs <command> --project <site>`. The site's own copy is as old as the site.

Claude Code's hooks check a finished site for you. In Codex, build it and run these yourself: `keep --event start`, `system guide` before adding anything, `keep --event edit` after an edit, `keep --event publish` before it goes live.

- **First,** before adding a page, section or part: `system guide` prints what the site is made of. A new page matches the middle of its siblings and has a scene of its own; `system compare --page <route>` measures that.
- **A new part:** put it in the style guide with every state, then use it.
- **A new colour or size:** `system add` names it, checks it can be read and shows it in the guide: `--input` a file with `{"name":"Red","colour":"#c8102e"}` or `{"name":"Poster","size":"8rem"}`. A value for one place only is added with `"once":"<why>"`.
- **A different value:** change the token. Every page follows.
- **When you finish:** `keep --event edit`, and `--event publish` before it goes live. It writes only in CSS and lists the rest. Keep what the owner asked for, by the route it names; quietly match what you chose.

What was already on an older site is recorded once and not held against later edits. On a live site, only what changed since it last passed can stop `verify`.

