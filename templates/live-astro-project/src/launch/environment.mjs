// Which address the site has, and whether this build is the real one. A build for the real site
// invites search engines; anything else hides itself. A site must never go out hidden because
// somebody missed a setting, so an ordinary build of a site that knows its address is the real one,
// and only a host that says "this is a preview" (or SITE_ENV) makes it otherwise.
const LOCAL = /^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[?::1?\]?|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|[^.]+)$|\.(?:localhost|local|internal|test|invalid)$/i;

/** @param {unknown} value */
export function publicOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || LOCAL.test(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

/** What the host says about this build: 'production', 'preview', or null when it says nothing.
 * @param {Record<string, string | undefined>} env */
function hosted(env) {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === 'production' ? 'production' : 'preview';
  if (env.NETLIFY && env.CONTEXT) return env.CONTEXT === 'production' ? 'production' : 'preview';
  if (env.SITE_ENV) return env.SITE_ENV === 'production' ? 'production' : 'preview';
  // Cloudflare names the branch and not which branch is live. SITE_ENV above settles an unusual one.
  if (env.CF_PAGES || env.WORKERS_CI) return /^(?:main|master|production)$/.test(env.CF_PAGES_BRANCH || env.WORKERS_CI_BRANCH || '') ? 'production' : 'preview';
  return null;
}

/** @param {Record<string, string | undefined>} env @param {string} [recorded] the address in src/site.ts */
export function environment(env, recorded = '') {
  const given = [
    ['SITE_URL', env.SITE_URL],
    ['src/site.ts', recorded],
    ['the host', env.NETLIFY ? env.URL : undefined],
    ['the host', env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`],
  ].find(([, value]) => value);
  const url = publicOrigin(given?.[1]);
  const said = hosted(env);
  let problem = null;
  if (given && !url) problem = `The site's address is "${given[1]}" (from ${given[0]}). It has to be the full public address, starting with https://.`;
  else if (!url) problem = "This site doesn't know its own web address yet. Put it in src/site.ts, in url.";
  return { url, name: said === 'preview' ? 'preview' : url ? 'production' : 'unknown', mustBeProduction: said === 'production', problem };
}
