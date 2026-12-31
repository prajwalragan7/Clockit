"use client";

import { ReadMore } from "@/components/read-more";
import { CalendarRange, CheckCircle2, ChevronLeft, ChevronRight, Circle, Download, FileText, History, Loader2, Paperclip, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { PlanList } from "@/components/plan-list";
import { Avatar, Badge, Button, Card, CardContent, CardHeader, ConfirmDialog, EmptyState, PageHeader, Progress, Tabs, Textarea } from "@/components/ui";
import { isManagerish, teamMembers } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { AppState, WeeklyPlan } from "@/lib/types";
import { cn, fmtDate, fmtDateTime, fmtDuration, shiftISO, updateWeekOf } from "@/lib/utils";

export default function WeeklyPage() {
  const { me } = useStore();
  const isAdmin = me.role === "admin";
  const [tab, setTab] = useState<"mine" | "team">(isAdmin ? "team" : "mine");
  return (
    <>
      <PageHeader
        title={isAdmin ? "Weekly updates" : "Weekly update"}
        description={isAdmin ? "Everyone's weekly summary, report PDFs, and planned tasks." : "How your week is going and the tasks you plan to finish this week."}
        actions={
          me.role === "manager" && (
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: "mine", label: "My update" },
                { value: "team", label: "Team updates" },
              ]}
            />
          )
        }
      />
      {tab === "mine" ? <MyWeekly /> : <TeamWeekly />}
    </>
  );
}

const weekLabel = (ws: string) => `${fmtDate(ws, { month: "short", day: "numeric" })} – ${fmtDate(shiftISO(ws, 4), { month: "short", day: "numeric" })}`;

function weekTasks(state: AppState, userId: string, ws: string) {
  const ids = new Set(state.plans.find((p) => p.userId === userId && p.weekStart === ws)?.taskIds ?? []);
  return state.tasks.filter((t) => t.assigneeId === userId && (t.plannedWeek === ws || ids.has(t.id))).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** The weekly report PDF on a week's update: open, download and (for its owner) remove. */
function ReportLink({ plan, onRemove }: { plan: WeeklyPlan; onRemove?: () => void }) {
  const r = plan.report;
  if (!r) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
      <FileText className="size-4 shrink-0 text-danger" />
      <a href={`/api/weekly/report/${r.id}?view=1`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-medium hover:underline" title={`Open ${r.name}`}>
        {r.name}
      </a>
      <span className="shrink-0 text-xs text-muted-foreground">{fmtSize(r.size)}</span>
      <a href={`/api/weekly/report/${r.id}`} download={r.name} aria-label={`Download ${r.name}`} title="Download" className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
        <Download className="size-4" />
      </a>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${r.name}`} title="Remove" className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-danger">
          <Trash2 className="size-4" />
        </button>
      )}
    </div>
  );
}

/** Attach this week's weekly report (a PDF, up to 4 MB). Uploading again replaces it. */
function WeeklyReport({ plan, locked }: { plan?: WeeklyPlan; locked?: boolean }) {
  const { actions } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const upload = async (file?: File) => {
    if (!file) return;
    setProblem("");
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return setProblem(`"${file.name}" isn't a PDF. Save the report as a PDF, then try again.`);
    if (file.size > 4 * 1024 * 1024) return setProblem(`"${file.name}" is larger than 4 MB. Compress it, then try again.`);
    setBusy(true);
    try {
      await actions.whenSaved();
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/weekly/report", { method: "POST", body });
      if (!res.ok) setProblem((await res.json().catch(() => null))?.error ?? "The upload failed. Try again.");
      await actions.refresh();
    } catch {
      setProblem("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      {plan?.report && <ReportLink plan={plan} onRemove={locked ? undefined : () => setConfirmRemove(true)} />}
      {!(locked && plan?.report) && (
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} aria-label="Weekly report PDF" />
          <Button variant="outline" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Paperclip />} {busy ? "Uploading…" : plan?.report ? "Replace PDF" : "Attach PDF"}
          </Button>
          <span className="text-xs text-muted-foreground">
            PDF only, up to 4 MB{locked ? " · you can still attach one after submitting" : ""}
          </span>
        </div>
      )}
      {problem && <p className="text-sm text-danger">{problem}</p>}
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => plan && actions.removeWeeklyReport(plan.id)}
        variant="destructive"
        title="Remove weekly report PDF?"
        description={plan?.report ? `Remove "${plan.report.name}" from this week's update?` : ""}
        confirmLabel="Remove PDF"
      />
    </div>
  );
}

