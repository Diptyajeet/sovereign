/** The general table for small personal data, used by database change 4. Never edit this after release: add another change instead. */
import { gone, log, quiet } from './sync-tables.js';

export const RECORD_TABLES = [
  'CREATE TABLE records (user_id INTEGER NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user_id, kind, key))',
  `CREATE TRIGGER sync_record_added AFTER INSERT ON records WHEN ${quiet('NEW')} BEGIN ${log('record', "NEW.kind || ':' || NEW.key")} END`,
  `CREATE TRIGGER sync_record_changed AFTER UPDATE ON records WHEN ${quiet('NEW')} AND NEW.value IS NOT OLD.value BEGIN ${log('record', "NEW.kind || ':' || NEW.key")} END`,
  `CREATE TRIGGER sync_record_deleted AFTER DELETE ON records WHEN ${quiet('OLD')} BEGIN ${gone("kind = 'record' AND key = OLD.kind || ':' || OLD.key")} END`,
  // Older versions do not know this table, but deleting an account with them still empties it.
  `CREATE TRIGGER records_user_deleted AFTER DELETE ON users BEGIN
    INSERT INTO sync_busy VALUES (OLD.id) ON CONFLICT DO NOTHING; DELETE FROM records WHERE user_id = OLD.id; DELETE FROM sync_busy WHERE user_id = OLD.id; END`,
];
