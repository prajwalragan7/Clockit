import { ActionError, applyAction, isActionType, type Action } from "@/lib/reducer";
import { transaction } from "@/lib/server/db";
import { updateState, viewFor } from "@/lib/server/repo";
import { droppedFileIds } from "@/lib/server/files";
import { error, json, serverError } from "@/lib/server/http";
import { sessionClaim, sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

type Outcome = { userId: string; dropped: string[] } | { denied: string } | "signed-out";

/** Apply one change as the signed-in person and return their updated view. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Partial<Action> | null;
  if (!body || !isActionType(body.type) || !Array.isArray(body.args)) return error("Bad request");
  const claim = await sessionClaim();
  if (!claim) return error("Not signed in", 401);
  try {
    const { state, result } = await updateState<Outcome>(async (s) => {
      const user = await sessionUser(s, claim);
      if (!user) return { next: s, result: "signed-out" };
      try {
        const next = applyAction(s, user.id, body as Action);
        return { next, result: { userId: user.id, dropped: droppedFileIds(s, next) } };
      } catch (e) {
        if (e instanceof ActionError) return { next: s, result: { denied: e.message } };
        throw e;
      }
    });
    if (result === "signed-out") return error("Not signed in", 401);
    if ("denied" in result) return json({ error: result.denied, state: viewFor(state, claim.id) }, 403);
    // documents removed from a meeting or weekly update are deleted from storage too
    if (result.dropped.length) await transaction((db) => db.query("delete from files where id = any($1)", [result.dropped]));
    return json({ state: viewFor(state, result.userId) });
  } catch (e) {
    return serverError(e);
  }
}
