/**
 * Tables and triggers for sync, used by database change 3. Never edit this after release: add another change instead.
 *
 * `sync_log` keeps one row per synced thing: a lasting ID, when it last changed (server time), a rising number that
 * phones use to ask "what is new?", and whether it was deleted. Triggers fill it in, so changes made by the website,
 * or by an older version of it after a rollback, are recorded without that code knowing about sync.
 */
const NOW = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";
const ID = 'lower(hex(randomblob(16)))';
const next = (user) => `(SELECT COALESCE(MAX(seq), 0) + 1 FROM sync_log WHERE user_id = ${user})`;
// The sync code records its own changes with the phone's edit times, so the triggers stay quiet while it works.
export const quiet = (row) => `NOT EXISTS (SELECT 1 FROM sync_busy WHERE user_id = ${row}.user_id)`;
export const log = (kind, key, { row = 'NULL', at = NOW, when = '1', user = 'NEW.user_id' } = {}) => `INSERT INTO sync_log (user_id, kind, key, row_id, seq, at)
  SELECT ${user}, '${kind}', ${key}, ${row}, ${next(user)}, ${at} WHERE ${when}
  ON CONFLICT (user_id, kind, key) DO UPDATE SET row_id = excluded.row_id, seq = excluded.seq, at = excluded.at, gone = 0;`;
export const gone = (where) => `UPDATE sync_log SET gone = 1, row_id = NULL, seq = ${next('OLD.user_id')}, at = ${NOW} WHERE user_id = OLD.user_id AND ${where};`;
const PROFILE = ['name', 'sex', 'age', 'height_cm', 'aim', 'steps_goal', 'workout_goal', 'water_goal', 'calorie_goal', 'training_days', 'favorites'];
const changed = (columns) => columns.map((c) => `NEW.${c} IS NOT OLD.${c}`).join(' OR ');
const GOALS = ['steps_goal', 'workout_goal', 'water_goal', 'calorie_goal'];

export const SYNC_TABLES = [
  `CREATE TABLE sync_log (user_id INTEGER NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, row_id INTEGER,
    seq INTEGER NOT NULL, at INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, kind, key))`,
  'CREATE INDEX sync_log_seq ON sync_log(user_id, seq)',
  'CREATE INDEX sync_log_row ON sync_log(kind, row_id)',
  // Steps counted by each device. Two devices may count the same walk, so only the highest is used for a day.
  'CREATE TABLE step_counts (user_id INTEGER NOT NULL, date TEXT NOT NULL, device TEXT NOT NULL, steps INTEGER NOT NULL, PRIMARY KEY (user_id, date, device))',
  // How much of days.steps was counted by a device. The rest was typed in.
  'CREATE TABLE day_counted (user_id INTEGER NOT NULL, date TEXT NOT NULL, steps INTEGER NOT NULL, PRIMARY KEY (user_id, date))',
  'CREATE TABLE sync_busy (user_id INTEGER PRIMARY KEY)',
  // Everything saved before sync existed. Its time is 1, the oldest possible, so any later edit wins.
  `INSERT INTO sync_log (user_id, kind, key, row_id, seq, at)
    SELECT user_id, kind, key, row_id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY part, row_id, key), 1 FROM (
      SELECT id AS user_id, 'profile' AS kind, '' AS key, NULL AS row_id, 0 AS part FROM users WHERE onboarded = 1
      UNION ALL SELECT user_id, 'goals', date, NULL, 1 FROM days
      UNION ALL SELECT user_id, 'water', date, NULL, 2 FROM days WHERE water <> 0
      UNION ALL SELECT user_id, 'typed', date, NULL, 3 FROM days WHERE steps <> 0
      UNION ALL SELECT user_id, 'weight', date, NULL, 4 FROM weights
      UNION ALL SELECT user_id, 'workout', ${ID}, id, 5 FROM workouts
      UNION ALL SELECT user_id, 'food', ${ID}, id, 6 FROM foods)`,
  ...['workout', 'food'].flatMap((kind) => [
    `CREATE TRIGGER sync_${kind}_added AFTER INSERT ON ${kind}s WHEN ${quiet('NEW')} BEGIN ${log(kind, ID, { row: 'NEW.id' })} END`,
    `CREATE TRIGGER sync_${kind}_changed AFTER UPDATE ON ${kind}s WHEN ${quiet('NEW')} BEGIN
      UPDATE sync_log SET seq = ${next('NEW.user_id')}, at = ${NOW} WHERE user_id = NEW.user_id AND kind = '${kind}' AND row_id = NEW.id; END`,
    `CREATE TRIGGER sync_${kind}_deleted AFTER DELETE ON ${kind}s WHEN ${quiet('OLD')} BEGIN ${gone(`kind = '${kind}' AND row_id = OLD.id`)} END`,
  ]),
  `CREATE TRIGGER sync_weight_added AFTER INSERT ON weights WHEN ${quiet('NEW')} BEGIN ${log('weight', 'NEW.date')} END`,
  `CREATE TRIGGER sync_weight_changed AFTER UPDATE ON weights WHEN ${quiet('NEW')} AND NEW.kg IS NOT OLD.kg BEGIN ${log('weight', 'NEW.date')} END`,
  // A new day copies the goals of the moment. That is not an edit, so it gets the oldest time.
  `CREATE TRIGGER sync_day_added AFTER INSERT ON days WHEN ${quiet('NEW')} BEGIN
    ${log('goals', 'NEW.date', { at: '1' })} ${log('water', 'NEW.date', { when: 'NEW.water <> 0' })} ${log('typed', 'NEW.date', { when: 'NEW.steps <> 0' })} END`,
  `CREATE TRIGGER sync_day_changed AFTER UPDATE ON days WHEN ${quiet('NEW')} BEGIN
    ${log('goals', 'NEW.date', { when: changed(GOALS) })} ${log('water', 'NEW.date', { when: changed(['water']) })} ${log('typed', 'NEW.date', { when: changed(['steps']) })} END`,
  `CREATE TRIGGER sync_profile_changed AFTER UPDATE ON users
    WHEN NOT EXISTS (SELECT 1 FROM sync_busy WHERE user_id = NEW.id) AND NEW.onboarded = 1 AND (OLD.onboarded = 0 OR ${changed(PROFILE)})
    BEGIN ${log('profile', "''", { user: 'NEW.id' })} END`,
  `CREATE TRIGGER sync_user_deleted AFTER DELETE ON users BEGIN
    DELETE FROM sync_log WHERE user_id = OLD.id; DELETE FROM step_counts WHERE user_id = OLD.id;
    DELETE FROM day_counted WHERE user_id = OLD.id; DELETE FROM sync_busy WHERE user_id = OLD.id; END`,
];
