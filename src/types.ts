/** Resolved integration config, shared with routes via the virtual module. */
export interface D1CommentsConfig {
  /** Name of the D1 binding in wrangler config. */
  binding: string;
  /** Public comments endpoint (GET list / POST submit). */
  apiRoute: string;
  /** Admin endpoint (list / moderate / delete), bearer-token gated. */
  adminApiRoute: string;
  /** Path of the injected admin page, or false to disable it. */
  adminPage: string | false;
  /** Turnstile site key (public). When unset, Turnstile is disabled. */
  siteKey?: string;
  maxAuthorLength: number;
  maxBodyLength: number;
  /** Skip moderation and publish comments immediately. */
  autoApprove: boolean;
}

// Minimal structural types for the D1 client so the package doesn't need
// @cloudflare/workers-types as a dependency.
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface CommentRow {
  id: number;
  slug: string;
  author: string;
  website: string | null;
  body: string;
  status: 'pending' | 'approved' | 'spam';
  created_at: string;
}
