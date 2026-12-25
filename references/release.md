# Put a site online

Only when the person says so, and only the build that passed `verify`. A preview is not a release.

**If only the taste grade couldn't run,** the site can still go out when the person agrees: add `"ungraded":true` in step 4, and tell them it wasn't graded and why.

**After an edit to a finished site, in this order,** because each step looks at what the one before it left:

1. `keep --event publish`, from the plugin. It can still correct the styles, so it goes first.
2. Open the chosen direction again and refresh its record with `option`. Any edit makes that record out of date, and `verify` fails until it is refreshed.
3. `verify`, with [what it needs](live-build.md#5-prove-it).

## Going live

1. **The address.** The site's real address is `url` in `src/site.ts`. A build that knows it is the real site and invites search engines. A host's preview build hides itself. On a host that doesn't say which is which, set `SITE_ENV` to `production` or `preview`. `SITE_URL` overrides the address when it has to.
2. **What has to be live first:** the form's destination, a hosted CMS, Shopify access. Put their secrets in the host's settings, never in the code.
3. **Deploy.** On Vercel, `npm run deploy:preview` makes a preview. `npm run deploy` builds, runs the site's own audit if it has one, and makes the real one. On another host, run `node scripts/palate.mjs audit`, then publish `dist/`.
4. **Record it.** `node scripts/palate.mjs release --input <file> --expect <revision> --op <unique-id>` with `{"url":"https://...","host":"vercel","production":true}`. It opens the live site and says what to change if it hides from search, names another address or has pages that don't answer. `"production":false` records a preview, which has to stay hidden.

If the answer has `waitingFor`, the site is up at the host's address and the client's domain isn't connected yet, so it isn't released. Say that, help connect the domain, then record it again.
