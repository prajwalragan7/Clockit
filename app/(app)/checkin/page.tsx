"use client";

import { AlertTriangle, CalendarOff, CheckCircle2, ChevronLeft, ChevronRight, History, ListPlus, MessageSquareText, Plus, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { MarkPresentButton } from "@/components/attendance";
import { CheckinSummary } from "@/components/checkin-summary";
import { HoldToConfirmButton } from "@/components/hold-button";
import { ImportPdfTasksButton } from "@/components/pdf-task-import";
import { PlanList } from "@/components/plan-list";
import { ReminderScheduleStrip } from "@/components/reminders";
import { Avatar, Badge, Button, Card, CardContent, CardHeader, ConfirmDialog, EmptyState, Input, PageHeader, Progress, Tabs, Textarea } from "@/components/ui";
import { isManagerish, taskById, teamMembers, unavailabilityLabel } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { cn, fmtDate, fmtTime, isWeekend, nextWorkday, shiftISO, toISODate } from "@/lib/utils";

export default function CheckinPage() {
  return (
    <Suspense>
      <CheckinView />
    </Suspense>
  );
}

function CheckinView() {
  const { me } = useStore();
  const params = useSearchParams();
  const isAdmin = me.role === "admin";
  const [tab, setTab] = useState<"mine" | "team">(isAdmin || (params.get("tab") === "team" && isManagerish(me)) ? "team" : "mine");
  return (
    <>
      <PageHeader
        title={isAdmin ? "Employee updates" : "Daily check-in"}
        description={
          isAdmin
            ? "Everyone's daily check-ins: what they did, what's planned with time needed, blockers and time off."
            : "Fill this in at the end of your day."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <MarkPresentButton />
            {me.role === "manager" && (
              <Tabs
                value={tab}
                onChange={setTab}
                items={[
                  { value: "mine", label: "My check-in" },
                  { value: "team", label: "Team check-ins" },
                ]}
              />
            )}
          </div>
        }
      />
      {tab === "mine" ? (
        <>
          <ReminderScheduleStrip />
          <MyCheckin />
        </>
      ) : (
        <TeamCheckins />
      )}
    </>
  );
}

function Question({ n, icon, title, hint, last, children }: { n: number; icon: ReactNode; title: string; hint?: string; last?: boolean; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-foreground">{n}</span>
        {!last && <span className="mt-2 w-px flex-1 bg-border" />}
      </div>
      <div className={cn("min-w-0 flex-1", last ? "pb-2" : "pb-6")}>
        <p className="flex items-center gap-2 text-[15px] font-semibold [&_svg]:size-4">
          {icon} {title}
        </p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}

const bulletFor = (title: string) => `• ${title.trim()}`;

/**
 * Keeps "What did you do today?" in sync with tasks marked Done today:
 *  - Adds `• <title>` for any task completed today that isn't already listed.
 *  - Removes `• <title>` for any task that is no longer Done (unticked / reopened).
 *  - Preserves custom lines typed manually by the employee.
 */
function syncDoneTasksText(currentText: string, completedTodayTitles: string[], notDoneTitles: Set<string>) {
  const existingLines = currentText.split(/\r?\n/).map((l) => l.trimEnd());
  const notDoneBullets = new Set([...notDoneTitles].map((t) => bulletFor(t).toLowerCase()));

  const kept = existingLines.filter((line) => {
    const norm = line.trim().toLowerCase();
    return !norm || !notDoneBullets.has(norm);
  });

  const present = new Set(kept.map((l) => l.trim().toLowerCase()));
  const toAdd: string[] = [];
  for (const title of completedTodayTitles) {
    const b = bulletFor(title);
    const norm = b.toLowerCase();
    if (!present.has(norm)) {
      toAdd.push(b);
      present.add(norm);
    }
  }

  const trimmedKept = kept.join("\n").replace(/^\s+|\s+$/g, "");
  if (!toAdd.length) return trimmedKept;
  return trimmedKept ? `${trimmedKept}\n${toAdd.join("\n")}` : toAdd.join("\n");
}

function MyCheckin() {
  const { state, me, today, actions } = useStore();
  const existing = state.checkins.find((c) => c.userId === me.id && c.date === today);
  const [form, setForm] = useState({
    doneToday: existing?.doneToday ?? "",
    blockers: existing?.blockers ?? "",
  });
  const [saved, setSaved] = useState(false);
  const tomorrow = nextWorkday(today);
  const tomorrowPlannedCount = state.tasks.filter(
    (t) => t.assigneeId === me.id && (t.plannedFor === tomorrow || (t.dueDate === tomorrow && t.status !== "done" && !t.plannedFor)),
  ).length;

  // Tasks the employee marked Done today (local date) vs. tasks currently NOT done
  const completedToday = useMemo(
    () =>
      state.tasks
        .filter((t) => t.assigneeId === me.id && t.status === "done" && t.completedAt && toISODate(new Date(t.completedAt)) === today)
        .sort((a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? "")),
    [state.tasks, me.id, today],
  );
  const notDoneTitles = useMemo(
    () => new Set(state.tasks.filter((t) => t.assigneeId === me.id && t.status !== "done").map((t) => t.title)),
    [state.tasks, me.id],
  );
  const doneKey = completedToday.map((t) => `${t.id}:${t.title}`).join("||");
  const notDoneKey = [...notDoneTitles].sort().join("||");

  // Auto-fill / auto-remove task bullets whenever tasks are ticked Done or Undone
  useEffect(() => {
    const titles = completedToday.map((t) => t.title);
    setForm((f) => {
      const next = syncDoneTasksText(f.doneToday, titles, notDoneTitles);
      return next === f.doneToday ? f : { ...f, doneToday: next };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneKey, notDoneKey]);

  const workedToday = [...new Set(state.entries.filter((e) => e.userId === me.id && e.date === today).map((e) => e.taskId))].map((id) => taskById(state, id)).filter((t) => !!t);
  const history = state.checkins
    .filter((c) => c.userId === me.id && c.date !== today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const addLine = (text: string) =>
    setForm((f) => {
      const bullet = bulletFor(text);
      if (f.doneToday.split(/\r?\n/).some((l) => l.trim().toLowerCase() === bullet.toLowerCase())) return f;
      return { ...f, doneToday: f.doneToday ? `${f.doneToday.replace(/\s+$/, "")}\n${bullet}` : bullet };
    });

  const submit = () => {
    actions.saveCheckin({ ...form, weeklyUpdate: existing?.weeklyUpdate ?? "" });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader
          title={fmtDate(today, { weekday: "long", month: "long", day: "numeric" })}
          description={existing ? `Submitted at ${fmtTime(existing.submittedAt)} — you can still update it today.` : "Takes about a minute."}
          icon={<MessageSquareText />}
          action={
            <div className="flex items-center gap-2">
              <ImportPdfTasksButton
                size="sm"
                variant="soft"
                label="Import PDF"
                onImported={(summary) => {
                  if (summary.tomorrow > 0) {
                    setTimeout(() => {
                      document.getElementById("tomorrow-tasks-section")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }, 1100);
                  }
                }}
              />
              {existing ? <Badge className="bg-success-soft text-success-soft-foreground">Submitted</Badge> : <Badge className="bg-warning-soft text-warning-soft-foreground">Not submitted</Badge>}
            </div>
          }
        />
        <CardContent className="pt-2">
          <Question
            n={1}
            icon={<CheckCircle2 className="text-success" />}
            title="What did you do today?"
            hint="Tasks you mark Done today are added here automatically (unticking removes them)."
          >
            <Textarea
              value={form.doneToday}
              onChange={(e) => setForm({ ...form, doneToday: e.target.value })}
              placeholder={"• Finished the invoice table\n• Reviewed 2 pull requests"}
              className="min-h-24"
            />
            {completedToday.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge className="bg-success-soft text-success-soft-foreground">
                  <CheckCircle2 className="size-3" /> Auto-filled from {completedToday.length} completed task{completedToday.length === 1 ? "" : "s"} today
                </Badge>
              </div>
            )}
            {workedToday.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">You tracked time on:</span>
                {workedToday.map((t) => {
                  const alreadyIn = form.doneToday.split(/\r?\n/).some((l) => l.trim().toLowerCase() === bulletFor(t.title).toLowerCase());
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => addLine(t.title)}
                      disabled={alreadyIn}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs transition",
                        alreadyIn
                          ? "border-success/30 bg-success-soft/50 text-success-soft-foreground"
                          : "bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                      )}
                    >
                      {alreadyIn ? `✓ ${t.title}` : `+ ${t.title}`}
                    </button>
                  );
                })}
              </div>
            )}
          </Question>

          <div id="tomorrow-tasks-section" className="scroll-mt-24">
            <Question
              n={2}
              icon={<ListPlus className="text-primary" />}
              title={`Tomorrow's tasks · ${fmtDate(tomorrow, { weekday: "long" })}`}
              hint={
                tomorrowPlannedCount > 0
                  ? `${tomorrowPlannedCount} task${tomorrowPlannedCount === 1 ? "" : "s"} ready — auto-filled when you import a PDF with Tomorrow's to-do list.`
                  : "Upload a daily task PDF above to auto-fill Tomorrow's tasks, or add them below."
              }
            >
              <PlanList scope="day" />
            </Question>
          </div>

          <Question n={3} icon={<AlertTriangle className="text-danger" />} title="Anything blocking you?" hint="Optional">
            <Textarea
              value={form.blockers}
              onChange={(e) => setForm({ ...form, blockers: e.target.value })}
              placeholder="e.g. Waiting on API access from the client"
              className={cn("min-h-16", form.blockers && "border-danger/40 bg-danger-soft/30")}
            />
          </Question>

          <Question n={4} last icon={<CalendarOff className="text-warning" />} title="Time off or unavailable?" hint="Pick any dates: one day or a range. Everyone sees it under Who's away.">
            <TimeOff />
          </Question>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
                <CheckCircle2 className="size-4" /> Check-in saved
              </span>
            )}
            <HoldToConfirmButton
              size="lg"
              tone="primary"
              holdingLabel={existing ? "Updating…" : "Submitting…"}
              doneLabel="Check-in saved!"
              disabled={!form.doneToday.trim()}
              onConfirm={submit}
              title="Press and hold to submit your daily check-in"
            >
              <Send /> {existing ? "Hold to update check-in" : "Hold to submit check-in"}
            </HoldToConfirmButton>
          </div>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader title="Previous check-ins" icon={<History />} />
        <CardContent>
          {history.length ? (
            <ol className="space-y-4">
              {history.map((c) => (
                <li key={c.id} className="rounded-xl border p-3">
                  <CheckinSummary c={c} />
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon={<History />} title="No previous check-ins" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Working days (Mon–Fri) from `start` to `end`. */
function workdaysBetween(start: string, end: string) {
  const out: string[] = [];
  if (!start || !end || end < start) return out;
  for (let d = start; d <= end && out.length < 100; d = shiftISO(d, 1)) if (!isWeekend(d)) out.push(d);
  return out;
}

/** Time off over any dates: one day, or a range (weekends are skipped). */
function TimeOff() {
  const { state, me, today, weekStart, actions } = useStore();
  const first = isWeekend(today) ? nextWorkday(today) : today;
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(first);
  const [kind, setKind] = useState<"full" | "half" | "hours">("full");
  const [from, setFrom] = useState("14:00");
  const [to, setTo] = useState("16:00");
  const [reason, setReason] = useState("");
  const [removing, setRemoving] = useState<(typeof state.unavailability) | null>(null);
  const minDate = shiftISO(today, -31);
  const days = workdaysBetween(start, end);
  const taken = new Set(state.unavailability.filter((u) => u.userId === me.id).map((u) => u.date));
  const fresh = days.filter((d) => !taken.has(d));
  const problem = !start || !end
    ? "Pick the dates"
    : end < start
      ? "The end date is before the start date"
      : start < minDate
        ? "Pick a date from the last month onwards"
        : shiftISO(start, 92) < end
          ? "Add up to 3 months at a time"
          : !days.length
            ? "Those days are a weekend"
            : !fresh.length
              ? "Already marked"
              : kind === "hours" && from >= to
                ? "End time must be after start time"
                : "";

  // upcoming time off (and earlier this week), consecutive matching days shown as one range
  const mine = state.unavailability.filter((u) => u.userId === me.id && u.date >= weekStart).sort((a, b) => a.date.localeCompare(b.date));
  const groups: (typeof mine)[] = [];
  for (const u of mine) {
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    const same = prev && prev.kind === u.kind && prev.reason === u.reason && prev.from === u.from && prev.to === u.to && workdaysBetween(shiftISO(prev.date, 1), u.date).length === 1;
    if (same) g.push(u);
    else groups.push([u]);
  }

  const add = () => {
    if (problem) return;
    actions.addTimeOff({ start, end, kind, ...(kind === "hours" ? { from, to } : {}), reason: reason.trim() });
    setReason("");
  };

  return (
    <div className="rounded-xl border">
      <div className="space-y-3 p-3">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
          <label className="text-xs font-medium text-muted-foreground">
            From
            <Input
              type="date"
              value={start}
              min={minDate}
              onChange={(e) => {
                setStart(e.target.value);
                if (!end || end < e.target.value) setEnd(e.target.value);
              }}
              className="mt-1 font-normal"
              aria-label="Time off from"
            />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            To
            <Input
              type="date"
              value={end}
              min={start || minDate}
              onChange={(e) => setEnd(e.target.value)}
              className="mt-1 font-normal"
              aria-label="Time off to"
            />
          </label>
          <span className={cn("col-span-2 text-xs sm:pb-2.5", problem ? "text-danger" : "text-muted-foreground")}>
            {problem ||
              `${fresh.length} working day${fresh.length === 1 ? "" : "s"}${days.length > fresh.length ? ` (${days.length - fresh.length} already marked)` : ""} · weekends skipped`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-muted p-0.5">
            {(
              [
                ["full", "Full day"],
                ["half", "Half day"],
                ["hours", "Specific hours"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition", kind === k ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
          {kind === "hours" && (
            <span className="flex items-center gap-1 text-sm">
              <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-28 px-2" aria-label="From" />
              <span className="text-muted-foreground">–</span>
              <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-28 px-2" aria-label="To" />
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="Reason (optional) — e.g. sick leave, doctor, travel"
            className="min-w-0 flex-1"
          />
          <Button size="sm" className="h-9" onClick={add} disabled={!!problem}>
            <Plus /> Add
          </Button>
        </div>
      </div>
      {groups.length > 0 && (
        <ul className="divide-y border-t">
          {groups.map((g) => {
            const a = g[0];
            const b = g[g.length - 1];
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <CalendarOff className="size-4 shrink-0 text-warning" />
                <span className="shrink-0 font-medium">
                  {fmtDate(a.date, { weekday: "short", month: "short", day: "numeric" })}
                  {g.length > 1 && ` – ${fmtDate(b.date, { weekday: "short", month: "short", day: "numeric" })}`}
                </span>
                <Badge className="bg-warning-soft text-warning-soft-foreground">
                  {unavailabilityLabel(a)}
                  {g.length > 1 && ` · ${g.length} days`}
                </Badge>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{a.reason}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-danger"
                  onClick={() => (g.length === 1 ? actions.removeUnavailability(g[0].id) : setRemoving(g))}
                  aria-label="Delete"
                  title="Delete"
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing?.forEach((u) => actions.removeUnavailability(u.id))}
        variant="destructive"
        title="Remove time off?"
        description={removing ? `This removes all ${removing.length} days marked as unavailable.` : ""}
        confirmLabel="Remove days"
      />
    </div>
  );
}

/** "Unavailable this week" note for a member, shown on manager-facing check-in cards. */
function AwayThisWeek({ userId }: { userId: string }) {
  const { state, weekStart } = useStore();
  const items = state.unavailability
    .filter((u) => u.userId === userId && u.date >= weekStart && u.date <= shiftISO(weekStart, 13))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!items.length) return null;
  return (
    <div className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
      <p className="mb-1 flex items-center gap-1.5 font-semibold">
        <CalendarOff className="size-3.5" /> Unavailable
      </p>
      {items.map((u) => (
        <p key={u.id}>
          {fmtDate(u.date, { weekday: "short", month: "short", day: "numeric" })} · {unavailabilityLabel(u)}
          {u.reason && ` · ${u.reason}`}
        </p>
      ))}
    </div>
  );
}

function TeamCheckins() {
  const { state, me, today } = useStore();
  const [date, setDate] = useState(() => {
    let d = shiftISO(today, -1);
    while (isWeekend(d)) d = shiftISO(d, -1);
    return state.checkins.some((c) => c.date === today) ? today : d;
  });
  const members = teamMembers(state, me);
  const rows = members.map((m) => ({ m, c: state.checkins.find((c) => c.userId === m.id && c.date === date) }));
  const submitted = rows.filter((r) => r.c).length;
  const blockers = rows.filter((r) => r.c?.blockers).length;
  const step = (dir: number) => {
    let d = shiftISO(date, dir);
    while (isWeekend(d)) d = shiftISO(d, dir);
    if (d <= today) setDate(d);
  };

  return (
    <>
      <Card className="mb-6 flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => step(-1)} aria-label="Previous day">
            <ChevronLeft />
          </Button>
          <span className="w-44 text-center text-sm font-medium">{fmtDate(date, { weekday: "long", month: "short", day: "numeric" })}</span>
          <Button variant="outline" size="icon-sm" onClick={() => step(1)} disabled={date >= today} aria-label="Next day">
            <ChevronRight />
          </Button>
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-2 text-sm sm:justify-end">
          <span>
            <span className="tabular font-semibold">{submitted}</span>
            <span className="text-muted-foreground">/{members.length} submitted</span>
          </span>
          <span className={cn(blockers && "text-danger")}>
            <span className="tabular font-semibold">{blockers}</span> <span className={cn(!blockers && "text-muted-foreground")}>with blockers</span>
          </span>
          <Progress value={(submitted / Math.max(1, members.length)) * 100} className="w-32" tone="success" />
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {rows
          .sort((a, b) => Number(!!b.c?.blockers) - Number(!!a.c?.blockers) || Number(!!b.c) - Number(!!a.c))
          .map(({ m, c }) => (
            <Card key={m.id} className={cn("p-5", c?.blockers && "border-danger/40", !c && "border-dashed bg-transparent shadow-none")}>
              <div className="mb-4 flex items-center gap-3">
                <Avatar name={m.name} color={m.color} />
                <div className="min-w-0 flex-1">
                  <Link href={`/members/${m.id}`} className="text-sm font-semibold hover:underline">
                    {m.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">{m.title}</p>
                </div>
                {c ? <span className="text-xs text-muted-foreground">{fmtTime(c.submittedAt)}</span> : <Badge className="bg-muted text-muted-foreground">Not submitted</Badge>}
              </div>
              {c && <CheckinSummary c={c} showDate={false} />}
              <AwayThisWeek userId={m.id} />
            </Card>
          ))}
        {!members.length && <EmptyState icon={<MessageSquareText />} title="No team members" />}
      </div>
    </>
  );
}
