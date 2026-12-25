# Changelog

What changed in the Palate website builder, and why it matters to a build you are about to run.

In the Claude app, a plugin you added under Plugins updates itself. In a terminal, run
`claude plugin marketplace update palate`, then `claude plugin update palate-website-builder@palate`.
Start a new session after either.

## 3.0.0

Setting up needs no terminal, a new site starts from an idea only that business could have, and you can
keep adding to it without it coming apart. Sites you already have carry on as they are.

### Setting up

**No terminal.** Add Palate under Plugins in the Claude app, click Connect, sign in and click Allow. That
also makes your account. There's no command to paste and no token to copy. If you connected Palate
before, nothing changes and you won't be asked to sign in again.

**It works however you connected.** Claude gives the same tool a different name depending on whether it
came from the plugin, a command or a connector, and Palate only knew one of them. Anyone connected
another way had no reads recorded, never saw the upgrade link, and could have Higgsfield credits spent
without being asked. It knows them all now.

**It says what's wrong.** If the library stops accepting your sign-in, you're told once, with the one
thing to do. If your free reads run out, you always get the link to carry on, even when a research
agent hit the limit and not the main conversation. Only a link on Palate's own site is ever shown.

### A new site

**Colour is chosen before anything is drawn.** Palate makes palettes from your own colours, a photo, or
real things from your work, and looks at them first. Your brand's colour is in every one, and every
pairing of words and background is checked so people can read it.

**One moment worth telling someone about.** Each design is built around something only your business
could have, that a visitor does or scrolls through. It works by touch, phones get their own version, and
people who ask for less movement get one made for them. A new check opens the site in a real browser and
finds words that get covered, cut off or caught halfway. Another photographs every page all the way down,
on a computer and two sizes of phone, so whoever builds or reviews your site sees it the way you will.

**It leads with your strongest fact.** It has to be in the headline or
the line under it. The first thing to press on the home page has to be the way to reach you, the button in
the header has to ask for the same thing, and every button is called by the words on it, so people who
steer by voice can use it.

**Ready to be found.** Each new site ships with its own sharing picture for every page, the right labels
for search engines, a not-found page, a full list of pages, forwards from your old addresses, safety
settings, and visitor counting that waits for a yes. One command checks all of it and says what to fix in
plain words.

**Pictures and film, if you use Higgsfield.** The models are up to date and chosen from real tests, the
Higgsfield connector works as well as its command line, and you're told when the budget you agreed is
spent. If you don't use it, you never hear about it.

**Less for Claude to read.** The instructions behind a normal new build are much shorter than they
were, so more of its attention goes on your site.

**No borrowed claims.** A design option can't say it learned from a reference nobody read.

### Open for business

**Enquiries that arrive.** Every new site comes with something to receive its form, on Vercel, Netlify or
Cloudflare. It keeps robots out without a puzzle, and nobody is told their message was sent unless it was.
Claude takes you through connecting your inbox, sends one test with your yes, and asks for the two words in
it. Until you've read them out, Palate says "Enquiries aren't reaching anyone yet." Move to another host or
address, or change the form or the inbox, and it asks for one more test. "You're open" gives the date of the
last one.

**Change a fact once.** Hours, a price, a phone number: one change reaches every page that reads the record,
what Google is told and the summary for answer engines, and you're shown each line that changed. Lines typed
by hand are never changed behind your back. You see all of them at once, with what each would become, and say
yes, or which should stay. Palate remembers, and keeps asking until you've answered. Close early for one day
and it comes down by itself.

**Your old links keep working.** For a rebuild, Palate reads the old site, sends each address to the nearest
new page and asks you about the ones with no match. It tells you about any page it couldn't open.

**A page that says how to run it.** `GUIDE.html`, in your site's own design: what's proven, what's waiting on
you and the clicks for each, how to change something by asking, and who to tell when something moves. Your
own Claude reads the same guide.

**Undo.** "Undo that" puts the site back in the same folder, one change at a time.

