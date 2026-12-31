import { NextResponse } from "next/server";
import { consentUrl, driveConfigured } from "@/lib/server/drive";
import { error, serverError } from "@/lib/server/http";
import { readState } from "@/lib/server/repo";
import { sessionUser, sign } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Admin clicks "Connect Google Drive" → off to Google's consent screen. */
export async function GET(req: Request) {
  try {
    const user = await sessionUser(await readState());
    if (user?.role !== "admin") return error("Only an admin can connect Google Drive.", 403);
    if (!driveConfigured()) return error("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel first.", 400);
    // ties Google's reply to this admin and expires after 10 minutes
    const body = `${user.id}.${Date.now().toString(36)}`;
    return NextResponse.redirect(consentUrl(new URL(req.url).origin, `${body}.${sign(`drive:${body}`)}`));
  } catch (e) {
    return serverError(e);
  }
}
