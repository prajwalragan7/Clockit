"use client";

import { CalendarOff } from "lucide-react";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui";
import { unavailabilityLabel, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { fmtDate, shiftISO } from "@/lib/utils";

/** Leave and time off across the whole company, today through the next two weeks (or just today). */
export function WhosAway({ className, todayOnly }: { className?: string; todayOnly?: boolean }) {
  const { state, me, today } = useStore();
  const until = todayOnly ? today : shiftISO(today, 14);
  const items = state.unavailability
    .filter((u) => u.date >= today && u.date <= until && userById(state, u.userId)?.active)
    .sort((a, b) => a.date.localeCompare(b.date) || a.userId.localeCompare(b.userId));

  return (
    <Card className={className}>
      <CardHeader
        title={todayOnly ? "Unavailable today" : "Who's away"}
        description={todayOnly ? `${new Set(items.map((u) => u.userId)).size} ${new Set(items.map((u) => u.userId)).size === 1 ? "person" : "people"}` : undefined}
        icon={<CalendarOff />}
      />
      {items.length ? (
        <ul className={todayOnly ? "max-h-[420px] divide-y overflow-y-auto border-t scrollbar-thin" : "max-h-72 divide-y overflow-y-auto border-t scrollbar-thin"}>
          {items.map((u) => {
            const person = userById(state, u.userId)!;
            return (
              <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5 text-sm sm:flex-nowrap">
                {!todayOnly && (
                  <span className={u.date === today ? "shrink-0 font-semibold text-warning sm:w-24" : "shrink-0 font-medium sm:w-24"}>
                    {u.date === today ? "Today" : fmtDate(u.date, { weekday: "short", month: "short", day: "numeric" })}
                  </span>
                )}
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Avatar name={person.name} color={person.color} size="xs" />
                  <span className="min-w-0 flex-1 truncate">
                    {person.name}
                    {person.id === me.id && <span className="text-muted-foreground"> (you)</span>}
                    {u.reason && <span className="text-muted-foreground"> · {u.reason}</span>}
                  </span>
                </div>
                <Badge className="ml-auto shrink-0 bg-warning-soft text-warning-soft-foreground">{unavailabilityLabel(u)}</Badge>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t px-5 py-4 text-sm text-muted-foreground">{todayOnly ? "Everyone is available today." : "No one is away in the next 2 weeks."}</p>
      )}
    </Card>
  );
}
