import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { DEFAULT_PASSWORD } from "../auth";
import type { AppState, User } from "../types";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const COOKIE = "clockit_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET must be set (32+ random characters) in Vercel → Settings → Environment Variables.");
  return "clockit-dev-only-secret-not-for-production!!";
}

export const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/** Accounts that never changed their password still use the default one. */
export async function checkPassword(user: User, password: string) {
  if (!user.passwordHash) return password === DEFAULT_PASSWORD;
  const [, salt, hash] = user.passwordHash.split("$");
  if (!salt || !hash) return false;
  const got = await scrypt(password, Buffer.from(salt, "base64url"), 32);
  return safeEqual(got.toString("base64url"), hash);
}

/** Changing or resetting a password changes this tag, which signs out every other session. */
const pwTag = (u: User) => sign(`pw:${u.passwordHash ?? "default"}`).slice(0, 10);

export async function startSession(user: User) {
  const body = `${user.id}.${Date.now().toString(36)}.${pwTag(user)}`;
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The cookie's user id, if the signature is valid (the user still has to be checked against the data). */
export async function sessionClaim() {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [id, issued, tag, sig] = parts;
  if (!safeEqual(sig, sign(`${id}.${issued}.${tag}`))) return null;
  if (Date.now() - parseInt(issued, 36) > MAX_AGE * 1000) return null;
  return { id, tag };
}

/** The signed-in, active user in `state`, or null. */
export async function sessionUser(state: AppState, claim?: { id: string; tag: string } | null) {
  const c = claim === undefined ? await sessionClaim() : claim;
  if (!c) return null;
  const user = state.users.find((u) => u.id === c.id);
  return user && user.active && pwTag(user) === c.tag ? user : null;
}
