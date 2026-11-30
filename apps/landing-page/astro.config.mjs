// @ts-check
import { defineConfig } from 'astro/config';

// A fully static site (dist/), hosted on Vercel. `site` makes the canonical and social-preview
// (og:image) links absolute, which crawlers need; change it if the site moves to its own domain.
export default defineConfig({
  site: 'https://coinroot.vercel.app',
  output: 'static',
  build: { inlineStylesheets: 'auto' },
});
