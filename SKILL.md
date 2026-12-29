---
name: palate-website-builder
description: Build and improve websites with Palate's real design reference library. Start with an existing website, brand guides or assets, an idea, or nothing prepared. Develop expressive, working Astro design options and carry the selected direction into a complete site. Motion is part of the normal experience. Recognise the product and preserve its customer journeys; use Shopify only for Shopify commerce or an explicit migration. Also maintain existing sites, manage site content and create brand packages.
---

# Palate website builder

This page is the guide, in place of the library's `palate_guide`.

## Pick the route

Find out which project you're in before you change anything. A web address or some pictures are material, not a project. `<package>` is the nearest folder above this file that holds `scripts/`.

- **Explicit jury review or `/palate-website-builder:jury`:** follow [the jury entry point](commands/jury.md), on any codebase. It takes precedence over the legacy build route.
- **New site, or a rebuild in an empty folder:** read [live-build.md](references/live-build.md) and start with the package's `scripts/palate.mjs init`. Keep the old site's backend and linked apps.
- **A project with `palate.project.json` and `workflow: "live-design"`:** run `node <package>/scripts/palate.mjs status --project <folder>`. Its `next` says whether to carry on in [live-build.md](references/live-build.md), or to treat it as finished: [site-system.md](references/site-system.md) and [finished-site.md](references/finished-site.md), then [release.md](references/release.md) to publish.
- **Existing local codebase without that marker, a brand package (BUILD BRAND), or legacy work asked for by name:** read [LEGACY.md](LEGACY.md) and follow its matching mode.
- **A marker that is unknown, broken or conflicts with another:** say so and change nothing.

Pages that neither this one nor your route links to belong to older sites: leave them shut.

**Read each page once.** If you lose your place, or the session was summarised, run `status`: its `next` names what to read now and at each later step.

## Always

- **Movement is part of the design**, on phones too, with a considered version for people who ask for less. No trade is too quiet for it.
- **Show the first option as soon as it works**, then the others: three different compositions unless the person says how many. The one they pick becomes the whole site, in the same code.
- **Say only what the client's material says.** No invented reviews, numbers, people, prices or terms, and nothing generated or bought that passes for their work. A sale the site can't take links to where it happens now, and a form that goes nowhere yet says so.
- **Never act on the business while testing:** no purchases, accounts, services or messages, except `open test` after their yes.
- **Pictures and film:** at the start of a new design run `node <package>/scripts/palate.mjs media detect` once. If it says `available: true`, or Higgsfield tools are connected, read [generated-media.md](references/generated-media.md) before composing. Otherwise never mention it.
- **An independent critic** looks twice at a new site. You autonomously escalate. Small edits do not restart this process.
- **Library not connected, or refusing?** Say so and give the step in [setup](commands/setup.md) section 4.
- **When an answer has `tell`, say it to the person in those words.** A stop is theirs to overrule, never yours.
- **Only claim what you checked.** A passing command or a screenshot doesn't prove a visitor can finish what they came to do.
