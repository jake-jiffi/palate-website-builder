# Changelog

What changed in the Palate website builder, and why it matters to a build you are about to run.

In the Claude app, a plugin you added under Plugins updates itself. In a terminal, run
`claude plugin marketplace update palate`, then `claude plugin update palate-website-builder@palate`.
Start a new session after either.

## 3.0.0

Palate now goes the whole way: from your material, to a site that could only be yours, to a business that's
open, with every enquiry reaching you. After that it helps you look after it. Sites you already have carry on
as they are.

### Getting started

**No terminal.** Add Palate under Plugins in the Claude app, click Connect, sign in and click Allow. That
also makes your account. If you connected Palate before, nothing changes, and it works however you connected.

**It says what's wrong.** If the library stops accepting your sign-in, you're told once, with the one thing to
do. If your free reads run out, you always get the link to carry on, and it's only ever a link to Palate's own
site.

### Your new site

**Your old website comes with you.** Give Palate its address and say it's yours. It collects each page's words,
your contact details, hours, prices, reviews word for word, photos at full size, your logo and your colours, and
asks about anything that disagrees, like two phone numbers. Then it checks the new site against what it collected.
A detail that's gone, a price or guarantee that changed, or one nobody ever gave stops the launch until it's put
right or you say why. Where it can't be sure, it asks you once and remembers your answer. A new claim nobody
can prove comes off, and you're told which. It goes by words, so class times, what's printed in pictures and things
said in passing still need your eye. Give it your front page: where a web address might be shared with other
businesses, it reads only the page you gave and says so. Your old site never decides the design.

**One idea, from the header to the footer.** Your site starts with a real thing from your work, and that thing
does the ordinary jobs on every part of it: it divides the sections, shows your range, gives the price, takes
the enquiry and ends the page. The whole site is planned that way before any of it is drawn, and the weakest
parts are done again before you see it.

**It leads with your strongest fact.** That goes in the headline or the line under it. The first thing to press
is the way to reach you, and it's worded the same everywhere. The home page ends where people act, usually your
enquiry form, and on a phone the form and your number stay in reach.

**Your colours, chosen first.** Palate makes palettes from your own colours, a photo, or real things from your
work. Your brand's colour is in every one, and every pairing of words and background is checked so people can
read it.

**Something in it moves, and it works by touch.** Phones get their own version, and people who ask for less
movement get one made for them. On a slow connection, a picture that's still on its way has a tint of your
site's own colour in its place, not a bare gap.

**It's looked at the way a visitor sees it.** Every page is opened in a real browser and photographed all the
way down, on a computer and two sizes of phone. Palate finds words that are covered, cut off, run together or
too small. It opens your phone menu as well, so whoever builds or reviews the site has seen it and says how it
looks. It does the same for any part of a page that stays put while somebody scrolls: every stop, and how many
screens it takes. If the browser stops answering, you're told the page couldn't be checked. It never counts as a pass.

**It's opened on a slow phone connection too.** Palate times how long the main thing on the first screen takes
to arrive, against Google's 2.5 seconds, and names the file that holds it up. It also notices when the words are
up and there's a hole where the picture goes, and asks about a plain colour that holds its place for long.

**It stops where a visitor stops.** Palate now notices a drawing left half done, words fading out under something
that stays put, and a column with almost nothing in it beside a full one. The starter's own drawn lines had the
first fault: they followed the scroll, so they were often left part way. They now start when they're reached and
finish by themselves.

**Looking at your site doesn't touch anybody.** Menus, forms and buttons are pressed in a browser that can't reach
anywhere outside your computer. Pages that are only looked at can load their maps and films and can't send
anything, and Palate blocks the visitor counters it knows. One it doesn't know may record a few visits. Your
privacy and cookie questions are never answered for a visitor.

