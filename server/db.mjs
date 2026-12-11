import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export const databasePath = () => process.env.DATABASE_PATH || 'var/portarena.sqlite';
export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY, google_sub TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE, display_name TEXT, bio TEXT NOT NULL DEFAULT '', avatar TEXT,
      joined INTEGER NOT NULL, active INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS members_active ON members(active DESC);
    CREATE TABLE IF NOT EXISTS accounts (
      member INTEGER PRIMARY KEY REFERENCES members(id), email TEXT UNIQUE NOT NULL, password TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, member INTEGER NOT NULL REFERENCES members(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS oauth_flows (
      browser TEXT PRIMARY KEY, state TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY, member INTEGER NOT NULL REFERENCES members(id), kind TEXT NOT NULL CHECK(kind IN ('port','discussion')),
      title TEXT NOT NULL, title_key TEXT UNIQUE, body TEXT NOT NULL, details TEXT,
      created INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS posts_new ON posts(hidden, created DESC);
    CREATE INDEX IF NOT EXISTS posts_author ON posts(member, hidden, created DESC);
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY, post TEXT REFERENCES posts(id), member INTEGER REFERENCES members(id), data BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS likes (
      post TEXT NOT NULL REFERENCES posts(id), member INTEGER NOT NULL REFERENCES members(id), PRIMARY KEY(post, member)
    );
    CREATE TABLE IF NOT EXISTS ratings (
      post TEXT NOT NULL REFERENCES posts(id), member INTEGER NOT NULL REFERENCES members(id), value INTEGER NOT NULL CHECK(value BETWEEN 1 AND 5), PRIMARY KEY(post, member)
    );
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY, post TEXT NOT NULL REFERENCES posts(id), member INTEGER NOT NULL REFERENCES members(id),
      parent INTEGER REFERENCES comments(id), body TEXT NOT NULL, created INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS comments_post ON comments(post, parent, created);
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY, member INTEGER NOT NULL REFERENCES members(id), post TEXT NOT NULL REFERENCES posts(id),
      comment INTEGER REFERENCES comments(id), reason TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS report_once ON reports(member, post, coalesce(comment, 0)) WHERE resolved=0;
    CREATE TABLE IF NOT EXISTS pageviews (day TEXT PRIMARY KEY, total INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS browser_visits (day TEXT NOT NULL, visitor TEXT NOT NULL, PRIMARY KEY(day, visitor));
  `);
  return db;
}
