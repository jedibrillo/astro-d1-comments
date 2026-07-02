import { json } from './http.js';

/**
 * Shared admin auth for the admin API — and therefore for both of its
 * clients (the injected admin page and the CLI): a bearer token compared
 * against the COMMENTS_ADMIN_TOKEN Worker secret.
 */
export async function isAuthorized(request: Request, env: Record<string, unknown>): Promise<boolean> {
  const expected = typeof env.COMMENTS_ADMIN_TOKEN === 'string' ? env.COMMENTS_ADMIN_TOKEN : '';
  if (!expected) return false;
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return false;
  return timingSafeEqual(match[1], expected);
}

export function unauthorized(env: Record<string, unknown>): Response {
  const configured = typeof env.COMMENTS_ADMIN_TOKEN === 'string' && env.COMMENTS_ADMIN_TOKEN.length > 0;
  return json(
    {
      error: configured
        ? 'Unauthorized. Send Authorization: Bearer <COMMENTS_ADMIN_TOKEN>.'
        : 'Admin disabled: the COMMENTS_ADMIN_TOKEN secret is not set on this deployment.',
    },
    401,
    { 'WWW-Authenticate': 'Bearer' },
  );
}

/** Compare via fixed-length SHA-256 digests so length and content leak nothing. */
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ua = new Uint8Array(da);
  const ub = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}
