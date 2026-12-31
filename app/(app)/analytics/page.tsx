"use client";

import { CalendarRange, CheckCircle2, Clock, Download, Gauge, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { StackedBarChart } from "@/components/charts";
import { Avatar, Badge, Button, Card, CardContent, CardHeader, EmptyState, Input, PageHeader, Select, StatCard, Tabs } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/constants";
import { sumMin, teamMembers } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { cn, downloadCSV, fmtDate, fmtDuration, isWeekend, parseISODate, pct, shiftISO, toISODate, weekStartOf } from "@/lib/utils";

type Preset = "month" | "lastMonth" | "3m" | "6m" | "year" | "12m";

const PRESETS: { value: Preset; label: string }[] = [
  { value: "month", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "3m", label: "3 months" },
  { value: "6m", label: "6 months" },
  { value: "year", label: "This year" },
  { value: "12m", label: "12 months" },
];

function presetRange(p: Preset, today: string): [string, string] {
  const t = parseISODate(today);
  const y = t.getFullYear();
  const m = t.getMonth();
  switch (p) {
    case "month":
      return [toISODate(new Date(y, m, 1)), today];
    case "lastMonth":
      return [toISODate(new Date(y, m - 1, 1)), toISODate(new Date(y, m, 0))];
    case "3m":
      return [toISODate(new Date(y, m - 2, 1)), today];
    case "6m":
      return [toISODate(new Date(y, m - 5, 1)), today];
    case "year":
      return [toISODate(new Date(y, 0, 1)), today];
    case "12m":
      return [shiftISO(today, -364), today];
  }
}

function daysBetweenInclusive(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = shiftISO(d, 1)) out.push(d);
  return out;
}

