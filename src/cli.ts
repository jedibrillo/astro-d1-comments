#!/usr/bin/env node
/**
 * Moderation CLI. A thin HTTP client for the same admin endpoint (and the
 * same COMMENTS_ADMIN_TOKEN auth) that the injected admin page uses.
 */
import { readFileSync } from 'node:fs';

interface CliOptions {
  site: string;
  token: string;
  api: string;
}

interface AdminComment {
  id: number;
  slug: string;
  author: string;
  website: string | null;
  body: string;
  status: string;
  created_at: string;
}

const USAGE = `astro-d1-comments — moderate comments from the terminal

Usage:
  astro-d1-comments <command> [args] [--site <url>] [--token <token>] [--api <route>]

Commands:
  pending              List comments awaiting moderation
  list [status]        List comments (pending | approved | spam | all)
  approve <id...>      Publish comments
  spam <id...>         Mark comments as spam
  delete <id...>       Delete comments permanently
  schema               Print the D1 schema SQL
  init                 Print setup instructions

Options (flags win over environment variables):
  --site   Site origin, e.g. https://example.com   [env: COMMENTS_SITE]
  --token  Admin token                              [env: COMMENTS_ADMIN_TOKEN]
  --api    Comments API route (default /api/comments) [env: COMMENTS_API_ROUTE]
`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv: string[]): { command: string; args: string[]; options: CliOptions } {
  const args: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const value = argv[++i];
      if (value === undefined) fail(`Missing value for ${arg}`);
      flags[arg.slice(2)] = value;
    } else {
      args.push(arg);
    }
  }
  const command = args.shift() ?? 'help';
  return {
    command,
    args,
    options: {
      site: flags.site ?? process.env.COMMENTS_SITE ?? '',
      token: flags.token ?? process.env.COMMENTS_ADMIN_TOKEN ?? '',
      api: flags.api ?? process.env.COMMENTS_API_ROUTE ?? '/api/comments',
    },
  };
}

function adminUrl(options: CliOptions): string {
  if (!options.site) fail('No site configured. Pass --site https://example.com or set COMMENTS_SITE.');
  if (!options.token) fail('No token configured. Pass --token or set COMMENTS_ADMIN_TOKEN.');
  return options.site.replace(/\/$/, '') + options.api + '/admin';
}

async function request(options: CliOptions, init: RequestInit = {}, query = ''): Promise<unknown> {
  const res = await fetch(adminUrl(options) + query, {
    ...init,
    headers: {
      Authorization: `Bearer ${options.token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) fail(`${res.status} ${data.error ?? 'request failed'}`);
  return data;
}

function printComments(comments: AdminComment[]): void {
  if (comments.length === 0) {
    console.log('(nothing here)');
    return;
  }
  for (const comment of comments) {
    const site = comment.website ? `  <${comment.website}>` : '';
    console.log(`#${comment.id}  ${comment.status.padEnd(8)}  ${comment.created_at} UTC  ${comment.slug}`);
    console.log(`    ${comment.author}${site}`);
    const preview = comment.body.length > 300 ? comment.body.slice(0, 300) + '…' : comment.body;
    console.log(`    ${preview.replace(/\n/g, '\n    ')}\n`);
  }
}

function parseIds(args: string[]): number[] {
  if (args.length === 0) fail('Provide at least one comment id.');
  return args.map((raw) => {
    const id = Number(raw.replace(/^#/, ''));
    if (!Number.isInteger(id) || id < 1) fail(`Not a comment id: ${raw}`);
    return id;
  });
}

async function setStatus(options: CliOptions, ids: number[], status: string): Promise<void> {
  for (const id of ids) {
    await request(options, { method: 'PATCH', body: JSON.stringify({ id, status }) });
    console.log(`#${id} → ${status}`);
  }
}

const INIT_INSTRUCTIONS = `Setup:

1. Create the database and apply the schema:
     wrangler d1 create my-site-comments
     wrangler d1 execute my-site-comments --remote --file=./node_modules/astro-d1-comments/schema.sql

2. Bind it in wrangler.jsonc (the id comes from step 1):
     "d1_databases": [
       { "binding": "COMMENTS", "database_name": "my-site-comments", "database_id": "<id>" }
     ]

3. Set secrets:
     wrangler secret put COMMENTS_ADMIN_TOKEN     # any long random string
     wrangler secret put TURNSTILE_SECRET_KEY     # if using Turnstile

4. Add the integration to astro.config and the component to your pages:
     import d1Comments from 'astro-d1-comments';
     // integrations: [d1Comments({ siteKey: '<turnstile-site-key>' })]

     import Comments from 'astro-d1-comments/Comments.astro';
     // <Comments />

5. Moderate at /comments-admin, or right here:
     astro-d1-comments pending --site https://example.com --token <token>
`;

async function main(): Promise<void> {
  const { command, args, options } = parseArgs(process.argv.slice(2));

  switch (command) {
    case 'pending':
    case 'list': {
      const status = command === 'pending' ? 'pending' : (args[0] ?? 'all');
      const data = (await request(options, {}, `?status=${status}`)) as { comments: AdminComment[] };
      printComments(data.comments);
      break;
    }
    case 'approve':
      await setStatus(options, parseIds(args), 'approved');
      break;
    case 'spam':
      await setStatus(options, parseIds(args), 'spam');
      break;
    case 'delete':
      for (const id of parseIds(args)) {
        await request(options, { method: 'DELETE', body: JSON.stringify({ id }) });
        console.log(`#${id} deleted`);
      }
      break;
    case 'schema':
      console.log(readFileSync(new URL('../schema.sql', import.meta.url), 'utf-8'));
      break;
    case 'init':
      console.log(INIT_INSTRUCTIONS);
      break;
    case 'help':
    case '--help':
    case '-h':
      console.log(USAGE);
      break;
    default:
      fail(`Unknown command: ${command}\n\n${USAGE}`);
  }
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
