# Palate Website Builder

Palate builds websites with Claude. You say what the site is for, and it shows you working pages you can click through, grounded in a library of more than 2,000 real, closely studied websites. Pick the one you like and it finishes the site: every page, on phones too, with motion and the search basics.

It works from whatever you have: an existing website, a brand guide, some photos, or only an idea.

## Set it up

In the Claude desktop app, on a paid Claude plan:

1. Click **Plugins**, **Add**, **Add marketplace**, and enter `jake-jiffi/palate-marketplace`.
2. Choose **palate-website-builder** and click **Add**.
3. On its page, under **Connectors**, click **Connect** beside **palate**, sign in and click **Allow**. This makes your Palate account if you don't have one.
4. Click **Code**, open a new, empty folder, and set the mode to **Auto**.
5. Type: *Use Palate to build a website for my bakery.*

In a terminal, it's one command, then `/mcp` to sign in:

```bash
claude plugin install palate-website-builder --marketplace jake-jiffi/palate-marketplace
```

[INSTALL.md](INSTALL.md) has the same steps with what to do when something looks different, plus ChatGPT, Codex, Cursor and other tools.

Palate's tools run on [Node](https://nodejs.org) 22.23.4 or later, a free download. macOS and Linux run everything. On Windows, some checks need Git Bash and say so when they can't run.

## What it sends, and where

- **To Palate** (`mcp.palatemcp.com`): what it looks up in the library, such as a short description of the business, a search or the name of a reference, and the sign-in that says who you are. Palate keeps a log of these lookups. Your files and your site stay on your computer. [Privacy](https://palatemcp.com/privacy) and [terms](https://palatemcp.com/terms).
- **To Claude**: everything in your session, as with any Claude session.
- **To Higgsfield**, only if you connect it and agree to a budget: what's needed to make an image or video.
- **To your host, GitHub or email service**, only when you ask to put a site live.

Free accounts get a monthly number of deep reads. Searching is free. When the reads run out, Palate says so and shows a link, and nothing you've built is lost.

## Working on a site

- Start with [the builder skill](SKILL.md) and [live build instructions](references/live-build.md).
- `npm run preview:live` in the project opens the development gallery. The gallery and discarded drafts are left out of the live site.
- `node scripts/palate.mjs status` says where a project is up to. A project keeps its own copy of the runtime, so it carries on in another session or another tool.
- Existing Shopify stores can use the optional buying integration. A Shopify image address alone doesn't make a website a shop.
- Reduced motion is a visitor's preference, with an alternative interaction. It isn't the design default.

An independent critic reviews the chosen direction once it's viewable, and the whole site before handover. It asks for deeper work when design, creativity or motion falls short. It looks twice, and you're told what it never saw. You can ask for it yourself with `/palate-website-builder:jury`. [The critic protocol](references/briefing-the-critic.md) has the detail.

# Older sites and brand packages

Projects without `palate.project.json`, brand packages and 1.x maintenance use [LEGACY.md](LEGACY.md). They aren't moved to the new way of building. The rest of this page is about them.

## Two modes

**Build a website.** Brief plus domain in, deployed Astro site out: Vercel hosting (Cloudflare as backup), GitHub repo, CI/CD, custom domain, full SEO and AI-crawler readiness, forms, search, analytics, the client's brand package, an optional Sanity CMS (opt-in, added only when the client will edit their own copy), and an optional CRO + Ads module.

**Build a brand package.** Raw brand assets in, published private npm package `@palate-projects/{slug}-brand` out: four-format design tokens, unified fonts.css, reference components, examples, brand docs. Usable standalone (feeds Claude Design, v0, Cursor, Figma) or as the brand step of a website build.

## How the modes connect

```
Palate MCP references  ──informs──>  BUILD SITE
                                                │ calls when needed
                                                ▼
                                            BUILD BRAND ──> brand package ──> BUILD SITE consumes
```

A website build can trigger a brand build in-process (Phase 0, when the client has no brand package yet). The Palate MCP's reference library feeds every build with real design taste.

## Layout

- `SKILL.md`: mode dispatch + the two mode workflows
- `references/`: build operational + detail docs, `brand/` (the brand-package docs), `reference-library/` (library machinery)
- `scripts/`: build scripts, brand scripts (brand- prefixed where they'd collide), all tested bash
- `templates/`: `astro-project/` (the site, build-in-CI workflows), `brand-repo-skeleton/` (the brand package shape), `cms-sanity/` (the opt-in CMS overlay, applied by `scripts/add-sanity.sh`), `sanity-schema/`, `github-workflows/`, `cro/` (dormant sub-skills as .tpl)

## What the older workflows need

`gh`, `node` 22+, `npm` and `jq`, plus settings for the mode you use:

- **Build a website**: the Vercel CLI and `RESEND_API_KEY`. `SANITY_AUTH_TOKEN` and `SANITY_ORG_ID` only if the build adds a CMS. A GitHub Packages token with `read:packages` in `~/.npmrc` only if the build uses a private brand package; pass `--vendor-brand` to do without.
- **Build a brand package**: a GitHub Packages token with `write:packages`.

`scripts/preflight.sh` (build) and `scripts/brand-preflight.sh` (brand) check what's needed.

## What the verifier measures, and on how much of the site

`scripts/verify-rendered.sh` renders the first **14 routes** by default, at 390, 834 and 1440
wide, and prints how many it dropped. On a larger site raise the cap with `--max-routes <n>`
or name the routes that matter with `--routes /a,/b`. A 3,400-page site is measured on 14
pages unless you say otherwise.

After a fix, `--changed src/components/Nav.astro,src/pages/about.astro` renders only the
routes those files can reach. A file the index has never heard of falls wide, renders
everything and says which file did it. A route whose sources have not changed since it last
passed is skipped and named. On a thirty-route fixture that is 25s against 187s.

The hash covers a route's own source, its import closure, the content entries it renders, and
the shared inputs no closure has to name: the config, `package.json` and the lockfile,
`src/styles`, `src/layouts` and the CSS those layouts import. Edit your brand tokens and every
record goes, with the reason printed. `--changed` rebuilds `.palate/index.json` first, because
that is where both the blast radius and the hashes come from.

**The run before hand-over is `--full`**, which ignores those records. Remote content,
`public/` assets and environment values stay outside the hash, so an unchanged source can
still render differently.

Accessibility is a subset of axe rather than a WCAG pass, and performance is a throttled local
lab run of Core Web Vitals on the home route. `references/testing.md` says exactly what each
one covers; nothing here runs Lighthouse.
