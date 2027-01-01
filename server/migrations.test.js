import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { openDb } from './db.js';
import { MIGRATIONS, migrate } from './migrations.js';

const OLD = readFileSync(new URL('./fixtures/schema-1.1.0.sql', import.meta.url), 'utf8');
function place(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sovereign-'));
  t.after(() => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows can hold the file a little longer. */ } });
  return pathToFileURL(path.join(dir, 'test.db')).href;
}
const shape = async (db) => (await db.all("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")).map((r) => `${r.type} ${r.name}`);

test('a database made by version 1.1.0 is upgraded without losing anything', async (t) => {
  const url = place(t);
  const old = createClient({ url });
  await old.executeMultiple(`${OLD}
    INSERT INTO users (email, name, pass) VALUES ('old@example.com', 'Old', 'x:y');
    INSERT INTO sessions VALUES ('token', 1, 9999999999999);
    INSERT INTO days (user_id, date, steps, steps_goal, workout_goal, water_goal, calorie_goal) VALUES (1, '2026-01-01', 4321, 8000, 1, 8, 2000);
    INSERT INTO foods (user_id, date, meal, name, kcal) VALUES (1, '2026-01-01', 'Lunch', 'Dal', 200);`);
  old.close();
  const db = await openDb(url);
  assert.equal((await db.get('SELECT steps FROM days')).steps, 4321);
  assert.equal((await db.get('SELECT name FROM foods')).name, 'Dal');
  // What version 1.1.0 still runs against this database after a rollback.
  await db.run("INSERT INTO sessions VALUES ('another', 1, 9999999999999)");
  await db.run("INSERT INTO weights VALUES (1, '2026-01-01', 70)");
  await db.run("INSERT INTO identities VALUES ('email', 'old@example.com', 1)");
  await db.run("INSERT INTO limits VALUES ('k', 1, 1)");
  const fresh = await openDb(':memory:');
  assert.deepEqual(await shape(db), await shape(fresh));
  assert.deepEqual(await db.all('SELECT id FROM migrations'), MIGRATIONS.map(({ id }) => ({ id })));
  db.close(); fresh.close();
});

test('columns of the tables version 1.1.0 depends on have not changed', async () => {
  const old = createClient({ url: ':memory:' }); await old.executeMultiple(OLD);
  const db = await openDb(':memory:');
  for (const table of ['users', 'sessions', 'days', 'workouts', 'foods', 'weights', 'limits', 'identities', 'passkeys', 'tokens']) {
    const now = (await db.all(`PRAGMA table_info(${table})`)).map((c) => c.name);
    assert.deepEqual(now, (await old.execute(`PRAGMA table_info(${table})`)).rows.map((c) => c.name), table);
  }
  old.close(); db.close();
});

test('several servers can start together on a new or old database, and starting again changes nothing', async (t) => {
  for (const old of [false, true]) {
    const url = place(t);
    if (old) { const c = createClient({ url }); await c.executeMultiple(OLD); c.close(); }
    const dbs = await Promise.all(Array.from({ length: 5 }, () => openDb(url)));
    const before = await dbs[0].all('SELECT * FROM migrations');
    assert.equal(before.length, MIGRATIONS.length);
    dbs.push(await openDb(url));
    assert.deepEqual(await dbs[0].all('SELECT * FROM migrations'), before);
    dbs.forEach((d) => d.close());
  }
});

test('a migration that fails is undone completely and reported', async () => {
  const client = createClient({ url: ':memory:' });
  const bad = [...MIGRATIONS, { id: 99, name: 'broken', sql: ['CREATE TABLE half (id INTEGER)', 'INSERT INTO nowhere VALUES (1)'] }];
  await assert.rejects(migrate(client, bad), /Database change 99 \(broken\) failed and was undone/);
  assert.equal((await client.execute("SELECT 1 FROM sqlite_master WHERE name = 'half'")).rows.length, 0);
  assert.equal((await client.execute('SELECT 1 FROM migrations WHERE id = 99')).rows.length, 0);
  client.close();
});

test('deleting an account with old code still clears the new tables', async () => {
  const db = await openDb(':memory:');
  await db.batch([
    ["INSERT INTO users (id, email, name, pass) VALUES (7, 'a@example.com', 'A', '')"],
    ["INSERT INTO sessions VALUES ('s', 7, 1)"], ["INSERT INTO devices VALUES ('s', 7, 'Chrome', 1, 1)"],
    ["INSERT INTO two_step (user_id, secret, enabled) VALUES (7, 'x', 1)"], ["INSERT INTO recovery_codes VALUES ('h', 7)"],
    ["INSERT INTO photo_uses (user_id, day) VALUES (7, '2026-01-01')"],
  ]);
  await db.run('DELETE FROM sessions WHERE user_id = 7');
  assert.equal((await db.all('SELECT * FROM devices')).length, 0);
  await db.run('DELETE FROM users WHERE id = 7');
  for (const table of ['two_step', 'recovery_codes']) assert.equal((await db.all(`SELECT * FROM ${table}`)).length, 0, table);
  assert.deepEqual(await db.all('SELECT user_id FROM photo_uses'), [{ user_id: null }]);
  db.close();
});
