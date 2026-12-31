"use client";

import { CalendarClock, CalendarDays, CheckCircle2, ClockAlert, FileText, FileUp, Loader2, Plus, Trash2, UploadCloud } from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { Badge, Button, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import { PRIORITY_META } from "@/lib/constants";
import { isManagerish, isOnProject, projectById, projectLabel, projectsInOrder, teamMembers, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { defaultsForBucket, type ParsedTaskDraft, type TaskBucket } from "@/lib/task-pdf-parser";
import type { Priority } from "@/lib/types";
import { cn, nextWorkday } from "@/lib/utils";

type DraftWithAssignee = ParsedTaskDraft & { assigneeId: string };

const MAX_BYTES = 4 * 1024 * 1024;

const BUCKETS: {
  key: TaskBucket;
  label: string;
  short: string;
  desc: string;
  badge: string;
  border: string;
  icon: ReactNode;
}[] = [
  {
    key: "pending",
    label: "Yesterday's pending",
    short: "Pending",
    desc: "Carried over from yesterday — added to Today's task check-in",
    badge: "bg-warning-soft text-warning-soft-foreground",
    border: "border-warning/35",
    icon: <ClockAlert className="size-4" />,
  },
  {
    key: "today",
    label: "Today's to-do",
    short: "Today",
    desc: "Scheduled for today — shows on Home & Daily check-in",
    badge: "bg-primary-soft text-primary-soft-foreground",
    border: "border-primary/30",
    icon: <CalendarDays className="size-4" />,
  },
  {
    key: "tomorrow",
    label: "Tomorrow's to-do",
    short: "Tomorrow",
    desc: "Planned for the next working day — added to Tomorrow's tasks",
    badge: "bg-muted text-foreground",
    border: "border-border",
    icon: <CalendarClock className="size-4" />,
  },
];

/**
 * 2-step dialog:
 *  1) Upload a daily PDF with Today's to-do, Yesterday's pending, and Tomorrow's to-do lists
 *  2) Review / edit the auto-filled, section-grouped task cards and confirm to add them all
 */
export function PdfTaskImportDialog({ onClose, onImported }: { onClose: () => void; onImported?: (summary: { total: number; pending: number; today: number; tomorrow: number }) => void }) {
  const { state, me, today, actions } = useStore();
  const manager = isManagerish(me);
  const inputRef = useRef<HTMLInputElement>(null);

  const projects = projectsInOrder(state).filter((p) => p.active && (manager || isOnProject(state, p, me.id)));
  const assignable = me.role === "admin" ? state.users.filter((u) => u.active) : manager ? [me, ...teamMembers(state, me)] : [me];
  const fits = (projectId: string, userId: string) => {
    const u = userById(state, userId);
    return !u || isManagerish(u) || isOnProject(state, projectById(state, projectId), userId);
  };

  const [step, setStep] = useState<"upload" | "review">("upload");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ fileName: string; pageCount: number; extractedText: string } | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [drafts, setDrafts] = useState<DraftWithAssignee[]>([]);
  const [doneSummary, setDoneSummary] = useState<{ total: number; pending: number; today: number; tomorrow: number } | null>(null);

  const parseFile = async (file?: File) => {
    if (!file) return;
    setError(null);
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      return setError(`"${file.name}" isn't a PDF file. Please choose a .pdf file.`);
    }
    if (file.size > MAX_BYTES) {
      return setError(`"${file.name}" is larger than 4 MB. Please use a smaller PDF.`);
    }

    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/tasks/parse-pdf", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return setError(data.error ?? "Couldn't read that PDF. Please try again.");
      }
      const parsed = (data.tasks ?? []) as ParsedTaskDraft[];
      setMeta({ fileName: data.fileName, pageCount: data.pageCount, extractedText: data.extractedText ?? "" });
      setDrafts(
        parsed.map((t) => {
          const bucket: TaskBucket = t.bucket ?? "today";
          const defs = defaultsForBucket(bucket, today);
          return {
            ...t,
            bucket,
            dueDate: t.dueDate || defs.dueDate,
            plannedFor: t.plannedFor ?? defs.plannedFor,
            projectId: t.projectId || projects[0]?.id || "",
            assigneeId: me.id,
          };
        }),
      );
      setStep("review");
      if (!parsed.length) {
        setShowRaw(true);
        setError("We read the PDF text below, but couldn't split it into tasks automatically. Add tasks manually into any section below.");
      }
    } catch {
      setError("Couldn't reach the server to read the PDF. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void parseFile(file);
  };

  const updateDraft = (id: string, patch: Partial<DraftWithAssignee>) => {
    setDrafts((list) =>
      list.map((d) => {
        if (d.id !== id) return d;
        const next = { ...d, ...patch };
        if (patch.bucket && patch.bucket !== d.bucket) {
          const defs = defaultsForBucket(patch.bucket, today);
          next.dueDate = defs.dueDate;
          next.plannedFor = defs.plannedFor;
          if (patch.bucket === "pending") next.priority = "high";
        }
        if (patch.projectId && !fits(patch.projectId, next.assigneeId)) next.assigneeId = me.id;
        return next;
      }),
    );
  };

  const addBlank = (bucket: TaskBucket) => {
    const defs = defaultsForBucket(bucket, today);
    setDrafts((list) => [
      ...list,
      {
        id: `manual_${Date.now()}_${list.length}`,
        bucket,
        title: "",
        description: "",
        estimateHours: 2,
        dueDate: defs.dueDate,
        plannedFor: defs.plannedFor,
        priority: defs.priority,
        projectId: projects[0]?.id ?? "",
        assigneeId: me.id,
        selected: true,
      },
    ]);
  };

  const removeDraft = (id: string) => setDrafts((list) => list.filter((d) => d.id !== id));

  const selected = drafts.filter((d) => d.selected && d.title.trim() && d.projectId && d.dueDate && d.estimateHours > 0);
  const allSelected = drafts.length > 0 && drafts.every((d) => d.selected);

  const countOf = (bucket: TaskBucket) => selected.filter((d) => d.bucket === bucket).length;

  const confirmImport = () => {
    if (!selected.length) return;
    const tomorrow = nextWorkday(today);
    for (const d of selected) {
      const defs = defaultsForBucket(d.bucket, today);
      const plannedFor = d.bucket === "tomorrow" ? tomorrow : d.plannedFor ?? defs.plannedFor;
      actions.createTask({
        title: d.title.trim(),
        description: d.description.trim(),
        projectId: d.projectId,
        assigneeId: manager ? d.assigneeId : me.id,
        dueDate: d.dueDate,
        plannedFor,
        estimateHours: Math.round(d.estimateHours * 100) / 100,
        status: "todo",
        priority: d.priority,
      });
    }
    const summary = {
      total: selected.length,
      pending: countOf("pending"),
      today: countOf("today"),
      tomorrow: countOf("tomorrow"),
    };
    setDoneSummary(summary);
    onImported?.(summary);
    setTimeout(onClose, 1000);
  };

  return (
    <Dialog
      open
      onClose={busy ? () => {} : onClose}
      size="lg"
      title={step === "upload" ? "Import daily tasks from PDF" : "Confirm extracted tasks"}
      description={
        step === "upload"
          ? "Upload a PDF containing Yesterday's pending list, Today's to-do list, and Tomorrow's to-do list — we'll sort and fill every form automatically."
          : `Auto-filled from ${meta?.fileName} (${meta?.pageCount ?? 1} page${meta?.pageCount === 1 ? "" : "s"}). Review each section and edit anything before confirming.`
      }
      footer={
        doneSummary !== null ? (
          <span className="mr-auto inline-flex flex-wrap items-center gap-2 text-sm font-medium text-success">
            <CheckCircle2 className="size-4 shrink-0" />
            Added {doneSummary.total} task{doneSummary.total === 1 ? "" : "s"}
            {doneSummary.tomorrow > 0 && <span className="text-xs font-normal text-muted-foreground">({doneSummary.tomorrow} added to Tomorrow&apos;s tasks)</span>}
          </span>
        ) : step === "upload" ? (
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                setStep("upload");
                setError(null);
              }}
            >
              Upload another PDF
            </Button>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={confirmImport} disabled={!selected.length || !projects.length}>
              <CheckCircle2 /> Confirm &amp; add {selected.length} task{selected.length === 1 ? "" : "s"}
            </Button>
          </>
        )
      }
    >
      {step === "upload" ? (
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !busy && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && inputRef.current?.click()}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all",
              dragging
                ? "scale-[1.01] border-primary bg-primary-soft/60"
                : "border-input bg-muted/30 hover:border-primary/50 hover:bg-primary-soft/25",
              busy && "pointer-events-none opacity-75",
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => void parseFile(e.target.files?.[0])}
              aria-label="Upload task PDF"
            />
            <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary-soft-foreground">
              {busy ? <Loader2 className="size-7 animate-spin" /> : <UploadCloud className="size-7" />}
            </div>
            <p className="text-[15px] font-semibold">
              {busy ? "Reading PDF and sorting lists…" : "Drop your daily task PDF here, or click to browse"}
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Automatically separates your PDF into 3 lists (up to 4 MB, text-based PDF):
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {BUCKETS.map((b) => (
                <Badge key={b.key} className={b.badge}>
                  {b.icon} {b.label}
                </Badge>
              ))}
            </div>
          </div>
          {error && <p className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger-soft-foreground">{error}</p>}
          {!projects.length && (
            <p className="rounded-xl bg-warning-soft px-4 py-2.5 text-sm text-warning-soft-foreground">
              You aren&apos;t assigned to any active project yet. Ask your manager to add you to a project before importing tasks.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Summary bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-soft/55 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-medium text-primary-soft-foreground">
              <FileText className="size-4 shrink-0" />
              <span className="truncate">{meta?.fileName}</span>
              {BUCKETS.map((b) => (
                <Badge key={b.key} className={b.badge}>
                  {countOf(b.key)} {b.short}
                </Badge>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {drafts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDrafts((list) => list.map((d) => ({ ...d, selected: !allSelected })))}
                  className="font-medium text-primary-soft-foreground hover:underline"
                >
                  {allSelected ? "Deselect all" : "Select all"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="font-medium text-muted-foreground hover:text-foreground hover:underline"
              >
                {showRaw ? "Hide PDF text" : "View PDF text"}
              </button>
            </div>
          </div>

          {error && <p className="rounded-xl bg-warning-soft px-4 py-2.5 text-sm text-warning-soft-foreground">{error}</p>}

          {showRaw && meta?.extractedText && (
            <pre className="max-h-40 overflow-auto rounded-xl border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground scrollbar-thin">
              {meta.extractedText}
            </pre>
          )}

          {/* 3 grouped sections: Yesterday's pending, Today's to-do, Tomorrow's to-do */}
          {BUCKETS.map((bucket) => {
            const items = drafts.filter((d) => d.bucket === bucket.key);
            return (
              <section key={bucket.key} className={cn("rounded-2xl border p-3.5", bucket.border)}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge className={cn("px-2.5 py-1 text-xs font-semibold", bucket.badge)}>
                      {bucket.icon} {bucket.label} ({items.length})
                    </Badge>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{bucket.desc}</span>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => addBlank(bucket.key)} className="h-7 px-2.5 text-xs">
                    <Plus /> Add here
                  </Button>
                </div>

                {items.length ? (
                  <div className="space-y-3">
                    {items.map((d, i) => {
                      const membersForProj = assignable.filter((u) => fits(d.projectId, u.id));
                      return (
                        <div
                          key={d.id}
                          className={cn(
                            "rounded-xl border p-3.5 transition-all",
                            d.selected ? "border-border bg-card shadow-xs" : "border-dashed bg-muted/25 opacity-60",
                          )}
                        >
                          <div className="mb-2.5 flex flex-wrap items-center gap-2">
                            <input
                              type="checkbox"
                              checked={d.selected}
                              onChange={(e) => updateDraft(d.id, { selected: e.target.checked })}
                              className="size-4 shrink-0 accent-[var(--color-primary)]"
                              aria-label={`Include ${bucket.short} task ${i + 1}`}
                            />
                            <span className="text-xs font-semibold text-muted-foreground">#{i + 1}</span>
                            {!d.title.trim() && <Badge className="bg-danger-soft text-danger-soft-foreground">Needs title</Badge>}
                            <Select
                              value={d.bucket}
                              onChange={(e) => updateDraft(d.id, { bucket: e.target.value as TaskBucket })}
                              className="ml-auto w-44 [&_select]:h-7 [&_select]:text-xs"
                              aria-label="List section"
                            >
                              {BUCKETS.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </Select>
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              className="size-7 text-muted-foreground hover:text-danger"
                              onClick={() => removeDraft(d.id)}
                              aria-label={`Remove ${bucket.short} task ${i + 1}`}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                            <Field label="Title" className="col-span-2 sm:col-span-4">
                              <Input
                                value={d.title}
                                onChange={(e) => updateDraft(d.id, { title: e.target.value })}
                                placeholder="Task title"
                              />
                            </Field>
                            <Field label="Project" className={manager ? "col-span-2" : "col-span-2"}>
                              <Select value={d.projectId} onChange={(e) => updateDraft(d.id, { projectId: e.target.value })}>
                                {!projects.length && <option value="">No project</option>}
                                {projects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {projectLabel(state, p)}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                            {manager && (
                              <Field label="Assign to" className="col-span-2">
                                <Select value={d.assigneeId} onChange={(e) => updateDraft(d.id, { assigneeId: e.target.value })}>
                                  {membersForProj.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.id === me.id ? `${u.name} (me)` : u.name}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                            )}
                            <Field label="Due date">
                              <Input
                                type="date"
                                value={d.dueDate}
                                onChange={(e) => updateDraft(d.id, { dueDate: e.target.value })}
                              />
                            </Field>
                            <Field label="Estimate (h)">
                              <Input
                                type="number"
                                min={0.25}
                                step={0.25}
                                value={d.estimateHours}
                                onChange={(e) => updateDraft(d.id, { estimateHours: Math.max(0.25, parseFloat(e.target.value) || 0) })}
                              />
                            </Field>
                            <Field label="Priority" className="col-span-2">
                              <Select value={d.priority} onChange={(e) => updateDraft(d.id, { priority: e.target.value as Priority })}>
                                {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                                  <option key={p} value={p}>
                                    {PRIORITY_META[p].label}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                            {d.description && (
                              <Field label="Notes" className="col-span-2 sm:col-span-4">
                                <Textarea
                                  rows={2}
                                  className="min-h-12"
                                  value={d.description}
                                  onChange={(e) => updateDraft(d.id, { description: e.target.value })}
                                />
                              </Field>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed py-3 text-center text-xs text-muted-foreground">
                    No tasks found in {bucket.label.toLowerCase()}.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}

/** Convenient button wrapper that opens PdfTaskImportDialog. */
export function ImportPdfTasksButton({
  variant = "outline",
  size = "default",
  label = "Import PDF",
  className,
  onImported,
}: {
  variant?: "default" | "outline" | "soft" | "ghost";
  size?: "sm" | "default";
  label?: string;
  className?: string;
  onImported?: (summary: { total: number; pending: number; today: number; tomorrow: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        <FileUp /> {label}
      </Button>
      {open && <PdfTaskImportDialog onClose={() => setOpen(false)} onImported={onImported} />}
    </>
  );
}
