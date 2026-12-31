"use client";

import { AlertTriangle, ArrowRight, BarChart3, CalendarCheck2, CheckCircle2, Clock, Flame, ListChecks, MessageSquareText, Plus, Timer, UserCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StackedBarChart } from "@/components/charts";
import { ProjectTag, StatusSelect } from "@/components/domain";
import { AttendanceToday, MarkPresentButton, attendees } from "@/components/attendance";
import { MemberOverview } from "@/components/member-overview";
import { MembersDirectory } from "@/components/members-directory";
import { ImportPdfTasksButton } from "@/components/pdf-task-import";
import { ReadMore } from "@/components/read-more";
import { SuryaShaktiLog, SuryaShaktiTeam } from "@/components/surya-shakti";
import { TodayTasksReminder, TodayTasksUpdater } from "@/components/today-tasks-updater";
import { WhosAway } from "@/components/whos-away";
import { Avatar, Badge, Button, Card, CardContent, CardHeader, EmptyState, PageHeader, StatCard, Tabs } from "@/components/ui";
import { entriesFor, isOverdue, loggedByTask, projectById, sumMin, teamMembers, timesheetFor, userById } from "@/lib/selectors";
import { isMemberRole } from "@/lib/auth";
import { useStore } from "@/lib/store";
import { daysBetween, fmtDate, fmtDuration, fmtHours, isWeekend, pct, shiftISO, weekDates } from "@/lib/utils";

export default function DashboardPage() {
  const { me } = useStore();
  return isMemberRole(me.role) ? <MyDashboard /> : <OverviewDashboard />;
}

/** Hydration-safe greeting derived on the client so SSR and browser never mismatch. */
function useGreeting() {
  const [label, setLabel] = useState("Welcome back");
  useEffect(() => {
    const h = new Date().getHours();
    setLabel(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
  }, []);
  return label;
}

/* ------------------------------------------------------------------ */
/*  Member: only their own data                                       */
/* ------------------------------------------------------------------ */

function MyDashboard() {
  const { state, me, weekStart } = useStore();
  const greeting = useGreeting();
  const days = weekDates(weekStart);
  const sheet = timesheetFor(state, me.id, shiftISO(weekStart, -7));
  // most recent approval in the last 7 days, so members see their manager's decision
  const recentlyApproved = state.timesheets
    .filter((t) => t.userId === me.id && t.status === "approved" && t.reviewedAt && Date.now() - Date.parse(t.reviewedAt) < 7 * 86_400_000)
    .sort((a, b) => (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? ""))[0];

  return (
    <>
      <PageHeader
        title={`${greeting}, ${me.name.split(" ")[0]}`}
        description={`Your week · ${fmtDate(weekStart, { month: "long", day: "numeric" })} – ${fmtDate(days[6], { month: "long", day: "numeric" })}`}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <MarkPresentButton />
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Link href="/checkin" className="w-full sm:w-auto">
                <Button variant="outline" className="w-full sm:w-auto">
                  <MessageSquareText /> Check-in
                </Button>
              </Link>
              <Link href="/time" className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto">
                  <Timer /> Track time
                </Button>
              </Link>
            </div>
          </div>
        }
      />

      {recentlyApproved && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success-soft-foreground">
          <CheckCircle2 className="size-5 shrink-0" />
          <p>
            <span className="font-semibold">Timesheet approved.</span> Your week of {fmtDate(recentlyApproved.weekStart, { month: "long", day: "numeric" })} was approved by{" "}
            {userById(state, recentlyApproved.reviewedById)?.name ?? "your manager"}.
          </p>
        </div>
      )}
      {sheet?.status === "rejected" && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 sm:flex-row sm:items-center">
          <AlertTriangle className="size-5 shrink-0 text-danger-soft-foreground" />
          <p className="flex-1 text-sm text-danger-soft-foreground">
            <span className="font-semibold">Last week&apos;s timesheet needs changes:</span> {sheet.comment}
          </p>
          <Link href={`/timesheets?week=${shiftISO(weekStart, -7)}`}>
            <Button size="sm" variant="outline">
              Fix timesheet <ArrowRight />
            </Button>
          </Link>
        </div>
      )}

      <TodayTasksReminder />

      <MemberOverview user={me} />
      <TodayTasksUpdater className="mt-4 sm:mt-6" />
      <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-2">
        <SuryaShaktiLog />
        <WhosAway />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Admin (everyone) / Manager (their team)                           */
/* ------------------------------------------------------------------ */

type Range = "week" | "last" | "30d";
type GroupBy = "team" | "person" | "project";