/** Admin-only: hours and delivery for members and managers over any date range. */
export default function AnalyticsPage() {
  const { state, me, today } = useStore();
  const [from, setFrom] = useState(() => presetRange("12m", today)[0]);
  const [to, setTo] = useState(today);
  const [preset, setPreset] = useState<Preset | null>("12m");
  const [who, setWho] = useState<"all" | "employee" | "manager">("all");
  const [person, setPerson] = useState("all");

  const valid = from <= to;
  const everyone = teamMembers(state, me); // admin: all non-admin people (members + managers)
  const people = everyone.filter((u) => (who === "all" || u.role === who || (who === "employee" && u.role === "intern")) && (person === "all" || u.id === person));
  const ids = new Set(people.map((u) => u.id));
  const days = valid ? daysBetweenInclusive(from, to) : [];
  const workdays = days.filter((d) => !isWeekend(d) && d <= today);
  const entries = valid ? state.entries.filter((e) => ids.has(e.userId) && e.date >= from && e.date <= to) : [];
  const total = sumMin(entries);
  const capacity = people.reduce((a, u) => a + (u.weeklyCapacity / 5) * workdays.length * 60, 0);
  const tasksInRange = state.tasks.filter((t) => ids.has(t.assigneeId) && t.dueDate >= from && t.dueDate <= to && t.dueDate <= today);
  const doneOnTime = tasksInRange.filter((t) => t.status === "done" && (t.completedAt ?? "").slice(0, 10) <= t.dueDate).length;
  const completed = state.tasks.filter((t) => ids.has(t.assigneeId) && t.completedAt && t.completedAt.slice(0, 10) >= from && t.completedAt.slice(0, 10) <= to).length;

  // ---- chart buckets: by day (≤ 31 days), week (≤ 120 days) or month
  const span = days.length;
  const bucket = span <= 31 ? "day" : span <= 120 ? "week" : "month";
  const bucketKey = (d: string) => (bucket === "day" ? d : bucket === "week" ? weekStartOf(d) : d.slice(0, 7));
  const bucketLabel = (k: string) =>
    bucket === "day" ? fmtDate(k, { month: "short", day: "numeric" }) : bucket === "week" ? `Wk ${fmtDate(k)}` : parseISODate(`${k}-01`).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  const keys = [...new Set(days.filter((d) => !isWeekend(d)).map(bucketKey))];
  const graph = keys.map((k) => {
    const row: Record<string, string | number> = { label: bucketLabel(k) };
    const bucketDays = workdays.filter((d) => bucketKey(d) === k).length;
    row.capacity = people.reduce((a, u) => a + (u.weeklyCapacity / 5) * bucketDays, 0);
    for (const u of people) row[u.id] = sumMin(entries.filter((e) => e.userId === u.id && bucketKey(e.date) === k)) / 60;
    return row;
  });
  const series = people.map((u) => ({ key: u.id, name: u.name.split(" ")[0], color: u.color }));

  // ---- per-person rows
  const rows = people
    .map((u) => {
      const es = entries.filter((e) => e.userId === u.id);
      const min = sumMin(es);
      const cap = (u.weeklyCapacity / 5) * workdays.length * 60;
      const daysWorked = new Set(es.map((e) => e.date)).size;
      const due = tasksInRange.filter((t) => t.assigneeId === u.id);
      const onTime = due.filter((t) => t.status === "done" && (t.completedAt ?? "").slice(0, 10) <= t.dueDate).length;
      const away = state.unavailability.filter((x) => x.userId === u.id && x.date >= from && x.date <= to).length;
      const checkins = state.checkins.filter((c) => c.userId === u.id && c.date >= from && c.date <= to).length;
      return {
        u,
        min,
        cap,
        util: pct(min, cap),
        daysWorked,
        avg: daysWorked ? min / daysWorked : 0,
        done: state.tasks.filter((t) => t.assigneeId === u.id && t.completedAt && t.completedAt.slice(0, 10) >= from && t.completedAt.slice(0, 10) <= to).length,
        onTimePct: due.length ? pct(onTime, due.length) : null,
        missing: Math.max(0, workdays.length - daysWorked - away),
        checkins,
      };
    })
    .sort((a, b) => b.min - a.min);

  const pick = (p: Preset) => {
    const [f, t] = presetRange(p, today);
    setFrom(f);
    setTo(t);
    setPreset(p);
  };

  const exportCsv = () =>
    downloadCSV(`analytics_${from}_to_${to}.csv`, [
      ["Name", "Role", "Hours", "Capacity (h)", "Utilisation %", "Days worked", "Avg hours/day", "Tasks completed", "On-time %", "Workdays without time"],
      ...rows.map((r) => [
        r.u.name,
        ROLE_LABEL[r.u.role],
        (r.min / 60).toFixed(2),
        (r.cap / 60).toFixed(0),
        r.util,
        r.daysWorked,
        (r.avg / 60).toFixed(2),
        r.done,
        r.onTimePct ?? "",
        r.missing,
      ]),
    ]);

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Track members and managers over any period — pick a from and to date, or a quick range."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={!valid || !rows.length}>
            <Download /> Export CSV
          </Button>
        }
      />

      {/* Range picker */}
      <Card className="mb-6 p-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-muted-foreground">
              From
              <Input
                type="date"
                value={from}
                max={to}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPreset(null);
                }}
                className="mt-1 w-40 px-2.5"
              />
            </label>
            <span className="pb-2 text-muted-foreground">→</span>
            <label className="text-xs font-medium text-muted-foreground">
              To
              <Input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPreset(null);
                }}
                className="mt-1 w-40 px-2.5"
              />
            </label>
            <div className="flex flex-wrap gap-1.5 pb-0.5">
              {PRESETS.map((p) => (
                <button
                  key={p.value}
                  onClick={() => pick(p.value)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-medium transition",
                    preset === p.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2 xl:ml-auto">
            <Tabs
              value={who}
              onChange={(v) => {
                setWho(v);
                setPerson("all");
              }}
              items={[
                { value: "all", label: "Everyone" },
                { value: "employee", label: "Members" },
                { value: "manager", label: "Managers" },
              ]}
            />
            <Select value={person} onChange={(e) => setPerson(e.target.value)} className="w-44">
              <option value="all">All people</option>
              {everyone
                .filter((u) => who === "all" || u.role === who || (who === "employee" && u.role === "intern"))
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </Select>
          </div>
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarRange className="size-3.5" />
          {valid ? (
            <>
              {fmtDate(from, { month: "short", day: "numeric", year: "numeric" })} – {fmtDate(to, { month: "short", day: "numeric", year: "numeric" })} · {workdays.length} working days ·{" "}
              {people.length} {people.length === 1 ? "person" : "people"}
            </>
          ) : (
            <span className="text-danger">The From date must be before the To date.</span>
          )}
        </p>
      </Card>

      {valid && people.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total hours" icon={<Clock />} value={fmtDuration(total)} sub={`${people.length} people · ${workdays.length} working days`} />
            <StatCard label="Utilisation" icon={<Gauge />} tone={pct(total, capacity) < 75 ? "warning" : "success"} value={`${pct(total, capacity)}%`} progress={pct(total, capacity)} sub={`of ${fmtDuration(capacity)} capacity`} />
            <StatCard label="Tasks completed" icon={<CheckCircle2 />} tone="success" value={completed} sub={tasksInRange.length ? `${pct(doneOnTime, tasksInRange.length)}% of due tasks finished on time` : "No deadlines in this range"} />
            <StatCard
              label="Avg per person per day"
              icon={<Users />}
              value={fmtDuration(people.length && workdays.length ? total / people.length / workdays.length : 0)}
              sub={`Target ${state.settings.workdayHours}h`}
            />
          </div>

          <Card className="mt-6">
            <CardHeader
              title="Hours over time"
              description={`Per ${bucket}, stacked by person — the dashed line is capacity`}
              icon={<CalendarRange />}
            />
            <CardContent>
              <StackedBarChart data={graph} series={series} lineKey="capacity" height={320} />
            </CardContent>
          </Card>

          <Card className="mt-6 overflow-hidden">
            <CardHeader title="By person" description="Click a name to open their dashboard" icon={<Users />} />
            <div className="overflow-x-auto border-t">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Person</th>
                    <th className="px-3 py-2.5 text-right font-medium">Hours</th>
                    <th className="w-[22%] px-3 py-2.5 font-medium">Utilisation</th>
                    <th className="px-3 py-2.5 text-right font-medium">Days worked</th>
                    <th className="px-3 py-2.5 text-right font-medium">Avg / day</th>
                    <th className="px-3 py-2.5 text-right font-medium">Tasks done</th>
                    <th className="px-3 py-2.5 text-right font-medium">On time</th>
                    <th className="px-5 py-2.5 text-right font-medium">Days without time</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.u.id} className="hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <Link href={`/members/${r.u.id}`} className="flex items-center gap-3 hover:underline">
                          <Avatar name={r.u.name} color={r.u.color} size="sm" />
                          <span>
                            <span className="block font-medium">{r.u.name}</span>
                            <Badge className="mt-0.5 bg-muted text-muted-foreground">{ROLE_LABEL[r.u.role]}</Badge>
                          </span>
                        </Link>
                      </td>
                      <td className="tabular px-3 py-3 text-right font-semibold">{fmtDuration(r.min)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div className={cn("h-full rounded-full", r.util < 75 ? "bg-warning" : r.util > 110 ? "bg-danger" : "bg-success")} style={{ width: `${Math.min(100, r.util)}%` }} />
                          </div>
                          <span className={cn("tabular w-10 text-right text-xs font-semibold", r.util < 75 ? "text-warning-soft-foreground" : "text-success")}>{r.util}%</span>
                        </div>
                      </td>
                      <td className="tabular px-3 py-3 text-right">{r.daysWorked}</td>
                      <td className="tabular px-3 py-3 text-right">{fmtDuration(r.avg)}</td>
                      <td className="tabular px-3 py-3 text-right">{r.done}</td>
                      <td className="tabular px-3 py-3 text-right">{r.onTimePct === null ? "—" : `${r.onTimePct}%`}</td>
                      <td className={cn("tabular px-5 py-3 text-right", r.missing > 5 && "font-semibold text-danger")}>{r.missing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <Card>
          <EmptyState icon={<CalendarRange />} title={valid ? "Nobody matches these filters" : "Pick a valid date range"} />
        </Card>
      )}
    </>
  );
}
