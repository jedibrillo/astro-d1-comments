# astro-d1-comments

Self-hosted comments for Astro sites on Cloudflare Workers. Your comments live in
your own D1 database — no SaaS, no iframe, no tracking, and at personal-site scale
no bill: D1, Turnstile, and Workers all have generous free tiers.

- **One integration** injects the API routes into the Worker your site already deploys.
- **One component** renders the comment list + form, themeable with CSS custom properties.
- **Pending-by-default moderation** — nothing appears publicly until you approve it.
- **Two moderation clients, one API**: a built-in admin page and a CLI, both talking to
  the same bearer-token-gated endpoint.
- **Spam defenses**: Cloudflare Turnstile (server-verified), a honeypot field,
  same-origin checks, and per-IP rate limiting.

Requires Astro 5 with the [`@astrojs/cloudflare`](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)
adapter (static output is fine — the comment routes opt out of prerendering).

## Quick start

**1. Install**

```sh
npm install astro-d1-comments
```

**2. Create the database and apply the schema**

```sh
wrangler d1 create my-site-comments
wrangler d1 execute my-site-comments --remote --file=./node_modules/astro-d1-comments/schema.sql
```

**3. Bind it** in `wrangler.jsonc` (the `database_id` comes from step 2):

```jsonc
"d1_databases": [
  { "binding": "COMMENTS", "database_name": "my-site-comments", "database_id": "<id>" }
]
```

**4. Set secrets**

```sh
wrangler secret put COMMENTS_ADMIN_TOKEN   # any long random string — this is your moderation key
wrangler secret put TURNSTILE_SECRET_KEY   # from the Cloudflare Turnstile dashboard
```

**5. Add the integration and the component**

```js
// astro.config.mjs
import cloudflare from '@astrojs/cloudflare';
import d1Comments from 'astro-d1-comments';

export default defineConfig({
  output: 'static',
  adapter: cloudflare({ platformProxy: { enabled: true } }),
  integrations: [d1Comments({ siteKey: '<your-turnstile-site-key>' })],
});
```

```astro
---
import Comments from 'astro-d1-comments/Comments.astro';
---
<Comments />
```

That's it. Comments submit to `/api/comments`, wait in the moderation queue, and
render once approved.

## Moderation

Everything lands as `pending`. Two ways to review, both clients of the same
`GET/PATCH/DELETE /api/comments/admin` endpoint and the same
`COMMENTS_ADMIN_TOKEN`:

**Admin page** — visit `/comments-admin`, paste your token, approve / spam /
delete. The page is a static shell; all data access goes through the
token-gated API. For extra protection put the path behind
[Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/)
(free for personal use).

**CLI** —

```sh
export COMMENTS_SITE=https://example.com
export COMMENTS_ADMIN_TOKEN=<token>

npx astro-d1-comments pending          # what's waiting
npx astro-d1-comments approve 12 13    # publish
npx astro-d1-comments spam 14          # bury
npx astro-d1-comments delete 15        # gone forever
npx astro-d1-comments list all         # everything
```

## Component

```astro
<Comments />                              <!-- slug defaults to the current pathname -->
<Comments slug="/words/my-post" />        <!-- pin an explicit slug -->
<Comments heading={false} />              <!-- bring your own heading -->
```

Slugs are canonicalized (leading slash, no trailing slash), so `/words/my-post`
and `/words/my-post/` share a thread.

Theme with CSS custom properties on `.adc` — everything else inherits your page's
typography:

```css
.adc {
  --adc-border: var(--your-hairline);
  --adc-muted: var(--your-muted-text);
  --adc-accent: var(--your-accent);
}
```

## Integration options

```js
d1Comments({
  binding: 'COMMENTS',          // D1 binding name
  apiRoute: '/api/comments',    // public endpoint; admin API is apiRoute + '/admin'
  adminPage: '/comments-admin', // or false to disable the page
  siteKey: undefined,           // Turnstile site key; omit to disable Turnstile
  maxAuthorLength: 80,
  maxBodyLength: 4000,
  autoApprove: false,           // true = skip moderation (publish immediately)
})
```

Environment (Worker secrets / `.dev.vars`):

| Name | Required | Purpose |
| --- | --- | --- |
| `COMMENTS_ADMIN_TOKEN` | for moderation | Bearer token for the admin API, page, and CLI |
| `TURNSTILE_SECRET_KEY` | if `siteKey` set | Server-side Turnstile verification |
| `COMMENTS_IP_SALT` | no | Salt for the rate-limit IP hash |

## Security model

- Comment bodies and names are stored as plain text and rendered with
  `textContent` — markup never executes.
- Turnstile tokens are verified server-side; submissions without a valid token
  are rejected when a `siteKey` is configured.
- A hidden honeypot field silently swallows naive bots.
- Cross-origin POSTs are rejected; per-IP submissions are rate-limited
  (5 per 10 minutes, keyed on a salted SHA-256 of the client IP).
- Admin routes require `Authorization: Bearer <COMMENTS_ADMIN_TOKEN>`, compared
  in constant time. No token configured = admin API disabled.

## Local development

With `platformProxy` enabled, `astro dev` gets a real local D1. Apply the schema
locally and use Cloudflare's Turnstile test keys (widget always passes):

```sh
wrangler d1 execute my-site-comments --local --file=./node_modules/astro-d1-comments/schema.sql
```

```ini
# .dev.vars
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
COMMENTS_ADMIN_TOKEN=dev-admin-token
```

(Test site key: `1x00000000000000000000AA`.)

## Playground

This repo ships a runnable example:

```sh
npm install
cd playground
npm install
npm run db:local
npm run dev
```

## License

MIT © Chris Woodson
