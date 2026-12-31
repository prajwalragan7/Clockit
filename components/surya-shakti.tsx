"use client";

import { CheckCircle2, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { attendees } from "@/components/attendance";
import { Avatar, Badge, Button, Card, CardHeader, Input } from "@/components/ui";
import { teamMembers } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { cn, fmtDate, shiftISO, weekDates } from "@/lib/utils";

/** The count everyone starts from each day. */
export const DEFAULT_YOGA_COUNT = 3;

/** Surya Shakti on Home: log today's yoga (default 3, plus how many more) and see this week. */
export function SuryaShaktiLog({ className }: { className?: string }) {
  const { state, me, today, weekStart, actions } = useStore();
  const logs = (state.yoga ?? []).filter((y) => y.userId === me.id);
  const mine = logs.find((y) => y.date === today);
  const [count, setCount] = useState(String(mine?.count ?? DEFAULT_YOGA_COUNT));
  const [more, setMore] = useState(String(mine?.more ?? 0));
  const [saved, setSaved] = useState(false);
  // the saved values arrive after the page loads
  useEffect(() => {
    if (mine) {
      setCount(String(mine.count));
      setMore(String(mine.more));
    }
  }, [mine?.id, mine?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = Number(count);
  const m = Number(more);
  const valid = count !== "" && more !== "" && Number.isInteger(c) && Number.isInteger(m) && c >= 0 && c <= 100 && m >= 0 && m <= 500;
  const days = weekDates(weekStart).filter((d) => d <= today);
  const weekTotal = logs.filter((y) => y.date >= weekStart && y.date <= today).reduce((a, y) => a + y.count + y.more, 0);

  const save = () => {
    if (!valid) return;
    actions.logYoga(today, c, m);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <Card className={className}>
      <CardHeader
        title="Surya Shakti"
        description={mine ? `Today: ${mine.count + mine.more} · This week: ${weekTotal}` : `Log today's yoga · This week: ${weekTotal}`}
        icon={<Sun />}
        action={mine ? <Badge className="bg-success-soft text-success-soft-foreground">Logged today</Badge> : <Badge className="bg-warning-soft text-warning-soft-foreground">Not logged</Badge>}
      />
      <div className="space-y-4 border-t px-5 py-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label className="text-xs font-medium text-muted-foreground">
            Count
            <Input type="number" inputMode="numeric" min={0} max={100} value={count} onChange={(e) => setCount(e.target.value)} className="tabular mt-1 h-10 text-base font-semibold" aria-label="Surya Shakti count" />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            How many more
            <Input type="number" inputMode="numeric" min={0} max={500} value={more} onChange={(e) => setMore(e.target.value)} className="tabular mt-1 h-10 text-base font-semibold" aria-label="How many more" />
          </label>
          <p className="text-sm text-muted-foreground sm:pb-2.5">
            Total <span className="tabular text-lg font-semibold text-foreground">{valid ? c + m : "—"}</span>
          </p>
          <Button onClick={save} disabled={!valid} className="h-10">
            {mine ? "Update" : "Save"}
          </Button>
        </div>
        {saved && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
            <CheckCircle2 className="size-3.5" /> Surya Shakti saved
          </p>
        )}
        <ul className="flex flex-wrap gap-2">
          {days.map((d) => {
            const y = logs.find((x) => x.date === d);
            return (
              <li key={d} className={cn("min-w-14 rounded-lg border px-2.5 py-1.5 text-center", y ? "bg-success-soft/50" : "bg-muted/30")}>
                <p className="text-[11px] text-muted-foreground">{fmtDate(d, { weekday: "short" })}</p>
                <p className="tabular text-sm font-semibold">{y ? y.count + y.more : "—"}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

/** Admin / manager Home: everyone's Surya Shakti today and this week. */
export function SuryaShaktiTeam({ className }: { className?: string }) {
  const { state, me, today, weekStart } = useStore();
  const people = me.role === "admin" ? attendees(state) : teamMembers(state, me).filter((u) => u.id !== me.id);
  const logs = state.yoga ?? [];
  const rows = people
    .map((u) => {
      const t = logs.find((y) => y.userId === u.id && y.date === today);
      const week = logs.filter((y) => y.userId === u.id && y.date >= weekStart && y.date <= today).reduce((a, y) => a + y.count + y.more, 0);
      return { u, t, week };
    })
    .sort((a, b) => Number(!!b.t) - Number(!!a.t) || (b.t ? b.t.count + b.t.more : 0) - (a.t ? a.t.count + a.t.more : 0) || a.u.name.localeCompare(b.u.name));
  const done = rows.filter((r) => r.t).length;

  return (
    <Card className={className}>
      <CardHeader title={`Surya Shakti today · ${done}/${people.length} logged`} description={`Week of ${fmtDate(weekStart, { month: "short", day: "numeric" })} – ${fmtDate(shiftISO(weekStart, 6), { month: "short", day: "numeric" })}`} icon={<Sun />} />
      <div className="max-h-[380px] overflow-auto border-t scrollbar-thin">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-5 py-2 font-medium">Employee</th>
              <th className="px-3 py-2 text-right font-medium">Count</th>
              <th className="px-3 py-2 text-right font-medium">More</th>
              <th className="px-3 py-2 text-right font-medium">Today</th>
              <th className="px-5 py-2 text-right font-medium">This week</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(({ u, t, week }) => (
              <tr key={u.id} className="hover:bg-muted/40">
                <td className="px-5 py-2.5">
                  <span className="flex items-center gap-2">
                    <Avatar name={u.name} color={u.color} size="xs" />
                    <span className="truncate">{u.name}</span>
                  </span>
                </td>
                <td className="tabular px-3 py-2.5 text-right">{t ? t.count : "—"}</td>
                <td className="tabular px-3 py-2.5 text-right">{t ? t.more : "—"}</td>
                <td className="px-3 py-2.5 text-right">
                  {t ? <span className="tabular font-semibold">{t.count + t.more}</span> : <Badge className="bg-muted text-muted-foreground">Not logged</Badge>}
                </td>
                <td className="tabular px-5 py-2.5 text-right text-muted-foreground">{week}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="px-5 py-4 text-muted-foreground">
                  No members yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
