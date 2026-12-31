/**
 * Database access. Production (Vercel) uses MongoDB Atlas via MONGODB_URI (or Postgres via
 * DATABASE_URL). Without either in development, an embedded Postgres (PGlite) stored in .data/
 * is used so `npm run dev` just works.
 */

import { randomUUID } from "node:crypto";

// Dates like "today" and a timer's day must follow the company's clock, not the server's (UTC on Vercel)
process.env.TZ = process.env.APP_TIMEZONE || "Asia/Kolkata";

export type RecordRow = { kind: string; id: string; data: unknown };
export type RecordWrite = { kind: string; id: string; data: unknown; json: string };
export type RecordKey = { kind: string; id: string };

export interface Store {
  listRecords(): Promise<RecordRow[]>;
  hasUsers(): Promise<boolean>;
  saveRecords(upserts: RecordWrite[], deletes: RecordKey[]): Promise<void>;
  getSecret<T>(key: string): Promise<T | null>;
  setSecret(key: string, value: unknown): Promise<void>;
  putFile(id: string, meetingId: string, data: Buffer): Promise<void>;
  getFile(id: string): Promise<Uint8Array | null>;
  deleteFiles(ids: string[]): Promise<void>;
}

type Backend = {
  run<T>(fn: (store: Store) => Promise<T>, opts?: { write?: boolean }): Promise<T>;
};

