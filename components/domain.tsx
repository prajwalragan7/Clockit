"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { PRIORITY_META, SHEET_META, STATUS_META, STATUS_ORDER } from "@/lib/constants";
import type { AppState, Priority, Project, Task, TaskStatus, TimesheetStatus } from "@/lib/types";
import { projectLabel, projectsInOrder } from "@/lib/selectors";
import { cn, daysBetween, dueLabel } from "@/lib/utils";
import { Badge } from "./ui";

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  const m = STATUS_META[status];
  return (
    <Badge className={m.badge}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </Badge>
  );
}

export function StatusSelect({ value, onChange, disabled }: { value: TaskStatus; onChange: (s: TaskStatus) => void; disabled?: boolean }) {
  const m = STATUS_META[value];
  if (disabled) return <StatusBadge status={value} />;
  return (
    <span
      className={cn(
        "relative inline-flex h-7 w-fit shrink-0 self-start items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition focus-within:ring-2 focus-within:ring-ring/40 hover:brightness-95 dark:hover:brightness-110 sm:self-auto",
        m.badge,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      <span>{m.label}</span>
      <ChevronDown className="size-3 opacity-75" />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as TaskStatus)}
        aria-label="Task status"
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {STATUS_ORDER.map((s) => (
          <option key={s} value={s} className="bg-card text-foreground">
            {STATUS_META[s].label}
          </option>
        ))}
      </select>
    </span>
  );
}

export function PriorityLabel({ priority }: { priority: Priority }) {
  const m = PRIORITY_META[priority];
  const bars = { low: 1, medium: 2, high: 3, urgent: 4 }[priority];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", m.className)}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("w-[3px] rounded-sm", i <= bars ? "bg-current" : "bg-current opacity-20")} style={{ height: 3 + i * 2 }} />
        ))}
      </span>
      {m.label}
    </span>
  );
}

export function SheetBadge({ status }: { status: TimesheetStatus }) {
  const m = SHEET_META[status];
  return <Badge className={m.badge}>{m.label}</Badge>;
}

export function ProjectTag({ project, className }: { project?: Project; className?: string }) {
  if (!project) return null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <span className="size-2 shrink-0 rounded-[3px]" style={{ background: project.color }} />
      <span className="truncate">{project.name}</span>
    </span>
  );
}

export function DueLabel({ task, today }: { task: Task; today: string }) {
  const diff = daysBetween(today, task.dueDate);
  const done = task.status === "done";
  const cls = done
    ? "text-muted-foreground"
    : diff < 0
      ? "text-danger font-medium"
      : diff <= 1
        ? "text-warning-soft-foreground font-medium"
        : "text-muted-foreground";
  return <span className={cn("text-xs whitespace-nowrap", cls)}>{done ? "Completed" : dueLabel(task.dueDate, today)}</span>;
}

/** Grouped <option>s of tasks by project, for timer/manual entry pickers. */
export function TaskOptions({ state, tasks }: { state: AppState; tasks: Task[] }) {
  return (
    <>
      {projectsInOrder(state)
        .filter((p) => tasks.some((t) => t.projectId === p.id))
        .map((p) => (
          <optgroup key={p.id} label={`${p.code} · ${projectLabel(state, p)}`}>
            {tasks
              .filter((t) => t.projectId === p.id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
          </optgroup>
        ))}
      {/* tasks whose project is missing still need to be pickable */}
      {tasks
        .filter((t) => !state.projects.some((p) => p.id === t.projectId))
        .map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
    </>
  );
}
