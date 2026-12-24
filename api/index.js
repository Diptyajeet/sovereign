// Vercel entry point. `npm start` uses server/index.js instead.
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';

const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: token } = process.env;
if (!url) throw new Error('TURSO_DATABASE_URL is not set.');

export default createApp(await openDb(url, token));