const PG_SCHEMA = `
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

type SqlDb = { query(text: string, params?: unknown[]): Promise<Record<string, unknown>[]> };

function sqlStore(db: SqlDb): Store {
  return {
    async listRecords() {
      const rows = await db.query("select kind, id, data from records order by seq");
      return rows.map((r) => ({ kind: r.kind as string, id: r.id as string, data: r.data }));
    },
    async hasUsers() {
      return (await db.query("select 1 from records where kind = 'users' limit 1")).length > 0;
    },
    async saveRecords(upserts, deletes) {
      for (const r of upserts) {
        await db.query(
          "insert into records (kind, id, data) values ($1, $2, $3::jsonb) on conflict (kind, id) do update set data = excluded.data, updated_at = now()",
          [r.kind, r.id, r.json],
        );
      }
      for (const r of deletes) {
        await db.query("delete from records where kind = $1 and id = $2", [r.kind, r.id]);
      }
    },
    async getSecret<T>(key: string) {
      return ((await db.query("select value from secrets where key = $1", [key]))[0]?.value as T) ?? null;
    },
    async setSecret(key: string, value: unknown) {
      await db.query(
        "insert into secrets (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()",
        [key, JSON.stringify(value)],
      );
    },
    async putFile(id, meetingId, data) {
      await db.query("insert into files (id, meeting_id, data) values ($1, $2, $3)", [id, meetingId, data]);
    },
    async getFile(id) {
      const row = (await db.query("select data from files where id = $1", [id]))[0];
      return row ? new Uint8Array(row.data as Uint8Array) : null;
    },
    async deleteFiles(ids) {
      if (!ids.length) return;
      await db.query("delete from files where id = any($1)", [ids]);
    },
  };
}

function mongoDbName(uri: string) {
  if (process.env.MONGODB_DB?.trim()) return process.env.MONGODB_DB.trim();
  try {
    const parsed = new URL(uri);
    const name = parsed.pathname.replace(/^\//, "").trim();
    return name || "clockit";
  } catch {
    return "clockit";
  }
}

async function mongoBackend(uri: string): Promise<Backend> {
  const { MongoClient, Binary } = await import("mongodb");
  const client = new MongoClient(uri, {
    maxPoolSize: 3,
    serverSelectionTimeoutMS: 8_000,
    connectTimeoutMS: 8_000,
  });
  await client.connect();
  const db = client.db(mongoDbName(uri));

  const records = db.collection<{ _id: string; kind: string; id: string; data: unknown; seq: number; updatedAt: Date }>("records");
  const files = db.collection<{ _id: string; meetingId: string; data: InstanceType<typeof Binary>; createdAt: Date }>("files");
  const secrets = db.collection<{ _id: string; value: unknown; updatedAt: Date }>("secrets");
  const counters = db.collection<{ _id: string; seq: number }>("_counters");
  const locks = db.collection<{ _id: string; token: string; expiresAt: Date }>("_locks");

  await Promise.all([
    records.createIndex({ seq: 1 }),
    records.createIndex({ kind: 1 }),
  ]);

  const store: Store = {
    async listRecords() {
      const docs = await records.find({}, { projection: { _id: 0, kind: 1, id: 1, data: 1 } }).sort({ seq: 1 }).toArray();
      return docs.map((d) => ({ kind: d.kind, id: d.id, data: d.data }));
    },
    async hasUsers() {
      return (await records.findOne({ kind: "users" }, { projection: { _id: 1 } })) !== null;
    },
    async saveRecords(upserts, deletes) {
      if (!upserts.length && !deletes.length) return;
      const now = new Date();
      let startSeq = 0;
      if (upserts.length) {
        const counter = await counters.findOneAndUpdate(
          { _id: "records_seq" },
          { $inc: { seq: upserts.length } },
          { upsert: true, returnDocument: "after" },
        );
        const endSeq = counter?.seq ?? upserts.length;
        startSeq = endSeq - upserts.length + 1;
      }
      const ops = [
        ...upserts.map((r, i) => ({
          updateOne: {
            filter: { _id: `${r.kind}/${r.id}` },
            update: {
              $set: { kind: r.kind, id: r.id, data: r.data, updatedAt: now },
              $setOnInsert: { seq: startSeq + i },
            },
            upsert: true,
          },
        })),
        ...deletes.map((r) => ({
          deleteOne: { filter: { _id: `${r.kind}/${r.id}` } },
        })),
      ];
      await records.bulkWrite(ops, { ordered: true });
    },
    async getSecret<T>(key: string) {
      const doc = await secrets.findOne({ _id: key }, { projection: { value: 1 } });
      return (doc?.value as T) ?? null;
    },
    async setSecret(key: string, value: unknown) {
      await secrets.updateOne(
        { _id: key },
        { $set: { value: JSON.parse(JSON.stringify(value)), updatedAt: new Date() } },
        { upsert: true },
      );
    },
    async putFile(id, meetingId, data) {
      await files.insertOne({ _id: id, meetingId, data: new Binary(data), createdAt: new Date() });
    },
    async getFile(id) {
      const doc = await files.findOne({ _id: id }, { projection: { data: 1 } });
      if (!doc?.data) return null;
      const raw: unknown = doc.data;
      if (raw instanceof Uint8Array) return new Uint8Array(raw);
      if (raw && typeof raw === "object" && "buffer" in raw && "position" in raw) {
        const bin = raw as { buffer: Uint8Array; position: number };
        return new Uint8Array(bin.buffer.subarray(0, bin.position));
      }
      return null;
    },
    async deleteFiles(ids) {
      if (!ids.length) return;
      await files.deleteMany({ _id: { $in: ids } });
    },
  };

  async function acquireWriteLock() {
    const token = randomUUID();
    const deadline = Date.now() + 12_000;
    while (true) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 20_000);
      try {
        await locks.findOneAndUpdate(
          { _id: "write", $or: [{ expiresAt: { $lte: now } }, { token }] },
          { $set: { token, expiresAt } },
          { upsert: true },
        );
        return token;
      } catch (e: unknown) {
        const code = (e as { code?: number })?.code;
        if (code !== 11000) throw e;
        if (Date.now() > deadline) throw new Error("Database is busy. Please try again.");
        await new Promise((r) => setTimeout(r, 40));
      }
    }
  }

  return {
    async run(fn, opts = {}) {
      if (!opts.write) return fn(store);
      const token = await acquireWriteLock();
      try {
        return await fn(store);
      } finally {
        await locks.deleteOne({ _id: "write", token }).catch(() => {});
      }
    },
  };
}

async function pgBackend(url: string): Promise<Backend> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 3, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? undefined : { rejectUnauthorized: false } });
  const run: Backend["run"] = async (fn, opts = {}) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      if (opts.write) await client.query("select pg_advisory_xact_lock(7311)");
      const db: SqlDb = { query: async (text, params) => (await client.query(text, params as unknown[])).rows };
      const out = await fn(sqlStore(db));
      await client.query("commit");
      return out;
    } catch (e) {
      await client.query("rollback").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  };
  const initClient = await pool.connect();
  try {
    for (const stmt of PG_SCHEMA.split(";").filter((x) => x.trim())) await initClient.query(stmt);
  } finally {
    initClient.release();
  }
  return { run };
}

async function pgliteBackend(): Promise<Backend> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(process.cwd() + "/.data", { recursive: true });
  const db = new PGlite(process.cwd() + "/.data/pglite");
  await db.waitReady;
  for (const stmt of PG_SCHEMA.split(";").filter((x) => x.trim())) await db.query(stmt);
  return {
    run: (fn, opts = {}) =>
      db.transaction(async (t) => {
        if (opts.write) await t.query("select pg_advisory_xact_lock(7311)");
        return fn(sqlStore({ query: async (text, params) => (await t.query(text, params as unknown[])).rows as Record<string, unknown>[] }));
      }),
  };
}

const g = globalThis as unknown as { __clockitBackend?: Promise<Backend> };

function backend() {
  g.__clockitBackend ??= (async () => {
    const mongoUri = process.env.MONGODB_URI?.trim();
    if (mongoUri) return mongoBackend(mongoUri);
    const pgUrl = process.env.DATABASE_URL?.trim();
    if (pgUrl) return pgBackend(pgUrl);
    if (process.env.NODE_ENV === "production") {
      throw new Error("MONGODB_URI is not set. Add your MongoDB connection string in Vercel → Settings → Environment Variables.");
    }
    return pgliteBackend();
  })().catch((e) => {
    g.__clockitBackend = undefined;
    throw e;
  });
  return g.__clockitBackend;
}

/**
 * Run `fn` against the configured database. Writers take a shared lock so two people saving at
 * the same moment are applied one after the other instead of overwriting each other.
 */
export async function withStore<T>(fn: (store: Store) => Promise<T>, opts: { write?: boolean } = {}) {
  const b = await backend();
  return b.run(fn, opts);
}
