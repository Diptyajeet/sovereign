import { migrate } from './migrations.js';

/** Opens a local SQLite file (`file:` URL or `:memory:`) or a hosted Turso database (`libsql:` URL). */
export async function openDb(url, authToken) {
  const local = url === ':memory:' || url.startsWith('file:');
  const { createClient } = await (local ? import('@libsql/client') : import('@libsql/client/web'));
  const client = createClient({ url, authToken });
  if (local) await client.executeMultiple('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(client);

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
