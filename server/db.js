const SCHEMA = `
    CREATE TABLE IF NOT EXISTS users (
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
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    -- Goals are copied onto each day, so changing a goal never rewrites history.
    CREATE TABLE IF NOT EXISTS days (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      steps INTEGER NOT NULL DEFAULT 0,
      water INTEGER NOT NULL DEFAULT 0,
      steps_goal INTEGER NOT NULL, workout_goal INTEGER NOT NULL,
      water_goal INTEGER NOT NULL, calorie_goal INTEGER NOT NULL,
      PRIMARY KEY (user_id, date)
    );
    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL, type TEXT NOT NULL, minutes REAL NOT NULL,
      detail TEXT NOT NULL DEFAULT '', kcal INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS workouts_day ON workouts(user_id, date);
    CREATE TABLE IF NOT EXISTS foods (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL, meal TEXT NOT NULL, name TEXT NOT NULL,
      portion TEXT NOT NULL DEFAULT '', kcal REAL NOT NULL,
      protein REAL NOT NULL DEFAULT 0, carbs REAL NOT NULL DEFAULT 0, fat REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual'
    );
    CREATE INDEX IF NOT EXISTS foods_day ON foods(user_id, date);
    CREATE TABLE IF NOT EXISTS weights (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL, kg REAL NOT NULL,
      PRIMARY KEY (user_id, date)
    );
    CREATE TABLE IF NOT EXISTS limits (
      key TEXT PRIMARY KEY,
      n INTEGER NOT NULL,
      until INTEGER NOT NULL
    );
    -- Ways to sign in. The provider 'email' means the person has proved they own that address.
    CREATE TABLE IF NOT EXISTS identities (
      provider TEXT NOT NULL, subject TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (provider, subject)
    );
    CREATE INDEX IF NOT EXISTS identities_user ON identities(user_id);
    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_key TEXT NOT NULL, counter INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
    CREATE TABLE IF NOT EXISTS tokens (
      hash TEXT PRIMARY KEY, kind TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL, expires INTEGER NOT NULL
    );
`;

/** Opens a local SQLite file (`file:` URL or `:memory:`) or a hosted Turso database (`libsql:` URL). */
export async function openDb(url, authToken) {
  const local = url === ':memory:' || url.startsWith('file:');
  const { createClient } = await (local ? import('@libsql/client') : import('@libsql/client/web'));
  const client = createClient({ url, authToken });
  await client.executeMultiple(local ? `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; ${SCHEMA}` : SCHEMA);

  const rowsOf = (r) => r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])));
  const all = async (sql, ...args) => rowsOf(await client.execute({ sql, args }));
  return {
    all,
    get: async (sql, ...args) => (await all(sql, ...args))[0],
    run: async (sql, ...args) => { await client.execute({ sql, args }); },
    /** Runs `[sql, ...args]` statements in one transaction and one round trip. */
    batch: async (statements) => (await client.batch(statements.map(([sql, ...args]) => ({ sql, args })), 'write')).map(rowsOf),
    close: () => client.close(),
  };
}