const TEAM_COLORS = ["#4f6355", "#c9a26b", "#5f7f8f", "#b5634b", "#8a8fb0", "#7d9283", "#a8846a", "#9a7f9e"];

function rangeDays(range: Range, today: string, weekStart: string) {
  if (range === "week") return weekDates(weekStart).filter((d) => d <= today);
  if (range === "last") return weekDates(shiftISO(weekStart, -7));
  return Array.from({ length: 30 }, (_, i) => shiftISO(today, i - 29));
}

function OverviewDashboard() {
  const { state, me, today, weekStart, actions } = useStore();
  const greeting = useGreeting();
  const isAdmin = me.role === "admin";
  const [range, setRange] = useState<Range>("week");
  const [groupBy, setGroupBy] = useState<GroupBy>(isAdmin ? "team" : "person");

  const members = teamMembers(state, me);
  const ids = members.map((m) => m.id);
  const days = rangeDays(range, today, weekStart);
  const entries = entriesFor(state, ids, days);
  const workdays = days.filter((d) => !isWeekend(d)).length;
  const totalMin = sumMin(entries);
  const capacityMin = members.reduce((a, m) => a + (m.weeklyCapacity / 5) * workdays * 60, 0);
  const teamTasks = state.tasks.filter((t) => ids.includes(t.assigneeId));
  const overdue = teamTasks.filter((t) => isOverdue(t, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const logged = loggedByTask(state);
  const pending = members.flatMap((m) =>
    [weekStart, shiftISO(weekStart, -7), shiftISO(weekStart, -14)].map((w) => timesheetFor(state, m.id, w)).filter((s) => s?.status === "submitted"),
  );
  const checkins = members.map((m) => ({ m, c: state.checkins.find((c) => c.userId === m.id && c.date === today) }));
  const checkedInCount = checkins.filter((x) => x.c).length;
  const presentCount = attendees(state).filter((u) => state.attendance.some((a) => a.userId === u.id && a.date === today)).length;
  const scopeName = isAdmin ? "Company" : state.teams.find((t) => t.managerId === me.id)?.name ?? "Team";

  // ---- Overall graph series
  const teams = state.teams.filter((t) => members.some((m) => m.teamId === t.id));
  const series =
    groupBy === "team"
      ? teams.map((t, i) => ({ key: t.id, name: t.name, color: TEAM_COLORS[i % TEAM_COLORS.length] }))
      : groupBy === "person"
        ? members.map((m) => ({ key: m.id, name: m.name.split(" ")[0], color: m.color }))
        : state.projects.filter((p) => entries.some((e) => e.projectId === p.id)).map((p) => ({ key: p.id, name: p.name, color: p.color }));
  const keyOf = (e: (typeof entries)[number]) =>
    groupBy === "team" ? userById(state, e.userId)?.teamId ?? "" : groupBy === "person" ? e.userId : e.projectId;
  // "This week" still draws the whole Mon–Fri so the capacity line reads as a week, not one bar
  const graphDays = range === "week" ? weekDates(weekStart) : days;
  const graph = graphDays
    .filter((d) => !isWeekend(d) || entries.some((e) => e.date === d))
    .map((d) => {
      const row: Record<string, string | number> = {
        label: range === "30d" ? fmtDate(d) : fmtDate(d, { weekday: "short", day: "numeric" }),
        capacity: isWeekend(d) ? 0 : members.reduce((a, m) => a + m.weeklyCapacity / 5, 0),
      };
      for (const s of series) row[s.key] = 0;
      for (const e of entries.filter((x) => x.date === d)) {
        const k = keyOf(e);
        row[k] = (Number(row[k]) || 0) + e.durationMin / 60;
      }
      return row;
    });

  const todayTasks = teamTasks
    .filter((t) => t.plannedFor === today || t.dueDate === today)
    .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || (userById(state, a.assigneeId)?.name ?? "").localeCompare(userById(state, b.assigneeId)?.name ?? ""));

  const overdueCard = (
    <Card className="xl:col-span-2">
      <CardHeader
        title="Overdue work"
        description="Flagged automatically from status and due date"
        icon={<Flame />}
        action={
          <Link href="/tasks?filter=overdue">
            <Button size="sm" variant="ghost">
              All tasks <ArrowRight />
            </Button>
          </Link>
        }
      />
      {overdue.length ? (
        <div className="overflow-x-auto border-t">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2 font-medium">Task</th>
                <th className="px-3 py-2 font-medium">Assignee</th>
                <th className="px-3 py-2 font-medium">Deadline (set by)</th>
                <th className="px-3 py-2 font-medium">Late by</th>
                <th className="px-3 py-2 font-medium">Logged</th>
                <th className="px-5 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {overdue.map((t) => {
                const u = userById(state, t.assigneeId)!;
                return (
                  <tr key={t.id} className="hover:bg-muted/40">
                    <td className="max-w-[260px] px-5 py-2.5">
                      <p className="truncate font-medium">{t.title}</p>
                      <ProjectTag project={projectById(state, t.projectId)} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Link href={`/members/${u.id}`} className="flex items-center gap-2 whitespace-nowrap hover:underline">
                        <Avatar name={u.name} color={u.color} size="xs" />
                        {u.name.split(" ")[0]}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {fmtDate(t.dueDate, { weekday: "short", month: "short", day: "numeric" })}
                      <span className="block text-[11px] text-muted-foreground">
                        {t.createdById === t.assigneeId ? `${u.name.split(" ")[0]} (own plan)` : userById(state, t.createdById)?.name ?? "—"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge className="bg-danger-soft text-danger-soft-foreground">{daysBetween(t.dueDate, today)}d</Badge>
                    </td>
                    <td className="tabular px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      {fmtHours(logged.get(t.id) ?? 0)} / {t.estimateHours}h
                    </td>
                    <td className="px-5 py-2.5">
                      <StatusSelect value={t.status} onChange={(s) => actions.updateTask(t.id, { status: s })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={<CheckCircle2 />} title="No overdue work" description="Everything assigned is on schedule." />
      )}
    </Card>
  );

  const todayTasksCard = (
    <Card className="xl:col-span-2">
      <CardHeader
        title="Today's tasks"
        description={`${todayTasks.filter((t) => t.status === "done").length} of ${todayTasks.length} done · due or planned for today`}
        icon={<ListChecks />}
        action={
          <Link href="/tasks">
            <Button size="sm" variant="ghost">
              All tasks <ArrowRight />
            </Button>
          </Link>
        }
      />
      {todayTasks.length ? (
        <div className="max-h-[420px] overflow-auto border-t scrollbar-thin">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2 font-medium">Task</th>
                <th className="px-3 py-2 font-medium">Assignee</th>
                <th className="px-3 py-2 font-medium">Today</th>
                <th className="px-3 py-2 font-medium">Logged</th>
                <th className="px-5 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {todayTasks.map((t) => {
                const u = userById(state, t.assigneeId)!;
                return (
                  <tr key={t.id} className="hover:bg-muted/40">
                    <td className="max-w-[260px] px-5 py-2.5">
                      <p className="truncate font-medium">{t.title}</p>
                      <ProjectTag project={projectById(state, t.projectId)} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Link href={`/members/${u.id}`} className="flex items-center gap-2 whitespace-nowrap hover:underline">
                        <Avatar name={u.name} color={u.color} size="xs" />
                        {u.name.split(" ")[0]}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{t.dueDate === today ? "Due today" : "Planned"}</td>
                    <td className="tabular px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      {fmtHours(logged.get(t.id) ?? 0)} / {t.estimateHours}h
                    </td>
                    <td className="px-5 py-2.5">
                      <StatusSelect value={t.status} onChange={(s) => actions.updateTask(t.id, { status: s })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={<CheckCircle2 />} title="No tasks for today" description="Nothing is due or planned for today." />
      )}
    </Card>
  );

  const checkinsCard = (
    <Card>
      <CardHeader
        title="Today's check-ins"
        description={`${checkedInCount} of ${members.length} submitted`}
        icon={<MessageSquareText />}
        action={
          <Link href="/checkin?tab=team">
            <Button size="sm" variant="ghost">
              Open
            </Button>
          </Link>
        }
      />
      <ul className="max-h-[420px] divide-y overflow-y-auto border-t scrollbar-thin">
        {checkins
          .sort((a, b) => Number(!!b.c?.blockers) - Number(!!a.c?.blockers) || Number(!!a.c) - Number(!!b.c))
          .map(({ m, c }) => (
            <li key={m.id} className="flex items-start gap-3 px-5 py-3">
              <Avatar name={m.name} color={m.color} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{m.name}</span>
                  {!c && <Badge className="bg-muted text-muted-foreground">Missing</Badge>}
                </div>
                {c && <ReadMore text={c.doneToday} lines={2} className="mt-0.5 text-xs text-muted-foreground" />}
                {c?.blockers && (
                  <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-danger-soft px-2 py-1 text-xs text-danger-soft-foreground">
                    <AlertTriangle className="mt-px size-3.5 shrink-0" /> {c.blockers}
                  </p>
                )}
              </div>
            </li>
          ))}
      </ul>
    </Card>
  );

  const rangeLabel = range === "week" ? "This week" : range === "last" ? "Last week" : "Last 30 days";

  return (
    <>
      <PageHeader
        title={`${greeting}, ${me.name.split(" ")[0]}`}
        description={`${scopeName} overview · ${members.length} members${teams.length > 1 ? ` in ${teams.length} teams` : ""}`}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <MarkPresentButton />
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <ImportPdfTasksButton variant="outline" label="Import PDF" className="w-full sm:w-auto" />
              <Link href="/tasks?new=1" className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto">
                  <Plus /> Assign task
                </Button>
              </Link>
            </div>
          </div>
        }
      />

      {pending.length > 0 && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary-soft px-4 py-3 sm:flex-row sm:items-center">
          <CalendarCheck2 className="size-5 shrink-0 text-primary-soft-foreground" />
          <p className="flex-1 text-sm text-primary-soft-foreground">
            <span className="font-semibold">
              {pending.length} timesheet{pending.length > 1 ? "s" : ""} waiting for approval
            </span>{" "}
            from {[...new Set(pending.map((p) => userById(state, p!.userId)?.name.split(" ")[0]))].join(", ")}.
          </p>
          <Link href="/timesheets?tab=approvals">
            <Button size="sm">
              Review <ArrowRight />
            </Button>
          </Link>
        </div>
      )}

      {/* Range switch + KPI summary strip */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          Overview · {rangeLabel}
        </p>
        <Tabs
          value={range}
          onChange={setRange}
          items={[
            { value: "week", label: "This week" },
            { value: "last", label: "Last week" },
            { value: "30d", label: "30 days" },
          ]}
        />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:mb-6 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label={`Hours · ${rangeLabel.toLowerCase()}`}
          icon={<Clock />}
          value={fmtDuration(totalMin)}
          progress={pct(totalMin, capacityMin)}
          tone={pct(totalMin, capacityMin) < 75 ? "warning" : "primary"}
          sub={`${pct(totalMin, capacityMin)}% of ${fmtDuration(capacityMin)} capacity`}
        />
        {isAdmin ? (
          <StatCard
            label="Present today"
            icon={<UserCheck />}
            tone="success"
            value={`${presentCount}/${attendees(state).length}`}
            progress={pct(presentCount, attendees(state).length)}
            sub="Marked attendance today"
          />
        ) : (
          <StatCard
            label="Pending approvals"
            icon={<CalendarCheck2 />}
            tone={pending.length ? "warning" : "success"}
            value={pending.length}
            sub={pending.length ? "Timesheets ready for review" : "All caught up"}
          />
        )}
        <StatCard
          label="Check-ins today"
          icon={<MessageSquareText />}
          tone={checkedInCount === members.length && members.length > 0 ? "success" : "primary"}
          value={`${checkedInCount}/${members.length}`}
          progress={pct(checkedInCount, members.length)}
          sub={`${checkins.filter((x) => x.c?.blockers).length} with blockers`}
        />
        <StatCard
          label="Overdue tasks"
          icon={<Flame />}
          tone={overdue.length ? "danger" : "success"}
          value={overdue.length}
          sub={overdue.length ? `Oldest: ${overdue[0].title}` : "Everything on schedule"}
        />
      </div>

      {isAdmin ? (
        <>
          <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
            <AttendanceToday />
            <WhosAway todayOnly />
          </div>
          <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
            {todayTasksCard}
            {checkinsCard}
          </div>
          <SuryaShaktiTeam className="mb-6" />
        </>
      ) : (
        <>
          <TodayTasksReminder />
          <TodayTasksUpdater className="mb-6" />
          <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
            <SuryaShaktiLog />
            <SuryaShaktiTeam />
          </div>
        </>
      )}

      {/* Overall graph */}
      <Card>
        <CardHeader
          title={isAdmin ? "Hours across the company" : "Hours across your team"}
          icon={<BarChart3 />}
          action={
            <Tabs
              value={groupBy}
              onChange={setGroupBy}
              items={[
                ...(isAdmin ? [{ value: "team" as const, label: "Team" }] : []),
                { value: "person" as const, label: "Person" },
                { value: "project" as const, label: "Project" },
              ]}
            />
          }
        />
        <CardContent>
          <StackedBarChart data={graph} series={series} lineKey="capacity" height={320} />
        </CardContent>
      </Card>

      {/* Every member */}
      <div className="mt-6">
        <MembersDirectory
          members={members}
          days={days}
          title={isAdmin ? "All members" : "Team members"}
          description={`${rangeLabel} · click anyone to open their dashboard`}
        />
      </div>

      {!isAdmin && (
        <>
          <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
            {overdueCard}
            {checkinsCard}
          </div>
          <WhosAway className="mt-6" />
        </>
      )}
    </>
  );
}
