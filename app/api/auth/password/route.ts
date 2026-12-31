import { passwordProblem } from "@/lib/auth";
import { updateState, viewFor } from "@/lib/server/repo";
import { error, json, serverError } from "@/lib/server/http";
import { checkPassword, hashPassword, sessionClaim, sessionUser, startSession } from "@/lib/server/session";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Change your own password. Signs out your other devices; this one gets a fresh session. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { current?: string; next?: string } | null;
  const current = String(body?.current ?? "");
  const next = String(body?.next ?? "");
  const problem = passwordProblem(next, next);
  if (problem) return error(problem);
  const claim = await sessionClaim();
  if (!claim) return error("Not signed in", 401);
  try {
    const hash = await hashPassword(next);
    const { state, result } = await updateState<User | "signed-out" | "wrong">(async (s) => {
      const user = await sessionUser(s, claim);
      if (!user) return { next: s, result: "signed-out" };
      if (!(await checkPassword(user, current))) return { next: s, result: "wrong" };
      const updated: User = { ...user, passwordHash: hash };
      const audit = { id: `a_pw_${Date.now().toString(36)}`, at: new Date().toISOString(), actorId: user.id, action: "user.password", entity: "user", entityId: user.id, detail: "Changed their own password" };
      return { next: { ...s, users: s.users.map((u) => (u.id === user.id ? updated : u)), audit: [audit, ...s.audit].slice(0, 500) }, result: updated };
    });
    if (result === "signed-out") return error("Not signed in", 401);
    if (result === "wrong") return error("Your current password is not correct", 403);
    await startSession(result);
    return json({ state: viewFor(state, result.id) });
  } catch (e) {
    return serverError(e);
  }
}
