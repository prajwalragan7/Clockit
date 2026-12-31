import type { AppState, Meeting, MeetingFile, Project, Task, TimeEntry, TimesheetStatus, User } from "./types";
import { pct, shiftISO, weekStartOf } from "./utils";

export const userById = (s: AppState, id?: string) => s.users.find((u) => u.id === id);
export const taskById = (s: AppState, id?: string) => s.tasks.find((t) => t.id === id);
export const projectById = (s: AppState, id?: string) => s.projects.find((p) => p.id === id);

export const isManagerish = (u: User) => u.role === "manager" || u.role === "admin";

/** Does `u` report to manager `me`? Either named as their manager, or on a team `me` leads. */
export const reportsTo = (s: AppState, me: User, u?: User) =>
  !!u && u.id !== me.id && (u.managerId === me.id || s.teams.some((t) => t.id === u.teamId && t.managerId === me.id));

/** People whose work `me` may see. Permissions are mirrored in the backend; the UI only reflects them. */
export function visibleUsers(s: AppState, me: User): User[] {
  if (me.role === "admin") return s.users.filter((u) => u.active);
  if (me.role === "manager") return s.users.filter((u) => u.active && (u.id === me.id || reportsTo(s, me, u)));
  return [me];
}

/**
 * Members a manager can add to their own team: active team members who aren't already led by
 * another manager (e.g. someone the admin just added under Management).
 */
export function joinableMembers(s: AppState, me: User): User[] {
  if (me.role !== "manager") return [];
  return s.users.filter(
    (u) => u.active && (u.role === "employee" || u.role === "intern") && !reportsTo(s, me, u) && !s.users.some((m) => m.role === "manager" && m.id !== me.id && reportsTo(s, m, u)),
  );
}

/** Direct reports (manager) or everyone except admins (admin). */
export function teamMembers(s: AppState, me: User): User[] {
  if (me.role === "admin") return s.users.filter((u) => u.active && u.role !== "admin");
  if (me.role === "manager") return s.users.filter((u) => u.active && reportsTo(s, me, u));
  return [];
}

/** Can `me` change status / log against this task? */
export function canWorkOnTask(s: AppState, me: User, task: Task) {
  if (task.assigneeId === me.id || me.role === "admin") return true;
  return me.role === "manager" && reportsTo(s, me, userById(s, task.assigneeId));
}

export function canEditTask(s: AppState, me: User, task: Task) {
  if (me.role === "admin") return true;
  if (me.role !== "manager") return false;
  return task.assigneeId === me.id || reportsTo(s, me, userById(s, task.assigneeId));
}

/** Managers edit their team's tasks; anyone can edit a task they made for themselves. */
export function canChangeTask(s: AppState, me: User, task: Task) {
  return canEditTask(s, me, task) || (task.createdById === me.id && task.assigneeId === me.id);
}

/** Whoever can change a task can delete it. */
export const canDeleteTask = canChangeTask;

/** A subproject without its own people uses its parent's. Empty = open to everyone. */
export function projectMemberIds(s: AppState, p?: Project): string[] {
  if (!p) return [];
  if (p.memberIds?.length) return p.memberIds;
  return p.parentId ? (projectById(s, p.parentId)?.memberIds ?? []) : [];
}

export const isOnProject = (s: AppState, p: Project | undefined, userId: string) => {
  const ids = projectMemberIds(s, p);
  return !ids.length || ids.includes(userId);
};

/** "Website › Design" for a subproject, plain name otherwise. */
export const projectLabel = (s: AppState, p: Project) => {
  const parent = p.parentId ? projectById(s, p.parentId) : undefined;
  return parent ? `${parent.name} › ${p.name}` : p.name;
};

/** Top-level projects, each followed by its subprojects. */
export function projectsInOrder(s: AppState, list: Project[] = s.projects) {
  const ids = new Set(list.map((p) => p.id));
  const tops = list.filter((p) => !p.parentId || !ids.has(p.parentId));
  return tops.flatMap((p) => [p, ...list.filter((c) => c.parentId === p.id)]);
}

