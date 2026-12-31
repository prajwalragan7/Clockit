import { normalizeUsername } from "../auth";
import { createSeed } from "../seed";
import { visibleUsers } from "../selectors";
import type { AppState, Settings, User } from "../types";
import { todayISO } from "../utils";
import { transaction, type Db } from "./db";

/**
 * The app's data lives in one `records` table: each user, task, time entry, check-in… is a row
 * (kind, id, data jsonb). Timers and paused timers are one row per person; settings is one row.
 */
const LISTS = ["users", "teams", "projects", "tasks", "entries", "checkins", "unavailability", "attendance", "yoga", "meetings", "plans", "timesheets", "audit"] as const;
const MAPS = ["timers", "paused"] as const;

export const DEFAULT_SETTINGS: Settings = {
  companyName: "DSR Global Solutions",
  ssoProvider: "google",
  workdayHours: 8,
  overrunThreshold: 1.25,
  checkinReminder: "09:00",
  checkoutReminder: "17:00",
  weeklySummaryDay: "Friday",
  channels: { email: false, slack: false, teams: false },
};

function emptyState(): AppState {
  return {
    version: 1,
    seededOn: todayISO(),
    currentUserId: "",
    users: [],
    teams: [],
    projects: [],
    tasks: [],
    entries: [],
    timers: {},
    paused: {},
    checkins: [],
    unavailability: [],
    attendance: [],
    yoga: [],
    meetings: [],
    plans: [],
    timesheets: [],
    audit: [],
    settings: DEFAULT_SETTINGS,
  };
}

/** Rows a state is stored as, keyed `kind/id` → JSON text. */
function toRows(s: AppState) {
  const rows = new Map<string, { kind: string; id: string; json: string }>();
  const put = (kind: string, id: string, data: unknown) => rows.set(`${kind}/${id}`, { kind, id, json: JSON.stringify(data) });
  for (const kind of LISTS) for (const item of s[kind] as { id: string }[]) put(kind, item.id, kind === "users" ? { ...item, passwordChanged: undefined } : item);
  for (const kind of MAPS) for (const [id, v] of Object.entries(s[kind])) if (v && !(Array.isArray(v) && !v.length)) put(kind, id, v);
  put("settings", "main", s.settings);
  return rows;
}

async function load(db: Db): Promise<AppState> {
  const s = emptyState();
  const rows = await db.query("select kind, id, data from records order by seq");
  for (const r of rows) {
    const kind = r.kind as string;
    if ((LISTS as readonly string[]).includes(kind)) (s[kind as (typeof LISTS)[number]] as unknown[]).push(r.data);
    else if ((MAPS as readonly string[]).includes(kind)) (s[kind as (typeof MAPS)[number]] as Record<string, unknown>)[r.id as string] = r.data;
    else if (kind === "settings") s.settings = { ...DEFAULT_SETTINGS, ...(r.data as Settings) };
  }
  s.audit.sort((a, b) => b.at.localeCompare(a.at));
  // accounts created before usernames existed get one: "admin" for the first admin, else their email's name part
  for (const u of s.users) {
    if (u.username) continue;
    const base = (u.id === "u_admin" ? "admin" : (u.email ?? "").split("@")[0].toLowerCase().replace(/[^a-z0-9._-]/g, "")).padEnd(3, "0").slice(0, 26);
    let name = base;
    for (let i = 2; s.users.some((x) => x.username === name); i++) name = `${base}${i}`;
    u.username = name;
    await db.query("update records set data = $3::jsonb, updated_at = now() where kind = $1 and id = $2", ["users", u.id, JSON.stringify(u)]);
  }
  return s;
}

/** Write only what changed between `before` and `after`. */
async function save(db: Db, before: AppState, after: AppState) {
  const old = toRows(before);
  const next = toRows(after);
  for (const [key, r] of next) {
    if (old.get(key)?.json === r.json) continue;
    await db.query(
      "insert into records (kind, id, data) values ($1, $2, $3::jsonb) on conflict (kind, id) do update set data = excluded.data, updated_at = now()",
      [r.kind, r.id, r.json],
    );
  }
  for (const [key, r] of old) if (!next.has(key)) await db.query("delete from records where kind = $1 and id = $2", [r.kind, r.id]);
}

