import type { AstroIntegration } from 'astro';
import type { D1CommentsConfig } from './types.js';

export interface D1CommentsOptions {
  /** D1 binding name from wrangler config. Default: "COMMENTS". */
  binding?: string;
  /** Public comments endpoint. Default: "/api/comments". */
  apiRoute?: string;
  /** Admin page path, or false to disable. Default: "/comments-admin". */
  adminPage?: string | false;
  /**
   * Turnstile site key (public, safe to commit). The matching
   * TURNSTILE_SECRET_KEY must be set as a Worker secret. When omitted,
   * Turnstile verification is disabled entirely.
   */
  siteKey?: string;
  /** Default: 80. */
  maxAuthorLength?: number;
  /** Default: 4000. */
  maxBodyLength?: number;
  /** Publish comments immediately instead of holding for moderation. Default: false. */
  autoApprove?: boolean;
}

const VIRTUAL_ID = 'virtual:astro-d1-comments/config';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_ID;

function normalizeRoute(route: string): string {
  let r = route.trim();
  if (!r.startsWith('/')) r = '/' + r;
  if (r.length > 1 && r.endsWith('/')) r = r.slice(0, -1);
  return r;
}

export default function d1Comments(options: D1CommentsOptions = {}): AstroIntegration {
  const config: D1CommentsConfig = {
    binding: options.binding ?? 'COMMENTS',
    apiRoute: normalizeRoute(options.apiRoute ?? '/api/comments'),
    adminApiRoute: '',
    adminPage:
      options.adminPage === false ? false : normalizeRoute(options.adminPage ?? '/comments-admin'),
    siteKey: options.siteKey,
    maxAuthorLength: options.maxAuthorLength ?? 80,
    maxBodyLength: options.maxBodyLength ?? 4000,
    autoApprove: options.autoApprove ?? false,
  };
  config.adminApiRoute = config.apiRoute + '/admin';

  return {
    name: 'astro-d1-comments',
    hooks: {
      'astro:config:setup': ({ injectRoute, updateConfig, logger }) => {
        updateConfig({
          vite: {
            plugins: [
              {
                name: 'astro-d1-comments-config',
                resolveId(id: string) {
                  if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
                },
                load(id: string) {
                  if (id === RESOLVED_VIRTUAL_ID)
                    return `export default ${JSON.stringify(config)};`;
                },
              },
            ],
          },
        });

        injectRoute({
          pattern: config.apiRoute,
          entrypoint: 'astro-d1-comments/routes/comments.js',
          prerender: false,
        });
        injectRoute({
          pattern: config.adminApiRoute,
          entrypoint: 'astro-d1-comments/routes/admin.js',
          prerender: false,
        });
        if (config.adminPage) {
          injectRoute({
            pattern: config.adminPage,
            entrypoint: 'astro-d1-comments/AdminPage.astro',
            prerender: false,
          });
        }

        if (!config.siteKey) {
          logger.warn(
            'No Turnstile siteKey configured — comment submissions are not bot-protected. ' +
              'Set siteKey (and the TURNSTILE_SECRET_KEY secret) before going to production.',
          );
        }
      },
    },
  };
}
