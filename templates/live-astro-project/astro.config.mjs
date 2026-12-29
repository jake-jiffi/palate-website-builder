import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import liveDesignPreview from './palate-preview/integration.mjs';
import launch, { inSitemap } from './src/launch/integration.mjs';
import { environment } from './src/launch/environment.mjs';
import { site } from './src/site.ts';
import redirects from './src/redirects.json' with { type: 'json' };

// The site's address comes from src/site.ts, or SITE_URL. src/launch/environment.mjs decides
// whether this build is the real site or a preview that must stay out of search.
const here = environment(process.env, site.url);

export default defineConfig({
  site: here.url || 'http://localhost:4321',
  output: 'static',
  redirects,
  // Pictures get the right size for each screen, and styles arrive with the page, without being asked for.
  image: { layout: 'constrained', responsiveStyles: true },
  build: { inlineStylesheets: 'always' },
  integrations: [liveDesignPreview(), sitemap({ filter: inSitemap }), launch({ here, redirects })],
  devToolbar: { enabled: false },
  vite: { define: { 'import.meta.env.PUBLIC_SITE_ENV': JSON.stringify(here.name) } },
});
