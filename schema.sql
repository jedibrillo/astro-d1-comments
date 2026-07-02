-- astro-d1-comments schema
-- Apply with:
--   wrangler d1 execute <DB_NAME> --remote --file=./node_modules/astro-d1-comments/schema.sql
-- (drop --remote to apply to the local dev database)

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  author TEXT NOT NULL,
  website TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'spam')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ip_hash TEXT
);

CREATE INDEX IF NOT EXISTS idx_comments_slug_status ON comments (slug, status);
CREATE INDEX IF NOT EXISTS idx_comments_status ON comments (status);
CREATE INDEX IF NOT EXISTS idx_comments_ip_created ON comments (ip_hash, created_at);
