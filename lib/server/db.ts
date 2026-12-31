/**
 * Postgres access. Production (Vercel) uses Neon through DATABASE_URL. Without DATABASE_URL in
 * development, an embedded Postgres (PGlite) stored in .data/ is used so `npm run dev` just works.
 */

// Dates like "today" and a timer's day must follow the company's clock, not the server's (UTC on Vercel)
process.env.TZ = process.env.APP_TIMEZONE || "Asia/Kolkata";

export type Rows = Record<string, unknown>[];
export interface Db {
  query(text: string, params?: unknown[]): Promise<Rows>;
}

type Backend = { tx<T>(fn: (db: Db) => Promise<T>): Promise<T> };

const SCHEMA = `
create table if not exists records (
  kind text not null,
  id text not null,
  data jsonb not null,
  seq bigserial,
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);
create table if not exists files (
  id text primary key,
  meeting_id text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create table if not exists secrets (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
`;

async function pgBackend(url: string): Promise<Backend> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 3, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? undefined : { rejectUnauthorized: false } });
  return {
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({ query: async (text, params) => (await client.query(text, params as unknown[])).rows });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

async function pgliteBackend(): Promise<Backend> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(process.cwd() + "/.data", { recursive: true });
  const db = new PGlite(process.cwd() + "/.data/pglite");
  await db.waitReady;
  return {
    tx: (fn) => db.transaction((t) => fn({ query: async (text, params) => (await t.query(text, params as unknown[])).rows as Rows })),
  };
}

const g = globalThis as unknown as { __clockitDb?: Promise<Backend> };

function backend() {
  g.__clockitDb ??= (async () => {
    const url = process.env.DATABASE_URL;
    if (!url && process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is not set. Add your Neon connection string in Vercel → Settings → Environment Variables.");
    const b = url ? await pgBackend(url) : await pgliteBackend();
    await b.tx(async (db) => {
      for (const stmt of SCHEMA.split(";").filter((x) => x.trim())) await db.query(stmt);
    });
    return b;
  })().catch((e) => {
    g.__clockitDb = undefined;
    throw e;
  });
  return g.__clockitDb;
}

/**
 * Run `fn` in a transaction. Writers take one shared lock so two people saving at the same
 * moment are applied one after the other instead of overwriting each other.
 */
export async function transaction<T>(fn: (db: Db) => Promise<T>, opts: { write?: boolean } = {}) {
  const b = await backend();
  return b.tx(async (db) => {
    if (opts.write) await db.query("select pg_advisory_xact_lock(7311)");
    return fn(db);
  });
}