function MyWeekly() {
  const { state, me, today, actions } = useStore();
  const weekStart = updateWeekOf(today);
  const plan = state.plans.find((p) => p.userId === me.id && p.weekStart === weekStart);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const submitted = !!plan?.note;
  // next week's update opens on the Sunday before it
  const nextOpens = fmtDate(shiftISO(weekStart, 6), { weekday: "long", month: "short", day: "numeric" });
  const history = state.plans
    // this week's update shows here once it's submitted, along with earlier weeks
    .filter((p) => p.userId === me.id && (p.weekStart < weekStart ? p.note || p.report || p.taskIds.length : p.weekStart === weekStart && p.note))
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
    .slice(0, 6);

  const save = () => {
    actions.saveWeeklyUpdate(note.trim());
    setNote("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader
          title={`Week of ${weekLabel(weekStart)}`}
          description={submitted && plan?.updatedAt ? `Submitted ${fmtDateTime(plan.updatedAt)}` : undefined}
          icon={<CalendarRange />}
          action={submitted ? <Badge className="bg-success-soft text-success-soft-foreground">Submitted</Badge> : <Badge className="bg-warning-soft text-warning-soft-foreground">Not submitted</Badge>}
        />
        <CardContent className="space-y-6 pt-2">
          <div>
            <p className="mb-2 text-[15px] font-semibold">How is the week going?</p>
            {submitted ? (
              <div className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
                <ReadMore text={plan!.note!} lines={6} className="text-foreground/90" />
              </div>
            ) : (
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. On track to finish the invoice page this week; next week starts the dark-mode work."
                className="min-h-24"
              />
            )}
          </div>
          <div>
            <p className="mb-2 text-[15px] font-semibold">Weekly report (PDF)</p>
            <WeeklyReport plan={plan} locked={submitted} />
          </div>
          <div>
            <p className="mb-2 text-[15px] font-semibold">This week&apos;s tasks</p>
            <PlanList scope="week" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
            {submitted ? (
              <div className="text-right">
                <p className="flex items-center justify-end gap-1.5 text-sm font-medium text-success">
                  <CheckCircle2 className="size-4" /> {saved ? "Weekly update submitted" : "Submitted. It can't be edited now."}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">Next week&apos;s update opens on {nextOpens}.</p>
              </div>
            ) : (
              <>
                <span className="text-xs text-muted-foreground">You can&apos;t edit it after submitting.</span>
                <Button size="lg" onClick={() => setConfirmSubmit(true)} disabled={!note.trim()}>
                  <Save /> Submit weekly update
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader title="Submitted updates" icon={<History />} />
        <CardContent>
          {history.length ? (
            <ol className="space-y-4">
              {history.map((p) => (
                <li key={p.id} className="rounded-xl border p-3">
                  <p className="mb-1 text-xs font-semibold text-muted-foreground">
                    {p.weekStart === weekStart ? "This week · " : "Week of "}
                    {weekLabel(p.weekStart)}
                  </p>
                  <WeekSummary userId={me.id} ws={p.weekStart} plan={p} />
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon={<History />} title="No weekly updates yet" />
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={save}
        title="Submit weekly update?"
        description="Once submitted, your written summary for this week can't be edited."
        confirmLabel="Submit update"
      />
    </div>
  );
}

function WeekSummary({ userId, ws, plan }: { userId: string; ws: string; plan?: WeeklyPlan }) {
  const { state } = useStore();
  const tasks = weekTasks(state, userId, ws);
  return (
    <div className="space-y-2 text-sm">
      <ReadMore text={plan?.note || "—"} lines={5} className="text-foreground/90" />
      {plan?.report && <ReportLink plan={plan} />}
      {tasks.length > 0 && (
        <ul className="space-y-1">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              {t.status === "done" ? <CheckCircle2 className="size-3.5 shrink-0 text-success" /> : <Circle className="size-3.5 shrink-0 text-muted-foreground/50" />}
              <span className={cn("min-w-0 flex-1 truncate", t.status === "done" && "text-muted-foreground line-through")}>{t.title}</span>
              <span className="tabular text-muted-foreground">{fmtDuration(t.estimateHours * 60)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TeamWeekly() {
  const { state, me, today } = useStore();
  const weekStart = updateWeekOf(today);
  const [ws, setWs] = useState(weekStart);
  const members = isManagerish(me) ? teamMembers(state, me) : [];
  const rows = members.map((m) => ({ m, plan: state.plans.find((p) => p.userId === m.id && p.weekStart === ws) }));
  const has = (p?: WeeklyPlan) => !!(p?.note || p?.report);
  const submitted = rows.filter((r) => has(r.plan)).length;

  return (
    <>
      <Card className="mb-6 flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => setWs(shiftISO(ws, -7))} aria-label="Previous week">
            <ChevronLeft />
          </Button>
          <span className="w-44 text-center text-sm font-medium">{weekLabel(ws)}</span>
          <Button variant="outline" size="icon-sm" onClick={() => setWs(shiftISO(ws, 7))} disabled={ws >= weekStart} aria-label="Next week">
            <ChevronRight />
          </Button>
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:justify-end">
          <span>
            <span className="tabular font-semibold">{submitted}</span>
            <span className="text-muted-foreground">/{members.length} submitted</span>
          </span>
          <Progress value={(submitted / Math.max(1, members.length)) * 100} className="w-32" tone="success" />
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {rows
          .sort((a, b) => Number(has(b.plan)) - Number(has(a.plan)))
          .map(({ m, plan }) => (
            <Card key={m.id} className={cn("p-5", !has(plan) && "border-dashed bg-transparent shadow-none")}>
              <div className="mb-4 flex items-center gap-3">
                <Avatar name={m.name} color={m.color} />
                <div className="min-w-0 flex-1">
                  <Link href={`/members/${m.id}`} className="text-sm font-semibold hover:underline">
                    {m.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">{m.title}</p>
                </div>
                {has(plan) ? (
                  plan!.updatedAt && <span className="text-xs text-muted-foreground">{fmtDateTime(plan!.updatedAt)}</span>
                ) : (
                  <Badge className="bg-muted text-muted-foreground">Not submitted</Badge>
                )}
              </div>
              <WeekSummary userId={m.id} ws={ws} plan={plan} />
            </Card>
          ))}
        {!members.length && <EmptyState icon={<CalendarRange />} title="No team members" />}
      </div>
    </>
  );
}
