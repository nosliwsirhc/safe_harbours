// @ts-check
import { defineConfig, passthroughImageService, sessionDrivers } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Every route sets `prerender = false`: pages are rendered by the Worker on each
// request from the database (and cached at the edge by src/middleware.ts), so an
// edit in /admin is live on publish with no rebuild. `output: 'static'` below is
// only Astro's default for a route that does not say; none relies on it.
export default defineConfig({
  site: 'https://www.safeharbours.ca',
  output: 'static',
  trailingSlash: 'never',
  // Emit flat files (/our-story.html, not /our-story/index.html) so Cloudflare
  // serves no-slash URLs with a 200 instead of 308-redirecting to a trailing
  // slash — keeps the served URL matching our no-slash canonicals.
  build: { format: 'file' },
  // Astro 7 changed the default to 'jsx' (React-style whitespace rules), which
  // drops whitespace that spans a line break between elements in `.astro`
  // templates. `true` keeps Astro 6's lossless compression, so the built pages
  // stay as they were. It has no effect on content rendered with `set:html`.
  compressHTML: true,
  // imageService 'compile' transforms images at build time for prerendered
  // routes instead of using a runtime Cloudflare Images binding. Combined with
  // passthroughImageService below, this avoids requiring an IMAGES binding on
  // the Worker.
  adapter: cloudflare({ imageService: 'compile' }),
  // The sitemap is served live from D1 by src/pages/sitemap.xml.ts, NOT the
  // @astrojs/sitemap integration: that integration only sees build-time routes
  // and would miss every SSR page/article/job (and go stale on publish).
  // Images are served as-is from public/ (the mirror writes them under
  // public/assets/), so no build-time image transformation is needed.
  image: { service: passthroughImageService() },
  prefetch: { prefetchAll: true },
  // We don't use Astro sessions. Without an explicit driver the Cloudflare
  // adapter defaults to a KV-backed session and emits a SESSION KV binding
  // that would need a provisioned namespace at deploy time. A memory driver
  // keeps the build binding-free; nothing in the site ever reads a session.
  // @ts-expect-error — `memory` exists at runtime (it's in sessionDrivers) but is
  // omitted from Astro's sessionDrivers type. Self-clears if Astro fixes the type.
  session: { driver: sessionDrivers.memory() },
});
