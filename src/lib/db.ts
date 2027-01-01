import { SCHEMA } from './schema';

export interface Q { query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Q {
  /** Inside the callback use only the handle it receives. */
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const DATE_OID = 1082;

export async function openPostgres(url: string, schema?: string): Promise<Db> {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(DATE_OID, (v: string) => v);
  const pool = new pg.Pool({
    connectionString: url, max: Number(process.env.DATABASE_POOL ?? 5),
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  pool.on('error', (e) => console.error('database connection error', e.message));
  return {
    query: async (sql, params) => (await pool.query(sql, params as any[])).rows as any,
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn({ query: async (sql, params) => (await c.query(sql, params as any[])).rows as any });
        await c.query('commit');
        return out;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    },
    close: () => pool.end(),
  };
}

export async function openLocal(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const db = new PGlite({ ...(dir ? { dataDir: dir } : {}), parsers: { [DATE_OID]: (v: string) => v } });
  await db.waitReady;
  await db.exec(SCHEMA);
  return {
    query: async (sql, params) => (await db.query(sql, params as any[])).rows as any,
    tx: (fn) => db.transaction((t) => fn({ query: async (sql, params) => (await t.query(sql, params as any[])).rows as any })) as any,
    close: () => db.close(),
  };
}

const holder = globalThis as unknown as { __teamDailyDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  if (!holder.__teamDailyDb) {
    const url = process.env.DATABASE_URL;
    if (!url && process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production');
    holder.__teamDailyDb = url ? openPostgres(url) : openLocal('.data/pg');
    holder.__teamDailyDb.catch(() => { holder.__teamDailyDb = undefined; });
  }
  return holder.__teamDailyDb;
}
export function setDb(db: Db | undefined) { holder.__teamDailyDb = db && Promise.resolve(db); }

export const isUniqueViolation = (e: unknown, name?: string) => {
  const x = e as { code?: string; constraint?: string; message?: string };
  return x?.code === '23505' && (!name || x.constraint === name || !!x.message?.includes(name));
};
