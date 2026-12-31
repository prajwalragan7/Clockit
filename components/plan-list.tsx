"use client";

import { ChevronDown, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ProjectTag } from "@/components/domain";
import { Button, Input } from "@/components/ui";
import { isOnProject, projectById, projectLabel, projectsInOrder } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { AppState, User } from "@/lib/types";
import { cn, deadlineForHours, fmtDate, fmtDuration, isWeekend, nextWorkday, parseHM, updateWeekOf } from "@/lib/utils";

/** Parse "2", "1.5" or "1:30" into hours; null if invalid. */
function parseHours(v: string) {
  const min = parseHM(v);
  return min && min > 0 ? Math.round((min / 60) * 100) / 100 : null;
}

/** Active projects this person may put tasks on: the ones they're on (managers and admins: all). */
export function myProjects(s: AppState, me: User) {
  const all = me.role === "manager" || me.role === "admin";
  return projectsInOrder(s).filter((p) => p.active && (all || isOnProject(s, p, me.id)));
}

const GRID = "sm:grid-cols-2 xl:grid-cols-[minmax(140px,1fr)_165px_70px_130px_76px]";

function ProjectPicker({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  const { state, me } = useStore();
  const list = myProjects(state, me);
  const current = projectById(state, value);
  return (
    <div className="relative min-w-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Project"
        className={cn("ui-select h-9 w-full truncate rounded-lg border border-input bg-card pr-7 pl-2 text-sm text-foreground outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/15", className)}
      >
        {!list.length && <option value="">No projects yet</option>}
        {current && !list.includes(current) && <option value={current.id}>{projectLabel(state, current)}</option>}
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {projectLabel(state, p)}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

/**
 * Tasks the person plans for tomorrow (`day`) or this week (`week`): each with time needed and a
 * deadline they propose (managers can change deadlines later from Tasks).
 */
export function PlanList({ scope }: { scope: "day" | "week" }) {
  const { state, me, today, actions } = useStore();
  const tomorrow = nextWorkday(today);
  // work starts tomorrow for "tomorrow's tasks", today for "this week's tasks"
  const start = scope === "day" ? tomorrow : isWeekend(today) ? nextWorkday(today) : today;
  const perDay = state.settings.workdayHours;
  const tasks = state.tasks
    .filter((t) =>
      t.assigneeId === me.id &&
      (scope === "day"
        ? t.plannedFor === tomorrow || (t.dueDate === tomorrow && t.status !== "done" && !t.plannedFor)
        : t.plannedWeek === updateWeekOf(today)),
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const [title, setTitle] = useState("");
  // start on the project of their latest planned task, else their first project
  const [projectId, setProjectId] = useState(() => {
    const list = myProjects(state, me);
    const recent = [...state.tasks].filter((t) => t.assigneeId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find((t) => list.some((p) => p.id === t.projectId));
    return recent?.projectId ?? list[0]?.id ?? "";
  });
  const [hours, setHours] = useState("");
  const [due, setDue] = useState(start);
  const [dueTouched, setDueTouched] = useState(false);
  const parsed = parseHours(hours);
  const days = parsed ? Math.ceil(parsed / perDay) : 0;
  const canAdd = !!title.trim() && parsed !== null && due >= today && !!projectId;

  const totalH = tasks.reduce((a, t) => a + t.estimateHours, 0);
  const availableH = scope === "day" ? state.settings.workdayHours : me.weeklyCapacity;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!canAdd) return;
    actions.addPlannedTask(title.trim(), scope, parsed!, due, projectId);
    setTitle("");
    setHours("");
    setDue(start);
    setDueTouched(false);
  };

  return (
    <div className="rounded-xl border">
      {tasks.length > 0 && (
        <>
          <div className={cn("hidden gap-2 border-b bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground xl:grid", GRID)}>
            <span>Task</span>
            <span>Project</span>
            <span>Time needed</span>
            <span>Deadline</span>
            <span />
          </div>
          <ul className="divide-y">
            {tasks.map((t) => (
              <PlanRow key={t.id} task={t} minDue={today} />
            ))}
          </ul>
        </>
      )}
      <form onSubmit={add} className={cn("grid grid-cols-1 gap-2 p-2 sm:items-center", GRID, tasks.length > 0 && "border-t bg-muted/30")}>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={scope === "day" ? "Task title…" : "Task for this week"}
          className="min-w-0 px-2.5 sm:col-span-2 xl:col-span-1"
          aria-label="Task"
        />
        <ProjectPicker value={projectId} onChange={setProjectId} />
        <Input
          value={hours}
          onChange={(e) => {
            setHours(e.target.value);
            // deadline follows the hours (8h = one working day) unless it was picked by hand
            const h = parseHours(e.target.value);
            if (h && !dueTouched) setDue(deadlineForHours(start, h, perDay));
          }}
          placeholder="e.g. 2h"
          inputMode="decimal"
          className={cn("px-2.5", hours && parsed === null && "border-danger")}
          aria-label="Time needed (hours)"
          title="Hours needed: 2, 1.5 or 1:30"
        />
        <Input
          type="date"
          value={due}
          min={today}
          onChange={(e) => {
            setDue(e.target.value);
            setDueTouched(true);
          }}
          className="px-2"
          aria-label="Deadline"
          title={`Filled in from the hours at ${perDay}h per working day — change it if needed`}
        />
        <Button type="submit" size="sm" className="h-9 sm:col-span-2 xl:col-span-1" disabled={!canAdd}>
          <Plus /> Add
        </Button>
      </form>
      {parsed !== null && (
        <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">
          {fmtDuration(parsed * 60)} at {perDay}h a day = {days} working day{days === 1 ? "" : "s"} → deadline{" "}
          <b className="text-foreground">{fmtDate(due, { weekday: "short", month: "short", day: "numeric" })}</b>
          {dueTouched && " (changed by you)"}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
        <span>
          {tasks.length} task{tasks.length === 1 ? "" : "s"} · <b className={cn("text-foreground", totalH > availableH && "text-danger")}>{fmtDuration(totalH * 60)}</b> needed of{" "}
          {availableH}h {scope === "day" ? "in the day" : "this week"}
        </span>
        {totalH > availableH && <span className="text-danger">More than you have time for — consider moving something.</span>}
      </div>
    </div>
  );
}

function PlanRow({ task, minDue }: { task: ReturnType<typeof useStore>["state"]["tasks"][number]; minDue: string }) {
  const { state, actions } = useStore();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [hours, setHours] = useState(String(task.estimateHours));
  const [due, setDue] = useState(task.dueDate);
  const [projectId, setProjectId] = useState(task.projectId);
  const hasTime = state.entries.some((e) => e.taskId === task.id) || Object.values(state.timers).some((t) => t.taskId === task.id);
  const setBy = state.users.find((u) => u.id === task.createdById);
  const changedByManager = task.createdById !== task.assigneeId;

  const start = task.plannedFor ?? (isWeekend(task.createdAt.slice(0, 10)) ? nextWorkday(task.createdAt.slice(0, 10)) : task.createdAt.slice(0, 10));
  const changeHours = (v: string) => {
    setHours(v);
    const h = parseHours(v);
    if (h) setDue(deadlineForHours(start, h, state.settings.workdayHours));
  };

  const save = () => {
    const h = parseHours(hours);
    if (!title.trim() || h === null || !due) return;
    actions.updatePlannedTask(task.id, { title: title.trim(), estimateHours: h, dueDate: due, ...(projectId !== task.projectId ? { projectId } : {}) });
    setEditing(false);
  };

  if (editing) {
    const cancel = () => {
      setTitle(task.title);
      setHours(String(task.estimateHours));
      setDue(task.dueDate);
      setProjectId(task.projectId);
      setEditing(false);
    };
    return (
      <li
        className={cn("grid grid-cols-1 gap-2 bg-primary-soft/30 p-2 sm:items-center", GRID)}
        onKeyDown={(e) => e.key === "Escape" && cancel()}
      >
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="h-8 border-ring px-2 sm:col-span-2 xl:col-span-1" aria-label="Task" />
        <ProjectPicker value={projectId} onChange={setProjectId} className="h-8" />
        <Input value={hours} onChange={(e) => changeHours(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="h-8 px-2" aria-label="Time needed" />
        <Input type="date" value={due} min={minDue} onChange={(e) => setDue(e.target.value)} className="h-8 px-1.5" aria-label="Deadline" />
        <div className="flex justify-end gap-1 sm:col-span-2 xl:col-span-1">
          <Button size="sm" className="h-8 px-2" onClick={save}>
            Save
          </Button>
          <Button size="icon-sm" variant="ghost" className="text-muted-foreground" onClick={cancel} aria-label="Cancel edit" title="Cancel">
            <X />
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className={cn("grid grid-cols-[1fr_auto] items-center gap-2 px-3 py-2", "xl:grid-cols-[minmax(140px,1fr)_165px_70px_130px_76px]")}>
      <button onClick={() => setEditing(true)} className="min-w-0 truncate text-left text-sm font-medium" title="Click to edit">
        {task.title}
      </button>
      <ProjectTag project={projectById(state, task.projectId)} className="hidden xl:inline-flex" />
      <span className="tabular hidden text-sm xl:block">{fmtDuration(task.estimateHours * 60)}</span>
      <span className="hidden text-sm xl:block" title={changedByManager ? `Deadline set by ${setBy?.name}` : "Deadline you proposed"}>
        {fmtDate(task.dueDate, { weekday: "short", month: "short", day: "numeric" })}
        {changedByManager && <span className="ml-1 text-[10px] text-muted-foreground">by {setBy?.name.split(" ")[0]}</span>}
      </span>
      <div className="flex items-center justify-end gap-0.5">
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => setEditing(true)} aria-label={`Edit ${task.title}`} title="Edit">
          <Pencil />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-danger"
          disabled={hasTime}
          onClick={() => actions.removePlannedTask(task.id)}
          aria-label={`Delete ${task.title}`}
          title={hasTime ? "Time is already logged on this task, so it can't be deleted" : "Delete"}
        >
          <Trash2 />
        </Button>
      </div>
      <span className="col-span-2 -mt-1 text-xs text-muted-foreground xl:hidden">
        {projectById(state, task.projectId)?.name} · {fmtDuration(task.estimateHours * 60)} · due {fmtDate(task.dueDate, { weekday: "short", month: "short", day: "numeric" })}
      </span>
    </li>
  );
}
