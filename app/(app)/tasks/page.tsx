"use client";

import { Columns3, Flame, LayoutList, ListChecks, Play, Plus, Search, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useMemo, useState } from "react";
import { DueLabel, PriorityLabel, ProjectTag, StatusBadge, StatusSelect } from "@/components/domain";
import { ImportPdfTasksButton } from "@/components/pdf-task-import";
import { Avatar, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, Progress, Select, Tabs, Textarea } from "@/components/ui";
import { PRIORITY_META, STATUS_META, STATUS_ORDER } from "@/lib/constants";
import {
  canChangeTask,
  canDeleteTask,
  canWorkOnTask,
  isOnProject,
  isManagerish,
  isOverdue,
  loggedByTask,
  overrunRatio,
  projectById,
  projectLabel,
  projectsInOrder,
  teamMembers,
  userById,
  visibleUsers,
} from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Priority, Task, TaskStatus } from "@/lib/types";
import { cn, fmtDate, fmtDuration, fmtHours, shiftISO } from "@/lib/utils";

export default function TasksPage() {
  return (
    <Suspense>
      <TasksView />
    </Suspense>
  );
}

function TasksView() {
  const { state, me, today, actions } = useStore();
  const params = useSearchParams();
  const [view, setView] = useState<"list" | "board">("list");
  const [q, setQ] = useState("");
  const [project, setProject] = useState("all");
  const [status, setStatus] = useState<"all" | "open" | TaskStatus>("open");
  const [assignee, setAssignee] = useState(isManagerish(me) ? "all" : me.id);
  const [overdueOnly, setOverdueOnly] = useState(params.get("filter") === "overdue");
  const [creating, setCreating] = useState(params.get("new") === "1");
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [deletingTask, setDeletingTask] = useState<{ task: Task; min: number } | null>(null);

  useEffect(() => {
    if (params.get("filter") === "overdue") setOverdueOnly(true);
  }, [params]);

  const people = visibleUsers(state, me);
  const peopleIds = new Set(people.map((p) => p.id));
  const logged = useMemo(() => loggedByTask(state), [state]);

  const tasks = state.tasks
    .filter((t) => peopleIds.has(t.assigneeId))
    .filter((t) => assignee === "all" || t.assigneeId === assignee)
    .filter((t) => project === "all" || t.projectId === project || projectById(state, t.projectId)?.parentId === project)
    .filter((t) => (view === "board" ? true : status === "all" ? true : status === "open" ? t.status !== "done" : t.status === status))
    .filter((t) => !overdueOnly || isOverdue(t, today))
    .filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()))
    // date-wise: by due date, then by person, then title
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        (userById(state, a.assigneeId)?.name ?? "").localeCompare(userById(state, b.assigneeId)?.name ?? "") ||
        a.title.localeCompare(b.title),
    );

  // group heading for the list: everything late goes under "Overdue", the rest by due date
  const groupOf = (t: Task) => (isOverdue(t, today) ? "overdue" : t.dueDate);
  const groupLabel = (g: string) =>
    g === "overdue"
      ? "Overdue"
      : g === today
        ? `Today · ${fmtDate(g, { weekday: "short", month: "short", day: "numeric" })}`
        : g === shiftISO(today, 1)
          ? `Tomorrow · ${fmtDate(g, { weekday: "short", month: "short", day: "numeric" })}`
          : fmtDate(g, { weekday: "long", month: "short", day: "numeric", year: g.slice(0, 4) !== today.slice(0, 4) ? "numeric" : undefined });
  const groupCounts = new Map<string, number>();
  for (const t of tasks) groupCounts.set(groupOf(t), (groupCounts.get(groupOf(t)) ?? 0) + 1);

  const overdueCount = state.tasks.filter((t) => peopleIds.has(t.assigneeId) && isOverdue(t, today)).length;

  return (
    <>
      <PageHeader
        title="Tasks"
        description={isManagerish(me) ? "Assign work with a due date and estimate, and follow it through to done." : "Your work. Add your own tasks any time, and keep statuses current so your manager sees progress."}
        actions={
          <>
            <Tabs
              value={view}
              onChange={setView}
              items={[
                { value: "list", label: <><LayoutList className="size-4" /> List</> },
                { value: "board", label: <><Columns3 className="size-4" /> Board</> },
              ]}
            />
            <ImportPdfTasksButton variant="outline" label="Import PDF" />
            <Button onClick={() => setCreating(true)}>
              <Plus /> {isManagerish(me) ? "New task" : "Add task"}
            </Button>
          </>
        }
      />

      <Card className="mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search tasks…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={project} onChange={(e) => setProject(e.target.value)} className="min-w-[140px] flex-1 sm:w-44 sm:flex-none">
            <option value="all">All projects</option>
            {projectsInOrder(state).map((p) => (
              <option key={p.id} value={p.id}>
                {projectLabel(state, p)}
              </option>
            ))}
          </Select>
          {view === "list" && (
            <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="sm:w-36">
              <option value="open">Open</option>
              <option value="all">All statuses</option>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </Select>
          )}
          {isManagerish(me) && (
            <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="sm:w-44">
              <option value="all">Everyone</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
          <Button variant={overdueOnly ? "destructive-soft" : "outline"} onClick={() => setOverdueOnly((v) => !v)}>
            <Flame /> Overdue {overdueCount > 0 && `(${overdueCount})`}
          </Button>
        </div>
      </Card>

      {view === "list" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Task</th>
                  {isManagerish(me) && <th className="px-3 py-2.5 font-medium">Assignee</th>}
                  <th className="px-3 py-2.5 font-medium">Due</th>
                  <th className="px-3 py-2.5 font-medium">Priority</th>
                  <th className="w-44 px-3 py-2.5 font-medium">Logged vs. estimate</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {tasks.map((t, i) => {
                  const u = userById(state, t.assigneeId);
                  const min = logged.get(t.id) ?? 0;
                  const ratio = overrunRatio(t, min);
                  const over = ratio > state.settings.overrunThreshold;
                  const group = groupOf(t);
                  const newGroup = i === 0 || groupOf(tasks[i - 1]) !== group;
                  return (
                    <Fragment key={t.id}>
                    {newGroup && (
                      <tr className={cn("border-t-2", group === "overdue" ? "bg-danger-soft/60" : "bg-muted/60")}>
                        <td colSpan={isManagerish(me) ? 6 : 5} className={cn("px-5 py-2 text-xs font-semibold", group === "overdue" ? "text-danger-soft-foreground" : "text-foreground")}>
                          {groupLabel(group)}
                          <span className="ml-2 font-normal text-muted-foreground">
                            {groupCounts.get(group)} task{groupCounts.get(group) === 1 ? "" : "s"}
                          </span>
                        </td>
                      </tr>
                    )}
                    <tr className="cursor-pointer hover:bg-muted/40" onClick={() => setOpenTask(t.id)}>
                      <td className="max-w-[340px] px-5 py-3">
                        <p className="truncate font-medium">{t.title}</p>
                        <ProjectTag project={projectById(state, t.projectId)} className="mt-0.5" />
                      </td>
                      {isManagerish(me) && (
                        <td className="px-3 py-3">
                          {u && (
                            <span className="flex items-center gap-2 whitespace-nowrap">
                              <Avatar name={u.name} color={u.color} size="xs" />
                              {u.name}
                            </span>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-3">
                        <div className="text-sm whitespace-nowrap">{fmtDate(t.dueDate)}</div>
                        <DueLabel task={t} today={today} />
                      </td>
                      <td className="px-3 py-3">
                        <PriorityLabel priority={t.priority} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                          <span className="tabular">
                            {fmtDuration(min)} / {fmtDuration(t.estimateHours * 60)}
                          </span>
                          <span className={cn("tabular", over && "font-semibold text-danger")}>{Math.round(ratio * 100)}%</span>
                        </div>
                        <Progress value={ratio * 100} tone={over ? "danger" : ratio > 0.9 ? "warning" : "primary"} className="h-1.5" />
                      </td>
                      <td className="px-5 py-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <StatusSelect value={t.status} onChange={(s) => actions.updateTask(t.id, { status: s })} disabled={!canWorkOnTask(state, me, t)} />
                          {canDeleteTask(state, me, t) && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Delete task"
                              aria-label={`Delete "${t.title}"`}
                              className="text-muted-foreground hover:text-danger"
                              onClick={() => setDeletingTask({ task: t, min })}
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!tasks.length && <EmptyState icon={<ListChecks />} title="No tasks match your filters" />}
        </Card>
      ) : (
        <Board tasks={tasks} onOpen={setOpenTask} logged={logged} />
      )}

      {creating && <TaskDialog onClose={() => setCreating(false)} />}
      {openTask && <TaskDetail taskId={openTask} onClose={() => setOpenTask(null)} />}
      <ConfirmDialog
        open={!!deletingTask}
        onClose={() => setDeletingTask(null)}
        onConfirm={() => deletingTask && actions.deleteTask(deletingTask.task.id)}
        variant="destructive"
        title="Delete task?"
        description={
          deletingTask
            ? `Delete "${deletingTask.task.title}"?${deletingTask.min ? ` The ${fmtHours(deletingTask.min)}h logged on it will be removed too.` : ""} This can't be undone.`
            : ""
        }
        confirmLabel="Delete task"
      />
    </>
  );
}

function Board({ tasks, onOpen, logged }: { tasks: Task[]; onOpen: (id: string) => void; logged: Map<string, number> }) {
  const { state, me, today, actions } = useStore();
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {STATUS_ORDER.map((s) => {
        const col = tasks.filter((t) => t.status === s && (s !== "done" || (t.completedAt ?? "") >= shiftISO(today, -14)));
        return (
          <div
            key={s}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(s);
            }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(e) => {
              const id = e.dataTransfer.getData("text/plain");
              const t = state.tasks.find((x) => x.id === id);
              if (t && t.status !== s && canWorkOnTask(state, me, t)) actions.updateTask(id, { status: s });
              setDragOver(null);
            }}
            className={cn("rounded-xl border bg-muted/40 p-2 transition", dragOver === s && "border-primary bg-primary-soft/50")}
          >
            <div className="flex items-center justify-between px-2 pt-1 pb-3">
              <div className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", STATUS_META[s].dot)} />
                <span className="text-sm font-semibold">{STATUS_META[s].label}</span>
                <span className="tabular rounded-full bg-card px-1.5 text-xs text-muted-foreground">{col.length}</span>
              </div>
            </div>
            <div className="min-h-24 space-y-2">
              {col.map((t) => {
                const u = userById(state, t.assigneeId);
                const ratio = overrunRatio(t, logged.get(t.id) ?? 0);
                return (
                  <div
                    key={t.id}
                    draggable={canWorkOnTask(state, me, t)}
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                    onClick={() => onOpen(t.id)}
                    className={cn(
                      "cursor-pointer rounded-lg border bg-card p-3 shadow-xs transition hover:border-primary/40 hover:shadow-md",
                      isOverdue(t, today) && "border-l-[3px] border-l-danger",
                    )}
                  >
                    <ProjectTag project={projectById(state, t.projectId)} />
                    <p className="mt-1.5 text-sm leading-snug font-medium">{t.title}</p>
                    <Progress value={ratio * 100} tone={ratio > state.settings.overrunThreshold ? "danger" : "primary"} className="mt-3 h-1" />
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <DueLabel task={t} today={today} />
                      <div className="flex items-center gap-2">
                        <PriorityLabel priority={t.priority} />
                        {u && <Avatar name={u.name} color={u.color} size="xs" />}
                      </div>
                    </div>
                  </div>
                );
              })}
              {!col.length && <p className="py-6 text-center text-xs text-muted-foreground">Drop tasks here</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TaskDialog({ onClose, task }: { onClose: () => void; task?: Task }) {
  const { state, me, today, actions } = useStore();
  const manager = isManagerish(me);
  const assignable = me.role === "admin" ? state.users.filter((u) => u.active) : manager ? [me, ...teamMembers(state, me)] : [me];
  // members only see the projects they're on; managers and admins see every project
  const projects = projectsInOrder(state).filter((p) => (p.active || p.id === task?.projectId) && (manager || isOnProject(state, p, me.id)));
  // members and interns only get tasks on projects they're on
  const fits = (projectId: string, userId: string) => {
    const u = userById(state, userId);
    return !u || isManagerish(u) || isOnProject(state, projectById(state, projectId), userId);
  };
  const firstFit = (projectId: string) => assignable.find((u) => u.id !== me.id && fits(projectId, u.id))?.id ?? me.id;
  const [form, setForm] = useState(() => {
    const projectId = task?.projectId ?? projects[0]?.id ?? "";
    return {
      title: task?.title ?? "",
      description: task?.description ?? "",
      projectId,
      assigneeId: task?.assigneeId ?? (manager ? firstFit(projectId) : me.id),
      dueDate: task?.dueDate ?? shiftISO(today, 7),
      estH: String(Math.floor(Math.round((task?.estimateHours ?? 8) * 60) / 60)),
      estM: String(Math.round((task?.estimateHours ?? 8) * 60) % 60),
      priority: task?.priority ?? ("medium" as Priority),
    };
  });
  const members = assignable.filter((u) => u.id !== me.id && fits(form.projectId, u.id));
  const assignee = userById(state, form.assigneeId);
  const offProject = assignee && !fits(form.projectId, assignee.id) ? assignee : null;
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const estMin = Math.round((Number(form.estH) || 0) * 60 + (Number(form.estM) || 0));
  const valid = form.title.trim() && estMin > 0 && form.dueDate && form.projectId && !offProject;

  const save = () => {
    if (!valid) return;
    const { estH: _h, estM: _m, ...rest } = form;
    const data = { ...rest, title: form.title.trim(), estimateHours: Math.round((estMin / 60) * 100) / 100 };
    if (task) actions.updateTask(task.id, data);
    else actions.createTask({ ...data, status: "todo" });
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={task ? "Edit task" : manager ? "Assign a new task" : "Add a task"}
      description={!task && !manager ? "Something you're working on that isn't on your list yet." : undefined}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid}>
            {task ? "Save changes" : manager ? "Assign task" : "Add task"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Title" className="col-span-2">
          <Input autoFocus value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Build invoice export" />
        </Field>
        <Field label="Description" className="col-span-2">
          <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="What does done look like?" />
        </Field>
        <Field label="Project" className="col-span-2">
          <Select
            value={form.projectId}
            onChange={(e) => {
              const projectId = e.target.value;
              // keep the chosen person if they're on the new project, otherwise pick someone who is
              setForm((f) => ({ ...f, projectId, assigneeId: fits(projectId, f.assigneeId) ? f.assigneeId : firstFit(projectId) }));
            }}
          >
            {!projects.length && <option value="">You aren&apos;t on any project yet</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {projectLabel(state, p)}
              </option>
            ))}
          </Select>
        </Field>
        {manager && (
        <Field label="Assign to">
          <div className="grid grid-cols-2 gap-2">
            {(["me", "member"] as const).map((k) => {
              const active = k === "me" ? form.assigneeId === me.id : form.assigneeId !== me.id;
              return (
                <button
                  key={k}
                  type="button"
                  disabled={k === "member" && !members.length}
                  onClick={() => set("assigneeId", k === "me" ? me.id : (members.find((u) => u.id === form.assigneeId) ?? members[0]).id)}
                  className={cn("h-10 rounded-lg border px-3 text-sm transition disabled:cursor-not-allowed disabled:opacity-50", active ? "border-primary bg-primary-soft font-medium" : "hover:bg-muted")}
                >
                  {k === "me" ? "Myself" : "Team member"}
                </button>
              );
            })}
          </div>
        </Field>
        )}
        {manager && (
        <Field label="Member" hint="Only people on this project">
          <Select value={form.assigneeId === me.id ? "" : form.assigneeId} onChange={(e) => set("assigneeId", e.target.value)} disabled={!members.length || form.assigneeId === me.id}>
            {form.assigneeId === me.id && <option value="">{members.length ? "— Choose \"Team member\" to pick —" : "No one from your team is on this project"}</option>}
            {offProject && <option value={offProject.id}>{offProject.name} (not on this project)</option>}
            {members.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
        )}
        {offProject && (
          <p className="col-span-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">
            {offProject.name} isn&apos;t on this project. Pick someone else, or add them to the project under Projects → People.
          </p>
        )}
        <Field label="Due date">
          <Input type="date" value={form.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
        </Field>
        <Field label="Estimate">
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <Input type="number" min={0} step={1} value={form.estH} onChange={(e) => set("estH", e.target.value)} aria-label="Estimate hours" className="pr-8" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">h</span>
            </div>
            <div className="relative">
              <Input type="number" min={0} max={59} step={5} value={form.estM} onChange={(e) => set("estM", e.target.value)} aria-label="Estimate minutes" className="pr-10" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">min</span>
            </div>
          </div>
        </Field>
        <Field label="Priority" className="col-span-2">
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => set("priority", p)}
                className={cn("rounded-lg border px-3 py-2 transition", form.priority === p ? "border-primary bg-primary-soft" : "hover:bg-muted")}
              >
                <PriorityLabel priority={p} />
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Dialog>
  );
}

function TaskDetail({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const { state, me, today, actions } = useStore();
  const [editing, setEditing] = useState(false);
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return null;
  if (editing) return <TaskDialog task={task} onClose={() => setEditing(false)} />;

  const entries = state.entries.filter((e) => e.taskId === task.id).sort((a, b) => b.date.localeCompare(a.date));
  const min = entries.reduce((a, e) => a + e.durationMin, 0);
  const ratio = overrunRatio(task, min);
  const assignee = userById(state, task.assigneeId);
  const creator = userById(state, task.createdById);
  const canWork = canWorkOnTask(state, me, task);

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={task.title}
      description={<ProjectTag project={projectById(state, task.projectId)} />}
      footer={
        <>
          {canChangeTask(state, me, task) && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              Edit task
            </Button>
          )}
          {canWork && task.assigneeId === me.id && task.status !== "done" && !state.timers[me.id] && (
            <Button
              onClick={() => {
                actions.startTimer(task.id, "", projectById(state, task.projectId)?.billable ?? true);
                onClose();
              }}
            >
              <Play className="fill-current" /> Start timer
            </Button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ["Status", canWork ? <StatusSelect key="s" value={task.status} onChange={(s) => actions.updateTask(task.id, { status: s })} /> : <StatusBadge key="s" status={task.status} />],
          ["Priority", <PriorityLabel key="p" priority={task.priority} />],
          ["Due", <div key="d"><div className="text-sm">{fmtDate(task.dueDate, { weekday: "short", month: "short", day: "numeric" })}</div><DueLabel task={task} today={today} /></div>],
          [
            "Assignee",
            assignee && (
              <span key="a" className="flex items-center gap-2 text-sm">
                <Avatar name={assignee.name} color={assignee.color} size="xs" /> {assignee.name}
              </span>
            ),
          ],
        ].map(([label, node]) => (
          <div key={label as string}>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</p>
            {node}
          </div>
        ))}
      </div>

      <p className={cn("mt-5 text-sm leading-relaxed", task.description ? "text-foreground/90" : "italic text-muted-foreground")}>{task.description || "No description provided."}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {task.createdById === task.assigneeId ? "Added by" : "Assigned by"} {creator?.name ?? "—"}
      </p>

      <div className="mt-6 rounded-xl border p-4">
        <div className="mb-2 flex items-end justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Logged vs. estimate</p>
            <p className="tabular mt-1 text-xl font-semibold">
              {fmtDuration(min)} <span className="text-sm font-normal text-muted-foreground">of {fmtDuration(task.estimateHours * 60)}</span>
            </p>
          </div>
          <span className={cn("tabular text-sm font-semibold", ratio > state.settings.overrunThreshold ? "text-danger" : "text-muted-foreground")}>
            {Math.round(ratio * 100)}%
          </span>
        </div>
        <Progress value={ratio * 100} tone={ratio > state.settings.overrunThreshold ? "danger" : ratio > 0.9 ? "warning" : "primary"} />
        {ratio > state.settings.overrunThreshold && (
          <p className="mt-2 text-xs text-danger">This task is taking much longer than planned — consider re-estimating or splitting it.</p>
        )}
      </div>

      <h4 className="mt-6 mb-2 text-sm font-semibold">Time entries ({entries.length})</h4>
      <div className="max-h-56 divide-y overflow-y-auto rounded-xl border scrollbar-thin">
        {entries.map((e) => {
          const u = userById(state, e.userId);
          return (
            <div key={e.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              {u && <Avatar name={u.name} color={u.color} size="xs" />}
              <span className="w-24 shrink-0 text-muted-foreground">{fmtDate(e.date, { weekday: "short", month: "short", day: "numeric" })}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{e.note || "—"}</span>
              <span className="tabular font-medium">{fmtDuration(e.durationMin)}</span>
            </div>
          );
        })}
        {!entries.length && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No time logged yet</p>}
      </div>
    </Dialog>
  );
}
