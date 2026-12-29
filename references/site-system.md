# The site system

Every page reads one system. The names follow Finsweet's [Client-First](https://finsweet.com/client-first/docs); the values come from the chosen direction, never its defaults. Options explore freely: the system starts at the pick.

For a finished site, read [finished-site.md](finished-site.md) too.

## Codify the chosen direction

1. **Write `src/styles/system.css`.** If it grows long, split it into `src/styles/system/*.css` and import those. Two layers of tokens: raw values, named so the owner would know them (`--color-brick: #b5452c`), then roles pointing at them (`--text-color-primary: var(--color-ink)`). Use rem units.
2. **Define the required parts.** The check refuses a system without them:
   - **Structure.** `.padding-global` is the page gutter (inline padding only). `.container-large`, `-medium` and `-small` set a centred max-width. `.padding-section-small`, `-medium` and `-large` set block padding. A section is `<section class="section_[name]">` holding `.padding-global.padding-section-[size]`, which holds `.container-[size]`. Navigation and footer sit outside `<main>`.
   - **Headings.** `h1` to `h6` each get a default size. `.heading-style-h1` to `-h6` carry the same values, so `<h1 class="heading-style-h2">` keeps the h1 tag with the h2 look.
   - **Text.** `.text-size-regular` at least, plus the other `.text-size-*`, `.text-weight-*` and `.text-style-*` the design uses.
   - **Colour roles** (`.text-color-*`, `.background-color-*`) and **buttons** (`.button` and its variants, with hover, focus and disabled).
3. **Refactor the chosen direction's parts onto it.** Part CSS keeps layout and its own spacing.
4. **Write `src/style-guide/index.astro`:** the site's layout, `<SystemSpecimen>` from `palate-preview/SystemSpecimen.astro`, and inside it each reusable part in every state and variation. Colours, type, buttons, motion and voice draw themselves. The local preview serves it at `/_palate/style-guide`; it is never published.
5. Build, then run `system fix`. It adds any part you left out, from the page that uses it.

## Rules

- Type and colour come from the system however they are written, inline styles and scripts included: `var(--token)`, a system class, or a relative unit (`em`, `%`).
- A heading's size comes from its tag or a `heading-style-*` class, not page CSS. A bigger one takes `heading-style-display` or a `"once"` size.
- Bare tags carry the default look. A class is a deliberate variation.
- Shared spacing uses a token. Other spacing literals are reported, not refused.
- Layout lives in scoped part classes. No utility system, `is-` combo classes or spacer divs.

## The check

`system check` needs a fresh build. It fails on type or colour outside the system; a part missing from the guide or used nowhere; a page with no title, no sharing picture or no link to it; a picture with no size; a page that sits still while its siblings move; and anything it could not read.
