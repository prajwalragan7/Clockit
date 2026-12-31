import { NextResponse } from "next/server";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const error = (message: string, status = 400) => json({ error: message }, status);

/** Log the real problem on the server; show the person something they can act on. */
export function serverError(e: unknown) {
  console.error(e);
  const msg = e instanceof Error ? e.message : String(e);
  return error(/MONGODB_URI|DATABASE_URL|AUTH_SECRET/.test(msg) ? msg : "Something went wrong on the server. Please try again.", 500);
}
