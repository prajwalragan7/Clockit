import { normalizeUsername, PORTALS, portalForRole, type PortalSlug } from "@/lib/auth";
import { updateState } from "@/lib/server/repo";
import { error, json, serverError } from "@/lib/server/http";
import { checkPassword, startSession } from "@/lib/server/session";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { username?: string; password?: string; portal?: PortalSlug } | null;
  const username = normalizeUsername(String(body?.username ?? ""));
  const password = String(body?.password ?? "");
  const portal = body?.portal && body.portal in PORTALS ? body.portal : "member";
  if (!username || !password) return error("Enter your username and password.");
  try {
    let found: User | undefined;
    await updateState(async (s) => {
      const user = s.users.find((u) => u.username === username);
      if (!user || !(await checkPassword(user, password))) return { next: s, result: null };
      found = user;
      if (!user.active || portalForRole(user.role) !== portal) return { next: s, result: null };
      const audit = { id: `a_login_${Date.now().toString(36)}`, at: new Date().toISOString(), actorId: user.id, action: "auth.login", entity: "user", entityId: user.id, detail: "Signed in with username & password" };
      return { next: { ...s, audit: [audit, ...s.audit].slice(0, 500) }, result: null };
    });
    if (!found) return error("Username or password is incorrect.", 401);
    if (!found.active) return error("This account has been deactivated. Contact HR.", 403);
    const right = portalForRole(found.role);
    if (right !== portal) return json({ error: `This account signs in through the ${PORTALS[right].title} portal.`, wrongPortal: right }, 403);
    await startSession(found);
    return json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
