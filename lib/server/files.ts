import type { AppState, MeetingFile } from "@/lib/types";
import { transaction } from "./db";

/** Ids of every stored file the data still points to: meeting KT documents and weekly report PDFs. */
export const allFileIds = (s: AppState) => [...s.meetings.flatMap((m) => m.files.map((f) => f.id)), ...s.plans.flatMap((p) => (p.report ? [p.report.id] : []))];

/** Ids that were in `before` but are gone from `after`, so their stored files can be deleted. */
export function droppedFileIds(before: AppState, after: AppState) {
  const kept = new Set(allFileIds(after));
  return allFileIds(before).filter((id) => !kept.has(id));
}

/** Types a browser may show in the tab; everything else (HTML, SVG, scripts…) is only downloaded. */
const VIEWABLE = /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)$/;

/** Send a stored file: a download by default, or shown in the tab with `?view=1` for safe types. */
export async function sendStoredFile(req: Request, meta: MeetingFile) {
  const row = (await transaction((db) => db.query("select data from files where id = $1", [meta.id])))[0];
  if (!row) return null;
  const view = new URL(req.url).searchParams.get("view") === "1" && VIEWABLE.test(meta.type);
  const name = encodeURIComponent(meta.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(new Uint8Array(row.data as Uint8Array), {
    headers: {
      "Content-Type": view ? meta.type : "application/octet-stream",
      "Content-Disposition": `${view ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