/**
 * First run on an empty database: create the admin (username ADMIN_USERNAME, default "admin"), plus a
 * starting team and project. With SEED_DEMO=1 it loads the sample data instead (for trying it out).
 */
async function bootstrap(db: Db) {
  if ((await db.query("select 1 from records where kind = 'users' limit 1")).length) return;
  let s: AppState;
  if (process.env.SEED_DEMO === "1") {
    s = { ...createSeed(), currentUserId: "" };
  } else {
    const username = normalizeUsername(process.env.ADMIN_USERNAME || "admin");
    const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const name = process.env.ADMIN_NAME || "Admin";
    const admin: User = { id: "u_admin", name, username, email, role: "admin", teamId: "t_mgmt", title: "Administrator", color: "#5f7f8f", weeklyCapacity: 40, active: true };
    s = {
      ...emptyState(),
      users: [admin],
      teams: [{ id: "t_mgmt", name: "Management", managerId: admin.id }],
      projects: [{ id: "p_general", name: "General", code: "GEN", color: "#4f6355", client: "Internal", billable: false, active: true }],
      audit: [{ id: "a_setup", at: new Date().toISOString(), actorId: admin.id, action: "setup", entity: "settings", detail: "CLOCKIT workspace created" }],
    };
  }
  await save(db, emptyState(), s);
}

export function readState() {
  return transaction(async (db) => {
    await bootstrap(db);
    return load(db);
  }, { write: true });
}

/** Load → change → save, holding the write lock so concurrent saves can't overwrite each other. */
export function updateState<T>(fn: (s: AppState) => Promise<{ next: AppState; result: T }>) {
  return transaction(async (db) => {
    await bootstrap(db);
    const before = await load(db);
    const { next, result } = await fn(before);
    if (next !== before) await save(db, before, next);
    return { state: next, result };
  }, { write: true });
}

/**
 * What a signed-in person is allowed to download: no password hashes, and only the people
 * they can see (themselves; plus their team for managers; everyone for admins).
 */
export function viewFor(s: AppState, userId: string): AppState {
  const me = s.users.find((u) => u.id === userId)!;
  const ids = new Set(me.role === "admin" ? s.users.map((u) => u.id) : visibleUsers(s, me).map((u) => u.id));
  const mine = <T extends { userId: string }>(list: T[]) => list.filter((x) => ids.has(x.userId));
  const pick = <T,>(rec: Record<string, T>) => Object.fromEntries(Object.entries(rec).filter(([id]) => ids.has(id)));
  return {
    ...s,
    currentUserId: userId,
    users: s.users.map(({ passwordHash, ...u }) => ({ ...u, passwordChanged: !!passwordHash })),
    tasks: s.tasks.filter((t) => ids.has(t.assigneeId) || t.createdById === userId),
    entries: mine(s.entries),
    timers: pick(s.timers),
    paused: pick(s.paused),
    checkins: mine(s.checkins),
    // everyone sees the whole company's leave (Who's away on Home)
    unavailability: s.unavailability,
    attendance: mine(s.attendance),
    yoga: mine(s.yoga),
    plans: mine(s.plans),
    timesheets: mine(s.timesheets),
    audit: me.role === "admin" ? s.audit : [],
  };
}

/** A full copy for the Google Drive backup — everything except password hashes. */
export function backupOf(s: AppState) {
  return { exportedAt: new Date().toISOString(), app: "CLOCKIT", data: { ...s, currentUserId: undefined, users: s.users.map(({ passwordHash, ...u }) => ({ ...u, passwordChanged: !!passwordHash })) } };
}

export async function getSecret<T>(key: string): Promise<T | null> {
  return transaction(async (db) => ((await db.query("select value from secrets where key = $1", [key]))[0]?.value as T) ?? null);
}

export async function setSecret(key: string, value: unknown) {
  await transaction((db) => db.query("insert into secrets (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()", [key, JSON.stringify(value)]));
}