**Every page is checked for what shuts people out.** Palate tries every rule of the public accessibility
standard that a tool can test (WCAG 2.2, levels A and AA) on every page, on a computer and two phones, with the
menu open and the form's mistakes showing. It measures how clearly words stand out over photos too. When it finds
nothing, it says that a tool found nothing, because only people can tell you whether everybody can use your site.
The tool is [axe-core](https://github.com/dequelabs/axe-core), and it comes with Palate, so there's nothing to
install. It never goes into your site.

**Nothing is called finished until that's all been done, on the very build you're getting.** If a check finds a
fault, it's fixed. Only the independent reviewer can say one is a false alarm, by name and with a reason, and
you're told. Whatever a check couldn't tell, the reviewer has to answer. A page that breaks an accessibility rule
is never waved through. If your site is already live, only what you've just changed can hold it up, and you hear
about anything older.

**It waits for its reviewer.** The last review can take twenty minutes. When Palate builds with nobody there to
answer, it now stays until every report is in. If one can't finish, you're told the site isn't finished. Before it
hands over a site that hasn't passed its last check, it's stopped, and told to pass it or to say so first.

**The reviewer looks twice.** After that, Palate makes the last repairs, checks them itself and tells you what the
reviewer never saw. If anything serious isn't fixed, it says so.

**No borrowed claims.** Every review, number and price on your site is checked against what you gave. What has no
source is corrected or taken out. And a design can't say it learned from a site nobody looked at.

**Pictures and film, if you use Higgsfield.** The models are up to date, and you're told when the budget you
agreed is spent. If you don't use it, you never hear about it.

### Open for business

**Enquiries that reach you.** Every new site comes with a form and something to receive it, on Vercel, Netlify
or Cloudflare. It keeps robots out without a puzzle.

- **If your enquiries already go somewhere,** such as a booking system or a form service, the form posts there.
  Palate only does that when you or your material say so, and never guesses.
- **If there's nowhere for them to go yet,** the form says so where people can read it before they write, and
  gives them your phone number or email instead, if your site has one.
- **Connecting it** is a few clicks that Claude takes you through. With your yes it sends one test, and asks
  for the two words in it. Until you've read them out, Palate says "Enquiries aren't reaching anyone yet."
- **From then on** nobody is told their message was sent unless it was. If you move to another host or address,
  or change the form or the inbox, Palate asks for one more test.

**Every form is pressed before you publish.** Palate fills each one in and presses its button in a browser on
your own computer, shut off from everywhere else, so nothing it types can reach anybody. A form that sends is
pressed twice: the second time its message is turned away. If it still says "sent", the site stops. When the
words could mean something else, in any language, they're read out to you and you say whether they're right.
You're asked once, and again only if the words or the address change. Some forms work but can't tell whether a
message arrived, such as a Google Form on your own page. Those never stop anything: you're told to send one.

- **If your form posts to something your old host had,** such as `/contact.php`, and nothing in the new site
  answers there, you're told before you go live. Palate never opens that address to look.
- **One real message** goes through your live form: the test you say yes to.

**Ready to be found.** Each page has its own title and sharing picture, and search engines get the right labels
and a full list of pages. There's a page for mistyped links, and visitor counting that waits for a yes. One
command checks all of it, adds up what each page weighs on a phone, and says what to fix in plain words.

**Your old links keep working.** For a rebuild, Palate reads the old site, sends each address to the nearest new
page and asks you about the ones with no match. It tells you about any page it couldn't open.

**A page that says how to run it.** `GUIDE.html`, in your site's own design: what's proven, what's waiting on
you and the clicks for each, how to change something by asking, and who to tell when something moves.

### Looking after it

**Change a fact once.** Hours, a price, a phone number: one change reaches every page that reads the record, and
what Google is told. You're shown each line that changed. Lines typed by hand are never changed behind your
back: you see them all at once and say which should stay. Close early for one day and it comes down by itself.

**Undo.** "Undo that" puts the site back in the same folder, one change at a time.

**It stays one site.** When an edit is finished, and again before anything goes live, Palate checks it against
your site's own style guide. A near miss is matched and you're told in a sentence. Anything further off is left
as it is, and you're asked at most once whether to keep it. Those fixes are only made in the styling, never in
your words. The guide draws itself from your live pages, and the commands for posts, pictures, campaigns and
reports work on these sites too.

**It only stops you when it's sure, and it's your choice.** Three things stop a site going live: people can't
find or open it, a form sends nothing or says a message was sent when it wasn't, or something private would be
published. You can still go ahead by saying why, except with a private key that anyone could use. When a check
can't tell, it says so and how you can, in a minute.

**New checks reach old sites, and never hold them up.** Something only a newer rule would find is mentioned
once, with an offer to fix it, and publishing goes ahead.

### Codex, Cursor, Gemini and Copilot

The guide for other tools teaches the current way of building, in a quarter of the words. In Codex, the page,
edit, check and publish commands load. They never had.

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
