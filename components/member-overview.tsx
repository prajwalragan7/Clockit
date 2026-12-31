"use client";

import { ArrowRight, CalendarCheck2, CheckCircle2, Circle, Clock, Flame, ListChecks, Pause, Play, Target, Timer } from "lucide-react";
import Link from "next/link";
import { DailyHoursChart } from "@/components/charts";
import { DueLabel, PriorityLabel, ProjectTag, StatusSelect, useNow } from "@/components/domain";
import { Button, Card, CardContent, CardHeader, EmptyState, Progress, StatCard } from "@/components/ui";
import { canWorkOnTask, entriesFor, isOverdue, loggedByTask, overrunRatio, projectById, startableTasks, sumMin, taskById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { cn, fmtDate, fmtDuration, fmtHours, isWeekend, pct, weekDates } from "@/lib/utils";

/**
 * One person's week: hours, plan score, overdue work, open tasks and recent time.
 * Used for a member's own dashboard and for the admin/manager drill-down (`/members/[id]`).
 */
export function MemberOverview({ user }: { user: User }) {
  const { state, me, today, weekStart, actions } = useStore();
  const self = user.id === me.id;
  const now = useNow(30_000);
  const timer = state.timers[user.id];
  const liveMin = timer ? (now - Date.parse(timer.startedAt)) / 60_000 : 0;
  const days = weekDates(weekStart);
  const mine = entriesFor(state, [user.id], days);
  const todayMin = sumMin(mine.filter((e) => e.date === today)) + liveMin;
  const weekMin = sumMin(mine) + liveMin;
  const dayTarget = state.settings.workdayHours * 60;
  const planRecord = state.plans.find((p) => p.userId === user.id && p.weekStart === weekStart);
  const tasks = state.tasks.filter((t) => t.assigneeId === user.id);
  const overdue = tasks.filter((t) => isOverdue(t, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const open = tasks.filter((t) => t.status !== "done").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const logged = loggedByTask(state);
  const chart = days
    .filter((d) => !isWeekend(d) || mine.some((e) => e.date === d))
    .map((d) => {
      const es = mine.filter((e) => e.date === d);
      return {
        day: fmtDate(d, { weekday: "short" }) + (d === today ? " ·" : ""),
        hours: sumMin(es) / 60,
      };
    });
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard label="Logged today" icon={<Clock />} value={fmtDuration(todayMin)} progress={pct(todayMin, dayTarget)} sub={timer ? "Timer running now" : `Target ${state.settings.workdayHours}h per day`} />
        <StatCard
          label="This week"
          icon={<CalendarCheck2 />}
          tone="success"
          value={fmtDuration(weekMin)}
          progress={pct(weekMin, user.weeklyCapacity * 60)}
          sub={`of ${user.weeklyCapacity}h capacity`}
        />
        <div className="col-span-2 sm:col-span-1">
          <StatCard
            label="Overdue tasks"
            icon={<Flame />}
            tone={overdue.length ? "danger" : "success"}
            value={overdue.length}
            sub={overdue.length ? `Oldest: ${overdue[0].title}` : "All caught up"}
          />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Hours this week" icon={<Clock />} />
          <CardContent>
            <DailyHoursChart data={chart} target={state.settings.workdayHours} />
          </CardContent>
        </Card>

        {self ? (
          <QuickStart />
        ) : (
        <Card>
          <CardHeader
            title="This week's plan"
            description="Tasks they planned for this week"
            icon={<Target />}
            action={
              self && (
                <Link href="/checkin#plan">
                  <Button size="sm" variant="ghost">
                    Edit
                  </Button>
                </Link>
              )
            }
          />
          <CardContent>
            {planRecord?.taskIds.length ? (
              <ul className="space-y-1">
                {planRecord.taskIds.map((id) => {
                  const t = taskById(state, id);
                  if (!t) return null;
                  const done = t.status === "done";
                  return (
                    <li key={id} className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/60">
                      {done ? <CheckCircle2 className="mt-0.5 size-[18px] shrink-0 text-success" /> : <Circle className="mt-0.5 size-[18px] shrink-0 text-muted-foreground/50" />}
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate text-sm", done && "text-muted-foreground line-through")}>{t.title}</p>
                        <div className="mt-0.5 flex items-center gap-3">
                          <ProjectTag project={projectById(state, t.projectId)} />
                          <DueLabel task={t} today={today} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={<Target />} title="No plan for this week" description="Planning helps managers see progress at a glance." />
            )}
          </CardContent>
        </Card>
        )}
      </div>

      <div className="mt-4 sm:mt-6">
        <Card>
          <CardHeader
            title={self ? "My open tasks" : "Open tasks"}
            description={`${open.length} open · sorted by due date`}
            icon={<ListChecks />}
            action={
              self && (
                <Link href="/tasks">
                  <Button size="sm" variant="ghost">
                    View all <ArrowRight />
                  </Button>
                </Link>
              )
            }
          />
          <div className="divide-y border-t">
            {open.slice(0, 6).map((t) => {
              const loggedMin = logged.get(t.id) ?? 0;
              const ratio = overrunRatio(t, loggedMin);
              return (
                <div key={t.id} className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <ProjectTag project={projectById(state, t.projectId)} />
                      <PriorityLabel priority={t.priority} />
                      <DueLabel task={t} today={today} />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:w-auto">
                    <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                      <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                        <span className="tabular">
                          {fmtHours(loggedMin)} / {t.estimateHours}h
                        </span>
                        <span className={cn("tabular", ratio > state.settings.overrunThreshold && "font-semibold text-danger")}>{Math.round(ratio * 100)}%</span>
                      </div>
                      <Progress value={ratio * 100} tone={ratio > state.settings.overrunThreshold ? "danger" : ratio > 0.9 ? "warning" : "primary"} className="h-1.5" />
                    </div>
                    <StatusSelect value={t.status} onChange={(s) => actions.updateTask(t.id, { status: s })} disabled={!canWorkOnTask(state, me, t)} />
                  </div>
                </div>
              );
            })}
            {!open.length && <EmptyState icon={<CheckCircle2 />} title="Nothing open" description="No tasks assigned right now." />}
          </div>
        </Card>

      </div>
    </>
  );
}

/** One-click start for the member's open tasks (or the running timer). */
function QuickStart() {
  const { state, me, today, actions } = useStore();
  const running = state.timers[me.id];
  const paused = new Set((state.paused[me.id] ?? []).map((p) => p.taskId));
  const list = startableTasks(state, me.id, today);
  return (
    <Card>
      <CardHeader title="Start working" description="Tasks from your check-in first, then assigned work" icon={<Play />} />
      <ul className="divide-y border-t">
        {list.slice(0, 7).map(({ task: t, label }) => {
          const isRunning = running?.taskId === t.id;
          return (
            <li key={t.id} className="flex items-center gap-3 px-5 py-2.5">
              <span className="size-2 shrink-0 rounded-full" style={{ background: projectById(state, t.projectId)?.color }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{t.title}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {label && !isRunning && <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-px text-[10px] font-medium whitespace-nowrap text-primary-soft-foreground">{label === "Planned for today" ? "Today" : label}</span>}
                  <span className="truncate">{isRunning ? "Running now" : paused.has(t.id) ? "Paused" : projectById(state, t.projectId)?.name}</span>
                </p>
              </div>
              {isRunning ? (
                <Button size="sm" variant="warning" onClick={actions.pauseTimer}>
                  <Pause className="fill-current" /> Pause
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-success"
                  onClick={() => actions.startTimer(t.id, "", projectById(state, t.projectId)?.billable ?? true)}
                >
                  <Play className="fill-current" /> {paused.has(t.id) ? "Continue" : "Start"}
                </Button>
              )}
            </li>
          );
        })}
        {!list.length && <EmptyState icon={<CheckCircle2 />} title="No open tasks" description="Add tomorrow's tasks in your daily check-in." />}
      </ul>
    </Card>
  );
}
