import express from 'express';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';

const root = path.resolve(import.meta.dirname, '..');
const port = Number(process.env.PORT) || 4600;
const host = process.env.HOST || '127.0.0.1';
const file = path.resolve(process.env.DB_FILE || path.join(root, 'data', 'sovereign.db'));
mkdirSync(path.dirname(file), { recursive: true });
const app = createApp(await openDb(pathToFileURL(file).href));

const dist = path.join(root, 'dist');
if (existsSync(dist)) {
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(dist));
  app.get('/{*any}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.listen(port, host, (err) => {
  if (err) { console.error(err.message); process.exit(1); }
  console.log(`Sovereign is running at http://localhost:${port}`);
});