**A limit for the whole page.** The check adds up what a page weighs on a phone and names the biggest things.

### Keeping a site you have

**It stays one site.** When an edit is finished, and again before anything goes live, Palate checks it
against your site's own style guide. It catches a colour or size from outside your design, a page nobody
can reach, a page with no title or sharing picture, a picture that makes the page jump, and a page that
sits still when the others move. A near miss is matched and you're told in a sentence. Anything further
off is left as it is, and you're asked at most once whether to keep it. If you don't answer, it goes live
your way and you're told in one line. Fixes are only made in the styling, never in your words.

**The style guide draws itself** from your live pages: colours, type, buttons in every state, each piece
as it looks on the page, and how your site talks. When you come back to a finished site, Palate says
what's there and what is worth doing next. The commands for facts, posts, pictures, campaigns,
scheduling, taking a page down, questions and reports work on these sites too.

**New checks reach old sites, and never hold them up.** Something only a newer rule would find is
mentioned once, with an offer to fix it, and publishing goes ahead.

**It only stops you when it's sure, and it's your choice.** Three things stop a site going live, however
old it is: people can't find or open it, a form sends nothing, or something private would be published.
You're told what's wrong, and you can still go ahead by saying why. The one exception is a private key
that anyone could use. When a check can't tell, it doesn't stop you. It says what it couldn't check and
how you can, in a minute.

**You hear it when nobody is getting your enquiries.** Forms are filled in and sent in a real browser, and
nothing leaves your computer. If a form sends to an address where nothing answers, you're told so.

**When a check fails, it says why.** Before, everything could pass and the whole still fail with no
reason given. If the taste grade can't run or can't judge, the site can still go live when you agree to
it, and you're told it wasn't graded.

### Codex, Cursor, Gemini and Copilot

The guide for other tools teaches the current way of building, in a quarter of the words. In Codex, the
page, edit, check and publish commands load. They never had.

## 2.0.0

**New sites start with working design options.** Palate used to research, write concepts and build a
set of home pages before you saw anything. Now it shows a first working option in about ten minutes,
motion included, and gives you three distinct options by default, or as many as you ask for. You pick
one in chat, and the whole site is built from it in the same project.

**One design system per site.** Once you pick, the direction is written into a single system file:
type scale, colours and page structure. A style guide only you can see runs at `/_palate/style-guide`
in the local preview and updates whenever the system changes. A check fails any page that sets its own
type sizes or colours, unless the page says why.

**Generated images and scroll films, if you use Higgsfield.** With the Higgsfield CLI installed and
signed in, Palate asks once whether it may use it and how many credits it may spend (300 is the
recommended cap). It can then generate stills while you compare options and, after you pick, a scroll
film for the opening, one section or the whole page when the design calls for one. It never spends past
the cap you set or half your balance, and it never adds a film by default. Without Higgsfield nothing
changes, and you are never asked.

**Existing sites carry on.** A site you started before 2.0 is not restarted: Palate continues it with
its earlier workflow. Your token, the library and every command stay the same. `/jury` and `/pick` are
new.

**Prefer the previous builder?** It stays available as `palate-classic`. In a terminal:

```bash
claude plugin uninstall palate-website-builder@palate
claude plugin install palate-classic@palate
```

Then restart Claude Code. Use one Palate plugin at a time.

## 1.16.1

**Install and update from the terminal.** Typed into the Claude Code desktop app's chat box,
`/plugin marketplace add ...` opens the plugin browser instead of installing, so a tester following
our instructions installed nothing. The install guide and README now give the terminal commands,
which work the same whether you use Claude Code in a terminal, an IDE or the desktop app:

```bash
claude plugin marketplace add jake-jiffi/palate-marketplace
claude plugin install palate-website-builder@palate
```

then restart Claude Code. The scaffold's own messages say the same. Nothing about how a build runs
has changed.

## 1.16.0

**A survey is no longer split across folders.** A build that changed into a subfolder wrote a
second build record there, so the depth check reported no references surveyed on a build that had
made over twenty library calls. The record is now found by looking up from wherever the build is.

