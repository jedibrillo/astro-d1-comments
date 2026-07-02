import type { APIRoute } from 'astro';
import config from 'virtual:astro-d1-comments/config';
import { json } from '../lib/http.js';
import {
  getDB,
  getEnv,
  isMissingTableError,
  MISSING_TABLE_HINT,
  normalizeSlug,
  sha256Hex,
} from '../lib/db.js';
import { verifyTurnstile } from '../lib/turnstile.js';

export const prerender = false;

// Submissions per ip_hash allowed in a 10-minute window.
const RATE_LIMIT = 5;

export const GET: APIRoute = async (context) => {
  const slug = normalizeSlug(context.url.searchParams.get('slug') ?? '');
  if (!slug) return json({ error: 'Missing or invalid ?slug parameter.' }, 400);

  try {
    const db = getDB(context, config.binding);
    const { results } = await db
      .prepare(
        `SELECT id, author, website, body, created_at
           FROM comments
          WHERE slug = ?1 AND status = 'approved'
          ORDER BY created_at ASC, id ASC`,
      )
      .bind(slug)
      .all();
    return json({ comments: results });
  } catch (err) {
    if (isMissingTableError(err)) return json({ error: MISSING_TABLE_HINT }, 500);
    throw err;
  }
};

export const POST: APIRoute = async (context) => {
  const { request } = context;

  // Same-origin check: browsers always send Origin on cross-site POSTs.
  const origin = request.headers.get('origin');
  if (origin && origin !== context.url.origin) {
    return json({ error: 'Cross-origin submissions are not accepted.' }, 403);
  }

  const fields = await readFields(request);
  if (!fields) return json({ error: 'Unsupported content type. Send JSON or form data.' }, 415);

  // Honeypot: pretend success so bots don't learn they were caught.
  if (fields.phone) return json({ ok: true, status: 'pending' }, 201);

  const slug = normalizeSlug(fields.slug ?? '');
  const author = (fields.author ?? '').trim().replace(/\s+/g, ' ');
  const body = normalizeBody(fields.body ?? '');
  const website = normalizeWebsite(fields.website ?? '');

  if (!slug) return json({ error: 'Missing or invalid slug.' }, 400);
  if (!author || author.length > config.maxAuthorLength) {
    return json({ error: `Name is required (at most ${config.maxAuthorLength} characters).` }, 400);
  }
  if (!body || body.length > config.maxBodyLength) {
    return json({ error: `Comment is required (at most ${config.maxBodyLength} characters).` }, 400);
  }
  if (website === null) return json({ error: 'Website must be a valid http(s) URL.' }, 400);

  const env = getEnv(context);

  if (config.siteKey) {
    const secret = typeof env.TURNSTILE_SECRET_KEY === 'string' ? env.TURNSTILE_SECRET_KEY : '';
    if (!secret) {
      return json(
        { error: 'Server misconfigured: Turnstile siteKey is set but the TURNSTILE_SECRET_KEY secret is missing.' },
        500,
      );
    }
    const token = fields['cf-turnstile-response'] ?? fields.turnstileToken ?? '';
    const ok = token && (await verifyTurnstile(secret, token, clientIP(request)));
    if (!ok) return json({ error: 'Spam check failed. Please try again.' }, 400);
  }

  const salt = typeof env.COMMENTS_IP_SALT === 'string' ? env.COMMENTS_IP_SALT : 'astro-d1-comments';
  const ip = clientIP(request);
  const ipHash = ip ? await sha256Hex(`${salt}|${ip}`) : null;

  try {
    const db = getDB(context, config.binding);

    if (ipHash) {
      const row = await db
        .prepare(
          `SELECT COUNT(*) AS n FROM comments
            WHERE ip_hash = ?1 AND created_at > datetime('now', '-10 minutes')`,
        )
        .bind(ipHash)
        .first<{ n: number }>();
      if ((row?.n ?? 0) >= RATE_LIMIT) {
        return json({ error: 'Too many comments in a short time. Please wait a few minutes.' }, 429);
      }
    }

    const status = config.autoApprove ? 'approved' : 'pending';
    await db
      .prepare(
        `INSERT INTO comments (slug, author, website, body, status, ip_hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
      )
      .bind(slug, author, website ?? null, body, status, ipHash)
      .run();

    return json({ ok: true, status }, 201);
  } catch (err) {
    if (isMissingTableError(err)) return json({ error: MISSING_TABLE_HINT }, 500);
    throw err;
  }
};

function clientIP(request: Request): string | undefined {
  return request.headers.get('cf-connecting-ip') ?? undefined;
}

async function readFields(request: Request): Promise<Record<string, string> | null> {
  const contentType = request.headers.get('content-type') ?? '';
  try {
    if (contentType.includes('application/json')) {
      const data = (await request.json()) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) if (typeof v === 'string') out[k] = v;
      return out;
    }
    if (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded')) {
      const form = await request.formData();
      const out: Record<string, string> = {};
      for (const [k, v] of form.entries()) if (typeof v === 'string') out[k] = v;
      return out;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeBody(raw: string): string {
  // Strip control characters except newline and tab; collapse huge blank runs.
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

/** undefined = not provided, null = invalid, string = normalized URL. */
function normalizeWebsite(raw: string): string | null | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const candidate = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  if (candidate.length > 200) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.href;
  } catch {
    return null;
  }
}
