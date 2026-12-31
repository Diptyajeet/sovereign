/**
 * Numbered database changes, run in order and once each.
 *
 * Rules, so the previous version of the site keeps working on a newer database:
 * - Only add. Never rename, remove or change the meaning of anything.
 * - Do not add columns to `users`, `sessions`, `limits`, `identities` or `weights`. Version 1.1.0 inserts into some of
 *   them by position and sends every `users` column to the browser. Put new data in a new table.
 * - Never edit a migration that has been released. Add another one.
 */
import { RECORD_TABLES } from './record-tables.js';
import { SYNC_TABLES } from './sync-tables.js';

const user = 'user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE';

export const MIGRATIONS = [
  { id: 1, name: 'tables of version 1.1.0', sql: [
    // IF NOT EXISTS, because databases made before migrations existed already have these.
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      pass TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      onboarded INTEGER NOT NULL DEFAULT 0,
      sex TEXT NOT NULL DEFAULT 'unspecified',
      age INTEGER, height_cm REAL, weight_kg REAL,
      aim TEXT NOT NULL DEFAULT 'maintain',
      steps_goal INTEGER NOT NULL DEFAULT 8000,
      workout_goal INTEGER NOT NULL DEFAULT 1,
      water_goal INTEGER NOT NULL DEFAULT 8,
      calorie_goal INTEGER NOT NULL DEFAULT 2000,
      training_days TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
      favorites TEXT NOT NULL DEFAULT '["pushup","squat","plank"]'
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, ${user}, expires INTEGER NOT NULL)`,
    // Goals are copied onto each day, so changing a goal never rewrites history.
    `CREATE TABLE IF NOT EXISTS days (
      ${user}, date TEXT NOT NULL,
      steps INTEGER NOT NULL DEFAULT 0, water INTEGER NOT NULL DEFAULT 0,
      steps_goal INTEGER NOT NULL, workout_goal INTEGER NOT NULL,
      water_goal INTEGER NOT NULL, calorie_goal INTEGER NOT NULL,
      PRIMARY KEY (user_id, date)
    )`,
    `CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY, ${user},
      date TEXT NOT NULL, type TEXT NOT NULL, minutes REAL NOT NULL,
      detail TEXT NOT NULL DEFAULT '', kcal INTEGER NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS workouts_day ON workouts(user_id, date)',
    `CREATE TABLE IF NOT EXISTS foods (
      id INTEGER PRIMARY KEY, ${user},
      date TEXT NOT NULL, meal TEXT NOT NULL, name TEXT NOT NULL,
      portion TEXT NOT NULL DEFAULT '', kcal REAL NOT NULL,
      protein REAL NOT NULL DEFAULT 0, carbs REAL NOT NULL DEFAULT 0, fat REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual'
    )`,
    'CREATE INDEX IF NOT EXISTS foods_day ON foods(user_id, date)',
    `CREATE TABLE IF NOT EXISTS weights (${user}, date TEXT NOT NULL, kg REAL NOT NULL, PRIMARY KEY (user_id, date))`,
    'CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)',
    // Ways to sign in. The provider 'email' means the person has proved they own that address.
    `CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, subject TEXT NOT NULL, ${user}, PRIMARY KEY (provider, subject))`,
    'CREATE INDEX IF NOT EXISTS identities_user ON identities(user_id)',
    `CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, ${user},
      public_key TEXT NOT NULL, counter INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    'CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id)',
    `CREATE TABLE IF NOT EXISTS tokens (
      hash TEXT PRIMARY KEY, kind TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL, expires INTEGER NOT NULL
    )`,
  ] },
  { id: 2, name: 'devices, two-step login, sign-in delays and photo counts', sql: [
    `CREATE TABLE devices (token TEXT PRIMARY KEY, ${user}, name TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL)`,
    'CREATE INDEX devices_user ON devices(user_id)',
    // The secret is encrypted with TWO_STEP_KEY. last_step stops a code from being used twice.
    `CREATE TABLE two_step (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      secret TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, last_step INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE recovery_codes (hash TEXT PRIMARY KEY, ${user})`,
    'CREATE INDEX recovery_codes_user ON recovery_codes(user_id)',
    'CREATE TABLE delays (key TEXT PRIMARY KEY, fails INTEGER NOT NULL, next INTEGER NOT NULL, seen INTEGER NOT NULL)',
    // user_id becomes empty when an account is deleted, so deleting accounts cannot reset the site's spending cap.
    'CREATE TABLE photo_uses (id INTEGER PRIMARY KEY, user_id INTEGER, day TEXT NOT NULL)',
    'CREATE INDEX photo_uses_day ON photo_uses(day)',
    // Triggers live in the database, so an older version that does not know these tables still cleans them up.
    // Without this, a deleted account's two-step row could attach to a new account that reuses its number.
    `CREATE TRIGGER user_deleted AFTER DELETE ON users BEGIN
      DELETE FROM devices WHERE user_id = OLD.id;
      DELETE FROM two_step WHERE user_id = OLD.id;
      DELETE FROM recovery_codes WHERE user_id = OLD.id;
      UPDATE photo_uses SET user_id = NULL WHERE user_id = OLD.id;
    END`,
    'CREATE TRIGGER session_deleted AFTER DELETE ON sessions BEGIN DELETE FROM devices WHERE token = OLD.token; END',
  ] },
  { id: 3, name: 'sync with the phone app', sql: SYNC_TABLES },
  { id: 4, name: 'settings, saved meals and other small personal data', sql: RECORD_TABLES },
];

const TABLE = 'CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)';
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const busy = (e) => /SQLITE_BUSY|SQLITE_LOCKED|database is locked/i.test(`${e.code} ${e.message}`);

/** Runs whatever has not run yet. Each migration and its record are saved together, or not at all. */
export async function migrate(client, list = MIGRATIONS) {
  const applied = async () => new Set((await client.execute('SELECT id FROM migrations')).rows.map((r) => Number(r.id)));
  for (let attempt = 0; ; attempt++) {
    try {
      let done = await applied().catch((e) => { if (busy(e)) throw e; return null; });
      if (!done) { await client.execute(TABLE); done = await applied(); }
      for (const m of list) {
        if (done.has(m.id)) continue;
        try {
          // The record goes first: if another copy of the server got here before us, this fails and nothing else runs.
          await client.batch([{ sql: 'INSERT INTO migrations (id, name) VALUES (?, ?)', args: [m.id, m.name] }, ...m.sql], 'write');
        } catch (e) {
          if (busy(e)) throw e;
          if (!(await applied()).has(m.id)) throw new Error(`Database change ${m.id} (${m.name}) failed and was undone: ${e.message}`, { cause: e });
        }
      }
      return;
    } catch (e) {
      if (!busy(e) || attempt >= 40) throw e;
      await pause(50 + Math.random() * 100);
    }
  }
}
