---
name: palate-website-builder
description: Build and improve websites with Palate's real design reference library. Start with an existing website, brand guides or assets, an idea, or nothing prepared. Develop expressive, working Astro design options and carry the selected direction into a complete site. Motion is part of the normal experience. Recognise the product and preserve its customer journeys; use Shopify only for Shopify commerce or an explicit migration. Also maintain existing sites, manage site content and create brand packages.
---

# Palate website builder

Make a website worth opening. Use whatever the person brings, study real sites in the Palate library, and show a working design early. Nothing has to be ready first. If you can't tell what the site is for, ask that one thing.

## Pick the route

Find out which project you're in before you change anything. A web address or a folder of pictures is material for a new site, not a project.

- **Explicit jury review or `/palate-website-builder:jury`:** follow [the jury entry point](commands/jury.md), on any codebase. It takes precedence over the legacy build route.
- **New site, or a rebuild in an empty folder:** read [live-build.md](references/live-build.md) and start with the package's `scripts/palate.mjs init`. Keep the old site's backend and the apps it links to.
- **A project with `palate.project.json` and `workflow: "live-design"`:** run its `node scripts/palate.mjs status` and carry on from there. Read [live-build.md](references/live-build.md) while it's still being designed. On a finished site read [site-system.md](references/site-system.md) instead: run `system guide` before you add anything, then `keep` after an edit and before publishing. Claude Code's hooks do that for you. Codex has no hooks, so there you run them yourself.
- **Existing local codebase without that marker, a brand package (BUILD BRAND), or legacy work asked for by name:** read [LEGACY.md](LEGACY.md) and follow its matching mode. Keep the stack, identity and integrations. For a legacy build chosen before any project exists, first run `node <package>/hooks/palate-manifest.mjs --init-legacy --project <folder>`.
- **A marker that is unknown, broken or conflicts with another:** say so and change nothing.

Read a file when its step comes up, once. The references these pages don't link to belong to older sites.

## Always

- **Movement is part of the design**, on phones too, with a considered version for people who ask for less. Don't decide a trade is too quiet for it, and don't swap it for fades.
- **Show the first option as soon as it works**, then the others. Three different compositions unless the person says how many. Ask through the host's question tool, with your recommendation first. The one they pick becomes the whole site, in the same code.
- **Say only what the client's material says.** No invented reviews, numbers, people or prices, and nothing generated or bought that passes for their work. Label an identity you made up as a proposal.
- **Pictures and film:** at the start of a new design run `node <package>/scripts/palate.mjs media detect` once. If it says `available: true`, or Higgsfield tools are connected, read [generated-media.md](references/generated-media.md) before composing. Otherwise never mention it.
- **An independent critic** looks at the chosen direction before it spreads, and at the finished site: [critic-review.md](references/critic-review.md). You decide when to autonomously escalate; no manual jury request or rating event is needed. Small edits do not restart this process.
- **Library not connected, or refusing?** Say so plainly and give the one step in [setup](commands/setup.md) section 4.
- **Only claim what you checked.** A passing command or a screenshot doesn't prove that a visitor can finish what they came to do.
