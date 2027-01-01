import { openPostgres } from '../src/lib/db';
import { SCHEMA } from '../src/lib/schema';
if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL first. The local development database sets itself up.'); process.exit(1); }
const db = await openPostgres(process.env.DATABASE_URL);
await db.query(SCHEMA);
await db.close();
console.log('Database is up to date.');
