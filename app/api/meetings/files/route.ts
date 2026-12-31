import { randomUUID } from "node:crypto";
import { ActionError, applyAction, type Action } from "@/lib/reducer";
import { transaction } from "@/lib/server/db";
import { updateState, viewFor } from "@/lib/server/repo";
import { error, json, serverError } from "@/lib/server/http";
import { sessionClaim, sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Vercel accepts request bodies up to about 4.5 MB. */
const MAX_FILE_BYTES = 4 * 1024 * 1024;

type Outcome = { userId: string } | { denied: string } | "signed-out";

/** Upload one KT document to a meeting: form fields `meetingId` and `file`. */
export async function POST(req: Request) {
  const claim = await sessionClaim();
  if (!claim) return error("Not signed in", 401);
  const form = await req.formData().catch(() => null);
  const meetingId = String(form?.get("meetingId") ?? "");
  const file = form?.get("file");
  if (!meetingId || !(file instanceof File)) return error("Choose a file to upload.");
  if (!file.size) return error(`"${file.name}" is empty.`);
  if (file.size > MAX_FILE_BYTES) return error(`"${file.name}" is larger than 4 MB. Compress it or split it, then try again.`, 413);

  const id = `f_${randomUUID().replace(/-/g, "")}`;
  try {
    const data = Buffer.from(await file.arrayBuffer());
    await transaction((db) => db.query("insert into files (id, meeting_id, data) values ($1, $2, $3)", [id, meetingId, data]), { write: true });
    const { state, result } = await updateState<Outcome>(async (s) => {
      const user = await sessionUser(s, claim);
      if (!user) return { next: s, result: "signed-out" };
      const action = { type: "attachMeetingFile", args: [meetingId, { id, name: file.name || "document", type: file.type || "application/octet-stream", size: file.size }], seed: id.slice(2, 14) } as unknown as Action;
      try {
        return { next: applyAction(s, user.id, action), result: { userId: user.id } };
      } catch (e) {
        if (e instanceof ActionError) return { next: s, result: { denied: e.message } };
        throw e;
      }
    });
    if (result === "signed-out" || "denied" in result) {
      await transaction((db) => db.query("delete from files where id = $1", [id]));
      return result === "signed-out" ? error("Not signed in", 401) : error(result.denied, 403);
    }
    return json({ state: viewFor(state, result.userId) });
  } catch (e) {
    await transaction((db) => db.query("delete from files where id = $1", [id])).catch(() => {});
    return serverError(e);
  }
}
