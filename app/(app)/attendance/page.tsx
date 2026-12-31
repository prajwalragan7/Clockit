"use client";

import { CalendarOff, ChevronLeft, ChevronRight, Clock, Download, Lock, UserCheck, UserX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MarkPresentButton, attendees, workedMinutes } from "@/components/attendance";
import { Avatar, Badge, Button, Card, EmptyState, Input, PageHeader, StatCard } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/constants";
import { unavailableOn, unavailabilityLabel } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { downloadCSV, fmtDate, fmtDuration, fmtTime, shiftISO } from "@/lib/utils";

/** Admin: who marked present on a day, plus days present so far this month. */
export default function AttendancePage() {
  const { state, me, today } = useStore();
  const [date, setDate] = useState(today);
  if (me.role !== "admin") {
    return (
      <Card>
        <EmptyState icon={<Lock />} title="Admins only" />
      </Card>
    );
  }
  const people = attendees(state);
  const marks = new Map(state.attendance.filter((a) => a.date === date).map((a) => [a.userId, a]));
  const monthStart = `${date.slice(0, 7)}-01`;
  const daysThisMonth = (userId: string) => state.attendance.filter((a) => a.userId === userId && a.date >= monthStart && a.date <= date).length;
  const present = people.filter((u) => marks.has(u.id)).length;
  const stillIn = people.filter((u) => {
    const a = marks.get(u.id);
    return a && !a.outAt;
  }).length;
  const onLeave = people.filter((u) => !marks.has(u.id) && unavailableOn(state, u.id, date).length > 0).length;
  const notMarked = Math.max(0, people.length - present - onLeave);

  const exportCsv = () =>
    downloadCSV(`attendance_${date}.csv`, [
      ["Name", "Role", "Status", "Present at", "Logout at", "Hours", "Days present this month"],
      ...people.map((u) => {
        const a = marks.get(u.id);
        const away = unavailableOn(state, u.id, date)[0];
        return [
          u.name,
          ROLE_LABEL[u.role],
          a ? "Present" : away ? `On leave (${unavailabilityLabel(away)})` : "Not marked",
          a ? fmtTime(a.at) : "",
          a?.outAt ? fmtTime(a.outAt) : "",
          a?.outAt ? (workedMinutes(a) / 60).toFixed(2) : "",
          daysThisMonth(u.id),
        ];
      }),
    ]);

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Daily check-in/logout log and monthly presence counts across the company."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <MarkPresentButton />
            <Button variant="outline" onClick={exportCsv} disabled={!people.length}>
              <Download /> Export CSV
            </Button>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Present" icon={<UserCheck />} tone="success" value={present} sub={`of ${people.length} active members`} />
        <StatCard label="Still logged in" icon={<Clock />} tone="primary" value={stillIn} sub={date === today ? "Currently working" : "No logout recorded"} />
        <StatCard label="On leave" icon={<CalendarOff />} tone="warning" value={onLeave} sub="Marked unavailable" />
        <StatCard label="Not marked" icon={<UserX />} tone={notMarked ? "danger" : "success"} value={notMarked} sub="No mark or leave" />
      </div>

      <Card className="mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="icon-sm" onClick={() => setDate(shiftISO(date, -1))} aria-label="Previous day">
            <ChevronLeft />
          </Button>
          <Input
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="h-8 w-40 px-2"
            aria-label="Day"
          />
          <Button variant="outline" size="icon-sm" onClick={() => setDate(shiftISO(date, 1))} disabled={date >= today} aria-label="Next day">
            <ChevronRight />
          </Button>
          {date !== today && (
            <Button variant="ghost" size="sm" onClick={() => setDate(today)}>
              Today
            </Button>
          )}
        </div>
        <span className="text-sm text-muted-foreground sm:ml-auto">
          {fmtDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
        </span>
      </Card>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5 font-medium">Name</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Present at</th>
                <th className="px-3 py-2.5 font-medium">Logout at</th>
                <th className="px-3 py-2.5 font-medium">Hours</th>
                <th className="px-5 py-2.5 text-right font-medium">Days present this month</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {people.map((u) => {
                const a = marks.get(u.id);
                const away = unavailableOn(state, u.id, date)[0];
                return (
                  <tr key={u.id} className="hover:bg-muted/40">
                    <td className="px-5 py-2.5">
                      <Link href={`/members/${u.id}`} className="flex items-center gap-3 hover:underline">
                        <Avatar name={u.name} color={u.color} size="sm" />
                        <span>
                          <span className="block font-medium">{u.name}</span>
                          <span className="block text-xs text-muted-foreground">{ROLE_LABEL[u.role]}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      {a ? (
                        <Badge className="bg-success-soft text-success-soft-foreground">Present</Badge>
                      ) : away ? (
                        <Badge className="bg-warning-soft text-warning-soft-foreground">On leave · {unavailabilityLabel(away)}</Badge>
                      ) : (
                        <Badge className="bg-muted text-muted-foreground">Not marked</Badge>
                      )}
                    </td>
                    <td className="tabular px-3 py-2.5 text-muted-foreground">{a ? fmtTime(a.at) : "—"}</td>
                    <td className="tabular px-3 py-2.5 text-muted-foreground">{a?.outAt ? fmtTime(a.outAt) : a ? (date === today ? "Still in" : "Not marked") : "—"}</td>
                    <td className="tabular px-3 py-2.5">{a?.outAt ? fmtDuration(workedMinutes(a)) : "—"}</td>
                    <td className="tabular px-5 py-2.5 text-right">{daysThisMonth(u.id)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!people.length && <EmptyState icon={<UserCheck />} title="No members yet" />}
        </div>
      </Card>
    </>
  );
}
