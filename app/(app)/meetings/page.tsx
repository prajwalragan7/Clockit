"use client";

import { CalendarDays, Clock, Download, FileText, Handshake, Paperclip, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { useRef, useState } from "react";
import { ProjectTag } from "@/components/domain";
import { ReadMore } from "@/components/read-more";
import { Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { canDeleteMeeting, canEditMeeting, canRemoveMeetingFile, projectById, projectLabel, projectsInOrder, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Meeting, MeetingFile } from "@/lib/types";
import { cn, fmtDate, fmtTime } from "@/lib/utils";

/** Same limit as the upload route (Vercel accepts bodies up to about 4.5 MB). */
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const VIEWABLE = /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)$/;

const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

/** Upload files one at a time; returns the problems, if any. */
async function uploadFiles(meetingId: string, files: File[]) {
  const problems: string[] = [];
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      problems.push(`"${file.name}" is larger than 4 MB. Compress it or split it, then try again.`);
      continue;
    }
    const body = new FormData();
    body.set("meetingId", meetingId);
    body.set("file", file);
    try {
      const res = await fetch("/api/meetings/files", { method: "POST", body });
      if (!res.ok) problems.push((await res.json().catch(() => ({}))).error ?? `"${file.name}" couldn't be uploaded.`);
    } catch {
      problems.push(`"${file.name}" couldn't be uploaded. Check your internet connection.`);
    }
  }
  return problems;
}

