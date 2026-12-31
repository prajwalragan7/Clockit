import { runBackup } from "@/lib/server/drive";
import { error, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called once a day by Vercel Cron (see vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return error("Unauthorized", 401);
  try {
    return json({ ok: true, ...(await runBackup()) });
  } catch (e) {
    console.error(e);
    return error(e instanceof Error ? e.message : String(e), 500);
  }
}
