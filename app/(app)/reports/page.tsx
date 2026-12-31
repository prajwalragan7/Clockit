"use client";

import { BarChart3, Download, FileSpreadsheet, Mail, PieChart, Scale, Sparkles } from "lucide-react";
import { useState } from "react";
import { DailyHoursChart, DonutChart } from "@/components/charts";
import { ProjectTag } from "@/components/domain";
import { Avatar, Badge, Button, Card, CardContent, CardHeader, EmptyState, PageHeader, Select, Tabs } from "@/components/ui";
import { STATUS_META } from "@/lib/constants";
import { entriesFor, isOverdue, loggedByTask, projectById, sumMin, taskById, teamMembers, userById, weekCompletion } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { cn, downloadCSV, fmtDate, fmtDuration, isWeekend, pct, shiftISO, weekDates } from "@/lib/utils";

type Range = "this" | "last" | "4w";

export default function ReportsPage() {
  const { state, me, today, weekStart } = useStore();
  const [range, setRange] = useState<Range>("this");
  const [teamId, setTeamId] = useState("all");
  const [sortBy, setSortBy] = useState<"variance" | "logged">("variance");

  const allMembers = teamMembers(state, me);
  const members = allMembers.filter((m) => teamId === "all" || m.teamId === teamId);
  const ids = members.map((m) => m.id);
  const startWeek = range === "this" ? weekStart : range === "last" ? shiftISO(weekStart, -7) : shiftISO(weekStart, -21);
  const weeks = range === "4w" ? [0, 7, 14, 21].map((o) => shiftISO(startWeek, o)) : [startWeek];
  const days = weeks.flatMap(weekDates).filter((d) => d <= today);
  const entries = entriesFor(state, ids, days);
  const total = sumMin(entries);
  const workdays = days.filter((d) => !isWeekend(d)).length;
  const capacity = members.reduce((a, m) => a + (m.weeklyCapacity / 5) * workdays * 60, 0);
  const completion = weeks.reduce(
    (acc, w) => {
      const s = weekCompletion(state, ids, w);
      return { total: acc.total + s.total, done: acc.done + s.done };
    },
    { total: 0, done: 0 },
  );
  const tasks = state.tasks.filter((t) => ids.includes(t.assigneeId));
  const overdue = tasks.filter((t) => isOverdue(t, today));
  const logged = loggedByTask(state);

  const byProject = state.projects
    .map((p) => ({ name: p.name, value: +(sumMin(entries.filter((e) => e.projectId === p.id)) / 60).toFixed(1), color: p.color }))
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value);
  const byPerson = members.map((m) => {
    const es = entries.filter((e) => e.userId === m.id);
    return { day: m.name.split(" ")[0], hours: sumMin(es) / 60 };
  });
  const estRows = tasks
    .map((t) => {
      const min = logged.get(t.id) ?? 0;
      return { t, min, variance: min / 60 - t.estimateHours, ratio: t.estimateHours ? min / 60 / t.estimateHours : 0 };
    })
    .filter((r) => r.min > 0)
    .sort((a, b) => (sortBy === "variance" ? b.ratio - a.ratio : b.min - a.min));

  const rangeLabel =
    range === "4w"
      ? `${fmtDate(startWeek)} – ${fmtDate(days[days.length - 1] ?? today)}`
      : `Week of ${fmtDate(startWeek, { month: "long", day: "numeric" })}`;

  const exportEntries = () =>
    downloadCSV(`time_entries_${startWeek}.csv`, [
      ["Date", "Employee", "Team", "Project", "Client", "Task", "Start", "End", "Hours", "Source", "Note"],
      ...entries
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) => {
          const u = userById(state, e.userId);
          const p = projectById(state, e.projectId);
          return [e.date, u?.name ?? "", state.teams.find((t) => t.id === u?.teamId)?.name ?? "", p?.name ?? "", p?.client ?? "", taskById(state, e.taskId)?.title ?? "", e.start ?? "", e.end ?? "", (e.durationMin / 60).toFixed(2), e.source, e.note];
        }),
    ]);
  const exportTasks = () =>
    downloadCSV(`tasks_${today}.csv`, [
      ["Task", "Project", "Assignee", "Status", "Priority", "Due date", "Estimate (h)", "Logged (h)", "Variance (h)", "Overdue", "Completed at"],
      ...tasks.map((t) => [
        t.title,
        projectById(state, t.projectId)?.name ?? "",
        userById(state, t.assigneeId)?.name ?? "",
        STATUS_META[t.status].label,
        t.priority,
        t.dueDate,
        t.estimateHours,
        ((logged.get(t.id) ?? 0) / 60).toFixed(2),
        ((logged.get(t.id) ?? 0) / 60 - t.estimateHours).toFixed(2),
        isOverdue(t, today) ? "Yes" : "No",
        t.completedAt?.slice(0, 10) ?? "",
      ]),
    ]);
  const exportSummary = () =>
    downloadCSV(`summary_${startWeek}.csv`, [
      ["Employee", "Team", "Hours", "Capacity (h)", "Utilisation %", "Overdue tasks"],
      ...members.map((m) => {
        const es = entries.filter((e) => e.userId === m.id);
        const cap = (m.weeklyCapacity / 5) * workdays;
        return [
          m.name,
          state.teams.find((t) => t.id === m.teamId)?.name ?? "",
          (sumMin(es) / 60).toFixed(2),
          cap.toFixed(1),
          pct(sumMin(es) / 60, cap),
          tasks.filter((t) => t.assigneeId === m.id && isOverdue(t, today)).length,
        ];
      }),
    ]);

  // Auto-generated weekly summary
  const lowHours = members.filter((m) => sumMin(entries.filter((e) => e.userId === m.id)) < (m.weeklyCapacity / 5) * workdays * 60 * 0.75).map((m) => m.name.split(" ")[0]);
  const blockers = state.checkins.filter((c) => ids.includes(c.userId) && days.includes(c.date) && c.blockers);

  return (
    <>
      <PageHeader
        title="Reports"
        description="Hours, delivery and estimate accuracy. Export anything to CSV for Excel or payroll."
        actions={
          <>
            {me.role === "admin" && (
              <Select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-48">
                <option value="all">All teams</option>
                {state.teams
                  .filter((t) => allMembers.some((m) => m.teamId === t.id))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </Select>
            )}
            <Tabs
              value={range}
              onChange={setRange}
              items={[
                { value: "this", label: "This week" },
                { value: "last", label: "Last week" },
                { value: "4w", label: "4 weeks" },
              ]}
            />
          </>
        }
      />

      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-6 bg-gradient-to-br from-primary-soft/80 via-card to-card p-6 lg:flex-row">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <h3 className="text-sm font-semibold">Weekly summary</h3>
              <span className="text-xs text-muted-foreground">· {rangeLabel}</span>
            </div>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed">
              <li>
                The team logged <b>{fmtDuration(total)}</b>, {pct(total, capacity)}% of their capacity.
              </li>
              <li>
                {completion.done} of {completion.total} tasks due in this period are done.
              </li>
              <li>
                {overdue.length ? (
                  <>
                    <b className="text-danger">{overdue.length} tasks are overdue</b>: {overdue.slice(0, 3).map((t) => `"${t.title}"`).join(", ")}
                    {overdue.length > 3 && ` and ${overdue.length - 3} more`}.
                  </>
                ) : (
                  "No work is overdue."
                )}
              </li>
              {lowHours.length > 0 && <li>Logged under 75% of capacity (check for leave or missing entries): {lowHours.join(", ")}.</li>}
              {blockers.length > 0 && <li>{blockers.length} blocker(s) were raised in daily check-ins.</li>}
            </ul>
          </div>
          <div className="flex shrink-0 flex-col gap-2 lg:w-56">
            <p className="text-xs text-muted-foreground">
              Sent automatically every {state.settings.weeklySummaryDay} via
            </p>
            <div className="flex flex-wrap gap-1.5">
              {state.settings.channels.email && <Badge className="bg-card text-foreground ring-1 ring-border"><Mail className="size-3" /> Email</Badge>}
              {state.settings.channels.slack && <Badge className="bg-card text-foreground ring-1 ring-border">Slack</Badge>}
              {state.settings.channels.teams && <Badge className="bg-card text-foreground ring-1 ring-border">Teams</Badge>}
            </div>
            <div className="mt-auto grid gap-2 pt-3">
              <Button variant="outline" size="sm" onClick={exportSummary}>
                <FileSpreadsheet /> Summary CSV
              </Button>
              <Button variant="outline" size="sm" onClick={exportEntries}>
                <Download /> Time entries CSV
              </Button>
              <Button variant="outline" size="sm" onClick={exportTasks}>
                <Download /> Tasks CSV
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Hours by person" description="Total hours logged in this period" icon={<BarChart3 />} />
          <CardContent>
            <DailyHoursChart data={byPerson} height={280} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Hours by project" icon={<PieChart />} />
          <CardContent>
            <DonutChart data={byProject} centerValue={fmtDuration(total)} centerLabel="total" height={200} />
            {byProject.length > 0 && (
              <ul className="mt-4 space-y-2">
                {byProject.map((p) => (
                  <li key={p.name} className="flex items-center gap-2 text-sm">
                    <span className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
                    <span className="flex-1 truncate text-muted-foreground">{p.name}</span>
                    <span className="tabular font-medium">{fmtDuration(p.value * 60)}</span>
                    <span className="tabular w-10 text-right text-xs text-muted-foreground">{pct(p.value * 60, total)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6">
        <Card className="overflow-hidden">
          <CardHeader
            title="Estimated vs. logged time"
            description="Tasks taking much longer than planned float to the top"
            icon={<Scale />}
            action={
              <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="w-36">
                <option value="variance">By overrun</option>
                <option value="logged">By hours</option>
              </Select>
            }
          />
          <div className="max-h-[420px] overflow-auto border-t scrollbar-thin">
            {estRows.length ? (
              <table className="w-full min-w-[600px] text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2 font-medium">Task</th>
                    <th className="px-3 py-2 font-medium">Owner</th>
                    <th className="px-3 py-2 text-right font-medium">Est.</th>
                    <th className="px-3 py-2 text-right font-medium">Logged</th>
                    <th className="px-5 py-2 text-right font-medium">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {estRows.map(({ t, min, variance, ratio }) => {
                    const u = userById(state, t.assigneeId);
                    const over = ratio > state.settings.overrunThreshold;
                    return (
                      <tr key={t.id} className="hover:bg-muted/40">
                        <td className="max-w-[260px] px-5 py-2.5">
                          <p className="truncate font-medium">{t.title}</p>
                          <ProjectTag project={projectById(state, t.projectId)} />
                        </td>
                        <td className="px-3 py-2.5">
                          {u && (
                            <span className="flex items-center gap-2 whitespace-nowrap">
                              <Avatar name={u.name} color={u.color} size="xs" />
                              <span className="text-muted-foreground">{u.name.split(" ")[0]}</span>
                            </span>
                          )}
                        </td>
                        <td className="tabular px-3 py-2.5 text-right text-muted-foreground">{fmtDuration(t.estimateHours * 60)}</td>
                        <td className="tabular px-3 py-2.5 text-right">{fmtDuration(min)}</td>
                        <td className="px-5 py-2.5 text-right">
                          <span
                            className={cn(
                              "tabular inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold",
                              over ? "bg-danger-soft text-danger-soft-foreground" : variance > 0 ? "bg-warning-soft text-warning-soft-foreground" : "bg-success-soft text-success-soft-foreground",
                            )}
                          >
                            {variance > 0 ? "+" : ""}
                            {variance.toFixed(1)}h
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <EmptyState icon={<Scale />} title="No logged tasks yet" description="Once time is logged against estimated tasks, variance will appear here." />
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
