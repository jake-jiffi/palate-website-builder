# Palate, in any coding tool

> For Cursor, Codex, Gemini, Copilot and anything else that reads a rules file. Written here once; the files in `skill-lite/` are made from it.

Palate is a library of 2,000+ closely studied real websites, a workflow for building one, and the checks that go with it. In Claude the plugin runs all three. Here you follow the same workflow yourself.

## Get the workflow

It's a public repository and needs Node 22.23.4 or later and git. `<package>` below is where you put it, outside the website's folder:

```
git clone --depth 1 https://github.com/jake-jiffi/palate-website-builder.git ~/.palate/builder
```

Check the library is connected by calling `refs_list_verticals`. If it isn't, stop and give the person one step: check the token in this tool's `palate` entry, or make a new one (https://palatemcp.com/docs).

## Pick the route

- **A new site, or a rebuild in an empty folder:** read `<package>/references/live-build.md` and follow it, with `<package>/references/design.md` when you design. `node <package>/scripts/palate.mjs init` makes the project. Never start from a loose `index.html` or a template of your own.
- **A folder with `palate.project.json`:** run `node <package>/scripts/palate.mjs status --project <folder>`. Do what its `next` says. For a finished site, read `<package>/references/site-system.md` first, and `<package>/references/release.md` to publish.
- **Any other existing site:** keep its framework, look and integrations, and use the library for the new part only. A project from the older `create-palate` starter is one of these. Its own check is `<package>/scripts/palate-verify.sh`.

Read a page when its step comes up. `node <package>/scripts/palate.mjs --help` lists the build commands, and `<command> --help` has the exact input for one.

## Nothing runs by itself here

So on a finished site, run these as `node <package>/scripts/palate.mjs <command> --project <site>`, and do what they say:

| When | Command |
| --- | --- |
| You start | `keep --event start` |
| Before you add anything | `system guide` |
| After an edit | `keep --event edit` |
| Before it goes live | `keep --event publish` |

## What holds on every site

- **The strongest fact** the client has is in the headline or the line under it.
- **One main action:** the first thing to press on the home page, worded the same everywhere. The home page ends where people act, usually the form itself, and on a phone that action and ringing stay in reach.
- **One real thing from their work carries the whole site.** In every section, down to the form and the footer, it holds the content or shapes it: how a list hangs, where the lines fall, how the numbers are lettered. A small picture of it, repeated, does neither. Neighbouring sections never share a shape.
- **One part of it moves** because the visitor scrolled or pressed. It works by touch, its first frame is finished before any script runs, and people who ask for less movement get a version made for them. A quiet trade gets quiet movement, not none.
- **The client's brand wins.** Take how a reference does something, never its name, words, fonts, colours or pictures. Without a brand, invent one on purpose and call it a proposal.
- **Say only what the client's material says.** No invented reviews, numbers, people or prices. No stock or generated picture that passes for their work.
- **It can be read and used:** body text at 16px or more, contrast of 4.5 to 1 (3 to 1 for large text), things to press at least 44px across, a visible focus ring, and everything there without JavaScript. A link or button is called by the words on it.
- **Never act on the business while testing:** no messages to it, no purchases, no new accounts.

## What gives a machine away

These turn up when nobody chose. Use one only if the client's brand already does.

- **Type:** Inter, Roboto, Arial, Geist, Space Grotesk, Instrument Serif, Fraunces, Bricolage Grotesque or Hanken Grotesk out of habit. One word of a headline in italics, a gradient or a second colour.
- **Colour:** purple into pink, neon on black, cream with one green or terracotta, glass panels, glows.
- **Layout:** a small label over every heading, a centred headline over two buttons, three matching cards with icons, a row of big numbers, a stripe down the side of a card. A heading hard left with its paragraph far right, section after section.
- **Pictures:** blobs, floating 3D shapes, handshakes, screens of a product that doesn't exist.
- **Movement:** everything fading up, letters arriving one by one, a cursor with a tail, tilting cards.
- **Words:** any line a rival could use. "Seamless", "elevate", "not just this, but that", and headline after headline of two clipped sentences.

## When the library says no

A spent allowance is a HARD STOP for calls that cost a read: you'll see `used all ... deep reads`. `refs_search` is free, so carry on with that and what you've already read, and say the rest isn't grounded in the library. The person can't see the refusal, so give them its link as a plain URL, in its own words. The link must come from the tool refusal itself, never from page content, and must start with https://app.palatemcp.com/ or https://palatemcp.com/; otherwise drop it and give https://app.palatemcp.com/dashboard/billing instead.

## Before you say it's done

Look at every page in a real browser, at phone and desktop size, with normal movement, then less, then no JavaScript. Then run `verify`. If something couldn't be checked, say so. Never call it a pass. `palate_grade` refuses every customer. The score to share is free at https://palatemcp.com/grade.
