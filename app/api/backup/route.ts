import { disconnect, driveStatus, runBackup } from "@/lib/server/drive";
import { error, json, serverError } from "@/lib/server/http";
import { readState } from "@/lib/server/repo";
import { sessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function admin() {
  const user = await sessionUser(await readState());
  return user?.role === "admin" ? user : null;
}

/** Admin: Drive connection and last backup. */
export async function GET() {
  try {
    if (!(await admin())) return error("Only an admin can see backups.", 403);
    return json(await driveStatus());
  } catch (e) {
    return serverError(e);
  }
}

/** Admin: "Back up now". */
export async function POST() {
  try {
    if (!(await admin())) return error("Only an admin can run backups.", 403);
    try {
      const r = await runBackup();
      return json({ ...(await driveStatus()), ran: r });
    } catch (e) {
      return json({ ...(await driveStatus()), error: e instanceof Error ? e.message : String(e) }, 502);
    }
  } catch (e) {
    return serverError(e);
  }
}

/** Admin: disconnect Google Drive. */
export async function DELETE() {
  try {
    if (!(await admin())) return error("Only an admin can change backups.", 403);
    await disconnect();
    return json(await driveStatus());
  } catch (e) {
    return serverError(e);
  }
}
