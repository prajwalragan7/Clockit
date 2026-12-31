import { readState, viewFor } from "@/lib/server/repo";
import { sendStoredFile } from "@/lib/server/files";
import { error, serverError } from "@/lib/server/http";
import { sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Download a weekly report PDF: its owner, their manager and admins can (the same people who see the weekly update). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const state = await readState();
    const user = await sessionUser(state);
    if (!user) return error("Not signed in", 401);
    const meta = viewFor(state, user.id).plans.find((p) => p.report?.id === id)?.report;
    return (meta && (await sendStoredFile(req, meta))) || error("That report no longer exists.", 404);
  } catch (e) {
    return serverError(e);
  }
}
