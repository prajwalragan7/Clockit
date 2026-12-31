"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { isOverdue, taskById } from "@/lib/selectors";
import { ReadMore } from "@/components/read-more";
import { useStore } from "@/lib/store";
import type { DailyCheckin, Task } from "@/lib/types";
import { cn, fmtDate, fmtDuration } from "@/lib/utils";

/** Planned tasks with time needed and deadline, as managers read them. */
function PlannedList({ label, tasks, tone }: { label: string; tasks: Task[]; tone: string }) {
  const { today } = useStore();
  if (!tasks.length) return null;
  const total = tasks.reduce((a, t) => a + t.estimateHours, 0);
  return (
    <div>
      <p className={cn("text-xs font-medium", tone)}>
        {label} <span className="font-normal text-muted-foreground">· {fmtDuration(total * 60)} needed</span>
      </p>
      <ul className="mt-0.5 space-y-0.5">
        {tasks.map((t) => (
          <li key={t.id} className="flex items-center gap-1.5">
            {t.status === "done" ? <CheckCircle2 className="size-3.5 shrink-0 text-success" /> : <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
            <span className={cn("min-w-0 flex-1 truncate", t.status === "done" && "text-muted-foreground line-through")}>{t.title}</span>
            <span className="tabular shrink-0 text-xs text-muted-foreground">{fmtDuration(t.estimateHours * 60)}</span>
            <span className={cn("shrink-0 text-xs", isOverdue(t, today) ? "font-medium text-danger" : "text-muted-foreground")}>
              · due {fmtDate(t.dueDate, { weekday: "short", day: "numeric" })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Compact read-only view of one check-in (history, team view, member page). */
export function CheckinSummary({ c, showDate = true }: { c: DailyCheckin; showDate?: boolean }) {
  const { state } = useStore();
  const byId = (ids: string[]) => ids.map((id) => taskById(state, id)).filter((t): t is Task => !!t);
  return (
    <div className="space-y-2 text-sm">
      {showDate && <p className="text-xs font-semibold text-muted-foreground">{fmtDate(c.date, { weekday: "long", month: "short", day: "numeric" })}</p>}
      <div>
        <p className="text-xs font-medium text-success">Did today</p>
        <ReadMore text={c.doneToday || "—"} lines={4} className="text-foreground/90" />
      </div>
      <PlannedList label="Planned for next day" tasks={byId(c.tomorrowTaskIds)} tone="text-primary" />
      {c.blockers && (
        <p className="flex items-start gap-1.5 rounded-md bg-danger-soft px-2 py-1 text-xs text-danger-soft-foreground">
          <AlertTriangle className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{c.blockers}</span>
        </p>
      )}
      {c.weeklyUpdate && (
        <div>
          <p className="text-xs font-medium text-info">Weekly update</p>
          <ReadMore text={c.weeklyUpdate} lines={4} className="text-foreground/90" />
        </div>
      )}
    </div>
  );
}
