// What `--help` prints. A session reads this at the start of a build and again whenever it loses its
// place, so the whole list stays short and `<command> --help` prints that command's part alone.
const run = 'node scripts/palate.mjs';
const PARTS = [
  [['init', 'status'], `New site, from the package, into an empty folder:
${run} init --project /absolute/new-site --expect 0 --op init-1
Then from the project:
${run} status    where it's up to, and its revision
${run} COMMAND --input /path/input.json --expect REVISION --op UNIQUE_ID    source, option, select, verify and release`],
  [['source'], `source: what you observed. Keep unknowns apart.
{"productKind":"service","platform":"wordpress","facts":[],"identity":[],"assets":[],"routes":["/"],"journeys":["enquiry"],"integrations":[],"unresolved":[],"artefacts":[]}
productKind: service, portfolio, editorial, saas-marketing, commerce, hybrid or unknown. Shopify is platform "shopify", with observed evidence.`],
  [['option'], `option: "status" is pending, ready or failed, and only ready needs a file.
{"id":"a","label":"Coastal architecture","status":"ready","entry":"src/directions/a/index.astro","rationale":"Why it suits this business","previewUrl":"http://127.0.0.1:4321/_palate/directions/a","referenceDecisions":[{"slug":"linear","observed":"Sticky product stage","uses":"Pinned hero that changes as the visitor scrolls"}]}
Ready needs a reference this project really read, or "ungrounded":"<reason>" when the library couldn't be reached. Where no record of reads can exist, add "readsUnchecked":"<reason>". Optional "thumbnail": {"path":".palate/previews/a.png"}.
Open and refresh it again after changing shared files.`],
  [['select'], `select: {"optionId":"a"}, or a mix: {"optionId":"a","combine":["b"],"instructions":"What to bring across"}`],
  [['palette'], `${run} palette --input FILE    colours to choose from, as pages
{"brand":["#00B2A9"]} or {"photo":"src/shop.jpg"} or {"word":"waratah"} or {"subject":[{"name":"hammer felt","hex":"#C81E3A"}]} or nothing. Add "name", "line", "action", "items", "count", "seed", or "object" (a cut-out).`],
  [['system'], `${run} system check    after the build: every page against the site's own style guide
${run} system fix      corrects what has one right answer, lists the rest`],
  [['seo', 'audit'], `${run} seo check       the search files, then the whole site audit
${run} audit           the site audit alone; "audit details" names every page and what an exception needs`],
  [['facts'], `${run} facts check     reads .palate/evidence/facts.json:
{"claims":[{"page":"/about/","quote":"verbatim from the page","source":"client URL or profile fact","verdict":"supported"}],"opening":{"fact":"the strongest one","source":"client URL or profile fact","words":"verbatim from the home page headline or the line under it"}}
Where the site gives two values for one thing, fix it or explain it under "disagreements".`],
  [['look'], `${run} look    pictures of every stop on every built page, on a computer and two phones. --page takes one page, or a preview's address`],
  [['motion'], `${run} motion check    the built site in a real browser, about three minutes. Exit 2: it couldn't tell, so look at its pictures. --page /repairs/ checks one, which isn't a pass for the site`],
  [['verify'], `verify: after npm run build. All seven are required, these five commands exactly.
{"commands":[{"scope":"check","argv":["npm","run","check"]},{"scope":"build","argv":["npm","run","build"]},{"scope":"system","argv":["node","scripts/palate.mjs","system","check"]},{"scope":"seo","argv":["node","scripts/palate.mjs","seo","check"]},{"scope":"facts","argv":["node","scripts/palate.mjs","facts","check"]}],"reviews":[{"scope":"browser","path":".palate/evidence/browser.json","result":"passed"},{"scope":"taste","path":".palate/grade/local-grade.json","result":"passed"}]}
browser.json: {"cases":[{"name":"enquiry journey","result":"passed"}]}, one for each journey walked.
taste is the file grade-local.mjs writes. If it never started, send {"scope":"taste","unjudged":"<reason>"}. If it ran but couldn't judge, add "unjudged" beside the path. Either way the site stays unverified.
${run} verify --check    says whether the last one still holds`],
];
const MORE = [
  [['system'], `${run} system guide    what the site is made of: read it before adding a page, section or part
${run} system compare    what the finished pages have, before adding one; --page /weddings/ holds a new page against them
${run} system add --input FILE    {"name":"Red","colour":"#c8102e"} or {"name":"Poster","size":"8rem","once":"why"}`],
  [['fact'], `${run} fact --input FILE    one fact, in the record and everything that reads it. "ask" lists the lines somebody typed, for the owner
{"from":"02 5550 0100","to":"02 5550 0199"}    a phone number, an address, a name; no "to" only looks
{"hours":["Mo-Th 07:00-17:00","Fr 07:00-15:00"]}    the whole week as it is now
{"day":"Thu 2026-12-24 07:00-12:00 Christmas Eve"}    one day that differs: "closed" for closed, "usual" to put it back
{"price":"Blocked drain","to":"$195"}
{"lines":"all","leave":["<id>"],"said":"<the owner's words>"}    their answer about the typed lines; "lines" can be a list of ids`],
  [['open'], `From a finished site to one a business can run on. Each answer has "say", for the owner in those words, and what you do.
${run} open    where it stands, the next step with its clicks, and GUIDE.html for the owner
${run} open inbox --input FILE    {"to":"hello@example.com"}: where enquiries go. "from" once their own domain sends
${run} open test --input FILE    {"agreed":"<the owner's yes>"}: one marked message through one live form. "form" names another, such as another company's
${run} open arrived --input FILE    {"word":"<the two words they read in it>"} or {"arrived":false}
${run} open done --input FILE    {"step":"google","said":"<their words>"}, or "phone"
${run} open guide    writes GUIDE.md and GUIDE.html again`],
  [['old-site'], `${run} old-site --input FILE    a rebuild: {"url":"https://old.example"} reads its pages and forwards each to the nearest new one
{"send":{"/old/":"/new/"},"drop":["/gone/"]}    the owner's answers; {"pages":["/a/"]} adds some by hand; {"none":"<why>"} when there never was one
Run it again with nothing once every page is built.`],
  [['undo'], `${run} undo    puts the site back to before the last change, in this folder. Run it again to undo that
${run} undo --input FILE    {"look":true} lists what it can go back to; {"to":"<id>"} goes there; {"only":["src/..."]} undoes one of several`],
  [['keep'], `${run} keep --event start|edit|publish    a finished site: where it's up to, after an edit, before going live. --anyway "<their reason>" records that the owner chose to publish with something left`],
  [['online'], `${run} online yes|no    the owner's answer, once, for an older site nobody recorded: is it already live?`],
  [['release'], `${run} release --input FILE --expect REVISION --op UNIQUE_ID    after deploying the verified build
{"url":"https://example.com/","host":"vercel","production":true}
Needs a current verification. If all it lacks is a taste grade, add "ungraded":true and tell the person it wasn't graded. When the owner chooses to go ahead with anything else, add "anyway":"<their reason>". Opens the live site, and refuses one that hides from search or names another address. "production":false records a preview.`],
  [['checkpoint'], `${run} checkpoint create --expect REVISION --op UNIQUE_ID
${run} checkpoint restore --id HASH --into /absolute/empty-target --expect REVISION --op UNIQUE_ID
The original stays as it is, and the new folder records where it came from. Verify the restored site again.
${run} checkpoint discard-staging --into /absolute/owned-staging --expect REVISION --op UNIQUE_ID
Only removes staging whose recorded process is proven gone.`],
  [['media'], `Generated media (Higgsfield), optional: see references/generated-media.md
${run} media detect    read-only; tell the person nothing when it's unavailable
${run} media consent --input FILE --op ID    {"decision":"cap-300"}: cap-300, cap-800, images-100 or declined
${run} media quote --input FILE    free: which model a need routes to, and its price
${run} media generate --input FILE --op ID
{"need":"still","args":["--prompt","...","--aspect_ratio","16:9"],"purpose":"Opening scene","direction":"a","dest":"src/directions/a/media/opening.png"}
Needs and their models: scripts/live/media-models.json. Later film legs add "chain":"<first leg op>".
${run} media connector --input FILE --op ID    the same input for the Higgsfield connector: what to price, then ("quoted":N) the one call to make
${run} media record --input FILE --op ID    {"credits":2,"url":"https://..."} for a connector job, or {"model":"...","credits":15,"purpose":"...","file":"src/..."}
${run} media status`],
];
const about = topic => [...PARTS, ...MORE].filter(([names]) => names.includes(topic)).map(([, text]) => text);
/** The commands a build uses, or everything about one command. */
export function help(topic) {
  const only = topic ? about(topic) : [];
  if (only.length) return `${only.join('\n')}\n`;
  return `${PARTS.map(([, text]) => text).join('\n\n')}\n\nAdd --help to one for its own part. For later: system guide, open, old-site, undo, fact, keep, online, release, checkpoint, media.\n`;
}
