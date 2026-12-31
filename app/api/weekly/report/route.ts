import { randomUUID } from "node:crypto";
import { ActionError, applyAction, type Action } from "@/lib/reducer";
import { transaction } from "@/lib/server/db";
import { droppedFileIds } from "@/lib/server/files";
import { updateState, viewFor } from "@/lib/server/repo";
import { error, json, serverError } from "@/lib/server/http";
import { sessionClaim, sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Vercel accepts request bodies up to about 4.5 MB. */
const MAX_FILE_BYTES = 4 * 1024 * 1024;

type Outcome = { userId: string; dropped: string[] } | { denied: string } | "signed-out";

/** Attach this week's weekly report: form field `file`, a PDF. Replaces the week's earlier report. */
export async function POST(req: Request) {
  const claim = await sessionClaim();
  if (!claim) return error("Not signed in", 401);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return error("Choose a PDF to upload.");
  if (!file.size) return error(`"${file.name}" is empty.`);
  if (file.size > MAX_FILE_BYTES) return error(`"${file.name}" is larger than 4 MB. Compress it, then try again.`, 413);
  const data = Buffer.from(await file.arrayBuffer());
  if (data.subarray(0, 5).toString("latin1") !== "%PDF-") return error(`"${file.name}" isn't a PDF. Save the report as a PDF, then try again.`);

  const id = `f_${randomUUID().replace(/-/g, "")}`;
  try {
    await transaction((db) => db.query("insert into files (id, meeting_id, data) values ($1, $2, $3)", [id, `weekly:${claim.id}`, data]), { write: true });
    const { state, result } = await updateState<Outcome>(async (s) => {
      const user = await sessionUser(s, claim);
      if (!user) return { next: s, result: "signed-out" };
      const action = { type: "attachWeeklyReport", args: [{ id, name: file.name || "weekly-report.pdf", type: "application/pdf", size: file.size }], seed: id.slice(2, 14) } as unknown as Action;
      try {
        const next = applyAction(s, user.id, action);
        return { next, result: { userId: user.id, dropped: droppedFileIds(s, next) } };
      } catch (e) {
        if (e instanceof ActionError) return { next: s, result: { denied: e.message } };
        throw e;
      }
    });
    if (result === "signed-out" || "denied" in result) {
      await transaction((db) => db.query("delete from files where id = $1", [id]));
      return result === "signed-out" ? error("Not signed in", 401) : error(result.denied, 403);
    }
    // the report this one replaced
    if (result.dropped.length) await transaction((db) => db.query("delete from files where id = any($1)", [result.dropped]));
    return json({ state: viewFor(state, result.userId) });
  } catch (e) {
    await transaction((db) => db.query("delete from files where id = $1", [id])).catch(() => {});
    return serverError(e);
  }
}