/** Admins manage every project; a manager manages the ones they created. */
export function canManageProject(me: User, p: Project) {
  return me.role === "admin" || (me.role === "manager" && p.createdById === me.id);
}

/** Everyone reads meetings; the person who added one, managers and admins can change it. */
export const canEditMeeting = (me: User, m: Meeting) => m.createdById === me.id || isManagerish(me);
export const canDeleteMeeting = (me: User, m: Meeting) => m.createdById === me.id || me.role === "admin";
export const canRemoveMeetingFile = (me: User, m: Meeting, f: MeetingFile) => f.uploadedById === me.id || canDeleteMeeting(me, m);

export const sumMin = (entries: TimeEntry[]) => entries.reduce((a, e) => a + e.durationMin, 0);

export function entriesFor(s: AppState, userIds: string[], dates?: string[]) {
  const us = new Set(userIds);
  const ds = dates ? new Set(dates) : null;
  return s.entries.filter((e) => us.has(e.userId) && (!ds || ds.has(e.date)));
}

export function loggedByTask(s: AppState) {
  const m = new Map<string, number>();
  for (const e of s.entries) m.set(e.taskId, (m.get(e.taskId) ?? 0) + e.durationMin);
  return m;
}

export const unavailableOn = (s: AppState, userId: string, date: string) => s.unavailability.filter((u) => u.userId === userId && u.date === date);

export function unavailabilityLabel(u: { kind: "full" | "half" | "hours"; from?: string; to?: string }) {
  return u.kind === "full" ? "Full day" : u.kind === "half" ? "Half day" : `${u.from}–${u.to}`;
}

export const isOverdue = (t: Task, today: string) => t.status !== "done" && t.dueDate < today;

export function timesheetFor(s: AppState, userId: string, weekStart: string) {
  return s.timesheets.find((t) => t.userId === userId && t.weekStart === weekStart);
}

export function sheetStatus(s: AppState, userId: string, weekStart: string): TimesheetStatus {
  return timesheetFor(s, userId, weekStart)?.status ?? "draft";
}

/** Entries in a submitted/approved week are locked until a manager rejects the sheet. */
export function isDateLocked(s: AppState, userId: string, date: string) {
  const st = sheetStatus(s, userId, weekStartOf(date));
  return st === "submitted" || st === "approved";
}

/** Tasks due within the week: how many are done. */
export function weekCompletion(s: AppState, userIds: string[], weekStart: string) {
  const end = shiftISO(weekStart, 6);
  const us = new Set(userIds);
  const due = s.tasks.filter((t) => us.has(t.assigneeId) && t.dueDate >= weekStart && t.dueDate <= end);
  const done = due.filter((t) => t.status === "done").length;
  return { done, total: due.length, pct: pct(done, due.length) };
}


export function overrunRatio(task: Task, loggedMin: number) {
  return task.estimateHours ? loggedMin / 60 / task.estimateHours : 0;
}

/**
 * Tasks a member can start a timer on, in the order they should see them:
 * what they planned in check-ins (for today or earlier, then tomorrow), then assigned work by due date.
 */
export function startableTasks(s: AppState, userId: string, today: string) {
  const open = s.tasks.filter((t) => t.assigneeId === userId && t.status !== "done");
  const planned = open.filter((t) => t.plannedFor).sort((a, b) => a.plannedFor!.localeCompare(b.plannedFor!));
  const week = open.filter((t) => !t.plannedFor && t.plannedWeek).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const rest = open.filter((t) => !t.plannedFor && !t.plannedWeek).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return [...planned, ...week, ...rest].map((task) => ({
    task,
    label: task.plannedFor ? (task.plannedFor <= today ? "Planned for today" : "Planned for tomorrow") : task.plannedWeek ? "This week" : null,
  }));
}
