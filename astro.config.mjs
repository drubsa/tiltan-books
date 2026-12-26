import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.tiltanbooks.com',
  outDir: 'site-output',
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [
    sitemap({
      filter: (page) => !/\/(404|cart)\/?$|\/admin(\/|$)/.test(page),
      i18n: { defaultLocale: 'he', locales: { he: 'he-IL' } },
    }),
  ],
});
