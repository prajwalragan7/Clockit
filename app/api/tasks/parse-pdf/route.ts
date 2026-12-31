import { extractTextItems, getDocumentProxy } from "unpdf";
import { isManagerish, isOnProject, projectsInOrder } from "@/lib/selectors";
import { error, json, serverError } from "@/lib/server/http";
import { readState } from "@/lib/server/repo";
import { sessionClaim, sessionUser } from "@/lib/server/session";
import { parseTasksFromText } from "@/lib/task-pdf-parser";
import { todayISO } from "@/lib/utils";

export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 4 * 1024 * 1024;

/** Reconstruct clean reading-order lines from PDF positioned text items. */
function itemsToLines(pages: { str: string; x: number; y: number }[][]) {
  const allLines: string[] = [];
  for (const items of pages) {
    const rows: { y: number; items: { str: string; x: number }[] }[] = [];
    for (const item of items) {
      const text = item.str;
      if (!text.trim()) continue;
      // Group text fragments sitting on the same visual line (within 3 PDF units)
      const row = rows.find((r) => Math.abs(r.y - item.y) <= 3);
      if (row) row.items.push({ str: text, x: item.x });
      else rows.push({ y: item.y, items: [{ str: text, x: item.x }] });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      const line = r.items.map((i) => i.str).join(" ").replace(/\s{2,}/g, " ").trim();
      if (line) allLines.push(line);
    }
  }
  return allLines.join("\n");
}

/**
 * POST /api/tasks/parse-pdf
 * Accepts multipart form-data with field `file` (.pdf).
 * Reads text inside the PDF and returns structured task drafts for the user to review & confirm.
 * Does NOT save anything to the database until the user confirms in the UI.
 */
export async function POST(req: Request) {
  const claim = await sessionClaim();
  if (!claim) return error("Not signed in", 401);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return error("Choose a PDF file to upload.");
  if (!file.size) return error(`"${file.name}" is empty.`);
  if (file.size > MAX_FILE_BYTES) return error(`"${file.name}" is larger than 4 MB. Please use a smaller PDF.`, 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = String.fromCharCode(...bytes.subarray(0, 5));
  if (header !== "%PDF-") return error(`"${file.name}" isn't a valid PDF file.`);

  try {
    const state = await readState();
    const user = await sessionUser(state, claim);
    if (!user) return error("Not signed in", 401);

    const manager = isManagerish(user);
    const accessibleProjects = projectsInOrder(state).filter(
      (p) => p.active && (manager || isOnProject(state, p, user.id)),
    );
    const defaultProjectId = accessibleProjects[0]?.id ?? "";

    const pdf = await getDocumentProxy(bytes);
    const { totalPages, items } = await extractTextItems(pdf, {});
    const text = itemsToLines(items);

    if (!text.trim()) {
      return error(
        "No selectable text was found in this PDF. It may be a scanned image — please upload a text-based PDF.",
        422,
      );
    }

    const today = todayISO();
    const tasks = parseTasksFromText(text, accessibleProjects, today, defaultProjectId);

    return json({
      fileName: file.name || "tasks.pdf",
      pageCount: totalPages,
      tasks,
      extractedText: text.slice(0, 3000),
    });
  } catch (e) {
    return serverError(e);
  }
}
