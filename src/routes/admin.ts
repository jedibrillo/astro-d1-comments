import type { APIRoute } from 'astro';
import config from 'virtual:astro-d1-comments/config';
import { json } from '../lib/http.js';
import { getDB, getEnv, isMissingTableError, MISSING_TABLE_HINT } from '../lib/db.js';
import { isAuthorized, unauthorized } from '../lib/auth.js';

export const prerender = false;

const STATUSES = new Set(['pending', 'approved', 'spam']);

export const GET: APIRoute = async (context) => {
  const env = getEnv(context);
  if (!(await isAuthorized(context.request, env))) return unauthorized(env);

  const status = context.url.searchParams.get('status') ?? 'pending';
  if (status !== 'all' && !STATUSES.has(status)) {
    return json({ error: 'status must be pending, approved, spam, or all.' }, 400);
  }

  try {
    const db = getDB(context, config.binding);
    const query =
      status === 'all'
        ? db.prepare(
            `SELECT id, slug, author, website, body, status, created_at
               FROM comments ORDER BY created_at DESC, id DESC LIMIT 500`,
          )
        : db
            .prepare(
              `SELECT id, slug, author, website, body, status, created_at
                 FROM comments WHERE status = ?1 ORDER BY created_at DESC, id DESC LIMIT 500`,
            )
            .bind(status);
    const { results } = await query.all();
    return json({ comments: results });
  } catch (err) {
    if (isMissingTableError(err)) return json({ error: MISSING_TABLE_HINT }, 500);
    throw err;
  }
};

export const PATCH: APIRoute = async (context) => {
  const env = getEnv(context);
  if (!(await isAuthorized(context.request, env))) return unauthorized(env);

  const body = await readJSON(context.request);
  const id = Number(body?.id);
  const status = String(body?.status ?? '');
  if (!Number.isInteger(id) || id < 1) return json({ error: 'id must be a positive integer.' }, 400);
  if (!STATUSES.has(status)) return json({ error: 'status must be pending, approved, or spam.' }, 400);

  const db = getDB(context, config.binding);
  const row = await db
    .prepare(`UPDATE comments SET status = ?1 WHERE id = ?2 RETURNING id, status`)
    .bind(status, id)
    .first<{ id: number; status: string }>();
  if (!row) return json({ error: `No comment with id ${id}.` }, 404);
  return json({ ok: true, id: row.id, status: row.status });
};

export const DELETE: APIRoute = async (context) => {
  const env = getEnv(context);
  if (!(await isAuthorized(context.request, env))) return unauthorized(env);

  const body = await readJSON(context.request);
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id < 1) return json({ error: 'id must be a positive integer.' }, 400);

  const db = getDB(context, config.binding);
  const row = await db
    .prepare(`DELETE FROM comments WHERE id = ?1 RETURNING id`)
    .bind(id)
    .first<{ id: number }>();
  if (!row) return json({ error: `No comment with id ${id}.` }, 404);
  return json({ ok: true, id: row.id });
};

async function readJSON(request: Request): Promise<Record<string, unknown> | null> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}
