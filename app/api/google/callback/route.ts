import { NextResponse } from "next/server";
import { connect } from "@/lib/server/drive";
import { readState } from "@/lib/server/repo";
import { sessionUser, sign } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Google sends the admin back here after they allow access. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (msg: string) => NextResponse.redirect(new URL(`/admin?tab=settings&drive=${encodeURIComponent(msg)}`, url.origin));
  if (url.searchParams.get("error")) return back("Google access was not allowed.");
  const code = url.searchParams.get("code");
  const [id, issued, sig] = (url.searchParams.get("state") ?? "").split(".");
  if (!code || !id || !issued || sig !== sign(`drive:${id}.${issued}`) || Date.now() - parseInt(issued, 36) > 10 * 60_000) return back("The Google sign-in link expired. Please try again.");
  try {
    const user = await sessionUser(await readState());
    if (user?.role !== "admin" || user.id !== id) return back("Sign in as the admin who started the connection.");
    await connect(code, url.origin);
    return back("connected");
  } catch (e) {
    console.error(e);
    return back(e instanceof Error ? e.message : "Could not connect Google Drive.");
  }
}
