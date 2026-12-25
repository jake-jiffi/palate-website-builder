---
name: palate-website-builder
description: Build and improve websites with Palate's real design reference library. Start with an existing website, brand guides or assets, an idea, or nothing prepared. Develop expressive, working Astro design options and carry the selected direction into a complete site. Motion is part of the normal experience. Recognise the product and preserve its customer journeys; use Shopify only for Shopify commerce or an explicit migration. Also maintain existing sites, manage site content and create brand packages.
---

# Palate website builder

Use whatever the person brings, study real sites in the Palate library, and show a working design early.

## Pick the route

Find out which project you're in before you change anything. A web address or folder of pictures is material for a new site, not a project. `<package>` is the nearest folder above this file that holds `scripts/`.

- **Explicit jury review or `/palate-website-builder:jury`:** follow [the jury entry point](commands/jury.md), on any codebase. It takes precedence over the legacy build route.
- **New site, or a rebuild in an empty folder:** read [live-build.md](references/live-build.md) and start with the package's `scripts/palate.mjs init`. Keep the old site's backend and linked apps.
- **A project with `palate.project.json` and `workflow: "live-design"`:** run its `node scripts/palate.mjs status` and carry on from there. Until it has been verified once, follow [live-build.md](references/live-build.md). After that, or once it's released or has a `.palate/keep/` folder, it's a finished site, whatever `status` says later: read [site-system.md](references/site-system.md) instead, and [release.md](references/release.md) to publish. Claude Code's hooks check a finished site for you. Codex may not, so there build it, then run these from the package yourself: `keep --event start` when you begin, `system guide` before you add anything, `keep --event edit` after an edit and `keep --event publish` before it goes live.
- **Existing local codebase without that marker, a brand package (BUILD BRAND), or legacy work asked for by name:** read [LEGACY.md](LEGACY.md) and follow its matching mode. Keep the stack, identity and integrations. For a legacy build chosen before any project exists, first run `node <package>/hooks/palate-manifest.mjs --init-legacy --project <folder>`.
- **A marker that is unknown, broken or conflicts with another:** say so and change nothing.

Read a file when its step comes up, once. The references these pages don't link to belong to older sites.

## Always

- **Movement is part of the design**, on phones too, with a considered version for people who ask for less. No trade is too quiet for it.
- **Show the first option as soon as it works**, then the others. Three different compositions unless the person says how many. The one they pick becomes the whole site, in the same code.
- **Say only what the client's material says.** No invented reviews, numbers, people, prices or terms, and nothing generated or bought that passes for their work. A sale the site can't take links to where it happens now, and a form that goes nowhere yet says so.
- **Never act on the business while testing:** no test messages to it, no purchases, no new accounts or services.
- **Pictures and film:** at the start of a new design run `node <package>/scripts/palate.mjs media detect` once. If it says `available: true`, or Higgsfield tools are connected, read [generated-media.md](references/generated-media.md) before composing. Otherwise never mention it.
- **An independent critic** looks at the chosen direction before it spreads, and at the finished site: [critic-review.md](references/critic-review.md). You autonomously escalate; no manual jury request or rating event is needed. Small edits do not restart this process.
- **Library not connected, or refusing?** Say so and give the step in [setup](commands/setup.md) section 4.
- **Only claim what you checked.** A passing command or a screenshot doesn't prove that a visitor can finish what they came to do.