**The monthly limit message tells the truth.** When you run out of deep reads it now gives the real
allowance and the date it resets, read from the library itself, and leads with the one-click
upgrade link rather than a page that needs a sign-in.

## 1.15.0

**Sites are static by default, and site search now works.** Every page of every build used to
be server-rendered on demand. That produced no HTML files at all, and `astro-pagefind` — which
ships in the scaffold and powers the search box — indexes built HTML. It had been indexing zero
pages on every site. Astro printed the warning on every build. Measured on one scaffold built
both ways: **0 pages found and indexed under the old mode, 7 under the new one.**

What you get: every marketing page is a file on a CDN instead of a server invocation, the search
box actually finds things, blog posts reach `sitemap.xml` without the hand-written workaround
that used to list them, and the site keeps serving if the function runtime has a bad day.

Three routes still render on demand, because they earn it: the contact endpoint, `robots.txt`
(it reads the request host to stop a preview URL being indexed), and a CMS **preview**
deployment, so an editor still sees drafts live while they work.

**If you have a CMS, publishing now needs a rebuild.** Wire a Sanity webhook to a deploy hook
and a change is a minute or two behind instead of instant. That is the one real cost, and it is
worth telling a client up front. It buys something back: a CMS outage now hits the build, which
falls back to the committed content, so the live site is untouched.

Nothing changed in how a page is written. Every page still reads through `loadPage()`, so moving
a route — or the whole site — back to on-demand is one line if you ever need it.

## 1.14.0

The release that came out of reviewing two real client builds side by side: one the client was
delighted with, one that cost its owner a day. Almost everything here traces to that comparison.

**Your survey was being deleted.** A build surveys the library and diverges *before* it
scaffolds, so its record is kept beside the working directory. The moment the project appeared,
a guard meant to stop two builds mixing compared the two paths for equality, decided they were
different builds, and wiped every recorded reference, inner page and craft layer. That is the
normal build order, so it was happening to almost every build, and every check downstream then
read the work as if the library had never been touched. Fixed, and the record now also lives in
an append-only log beside the manifest, so it survives being moved, deleted or overwritten.

**A survey is now required before any code is written.** The depth bar (five references, two
inner pages, three tools, one deep read with a craft layer) used to run only at the very end,
after every line was already written. It now runs at the first page write, where it can still
change the build. It only applies once the Palate MCP has actually answered, so a build with no
connection is never held to it.

**Explore explains itself.** A preview now ships `/explore`: the page that says what the set of
directions is, draws the ambition ladder from restrained to bold, and gives every direction its
own description, its argument and the feeling it carries. Hand over that URL rather than `/v1`.
Eight links with no framing get read as eight guesses.

**Calm no longer means motionless.** A calm brand governs the *character* of motion, slow and
unhurried and never performing, and not whether motion exists. The restraint clause is written
for the most restrained direction, so the boldest one keeps permission to commit whatever the
brand's temperature. A calm build shipping inert is now a choice that has to be argued.

**Builds stay in the session that has the doctrine.** Handing the creative stages to an
orchestrator produces pages written by agents that never loaded the design rules. Gathering work
still runs in parallel; design work does not.

**Smaller, and worth knowing:**

- Your repository no longer collects Palate's working files. A real build committed 387 of them,
  297 MB of screenshots and telemetry, into a client deliverable. Measured state you cannot
  recompute (baselines, the brand record, the photo review, the briefs) is still committed.
- A build's checks now find the project when the manifest sits above it in the tree. Where they
  did not, the whole suite skipped silently and read like a clean pass.
- Bands that leave a large one-sided gap are caught. A narrow centred column is good typography
  and stays silent; the same column pinned to one edge is an unfinished layout.
- On a machine with no shell, the gates now say they were skipped instead of reporting a
  failure they never ran. See "What it runs on" in `INSTALL.md`.

## 1.13.0 and earlier

Not documented here. This file starts at 1.14.0; before it, the release history lives in the
marketplace repository's commits.
