# The site system

One system every page reads, a style guide drawn from it, and a check that refuses anything else. The names follow Finsweet's [Client-First](https://finsweet.com/client-first/docs); the values come from the chosen direction, never its defaults.

Options explore freely. The system starts at the pick: codify it before building any other page, and before the critic's selected-direction pass.

## Codify the chosen direction

1. **Write `src/styles/system.css`.** If it grows long, split it into `src/styles/system/*.css` and import those. Two layers of tokens: raw values first, named so the owner would know them (`--color-brick: #b5452c`), then roles that point at them (`--text-color-primary: var(--color-ink)`). Use rem units.
2. **Define the required parts.** The check refuses a system without them:
   - **Structure.** `.padding-global` is the page gutter (inline padding only). `.container-large`, `-medium` and `-small` set a centred max-width. `.padding-section-small`, `-medium` and `-large` set block padding. A section is `<section class="section_[name]">` containing `.padding-global.padding-section-[size]`, which contains `.container-[size]`. Navigation and footer sit outside `<main>`.
   - **Headings.** `h1` to `h6` each get a default size. `.heading-style-h1` to `-h6` carry the same values, so `<h1 class="heading-style-h2">` keeps the h1 tag with the h2 look.
   - **Text.** `.text-size-regular` at least, plus the other `.text-size-*`, `.text-weight-*` and `.text-style-*` the design uses.
   - **Colour roles** (`.text-color-*`, `.background-color-*`) and **buttons** (`.button` and its variants, with hover, focus and disabled).
3. **Refactor the chosen direction's parts onto the system.** Part CSS keeps layout and its own spacing.
4. **Write `src/style-guide/index.astro`.** It holds the site's layout, `<SystemSpecimen>` from `palate-preview/SystemSpecimen.astro`, and inside it each reusable part in every state and variation. Colours, type, buttons, motion and voice draw themselves from the site. The local preview serves it at `/_palate/style-guide`; it is never published.
5. Build, then run `node scripts/palate.mjs system fix`. It adds any part you left out, from the page that uses it.

## Rules

- Type and colour come from the system however they are written: stylesheet, inline style, class or script. That means `var(--token)`, a system class, or a relative unit (`em`, `%`).
- A heading's size comes from its tag or a `heading-style-*` class, not page CSS. A bigger one takes `heading-style-display` or a `"once"` size.
- Bare tags carry the default look. A class is a deliberate variation.
- Shared spacing uses a token. Other spacing literals are reported, not refused.
- Layout lives in scoped part classes. No utility system, `is-` combo classes or spacer divs.

## Adding to a finished site

- **First:** `node scripts/palate.mjs system guide` prints what the site is made of. A new page matches the middle of its siblings and has a scene of its own; `system compare --page <route>` measures that.
- **A new part:** put it in the style guide with every state, then use it.
- **A new colour or size:** `system add` names it, checks it can be read and shows it in the guide. A value for one place only is added with `"once":"<why>"`. A comment beside a literal excuses nothing.
- **A different value:** change the token. Every page follows.
- **When you finish:** `node scripts/palate.mjs keep --event edit`, and `--event publish` before it goes live. It writes only in CSS and lists the rest. Keep what the owner asked for, by the route it names; quietly match what you chose.

## The check

`system check` needs a fresh build. It fails on type or colour outside the system; a part missing from the guide or used nowhere; a page with no title, no sharing picture or no link to it; a picture with no size; a page that sits still while its siblings move; and anything it could not read. `verify` requires it: `{"scope":"system","argv":["node","scripts/palate.mjs","system","check"]}`.

A project whose own copy lacks these commands uses `node <package>/scripts/palate.mjs ... --project <project>`. What was already on such a site is recorded once and not held against later edits.
