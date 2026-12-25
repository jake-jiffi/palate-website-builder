# Put a site online

Only when the person says so, and only the build that passed `verify`. After an edit to a finished site, run `verify` again ([what it needs](live-build.md#5-prove-it)), or step 4 will refuse it. A preview is not a release.

1. **The address.** The site's real address is `url` in `src/site.ts`. A build that knows it is the real site and invites search engines. A host's preview build hides itself. On a host that doesn't say which is which, set `SITE_ENV` to `production` or `preview`. `SITE_URL` overrides the address when it has to.
2. **What has to be live first:** the form's destination, a hosted CMS, Shopify access. Put their secrets in the host's settings, never in the code.
3. **Deploy.** On Vercel, `npm run deploy:preview` makes a preview. `npm run deploy` builds, runs the site audit and makes the real one. On another host, run `node scripts/palate.mjs audit`, then publish `dist/`.
4. **Record it.** `node scripts/palate.mjs release --input <file> --expect <revision> --op <unique-id>` with `{"url":"https://...","host":"vercel","production":true}`. It opens the live site and refuses one that hides from search, names another address or has pages that don't answer. It says what to change. `"production":false` records a preview, which has to stay hidden.

If the answer has `waitingFor`, the site is up at the host's address and the client's domain isn't connected yet, so it isn't released. Say that, help connect the domain, then record it again.
