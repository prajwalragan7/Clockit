"use client";

import { ChevronRight, LayoutGrid, List, MessageSquareText, Search, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { Avatar, Badge, Card, CardHeader, EmptyState, Input, Select, Tabs } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/constants";
import { entriesFor, isOverdue, sumMin } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { cn, fmtDuration, isWeekend, pct } from "@/lib/utils";

export type MemberStats = ReturnType<typeof useMemberStats>[number];

/** Per-member numbers for a set of days: hours, capacity, overdue, today's check-in. */
export function useMemberStats(members: User[], days: string[]) {
  const { state, today } = useStore();
  const workdays = days.filter((d) => !isWeekend(d)).length;
  return members.map((m) => {
    const es = entriesFor(state, [m.id], days);
    const total = sumMin(es);
    const capacity = (m.weeklyCapacity / 5) * workdays * 60;
    const daily = days.filter((d) => !isWeekend(d)).map((d) => sumMin(es.filter((e) => e.date === d)) / 60);
    return {
      user: m,
      total,
      capacity,
      util: pct(total, capacity),
      overdue: state.tasks.filter((t) => t.assigneeId === m.id && isOverdue(t, today)).length,
      open: state.tasks.filter((t) => t.assigneeId === m.id && t.status !== "done").length,
      checkin: state.checkins.find((c) => c.userId === m.id && c.date === today),
      running: !!state.timers[m.id],
      daily,
    };
  });
}

const utilTone = (u: number) => (u > 110 ? "text-danger" : u < 75 ? "text-warning-soft-foreground" : "text-success");
const utilBar = (u: number) => (u > 110 ? "bg-danger" : u < 75 ? "bg-warning" : "bg-primary");

/** Harvest-style team overview: every member with hours, utilization bar and delivery numbers. Click through to their dashboard. */
export function MembersDirectory({ members, days, title = "All members", description }: { members: User[]; days: string[]; title?: string; description?: string }) {
  const { state, me } = useStore();
  const router = useRouter();
  const [view, setView] = useState<"cards" | "table">("table");
  const [q, setQ] = useState("");
  const [teamId, setTeamId] = useState("all");
  const teams = state.teams.filter((t) => members.some((m) => m.teamId === t.id));
  const filtered = members.filter((m) => (teamId === "all" || m.teamId === teamId) && (!q || `${m.name} ${m.title}`.toLowerCase().includes(q.toLowerCase())));
  const stats = useMemberStats(filtered, days).sort((a, b) => b.total - a.total);
  const maxCap = Math.max(1, ...stats.map((s) => Math.max(s.capacity, s.total)));

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={`${title} (${filtered.length})`}
        description={description ?? "Click anyone to open their dashboard"}
        icon={<Users />}
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {members.length > 6 && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input placeholder="Find a member…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-40 pl-9 sm:w-44" />
              </div>
            )}
            {me.role === "admin" && teams.length > 1 && (
              <Select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-40 [&_select]:h-8">
                <option value="all">All teams</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
            <Tabs
              value={view}
              onChange={setView}
              className="[&>button]:px-2"
              items={[
                { value: "table", label: <List className="size-4" aria-label="Table view" /> },
                { value: "cards", label: <LayoutGrid className="size-4" aria-label="Card view" /> },
              ]}
            />
          </div>
        }
      />

      {!stats.length && <EmptyState icon={<Users />} title="No members match" />}

      {view === "table" && stats.length > 0 && (
        <div className="overflow-x-auto border-t">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5 font-medium">Member</th>
                <th className="px-3 py-2.5 text-right font-medium">Hours</th>
                <th className="px-3 py-2.5 text-right font-medium">Capacity</th>
                <th className="w-[30%] px-3 py-2.5 font-medium">Utilization</th>
                <th className="px-3 py-2.5 text-right font-medium">Overdue</th>
                <th className="px-3 py-2.5 font-medium">Check-in</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {stats.map((s) => (
                <tr
                  key={s.user.id}
                  onClick={() => router.push(`/members/${s.user.id}`)}
                  className="group cursor-pointer hover:bg-muted/40"
                >
                  <td className="px-5 py-3">
                    <Link
                      href={`/members/${s.user.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-3"
                    >
                      <span className="relative">
                        <Avatar name={s.user.name} color={s.user.color} size="sm" />
                        {s.running && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-success ring-2 ring-card" title="Timer running" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium group-hover:underline">{s.user.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {s.user.title}
                          {s.user.role !== "employee" && ` · ${ROLE_LABEL[s.user.role]}`}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="tabular px-3 py-3 text-right font-semibold">{fmtDuration(s.total)}</td>
                  <td className="tabular px-3 py-3 text-right text-muted-foreground">{fmtDuration(s.capacity)}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className={cn("absolute inset-y-0 left-0 rounded-full", utilBar(s.util))} style={{ width: `${(s.total / maxCap) * 100}%` }} />
                        <div className="absolute inset-y-0 w-0.5 bg-foreground/40" style={{ left: `${(s.capacity / maxCap) * 100}%` }} title="Capacity" />
                      </div>
                      <span className={cn("tabular w-10 text-right text-xs font-semibold", utilTone(s.util))}>{s.util}%</span>
                    </div>
                  </td>
                  <td className={cn("tabular px-3 py-3 text-right", s.overdue ? "font-semibold text-danger" : "text-muted-foreground")}>{s.overdue}</td>
                  <td className="px-3 py-3">
                    {s.checkin ? (
                      <Badge className={s.checkin.blockers ? "bg-danger-soft text-danger-soft-foreground" : "bg-success-soft text-success-soft-foreground"}>
                        {s.checkin.blockers ? "Blocked" : "Done"}
                      </Badge>
                    ) : (
                      <Badge className="bg-muted text-muted-foreground">Missing</Badge>
                    )}
                  </td>
                  <td className="pr-4">
                    <ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t px-5 py-2.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-primary" /> On track
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-warning" /> Under 75%
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-danger" /> Over 110%
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-0.5 bg-foreground/40" /> Capacity
            </span>
          </div>
        </div>
      )}

      {view === "cards" && stats.length > 0 && (
        <div className="grid grid-cols-1 gap-4 border-t p-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {stats.map((s) => (
            <Link key={s.user.id} href={`/members/${s.user.id}`} className="group rounded-xl border bg-card p-4 transition hover:border-primary/40 hover:shadow-md">
              <div className="flex items-center gap-3">
                <span className="relative">
                  <Avatar name={s.user.name} color={s.user.color} />
                  {s.running && <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-success ring-2 ring-card" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.user.title}</p>
                </div>
                <MessageSquareText className={cn("size-4", s.checkin ? (s.checkin.blockers ? "text-danger" : "text-success") : "text-muted-foreground/40")} />
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <p className="tabular text-2xl font-semibold">{fmtDuration(s.total)}</p>
                  <p className={cn("text-xs font-medium", utilTone(s.util))}>{s.util}% of capacity</p>
                </div>
                <div className="w-24">
                  <Sparkline values={s.daily} color={s.user.color} />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-center">
                <div>
                  <p className="tabular text-sm font-semibold">{s.open}</p>
                  <p className="text-[10px] text-muted-foreground">Open</p>
                </div>
                <div>
                  <p className={cn("tabular text-sm font-semibold", s.overdue && "text-danger")}>{s.overdue}</p>
                  <p className="text-[10px] text-muted-foreground">Overdue</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}
