// What each finding says to the person: what's wrong, why it matters, and what happens next.
// "never" marks the ones no exception can excuse: with these the site is hidden, unsafe or unread.
const w = (wrong, why, fix, never = false) => ({ wrong, why, fix, never });
// "each" marks a finding about one detail, such as one phone number. An exception has to name it.
const each = words => ({ ...words, each: true });
const HIDDEN = 'A hidden site never turns up when people search for you, however good it is.';
const UNREAD = "A check that didn't run is never a pass.";
const FOUND = "Search engines use it to work out what a page is and when to show it.";

export const WORDS = {
  // Did the check see the site?
  no_build: w("There's no finished copy of the site to check.", UNREAD, "I'll build the site, then check it again.", true),
  no_pages: w('The finished copy of the site has no pages in it.', UNREAD, "I'll find out why the build came out empty and build it again.", true),
  check_stopped: w('The check stopped part-way through.', UNREAD, "I'll find out why and run it again.", true),
  stale_build: w('The site has changed since the finished copy was made.', 'The check would be reading an old version.', "I'll build it again, then check that.", true),
  page_unread: w("A page is empty or too big to read, so it wasn't checked.", UNREAD, "I'll fix the page and check it again.", true),
  facts_unread: w("I couldn't read the business's own facts.", "Without them I can't tell a real detail from a made-up one.", "I'll repair the facts file and check again.", true),
  host_settings_unread: w("I couldn't read the hosting settings.", UNREAD, "I'll repair them and check again.", true),
  redirects_unread: w("I couldn't read the list of old addresses.", UNREAD, "I'll repair the list and check again.", true),
  server_pages_unread: w('Some pages are made when a visitor asks for them, so this check could not read them.', UNREAD, "I'll check those pages on a running copy of the site, then record that it was done."),
  home_missing: w('The site has no home page.', 'Most people arrive there.', "I'll add one.", true),

  // Can people find it?
  hidden_from_search: w('This site is telling Google to stay away.', HIDDEN, "I'll build it as the real site, so search engines are invited in.", true),
  local_address: w('Part of the site points at an address only this computer can open.', 'Visitors and Google would be sent somewhere that does not exist for them.', "I'll put the site's real address in and build it again.", true),
  address_unknown: w("The site doesn't know its own web address yet.", 'Google and shared links need the full address, and without it the site hides itself from search.', "I'll ask you for the address if I don't have it, put it in, and build again.", true),
  script_calls_here: w('A script on the site asks this computer for something.', "On anyone else's computer there is nothing there to answer, so that part won't work.", "I'll point it at the real address and build again."),
  address_mismatch: w('A page says it belongs to a different web address.', 'Google would give the credit to that other address.', "I'll point every page at the site's own address and build again.", true),
  preview_index_review: w('This preview copy does not ask search engines to stay away.', 'An unfinished copy could turn up in search.', "I'll mark the preview as private to search engines.", true),
  index_exclusion_review: w('A page asks not to be listed in search.', "Nobody will find it by searching. That's right for a thank-you page and wrong for almost anything else.", "I'll let it be listed, or write down why it should stay hidden."),
  crawler_exclusion_review: w('Google or Bing is told not to read a page.', HIDDEN, "I'll let them read it."),
  robots_missing_or_unread: w('The site has no instructions for search engines.', 'They look for these first.', "I'll put them back."),
  robots_format_review: w("The instructions for search engines aren't written in a way they can read.", 'They may ignore them.', "I'll rewrite them."),
  snippet_restricted: w('A page stops Google showing any of its words in results.', 'A result with no description gets fewer clicks.', "I'll remove that limit."),
  nofollow_review: w('A page tells Google to ignore its links.', 'The pages it links to are harder to find.', "I'll remove that instruction."),
  canonical_missing: w("A page doesn't say which address is its real one.", 'Copies of the page can compete with each other in search.', "I'll add it."),
  canonical_multiple: w('A page gives more than one real address.', 'Search engines may ignore all of them.', "I'll leave just the right one."),
  canonical_review: w("A page's real address isn't written properly.", 'Search engines will ignore it.', "I'll correct it."),
  canonical_differs: w('A page tells Google that a different page is the real one.', 'Google may drop this page from search.', "I'll point the page at itself."),
  sharing_url_mismatch: w('The address used for sharing is different from the page address.', 'Shares and likes get counted against the wrong page.', "I'll make them match."),

  // The site's own list of pages.
  sitemap_missing: w("There's no list of pages for search engines.", 'New pages take longer to be found.', "I'll build the list."),
  sitemap_declaration_review: w("Search engines aren't told where the list of pages is, or are told the wrong place.", 'They may never read it.', "I'll correct it."),
  sitemap_entrypoint_review: w('The list of pages has an unusual name and nothing points to it.', 'Search engines may not find it.', "I'll name it properly."),
  sitemap_child_unchecked: w('Part of the list of pages is missing.', 'The pages on it may not be found.', "I'll rebuild the list."),
  sitemap_format_review: w("The list of pages isn't in the standard form.", 'Search engines may reject it.', "I'll rebuild it."),
  sitemap_entry_review: w('An entry in the list of pages is broken.', 'That page may be skipped.', "I'll fix the entry."),
  sitemap_origin_review: w('The list of pages names a different website.', 'Search engines ignore entries for other sites.', "I'll rebuild it with this site's address."),
  sitemap_variant_unchecked: w('The list of pages includes an address with extra settings on the end.', 'It can make one page look like several.', "I'll list the plain address."),
  sitemap_location_review: w('An address in the list of pages is badly formed.', "Search engines can't open it.", "I'll correct it."),
  sitemap_parse_review: w("The list of pages can't be read.", 'Search engines will ignore all of it.', "I'll rebuild it."),
  sitemap_no_usable_urls: w('The list of pages is empty.', 'It tells search engines there is nothing here.', "I'll rebuild it."),
  sitemap_unreferenced_review: w('There is a second list of pages that nothing points to.', 'It may be an old one with old addresses.', "I'll join it up or remove it."),
  sitemap_not_in_export: w("The list of pages includes a page that doesn't exist.", 'Search engines would arrive at a dead end.', "I'll take it off the list, or put the page back."),
  sitemap_redirect: w('The list of pages includes an old address.', 'Only current pages belong on it.', "I'll list the new address."),
  not_in_sitemap: w('A page is missing from the list search engines read.', 'It takes longer to be found.', "I'll add it."),
  excluded_in_sitemap: w('A page asks to stay hidden but is on the list for search engines.', 'It gives two opposite instructions.', "I'll take it off the list."),
  no_inbound_in_export: w('Nothing on the site links to this page.', 'Visitors can only reach it if they already know the address.', "I'll link to it from the page where people would look for it."),

  // What each page says about itself.
  title_missing: w('A page has no title.', 'The title is the headline in search results and the name on the browser tab.', "I'll write one from what the page says."),
  title_multiple: w('A page has more than one title.', 'Search engines pick one, and it may be the wrong one.', "I'll keep the right one."),
  description_missing: w('A page has no description.', 'It is the text under the headline in search results.', "I'll write one from what the page says."),
  description_multiple: w('A page has more than one description.', 'Search engines pick one, and it may be the wrong one.', "I'll keep the right one."),
  duplicate_title: w('Two or more pages have the same title.', "People and search engines can't tell them apart.", "I'll give each its own."),
  duplicate_description: w('Two or more pages have the same description.', "People and search engines can't tell them apart.", "I'll give each its own."),
  duplicate_canonical: w('Two or more pages claim the same address.', 'Only one of them will show in search.', "I'll give each its own address."),
  language_missing: w("A page doesn't say what language it's in.", 'Screen readers can use the wrong voice for it.', "I'll add it."),
  h1_review: w('A page should have one main heading, and this one has none or several.', 'It tells people and search engines what the page is about.', "I'll set one main heading."),
  h1_empty_review: w("A page's main heading has no words in it.", 'Search engines and screen readers find nothing there.', "I'll give it words."),
  name_differs: w('A button or link is called something other than the words it shows.', "People who steer by voice say the words they see, and nothing happens.", "I'll make its name match its words."),
  action_not_first: w("The first thing to press at the top of the home page isn't the way to reach you.", 'Someone ready to get in touch has to go looking.', "I'll put that first, with the same words wherever it appears."),
  action_split: w('The button at the top of the home page and the one in its opening ask for different things.', 'A visitor who is ready has to choose between them.', "I'll make the main one the same in both, and the other one plainer."),
  main_missing: w("A page doesn't mark where its main content starts.", "People using a screen reader can't skip the menu.", "I'll mark it."),
  main_empty_review: w("A page's main area has no words.", 'Search engines see an empty page.', "I'll put the content where it can be read."),
  placeholder_left: w('Some stand-in text is still on the site.', 'Visitors would see it.', "I'll replace it with the real words, or take it out."),
  hreflang_self_review: w("A page lists its other languages but not itself.", 'Search engines may ignore the whole list.', "I'll add the page to its own list."),
  hreflang_absolute_review: w("A page's list of languages uses short addresses.", 'Search engines need full ones.', "I'll write them in full."),
  hreflang_return_review: w("Two language versions of a page don't point at each other.", 'Search engines ignore one-way links between languages.', "I'll link both ways."),

  // Sharing.
  sharing_missing: w('A page is missing details used when its link is shared.', 'The link shows up without a picture or a proper headline.', "I'll add them."),
  share_image_shared: w('Several pages show the same picture when shared.', "People can't tell which page they were sent.", "I'll make a picture for each page, in the site's own design."),
  share_image_small: w("A page's sharing picture is too small.", 'It shows as a tiny square, or not at all.', "I'll make it full size."),
  share_image_format: w("A page's sharing picture is in a format most apps can't show.", 'The link would appear with no picture.', "I'll save it as a JPEG."),
  share_image_relative: w("A page's sharing picture doesn't have a full address.", 'Other apps cannot find it.', "I'll write the address in full."),
  icon_missing: w('The site has no icon.', 'Browser tabs, bookmarks and search results show a blank one.', "I'll add one in the site's own design."),

  // Structured data.
  schema_missing: w("A page has no labels for search engines.", FOUND, "I'll add them, using only facts you've given."),
  jsonld_invalid: w("A page's labels for search engines are broken.", 'They will be ignored completely.', "I'll repair them."),
  schema_shape_review: w("A page's labels don't say what they describe.", 'Search engines will ignore them.', "I'll correct them."),
  schema_fields_review: w("A page's labels are missing something they need.", 'Search engines may ignore them.', "I'll fill it in from your facts, or remove the label."),
  schema_home_business: w("The home page doesn't tell search engines which business this is.", 'It is how they connect your name, phone and address.', "I'll add it from your facts."),
  schema_service_missing: w("Your services aren't labelled as services.", FOUND, "I'll label them, using only facts you've given."),
  schema_product_missing: w("Your products aren't labelled as products.", 'Prices and stock can show in search results when they are.', "I'll label them, using only facts you've given."),
  schema_software_missing: w("Your product isn't labelled as software.", FOUND, "I'll label it, using only facts you've given."),
  schema_article_missing: w("An article isn't labelled as an article.", FOUND, "I'll label it."),
  schema_faq_missing: w("A page answers questions but doesn't label them as questions and answers.", 'Answer engines look for that label.', "I'll label them, word for word as shown."),
  schema_breadcrumb_missing: w("A page doesn't say where it sits in the site.", 'Search results can show the path to a page when it does.', "I'll add it."),
  product_eligibility_review: w("A product is labelled without a price, rating or review.", 'Search engines will not show it as a product.', "I'll add the price if you've given it, or remove the label."),
  schema_not_on_page: w("A page tells search engines something that visitors can't see and you haven't told me.", 'Google can penalise that, and it may not be true.', "I'll remove it, or show it on the page if it's one of your facts.", true),
  schema_wrong_address: w("A page's labels point at a different website.", 'Search engines would describe that site instead of yours.', "I'll correct the address."),
  schema_several_businesses: w('The site describes more than one business.', "Search engines can't tell which one it belongs to.", "I'll use your business name everywhere."),

  // Short answers.
  answer_missing: w("The site has no short answer to \"who are you, what do you do and where?\"", 'It is what people look for first, and what answer engines quote.', "I'll write it in a sentence or two from your facts and show it on the home page."),
  answer_not_shown: w("The short answer about the business isn't on the home page.", "Search and answer engines only trust what visitors can read.", "I'll put it on the home page, word for word."),
  answer_incomplete: w('The short answer about the business leaves something out.', "It's the first thing people want to know.", "I'll add it from your facts."),
  answer_length: w('The short answer about the business is too short or too long to quote.', 'Answer engines lift one or two sentences.', "I'll make it one or two sentences."),
  question_unanswered: w("A page asks a question and doesn't answer it in plain sight.", 'Visitors who came for the answer leave.', "I'll answer it from your facts, or take the question out."),
  answer_too_long: w('An answer takes too long to get to the point.', 'People and answer engines read the first line or two.', "I'll put a short answer first and the detail after it."),
  fact_not_shown: w("Something you told me isn't anywhere on the site.", 'Visitors would want to know it.', "I'll add it where people would look."),
  fact_not_recorded: each(w("A phone number or email on the pages isn't one you've given me.", 'If it is wrong, people reach nobody. If it is right, it belongs with your other details.', "I'll ask you about it if I can't tell. A right one goes in your details, beside the others. A wrong one gets corrected.")),
  phone_not_tappable: w("The phone number can't be tapped to call.", 'Most visitors are on a phone.', "I'll make it a tap-to-call link."),

  // Links, forms and pages that should exist.
  link_not_in_export: w("A link goes to a page that doesn't exist.", 'Visitors hit a dead end.', "I'll point it at the right page, or remove it."),
  link_empty: w('A link goes nowhere.', 'People tap it and nothing happens.', "I'll give it somewhere to go, or remove it."),
  link_unnamed: w('A link or button has no words, even for a screen reader.', "People who can't see it won't know what it does.", "I'll name it."),
  contact_link_broken: w('A phone or email link is wrong.', 'Tapping it would not reach you.', "I'll correct it."),
  anchor_missing: w("A link jumps to a part of a page that isn't there.", 'People tap it and nothing happens.', "I'll fix where it points."),
  asset_not_in_export: w('A page asks for a picture or file that is missing.', 'Visitors see a gap, or something stops working.', "I'll put the file back or remove the reference."),
  mixed_content_review: w("A page loads something over a connection that isn't secure.", 'Browsers block it or warn visitors.', "I'll load it securely."),
  input_unlabelled: w('A form field has no label.', "People using a screen reader can't tell what to type.", "I'll label it."),
  form_says_sent: w('A form tells people their message went, even when it didn\'t.', 'They would wait for an answer to a message you never got.', "I'll make it wait to hear that the message went, and say so when it didn't."),
  form_goes_nowhere: w('A form has nowhere to send what people type.', 'You would never get their message.', "I'll connect it, or ask you where enquiries should go. Until then it has to say that it isn't connected yet."),
  frame_unnamed: w('Something embedded in a page has no name.', "People using a screen reader can't tell what it is.", "I'll name it."),
  duplicate_id: w('Two things on a page share one name behind the scenes.', 'Links and form labels can go to the wrong one.', "I'll give each its own."),
  not_found_missing: w('There is no "page not found" page.', "Someone with an old or mistyped link gets the host's blank error.", "I'll add one that leads back to the site."),
  not_found_stranded: w("The \"page not found\" page doesn't link to the home page.", 'People who land there have nowhere to go.', "I'll add the link."),
  old_fact_lost: w('Something your old website told people is missing here, or reads differently.', 'People who relied on it would ring to ask, or go elsewhere.', "I'll put it back, or note why it's left out."),
  fact_not_theirs: w("The site says something that isn't on your old website and didn't come from you.", 'People would act on it, and it may not be true.', "I'll take it out, unless you tell me it's right."),
  old_address_lost: w('An address from the old website leads nowhere on the new one.', 'People with old links, and Google, would hit a dead end, and the page loses its place in search.', "I'll send it to the closest page on the new site."),
  redirect_broken: w('An old address leads somewhere that is not right.', 'People following it hit a dead end or a detour.', "I'll send it straight to the right page."),
  page_forwarded: w("Nobody can open one of the pages, because its address forwards somewhere else.", 'Browsers remember a permanent forward, so people can miss the page long after it is fixed.', "I'll take the forward off, and build again.", true),
  redirect_shadowed: w('An address is listed as old, but a page still lives there.', 'One of them will never be seen.', "I'll keep whichever is right."),
  redirect_not_wired: w("An old address is on the list, but the finished site doesn't act on it yet.", 'People following it hit a dead end.', "I'll build the site again so it takes effect."),
  llms_missing: w('The short summary for answer engines is missing.', 'It gives them your facts in one place.', "I'll put it back."),
  llms_broken: w("The summary for answer engines links to a page that doesn't exist.", 'They would follow it to a dead end.', "I'll build it again from the real pages."),

  // Safety.
  headers_missing: w('The site is missing some of the safety instructions browsers follow.', "They stop other sites from tricking your visitors or misusing your pages.", "I'll put them back."),
  policy_blocks_content: w("The site's safety settings would block something a page needs.", 'It works on this computer and breaks once the site is live.', "I'll host it with the site, or allow that one source."),
  draft_published: w('Private working files are in the finished site.', 'Anyone could open them.', "I'll take them out and build again.", true),
  settings_published: w('A file that only ever holds private settings is in the finished site.', 'Anyone could open it and read what it holds.', "I'll take it out and build again. Anything in it that's a password or a key needs replacing."),
  secret_published: w('A private key is in the finished site.', 'Anyone could use it.', "I'll take it out. Then replace it with the service that issued it, because it can't be trusted now.", true),
  tracking_without_consent: w('Visitor tracking starts before anyone has agreed to it.', 'That can break privacy rules, and visitors were not asked.', "I'll move it behind the yes or no question."),
  measurement_id_wrong: w("A visitor-counting ID isn't right, so nothing would be counted.", "You'd see no visits and not know why.", "I'll check the ID with you."),

  // Reading, seeing and speed.
  viewport_missing: w("A page isn't set up for phones.", 'It shows as a tiny desktop page.', "I'll set it up."),
  zoom_blocked: w("A page stops people zooming in.", "People who need bigger text can't read it.", "I'll allow zooming."),
  alt_missing: w('A picture has no description.', "People who can't see it, and search engines, get nothing.", "I'll describe it, or mark it as decoration."),
  dimensions_review: w("A picture's size isn't given.", 'The page jumps while it loads.', "I'll add its size."),
  hero_lazy: w("A page's opening picture waits before it loads.", 'The page feels slow, because the first thing people see comes last.', "I'll load it straight away."),
  image_heavy: w('A picture is far bigger than it needs to be.', 'It is slow on a phone.', "I'll resize it."),
  video_heavy: w('A video starts by itself and is too big, or has no still picture to show first.', 'It is slow and uses up visitors’ data.', "I'll shrink it and give it a still picture."),
  script_heavy: w('A page loads a lot of code.', 'Phones take a while to respond.', "I'll load less of it, or load it later."),
  page_weight: w('A whole page is far too big for a phone.', 'It is slow on the road, and it uses up people\'s data.', "I'll shrink the biggest things on it first."),
  page_heavy: w('A page is very large before any pictures load.', 'It is slow on a phone.', "I'll trim it."),
  font_format: w('A font is saved in a slow format.', 'Words take longer to appear.', "I'll convert it."),
  font_display: w('Words stay invisible until a font has loaded.', 'On a slow phone people look at a blank page.', "I'll show them straight away."),
  fonts_heavy: w('A page loads too much in fonts.', 'Words take longer to appear.', "I'll drop the weights it doesn't use."),
  font_outside: w("Fonts come from another company's server.", "It's slower, and tells that company about each visitor.", "I'll keep the fonts with the site."),

  // Recorded exceptions.
  exception_invalid: w("A recorded exception isn't complete.", 'An exception needs a finding, a page, a reason and an end date within a year.', "I'll complete it, or fix the thing it was excusing.", true),
  exception_expired: w('An agreed exception has run out.', 'It was only meant to last until its date.', "I'll fix what it was excusing, or ask you whether it still stands.", true),
  exception_refused: w("A recorded exception covers something that can't be excused.", 'It would let the site go out hidden, unsafe or unchecked.', "I'll fix the cause.", true),
};
// A private key is the one thing the owner can't choose to publish. The others here aren't choices: there
// was nothing to read, or the exception itself is wrong.
for (const code of ['secret_published', 'no_build', 'no_pages', 'exception_invalid', 'exception_expired', 'exception_refused']) WORDS[code].locked = true;
