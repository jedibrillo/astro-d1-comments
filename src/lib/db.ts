import type { APIContext } from 'astro';
import type { D1Database } from '../types.js';

export function getEnv(context: APIContext): Record<string, unknown> {
  // @astrojs/cloudflare exposes Worker bindings on locals.runtime.env
  // (in `astro dev` too, when platformProxy is enabled).
  const locals = context.locals as { runtime?: { env?: Record<string, unknown> } };
  return locals.runtime?.env ?? {};
}

export function getDB(context: APIContext, binding: string): D1Database {
  const db = getEnv(context)[binding] as D1Database | undefined;
  if (!db) {
    throw new Error(
      `astro-d1-comments: D1 binding "${binding}" not found. Add a d1_databases entry ` +
        `with binding = "${binding}" to your wrangler config. In dev, enable ` +
        `platformProxy in the @astrojs/cloudflare adapter options.`,
    );
  }
  return db;
}

/** Detect the "table hasn't been created yet" failure to return a helpful hint. */
export function isMissingTableError(err: unknown): boolean {
  return err instanceof Error && /no such table/i.test(err.message);
}

export const MISSING_TABLE_HINT =
  'The comments table does not exist yet. Apply the schema: ' +
  'wrangler d1 execute <DB_NAME> --remote --file=./node_modules/astro-d1-comments/schema.sql';

/**
 * Canonicalize a page slug so writes and reads agree regardless of
 * trailing-slash style: leading slash, no trailing slash (except root).
 */
export function normalizeSlug(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (s.length > 512) return null;
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/{2,}/g, '/');
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
