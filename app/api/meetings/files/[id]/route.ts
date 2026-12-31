import { readState } from "@/lib/server/repo";
import { sendStoredFile } from "@/lib/server/files";
import { error, serverError } from "@/lib/server/http";
import { sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Download a meeting document. Any signed-in person can (meetings are company-wide). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const state = await readState();
    if (!(await sessionUser(state))) return error("Not signed in", 401);
    const meta = state.meetings.flatMap((m) => m.files).find((f) => f.id === id);
    return (meta && (await sendStoredFile(req, meta))) || error("That document no longer exists.", 404);
  } catch (e) {
    return serverError(e);
  }
}
