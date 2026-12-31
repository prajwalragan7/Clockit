"use client";

import { Clock, Lock, Pause, Play, Plus, Square, X } from "lucide-react";
import { useState } from "react";
import { TaskOptions, useNow } from "@/components/domain";
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Switch } from "@/components/ui";
import { entriesFor, isDateLocked, projectById, startableTasks, sumMin, taskById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { TimeEntry } from "@/lib/types";
import { cn, fmtClock, fmtDate, fmtDuration, fmtTime, shiftISO, weekDates } from "@/lib/utils";

export default function TimePage() {
  const { me } = useStore();
  const [manualOpen, setManualOpen] = useState(false);
  return (
    <>
      <PageHeader
        title="Time tracker"
        description={me.role === "manager" ? "Your team's hours are on Home and in Reports." : undefined}
        actions={
          <Button variant="outline" onClick={() => setManualOpen(true)}>
            <Plus /> Add time manually
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <TimerCard />
        <PausedList />
      </div>
      <EntryList />
      {manualOpen && <ManualDialog onClose={() => setManualOpen(false)} />}
    </>
  );
}

/** Minutes the user already logged today on a task (so a continued timer keeps counting up). */
function useLoggedToday(taskId?: string) {
  const { state, me, today } = useStore();
  if (!taskId) return 0;
  return sumMin(state.entries.filter((e) => e.userId === me.id && e.taskId === taskId && e.date === today));
}

/* ------------------------------------------------------------------ */
/*  Timer                                                              */
/* ------------------------------------------------------------------ */

function TimerCard() {
  const { state, me, today, actions } = useStore();
  const now = useNow();
  const timer = state.timers[me.id];
  const list = startableTasks(state, me.id, today);
  const pausedIds = new Set((state.paused[me.id] ?? []).map((p) => p.taskId));
  const [note, setNote] = useState("");
  const before = useLoggedToday(timer?.taskId);

  if (timer) {
    const task = taskById(state, timer.taskId);
    const project = projectById(state, task?.projectId);
    const sessionMs = now - Date.parse(timer.startedAt);
    return (
      <Card className="relative overflow-hidden border-primary/30 p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-primary uppercase">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          Running since {fmtTime(timer.startedAt)}
        </div>
        <p className="mt-3 text-xl font-semibold">{task?.title}</p>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
          <span className="size-2 rounded-full" style={{ background: project?.color }} />
          {project?.name}
        </p>

        <div className="mt-6 text-center">
          <p className="tabular font-mono text-6xl font-semibold tracking-tight">{fmtClock(before * 60_000 + sessionMs)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Total today on this task · this session <b className="text-foreground">{fmtDuration(sessionMs / 60_000)}</b>
          </p>
        </div>

        <Input
          className="mt-6"
          value={timer.note}
          onChange={(e) => actions.updateTimer({ note: e.target.value })}
          placeholder="What are you doing? (optional)"
        />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button size="lg" variant="warning" onClick={actions.pauseTimer}>
            <Pause className="fill-current" /> Pause
          </Button>
          <Button size="lg" variant="outline" onClick={actions.stopTimer}>
            <Square className="fill-current text-danger" /> Finish
          </Button>
        </div>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Pause keeps the task below to continue later · Finish saves it and clears it ·{" "}
          <button onClick={actions.discardTimer} className="underline hover:text-danger">
            discard this session
          </button>
        </p>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col">
      <div className="border-b px-5 py-4">
        <p className="text-sm font-semibold">Start a timer</p>
        <p className="text-xs text-muted-foreground">Press ▶ on the task you&apos;re about to work on</p>
        <Input className="mt-3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What are you doing? (optional note)" />
      </div>
      {list.length ? (
        <ul className="max-h-[420px] divide-y overflow-y-auto scrollbar-thin">
          {list.map(({ task: t, label }) => {
            const p = projectById(state, t.projectId);
            const isPaused = pausedIds.has(t.id);
            return (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40">
                <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: p?.color }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.title}</p>
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    {label && <Badge className="bg-primary-soft text-primary-soft-foreground">{label}</Badge>}
                    {isPaused && <Badge className="bg-warning-soft text-warning-soft-foreground">Paused</Badge>}
                    <span className="truncate">{p?.name}</span>
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="success"
                  onClick={() => {
                    actions.startTimer(t.id, note, p?.billable ?? true);
                    setNote("");
                  }}
                >
                  <Play className="fill-current" /> {isPaused ? "Continue" : "Start"}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Play />} title="No open tasks" description="Add tomorrow's tasks in your daily check-in, or ask your manager to assign work." />
      )}
    </Card>
  );
}

function PausedList() {
  const { state, me, today, actions } = useStore();
  const paused = state.paused[me.id] ?? [];
  const running = state.timers[me.id];

  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between border-b px-5 py-4">
        <div>
          <p className="text-sm font-semibold">Paused</p>
          <p className="text-xs text-muted-foreground">Continue any of these with one click</p>
        </div>
        {paused.length > 0 && <Badge className="bg-warning-soft text-warning-soft-foreground">{paused.length}</Badge>}
      </div>
      {paused.length ? (
        <ul className="divide-y">
          {paused.map((p) => {
            const task = taskById(state, p.taskId);
            const project = projectById(state, task?.projectId);
            const todayMin = sumMin(state.entries.filter((e) => e.userId === me.id && e.taskId === p.taskId && e.date === today));
            return (
              <li key={p.taskId} className="flex items-center gap-3 px-5 py-3">
                <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: project?.color }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{task?.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {fmtDuration(todayMin)} today · paused {p.pausedAt.slice(0, 10) === today ? `at ${fmtTime(p.pausedAt)}` : fmtDate(p.pausedAt.slice(0, 10))}
                    {p.note && ` · ${p.note}`}
                  </p>
                </div>
                <Button size="sm" variant="success" onClick={() => actions.startTimer(p.taskId, p.note, p.billable)} title={running ? "Pauses the running task and continues this one" : undefined}>
                  <Play className="fill-current" /> Continue
                </Button>
                <Button size="icon-sm" variant="ghost" className="text-muted-foreground" onClick={() => actions.dismissPaused(p.taskId)} aria-label="Remove from paused">
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Pause />} title="Nothing paused" description="When you pause a timer — or start another task while one is running — it waits here." />
      )}
    </Card>
  );
}

const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + Math.floor(d.getMinutes() / 15) * 15;
};
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/* ------------------------------------------------------------------ */
/*  Manual entry                                                       */
/* ------------------------------------------------------------------ */

function ManualDialog({ onClose }: { onClose: () => void }) {
  const { state, me, today, actions } = useStore();
  const tasks = state.tasks.filter((t) => t.assigneeId === me.id && (t.status !== "done" || (t.completedAt ?? "") >= shiftISO(today, -14)));
  const [date, setDate] = useState(today);
  const [taskId, setTaskId] = useState((tasks.find((t) => t.status !== "done") ?? tasks[0])?.id ?? "");
  // default to the hour that just ended, so the default is never in the future
  const [start, setStart] = useState(() => hhmm(Math.max(0, nowMinutes() - 60)));
  const [end, setEnd] = useState(() => hhmm(Math.max(60, nowMinutes())));
  const [note, setNote] = useState("");
  const project = projectById(state, taskById(state, taskId)?.projectId);
  // still stored per entry (from the project), just not shown or edited any more
  const billable = project?.billable ?? true;

  // time inputs give "HH:MM", or "HH:MM:SS" on some browsers; keep hours and minutes
  const from = start.slice(0, 5);
  const to = end.slice(0, 5);
  const timesOk = /^\d\d:\d\d$/.test(from) && /^\d\d:\d\d$/.test(to);
  const [sh, sm] = from.split(":").map(Number);
  const [eh, em] = to.split(":").map(Number);
  const minutes = eh * 60 + em - (sh * 60 + sm);
  const endsInFuture = new Date(`${date}T${to}:00`).getTime() > Date.now();
  const error = !tasks.length
    ? "You have no tasks to log time on yet"
    : !taskId
    ? "Pick a task"
    : !date || !timesOk
      ? "Enter the date and both times"
    : isDateLocked(state, me.id, date)
      ? "That week's timesheet is already submitted"
      : minutes <= 0
        ? "End time must be after start time"
        : endsInFuture
          ? "You can't log time that hasn't happened yet"
          : "";

  const save = () => {
    if (error) return;
    actions.addEntry({
      taskId,
      projectId: project?.id ?? "",
      date,
      start: new Date(`${date}T${from}:00`).toISOString(),
      end: new Date(`${date}T${to}:00`).toISOString(),
      durationMin: minutes,
      note,
      billable,
      source: "manual",
    });
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add time manually"
      description="Forgot to start the timer? Enter when you worked."
      footer={
        <>
          {!error && <span className="mr-auto self-center text-sm text-muted-foreground">Adds {fmtDuration(minutes)}</span>}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!!error}>
            Save time
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Task" className="col-span-2">
          <Select
            value={taskId}
            onChange={(e) => {
              setTaskId(e.target.value);
            }}
          >
            {!taskId && <option value="">Choose a task</option>}
            <TaskOptions state={state} tasks={tasks} />
          </Select>
        </Field>
        <Field label="Date" className="col-span-2">
          <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="From">
          <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="To">
          <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="Note (optional)" className="col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you work on?" />
        </Field>
        {error && <p className="col-span-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">{error}</p>}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*  Logged time, grouped by day                                        */
/* ------------------------------------------------------------------ */

function EntryList() {
  const { state, me, today, weekStart } = useStore();
  const [showLastWeek, setShowLastWeek] = useState(false);
  const days = [...weekDates(weekStart), ...(showLastWeek ? weekDates(shiftISO(weekStart, -7)) : [])].filter((d) => d <= today).sort().reverse();
  const entries = entriesFor(state, [me.id], days);
  const weekTotal = sumMin(entriesFor(state, [me.id], weekDates(weekStart)));

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-end justify-between">
        <div>
          <h2 className="text-lg font-semibold">Logged time</h2>
          <p className="text-sm text-muted-foreground">Everything you tracked, newest first</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">This week</p>
          <p className="tabular text-xl font-semibold">{fmtDuration(weekTotal)}</p>
        </div>
      </div>
      <div className="space-y-4">
        {days.map((d) => {
          const dayEntries = entries.filter((e) => e.date === d).sort((a, b) => (b.start ?? "").localeCompare(a.start ?? ""));
          if (!dayEntries.length) return null;
          const locked = isDateLocked(state, me.id, d);
          return (
            <Card key={d} className="overflow-hidden">
              <div className="flex items-center justify-between border-b bg-muted/50 px-5 py-2.5">
                <p className="text-sm font-semibold">
                  {d === today ? "Today" : d === shiftISO(today, -1) ? "Yesterday" : fmtDate(d, { weekday: "long" })}
                  <span className="ml-2 font-normal text-muted-foreground">{fmtDate(d, { month: "short", day: "numeric" })}</span>
                  {locked && (
                    <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                      <Lock className="size-3" /> submitted
                    </span>
                  )}
                </p>
                <p className="tabular text-sm font-semibold">{fmtDuration(sumMin(dayEntries))}</p>
              </div>
              <ul className="divide-y">
                {dayEntries.map((e) => (
                  <EntryRow key={e.id} entry={e} />
                ))}
              </ul>
            </Card>
          );
        })}
        {!entries.length && (
          <Card>
            <EmptyState icon={<Clock />} title="No time logged yet this week" description="Start the timer above or add time manually." />
          </Card>
        )}
      </div>
      {!showLastWeek && (
        <div className="mt-4 text-center">
          <Button variant="ghost" onClick={() => setShowLastWeek(true)}>
            Show last week too
          </Button>
        </div>
      )}
    </section>
  );
}

function EntryRow({ entry: e }: { entry: TimeEntry }) {
  const { state, me, actions } = useStore();
  const task = taskById(state, e.taskId);
  const project = projectById(state, e.projectId);
  const running = state.timers[me.id]?.taskId === e.taskId;

  return (
    <li className="group flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 sm:flex-nowrap sm:gap-x-4">
      <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: project?.color }} />
      <div className="min-w-0 flex-1 basis-[calc(100%-2rem)] sm:basis-auto">
        <p className="truncate text-sm font-medium">{task?.title ?? "Deleted task"}</p>
        <p className="truncate text-xs text-muted-foreground">
          {project?.name}
          {e.note && ` · ${e.note}`}
        </p>
      </div>
      <div className="ml-4 flex flex-1 items-center justify-end gap-3 sm:ml-0 sm:flex-none sm:gap-4">
        <span className="text-xs text-muted-foreground sm:w-40 sm:text-right">{e.start && e.end ? `${fmtTime(e.start)} – ${fmtTime(e.end)}` : "Added manually"}</span>
        <span className="tabular text-right text-sm font-semibold sm:w-20">{fmtDuration(e.durationMin)}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-success"
          disabled={running}
          title={running ? "Already running" : "Continue this task"}
          aria-label="Continue this task"
          onClick={() => actions.startTimer(e.taskId, e.note, e.billable)}
        >
          <Play className="fill-current" />
        </Button>
      </div>
    </li>
  );
}
