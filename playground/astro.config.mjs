// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import d1Comments from 'astro-d1-comments';

export default defineConfig({
  output: 'static',
  // platformProxy gives `astro dev` real local bindings (D1 via miniflare).
  adapter: cloudflare({ platformProxy: { enabled: true } }),
  integrations: [
    d1Comments({
      // Cloudflare's public Turnstile test key: widget always passes.
      siteKey: '1x00000000000000000000AA',
    }),
  ],
});
