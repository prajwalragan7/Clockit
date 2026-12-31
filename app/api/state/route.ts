import { readState, viewFor } from "@/lib/server/repo";
import { error, json, serverError } from "@/lib/server/http";
import { sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Everything the signed-in person may see. 401 when signed out. */
export async function GET() {
  try {
    const state = await readState();
    const user = await sessionUser(state);
    if (!user) return error("Not signed in", 401);
    return json({ state: viewFor(state, user.id) });
  } catch (e) {
    return serverError(e);
  }
}