/** Client meetings: a brief of what was discussed plus KT documents. Everyone in the company can read them. */
export default function MeetingsPage() {
  const { state } = useStore();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Meeting | null>(null);
  const needle = q.trim().toLowerCase();
  const meetings = [...state.meetings]
    .filter((m) => !needle || [m.title, m.client, m.brief, m.attendees, ...m.files.map((f) => f.name)].some((x) => x?.toLowerCase().includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? "") || b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      <PageHeader
        title="Client meetings"
        description="The brief of each client meeting and its KT documents, for everyone in the company."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus /> New meeting
          </Button>
        }
      />
      <Card className="mb-4 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search meetings, clients, briefs or documents…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
      </Card>
      <div className="space-y-4">
        {meetings.map((m) => (
          <MeetingCard key={m.id} m={m} onEdit={() => setEditing(m)} />
        ))}
        {!meetings.length && (
          <Card>
            <EmptyState icon={<Handshake />} title={needle ? "No meetings match your search" : "No client meetings yet"} description={needle ? undefined : "Add the first one with New meeting."} />
          </Card>
        )}
      </div>
      {adding && <MeetingDialog onClose={() => setAdding(false)} />}
      {editing && <MeetingDialog key={editing.id} meeting={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function MeetingCard({ m, onEdit }: { m: Meeting; onEdit: () => void }) {
  const { state, me, actions } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removingFile, setRemovingFile] = useState<MeetingFile | null>(null);
  const by = userById(state, m.createdById);
  const project = projectById(state, m.projectId);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setUploading(true);
    setProblems(await uploadFiles(m.id, files));
    setUploading(false);
    await actions.refresh();
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary-soft text-center leading-none text-primary-soft-foreground">
          <span>
            <span className="block text-[10px] font-medium uppercase">{fmtDate(m.date, { month: "short" })}</span>
            <span className="block text-lg font-semibold">{m.date.slice(8)}</span>
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{m.title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {m.client && <span className="font-medium text-foreground/80">{m.client}</span>}
            <span className="flex items-center gap-1">
              <CalendarDays className="size-3.5" /> {fmtDate(m.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
            </span>
            {m.time && (
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" /> {fmtTime(`${m.date}T${m.time.slice(0, 5)}:00`)}
              </span>
            )}
            {project && <ProjectTag project={project} />}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {canEditMeeting(me, m) && (
            <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${m.title}`}>
              <Pencil /> Edit
            </Button>
          )}
          {canDeleteMeeting(me, m) && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-danger"
              aria-label={`Delete ${m.title}`}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </div>

      {m.attendees && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Users className="mt-px size-3.5 shrink-0" /> <span className="break-words">{m.attendees}</span>
        </p>
      )}

      <div className="mt-3">
        <p className="mb-1 text-xs font-medium text-muted-foreground">Meeting brief</p>
        <ReadMore text={m.brief || "—"} lines={5} className="text-sm text-foreground/90" />
      </div>

      <div className="mt-4 rounded-xl border">
        <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
          <span className="flex items-center gap-1.5 text-xs font-medium">
            <Paperclip className="size-3.5" /> KT documents ({m.files.length})
          </span>
          <input
            ref={input}
            type="file"
            multiple
            className="hidden"
            aria-label={`Upload KT document to ${m.title}`}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              void upload(files);
            }}
          />
          <Button size="sm" variant="outline" disabled={uploading} onClick={() => input.current?.click()}>
            <Upload /> {uploading ? "Uploading…" : "Upload"}
          </Button>
        </div>
        {m.files.length ? (
          <ul className="divide-y">
            {m.files.map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  {VIEWABLE.test(f.type) ? (
                    <a href={`/api/meetings/files/${f.id}?view=1`} target="_blank" rel="noopener noreferrer" className="block truncate font-medium hover:underline">
                      {f.name}
                    </a>
                  ) : (
                    <span className="block truncate font-medium">{f.name}</span>
                  )}
                  <span className="block truncate text-xs text-muted-foreground">
                    {fmtSize(f.size)} · {userById(state, f.uploadedById)?.name ?? "—"} · {fmtDate(f.uploadedAt.slice(0, 10))}
                  </span>
                </span>
                <a href={`/api/meetings/files/${f.id}`} download={f.name} aria-label={`Download ${f.name}`} title="Download" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                  <Download className="size-4" />
                </a>
                {canRemoveMeetingFile(me, m, f) && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-danger"
                    aria-label={`Remove ${f.name}`}
                    title="Remove"
                    onClick={() => setRemovingFile(f)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">No documents yet. Upload the KT document of this meeting (up to 4 MB each).</p>
        )}
        {problems.length > 0 && (
          <div className="space-y-1 border-t bg-danger-soft px-3 py-2 text-xs text-danger-soft-foreground">
            {problems.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Added by {by?.name ?? "—"}</p>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => actions.deleteMeeting(m.id)}
        variant="destructive"
        title="Delete meeting?"
        description={`Delete "${m.title}" and its ${m.files.length} document${m.files.length === 1 ? "" : "s"}? This can't be undone.`}
        confirmLabel="Delete meeting"
      />
      <ConfirmDialog
        open={!!removingFile}
        onClose={() => setRemovingFile(null)}
        onConfirm={() => removingFile && actions.removeMeetingFile(m.id, removingFile.id)}
        variant="destructive"
        title="Remove document?"
        description={removingFile ? `Remove "${removingFile.name}" from this meeting? This can't be undone.` : ""}
        confirmLabel="Remove"
      />
    </Card>
  );
}

/** New meeting (with documents to upload), or edit one. */
function MeetingDialog({ meeting, onClose }: { meeting?: Meeting; onClose: () => void }) {
  const { state, today, actions } = useStore();
  const [f, setF] = useState({
    title: meeting?.title ?? "",
    client: meeting?.client ?? "",
    projectId: meeting?.projectId ?? "",
    date: meeting?.date ?? today,
    time: meeting?.time ?? "",
    attendees: meeting?.attendees ?? "",
    brief: meeting?.brief ?? "",
  });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const tooBig = files.filter((x) => x.size > MAX_FILE_BYTES);
  const valid = f.title.trim() && f.date && !tooBig.length;

  const save = async () => {
    if (!valid || busy) return;
    const data = { ...f, title: f.title.trim(), client: f.client.trim() };
    if (meeting) {
      actions.updateMeeting(meeting.id, data);
      onClose();
      return;
    }
    const id = `mt_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    actions.addMeeting({ ...data, id });
    if (!files.length) return onClose();
    setBusy(true);
    await actions.whenSaved();
    const p = await uploadFiles(id, files);
    await actions.refresh();
    setBusy(false);
    if (p.length) setProblems(p);
    else onClose();
  };

  return (
    <Dialog
      open
      onClose={busy ? () => {} : onClose}
      size="lg"
      title={meeting ? "Edit meeting" : "New client meeting"}
      description={meeting ? undefined : "Write a short brief of the meeting and attach the KT document."}
      footer={
        <>
          {busy && <span className="mr-auto self-center text-xs text-muted-foreground">Uploading documents — please keep this dialog open.</span>}
          {problems.length > 0 && <span className="mr-auto self-center text-sm text-danger">The meeting is saved, but some files didn&apos;t upload.</span>}
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {problems.length ? "Close" : "Cancel"}
          </Button>
          {!problems.length && (
            <Button onClick={save} disabled={!valid || busy}>
              {busy ? "Uploading…" : meeting ? "Save changes" : "Save meeting"}
            </Button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Title" className="col-span-2">
          <Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Kick-off with Acme" />
        </Field>
        <Field label="Client">
          <Input value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} placeholder="Company or person" />
        </Field>
        <Field label="Project (optional)">
          <Select value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })}>
            <option value="">— None —</option>
            {projectsInOrder(state).map((p) => (
              <option key={p.id} value={p.id}>
                {projectLabel(state, p)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <Field label="Time (optional)">
          <Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value.slice(0, 5) })} />
        </Field>
        <Field label="Attendees" className="col-span-2">
          <Input value={f.attendees} onChange={(e) => setF({ ...f, attendees: e.target.value })} placeholder="Who was in the meeting, from both sides" />
        </Field>
        <Field label="Meeting brief" className="col-span-2">
          <Textarea rows={7} value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} placeholder="What was discussed, decisions, action items, next steps…" />
        </Field>
        {!meeting && (
          <Field label="KT documents" hint="Up to 4 MB each. You can add more later from the meeting." className="col-span-2">
            <label className={cn("flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground transition hover:border-primary/40 hover:text-foreground", busy && "pointer-events-none opacity-60")}>
              <Upload className="size-4" />
              {files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : "Choose files"}
              <input type="file" multiple className="hidden" aria-label="KT documents" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
            </label>
            {files.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs">
                {files.map((x) => (
                  <li key={x.name + x.size} className={cn("flex justify-between gap-2", x.size > MAX_FILE_BYTES ? "text-danger" : "text-muted-foreground")}>
                    <span className="truncate">{x.name}</span>
                    <span className="shrink-0">{x.size > MAX_FILE_BYTES ? "too large (max 4 MB)" : fmtSize(x.size)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Field>
        )}
        {problems.length > 0 && (
          <div className="col-span-2 space-y-1 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">
            {problems.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
