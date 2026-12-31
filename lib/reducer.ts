/**
 * Every change to CLOCKIT data is an action applied by this reducer.
 *
 * The same code runs twice: in the browser, for an instant optimistic update, and on the
 * server, where the result is saved to the database. The server is the source of truth and
 * these permission checks are what actually protect the data. Ids come from a seed the
 * browser sends with the action, so both sides create the same ids.
 */
import { normalizeUsername, usernameProblem } from "./auth";
import { canChangeTask, canDeleteMeeting, canDeleteTask, canEditMeeting, canEditTask, canManageProject, canRemoveMeetingFile, canWorkOnTask, isOnProject, joinableMembers, projectById, taskById, userById } from "./selectors";
import type { ActiveTimer, AppState, AuditLog, Meeting, MeetingFile, PausedTimer, Project, Settings, Task, TimeEntry, TimesheetStatus, Unavailability, User } from "./types";
import { nextWorkday, shiftISO, toISODate, todayISO, updateWeekOf, weekStartOf } from "./utils";

export class ActionError extends Error {}

type AuditInput = Omit<AuditLog, "id" | "at" | "actorId">;

let seed = "x";
let seq = 0;
/** Deterministic id: identical in the browser and on the server for the same action. */
const nid = (prefix: string) => `${prefix}_${seed}${seq++ ? seq : ""}`;

const fail = (msg: string): never => {
  throw new ActionError(msg);
};

const me = (s: AppState) => userById(s, s.currentUserId) ?? fail("Your account was not found.");
const adminOnly = (s: AppState) => me(s).role === "admin" || fail("Only an admin can do this.");

function log(s: AppState, entry: AuditInput): AppState {
  return { ...s, audit: [{ id: nid("a"), at: new Date().toISOString(), actorId: s.currentUserId, ...entry }, ...s.audit].slice(0, 500) };
}

/** Newest first, one row per task. */
function pushPaused(list: PausedTimer[], t: ActiveTimer): PausedTimer[] {
  return [{ taskId: t.taskId, note: t.note, billable: t.billable, pausedAt: new Date().toISOString() }, ...list.filter((p) => p.taskId !== t.taskId)];
}

function timerToEntry(s: AppState, userId: string): TimeEntry | null {
  const t = s.timers[userId];
  if (!t) return null;
  const task = taskById(s, t.taskId);
  const end = new Date();
  const start = new Date(t.startedAt);
  return {
    id: nid("te"),
    userId,
    taskId: t.taskId,
    projectId: task?.projectId ?? "",
    date: toISODate(start),
    start: start.toISOString(),
    end: end.toISOString(),
    durationMin: Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000)),
    note: t.note,
    billable: t.billable,
    source: "timer",
  };
}

function workableTask(s: AppState, taskId: string) {
  const task = taskById(s, taskId) ?? fail("That task no longer exists.");
  if (!canWorkOnTask(s, me(s), task)) fail("You can only log time on your own tasks.");
  return task;
}

/** Members and interns only get tasks on projects they're on; managers and admins can take any. */
function checkProjectPeople(s: AppState, task: Pick<Task, "projectId" | "assigneeId">) {
  const p = projectById(s, task.projectId) ?? fail("Pick a project.");
  const u = userById(s, task.assigneeId) ?? fail("That person no longer exists.");
  if ((u.role === "employee" || u.role === "intern") && !isOnProject(s, p, u.id))
    fail(`${u.name} isn't on ${p.name}. Add them to the project's people first (Projects → People).`);
}

/** Project fields anyone may send: clean people list, and a parent that is a top-level project. */
function cleanProject(s: AppState, id: string | undefined, patch: Partial<Project>): Partial<Project> {
  const { id: _id, createdById: _c, ...safe } = patch;
  if (safe.memberIds !== undefined) safe.memberIds = [...new Set((safe.memberIds ?? []).map(String))].filter((u) => s.users.some((x) => x.id === u));
  if (safe.parentId !== undefined) {
    if (!safe.parentId) safe.parentId = undefined;
    else {
      const parent = projectById(s, safe.parentId) ?? fail("That main project no longer exists.");
      if (parent.id === id) fail("A project can't be inside itself.");
      if (parent.parentId) fail("Subprojects can't have their own subprojects.");
      if (id && s.projects.some((x) => x.parentId === id)) fail("This project has subprojects, so it can't become a subproject.");
      if (!canManageProject(me(s), parent)) fail(`Only an admin or the manager who created ${parent.name} can add subprojects to it.`);
    }
  }
  return safe;
}

type MeetingInput = Pick<Meeting, "title" | "client" | "projectId" | "date" | "time" | "attendees" | "brief">;

function cleanMeeting(s: AppState, m: Partial<MeetingInput>): Partial<Meeting> {
  const out: Partial<Meeting> = {};
  if (m.title !== undefined) out.title = String(m.title).trim().slice(0, 200) || fail("A meeting needs a title.");
  if (m.client !== undefined) out.client = String(m.client).trim().slice(0, 200);
  if (m.projectId !== undefined) out.projectId = m.projectId && projectById(s, String(m.projectId)) ? String(m.projectId) : undefined;
  if (m.date !== undefined) out.date = /^\d{4}-\d{2}-\d{2}$/.test(String(m.date)) ? String(m.date) : fail("Pick the meeting date.");
  if (m.time !== undefined) out.time = /^\d{2}:\d{2}$/.test(String(m.time)) ? String(m.time) : undefined;
  if (m.attendees !== undefined) out.attendees = String(m.attendees).slice(0, 1000);
  if (m.brief !== undefined) out.brief = String(m.brief).slice(0, 20000);
  return out;
}

const meetingOf = (s: AppState, id: string) => s.meetings.find((m) => m.id === id) ?? fail("That meeting no longer exists.");

/** A team is one manager plus the people reporting to them; give each new manager their own. */
function ensureTeamFor(s: AppState, user: User): AppState {
  if (user.role !== "manager" || s.teams.some((t) => t.managerId === user.id)) return s;
  return { ...s, teams: [...s.teams, { id: nid("t"), name: `${user.name.split(" ")[0]}'s team`, managerId: user.id }] };
}

const handlers = {
  updateEntry: (s: AppState, id: string, patch: Partial<Pick<TimeEntry, "note">>) => {
    const e = s.entries.find((x) => x.id === id) ?? fail("That time entry no longer exists.");
    if (e.userId !== s.currentUserId) fail("You can only edit your own time.");
    return { ...s, entries: s.entries.map((x) => (x.id === id ? { ...x, note: String(patch.note ?? x.note) } : x)) };
  },

  /** Timesheet-grid edit: make the user's total for a task on a day equal `minutes`. */
  setCellMinutes: (s: AppState, taskId: string, date: string, minutes: number) => {
    workableTask(s, taskId);
    if (!(minutes >= 0 && minutes <= 24 * 60)) fail("A day can't have more than 24 hours.");
    const mine = s.currentUserId;
    const cell = s.entries.filter((e) => e.userId === mine && e.taskId === taskId && e.date === date);
    const diff = minutes - cell.reduce((a, e) => a + e.durationMin, 0);
    if (diff === 0) return s;
    let next: AppState;
    if (diff > 0) {
      const task = taskById(s, taskId);
      const entry: TimeEntry = { id: nid("te"), userId: mine, taskId, projectId: task?.projectId ?? "", date, durationMin: diff, note: "", billable: false, source: "manual" };
      next = { ...s, entries: [...s.entries, entry] };
    } else {
      // shrink: take time off untimed manual entries first, then the latest timed ones
      let remove = -diff;
      const left = new Map<string, number>();
      for (const e of [...cell].sort((a, b) => (b.start ?? "~").localeCompare(a.start ?? "~"))) {
        if (remove <= 0) break;
        const take = Math.min(e.durationMin, remove);
        left.set(e.id, e.durationMin - take);
        remove -= take;
      }
      next = {
        ...s,
        entries: s.entries.flatMap((e) => {
          if (!left.has(e.id)) return [e];
          const d = left.get(e.id)!;
          if (d <= 0) return [];
          return [{ ...e, durationMin: d, end: e.start ? new Date(Date.parse(e.start) + d * 60_000).toISOString() : e.end }];
        }),
      };
    }
    return log(next, { action: "timesheet.edit", entity: "time_entry", detail: `Set "${taskById(s, taskId)?.title}" on ${date} to ${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}` });
  },

  /**
   * Start (or continue) a timer. If another task is running it is saved and moved to the
   * paused list, so it can be continued later; the started task leaves the paused list.
   */
  startTimer: (s: AppState, taskId: string, note: string, billable: boolean) => {
    const task = workableTask(s, taskId);
    const mine = s.currentUserId;
    const running = s.timers[mine];
    const prevEntry = timerToEntry(s, mine);
    let paused = (s.paused[mine] ?? []).filter((p) => p.taskId !== taskId);
    if (running && running.taskId !== taskId) paused = pushPaused(paused, running);
    return log(
      {
        ...s,
        entries: prevEntry ? [...s.entries, prevEntry] : s.entries,
        timers: { ...s.timers, [mine]: { userId: mine, taskId, note: String(note ?? ""), billable: !!billable, startedAt: new Date().toISOString() } },
        paused: { ...s.paused, [mine]: paused },
      },
      { action: "timer.start", entity: "task", entityId: taskId, detail: `Started timer on "${task.title}"` },
    );
  },

  /** Save the running time and keep the task in the paused list to continue later. */
  pauseTimer: (s: AppState) => {
    const mine = s.currentUserId;
    const running = s.timers[mine];
    if (!running) return s;
    const timers = { ...s.timers };
    delete timers[mine];
    return log(
      { ...s, timers, entries: [...s.entries, timerToEntry(s, mine)!], paused: { ...s.paused, [mine]: pushPaused(s.paused[mine] ?? [], running) } },
      { action: "timer.pause", entity: "time_entry", detail: `Paused timer on "${taskById(s, running.taskId)?.title}"` },
    );
  },

  /** Save the running time and finish: the task is not kept in the paused list. */
  stopTimer: (s: AppState) => {
    const mine = s.currentUserId;
    const running = s.timers[mine];
    if (!running) return s;
    const timers = { ...s.timers };
    delete timers[mine];
    return log(
      {
        ...s,
        timers,
        entries: [...s.entries, timerToEntry(s, mine)!],
        paused: { ...s.paused, [mine]: (s.paused[mine] ?? []).filter((p) => p.taskId !== running.taskId) },
      },
      { action: "timer.stop", entity: "time_entry", detail: `Finished timer on "${taskById(s, running.taskId)?.title}"` },
    );
  },

  dismissPaused: (s: AppState, taskId: string) => ({
    ...s,
    paused: { ...s.paused, [s.currentUserId]: (s.paused[s.currentUserId] ?? []).filter((p) => p.taskId !== taskId) },
  }),

  discardTimer: (s: AppState) => {
    const timers = { ...s.timers };
    delete timers[s.currentUserId];
    return { ...s, timers };
  },

  updateTimer: (s: AppState, patch: { note?: string }) => {
    const t = s.timers[s.currentUserId];
    return t ? { ...s, timers: { ...s.timers, [s.currentUserId]: { ...t, note: String(patch.note ?? t.note) } } } : s;
  },

  addEntry: (s: AppState, e: Omit<TimeEntry, "id" | "userId">) => {
    const task = workableTask(s, e.taskId);
    if (!(e.durationMin > 0 && e.durationMin <= 24 * 60)) fail("Enter between 1 minute and 24 hours.");
    const entry: TimeEntry = { ...e, projectId: task.projectId, billable: false, source: "manual", id: nid("te"), userId: s.currentUserId };
    return log({ ...s, entries: [...s.entries, entry] }, { action: "time.add", entity: "time_entry", detail: `Added ${Math.round(e.durationMin)}m manually on "${task.title}" (${e.date})` });
  },

  createTask: (s: AppState, t: Omit<Task, "id" | "createdAt" | "createdById">) => {
    const task: Task = { ...t, title: String(t.title ?? "").trim().slice(0, 200), id: nid("tk"), createdAt: new Date().toISOString(), createdById: s.currentUserId };
    if (!task.title) fail("A task needs a title.");
    if (!canChangeTask(s, me(s), task)) fail("You can only assign tasks to yourself or people on your team.");
    checkProjectPeople(s, task);
    const self = task.assigneeId === s.currentUserId;
    return log(
      { ...s, tasks: [...s.tasks, task] },
      { action: self ? "task.create" : "task.assign", entity: "task", detail: self ? `Added own task "${task.title}"` : `Assigned "${task.title}" to ${userById(s, t.assigneeId)?.name}` },
    );
  },

  deleteTask: (s: AppState, id: string) => {
    const t = taskById(s, id) ?? fail("That task no longer exists.");
    if (!canDeleteTask(s, me(s), t)) fail("Only the person who assigned this task can delete it.");
    // its logged time goes with it, unless that time is already on a submitted or approved timesheet
    const logged = s.entries.filter((e) => e.taskId === id);
    if (logged.some((e) => s.timesheets.some((ts) => ts.userId === e.userId && ts.weekStart === weekStartOf(e.date) && ts.status !== "rejected" && ts.status !== "draft")))
      fail("Time on this task is on a submitted timesheet, so it can't be deleted. Mark it Done instead.");
    if (Object.values(s.timers).some((x) => x?.taskId === id)) fail("A timer is running on this task. Stop it first.");
    const drop = (ids: string[]) => ids.filter((x) => x !== id);
    return log(
      {
        ...s,
        tasks: s.tasks.filter((x) => x.id !== id),
        entries: s.entries.filter((e) => e.taskId !== id),
        paused: Object.fromEntries(Object.entries(s.paused).map(([u, list]) => [u, list.filter((p) => p.taskId !== id)])),
        plans: s.plans.map((p) => ({ ...p, taskIds: drop(p.taskIds) })),
        checkins: s.checkins.map((c) => ({ ...c, tomorrowTaskIds: drop(c.tomorrowTaskIds), weekTaskIds: drop(c.weekTaskIds) })),
      },
      { action: "task.delete", entity: "task", entityId: id, detail: `Deleted "${t.title}"` },
    );
  },

  updateTask: (s: AppState, id: string, patch: Partial<Task>) => {
    const t = taskById(s, id) ?? fail("That task no longer exists.");
    const statusOnly = Object.keys(patch).every((k) => k === "status");
    if (!canChangeTask(s, me(s), t) && !(statusOnly && canWorkOnTask(s, me(s), t))) fail("You can't change this task.");
    const { id: _id, createdById: _c, createdAt: _a, ...safe } = patch;
    const next: Task = { ...t, ...safe };
    if (patch.status === "done" && t.status !== "done") next.completedAt = new Date().toISOString();
    if (patch.status && patch.status !== "done") delete next.completedAt;
    if (!canChangeTask(s, me(s), next) && !statusOnly) fail("You can only assign tasks to people on your team.");
    if (next.projectId !== t.projectId || next.assigneeId !== t.assigneeId) checkProjectPeople(s, next);
    return log(
      {
        ...s,
        tasks: s.tasks.map((x) => (x.id === id ? next : x)),
        // a task moved to the right project takes its logged time with it
        entries: next.projectId !== t.projectId ? s.entries.map((e) => (e.taskId === id ? { ...e, projectId: next.projectId } : e)) : s.entries,
      },
      patch.status && statusOnly
        ? { action: "task.status", entity: "task", entityId: id, detail: `Changed "${t.title}" to ${patch.status.replace("_", " ")}` }
        : { action: "task.update", entity: "task", entityId: id, detail: `Updated "${t.title}"` },
    );
  },

  addUnavailability: (s: AppState, u: Omit<Unavailability, "id" | "userId">) =>
    log(
      { ...s, unavailability: [...s.unavailability, { ...u, id: nid("un"), userId: s.currentUserId }] },
      {
        action: "unavailability.add",
        entity: "unavailability",
        detail: `Marked unavailable on ${u.date} (${u.kind === "full" ? "full day" : u.kind === "half" ? "half day" : `${u.from}–${u.to}`})`,
      },
    ),

  /** Time off over a range of dates: one record per working day (weekends and days already marked are skipped). */
  addTimeOff: (s: AppState, t: { start: string; end: string; kind: Unavailability["kind"]; from?: string; to?: string; reason: string }) => {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    const start = String(t.start);
    const end = String(t.end || t.start);
    if (!iso.test(start) || !iso.test(end)) fail("Pick the dates.");
    if (end < start) fail("The end date is before the start date.");
    if (shiftISO(start, 92) < end) fail("Add up to 3 months at a time.");
    if (start < shiftISO(todayISO(), -31)) fail("You can only add time off from the last month onwards.");
    const kind = t.kind === "half" || t.kind === "hours" ? t.kind : "full";
    if (kind === "hours" && !(/^\d{2}:\d{2}$/.test(String(t.from)) && /^\d{2}:\d{2}$/.test(String(t.to)) && String(t.from) < String(t.to))) fail("The end time must be after the start time.");
    const mine = s.currentUserId;
    const days: string[] = [];
    for (let d = start; d <= end; d = shiftISO(d, 1)) {
      const wd = new Date(`${d}T12:00:00`).getDay();
      if (wd !== 0 && wd !== 6 && !s.unavailability.some((u) => u.userId === mine && u.date === d)) days.push(d);
    }
    if (!days.length) fail("Those days are weekends or already marked.");
    const reason = String(t.reason ?? "").slice(0, 300);
    const added: Unavailability[] = days.map((date) => ({ id: nid("un"), userId: mine, date, kind, ...(kind === "hours" ? { from: String(t.from), to: String(t.to) } : {}), reason }));
    const label = kind === "full" ? "full day" : kind === "half" ? "half day" : `${t.from}–${t.to}`;
    return log(
      { ...s, unavailability: [...s.unavailability, ...added] },
      { action: "unavailability.add", entity: "unavailability", detail: `Marked unavailable ${days.length === 1 ? `on ${days[0]}` : `${days[0]} to ${days[days.length - 1]} (${days.length} working days)`} (${label})${reason ? `: ${reason}` : ""}` },
    );
  },

  /** "Mark logout" on Home at the end of the day, after "Mark present". Allows updating checkout time later the same day. */
  markLogout: (s: AppState, date: string) => {
    const who = me(s);
    const d = String(date);
    const today = todayISO();
    if (d < shiftISO(today, -1) || d > shiftISO(today, 1)) fail("You can only mark logout for today.");
    const mark = s.attendance.find((a) => a.userId === who.id && a.date === d) ?? fail("Check in first.");
    return log(
      { ...s, attendance: s.attendance.map((a) => (a.id === mark.id ? { ...a, outAt: new Date().toISOString() } : a)) },
      { action: "attendance.logout", entity: "attendance", detail: `${who.name} checked out (${d})` },
    );
  },

  /** "Mark present" on Home: once a day, for all roles (Employee/Intern, Manager, Admin). `date` is the person's local date. */
  markPresent: (s: AppState, date: string) => {
    const who = me(s);
    const d = String(date);
    const today = todayISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < shiftISO(today, -1) || d > shiftISO(today, 1)) fail("You can only mark today's attendance.");
    if (s.attendance.some((a) => a.userId === who.id && a.date === d)) return s;
    return log(
      { ...s, attendance: [...s.attendance, { id: nid("at"), userId: who.id, date: d, at: new Date().toISOString() }] },
      { action: "attendance.present", entity: "attendance", detail: `${who.name} checked in (${d})` },
    );
  },

  /** Surya Shakti on Home: today's yoga count (default 3) plus how many more. Saving again updates the day. */
  logYoga: (s: AppState, date: string, count: number, more: number) => {
    const who = me(s);
    if (who.role === "admin") fail("Admins don't log Surya Shakti.");
    const d = String(date);
    const today = todayISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < shiftISO(today, -1) || d > shiftISO(today, 1)) fail("You can only log today's Surya Shakti.");
    const c = Math.floor(Number(count));
    const m = Math.floor(Number(more));
    if (!Number.isFinite(c) || c < 0 || c > 100) fail("Enter a count from 0 to 100.");
    if (!Number.isFinite(m) || m < 0 || m > 500) fail("Enter how many more, from 0 to 500.");
    const existing = (s.yoga ?? []).find((y) => y.userId === who.id && y.date === d);
    const entry = { id: existing?.id ?? nid("yg"), userId: who.id, date: d, count: c, more: m, at: new Date().toISOString() };
    return log(
      { ...s, yoga: existing ? s.yoga.map((y) => (y.id === existing.id ? entry : y)) : [...(s.yoga ?? []), entry] },
      { action: "yoga.log", entity: "yoga", detail: `${who.name} logged Surya Shakti ${c} + ${m} = ${c + m} (${d})` },
    );
  },

  removeUnavailability: (s: AppState, id: string) => {
    const u = s.unavailability.find((x) => x.id === id);
    if (!u) return s;
    if (u.userId !== s.currentUserId && me(s).role !== "admin") fail("You can only remove your own entries.");
    return log({ ...s, unavailability: s.unavailability.filter((x) => x.id !== id) }, { action: "unavailability.remove", entity: "unavailability", entityId: id, detail: "Removed an unavailability entry" });
  },

  saveCheckin: (s: AppState, c: { doneToday: string; blockers: string; weeklyUpdate: string }) => {
    const date = todayISO();
    const mine = s.currentUserId;
    const existing = s.checkins.find((x) => x.userId === mine && x.date === date);
    const tomorrowTaskIds = s.tasks.filter((t) => t.assigneeId === mine && t.plannedFor === nextWorkday(date)).map((t) => t.id);
    const weekTaskIds = s.tasks.filter((t) => t.assigneeId === mine && t.plannedWeek === weekStartOf(date)).map((t) => t.id);
    const record = {
      doneToday: String(c.doneToday ?? ""),
      blockers: String(c.blockers ?? ""),
      weeklyUpdate: String(c.weeklyUpdate ?? ""),
      tomorrowTaskIds,
      weekTaskIds,
      id: existing?.id ?? nid("ci"),
      userId: mine,
      date,
      submittedAt: new Date().toISOString(),
    };
    return log(
      { ...s, checkins: existing ? s.checkins.map((x) => (x.id === existing.id ? record : x)) : [...s.checkins, record] },
      { action: "checkin.submit", entity: "daily_checkin", detail: `Submitted daily check-in${c.blockers ? " (with blockers)" : ""}` },
    );
  },

  /** Weekly update page: how this week is going. Kept on the week's plan along with this week's tasks. */
  saveWeeklyUpdate: (s: AppState, note: string) => {
    const mine = s.currentUserId;
    const weekStart = updateWeekOf(todayISO());
    const existing = s.plans.find((p) => p.userId === mine && p.weekStart === weekStart);
    if (existing?.note) fail("This week's update is already submitted and can't be changed.");
    if (!String(note ?? "").trim()) fail("Write how the week is going first.");
    const taskIds = s.tasks.filter((t) => t.assigneeId === mine && t.plannedWeek === weekStart).map((t) => t.id);
    const plan = { ...existing, id: existing?.id ?? nid("wp"), userId: mine, weekStart, taskIds: [...new Set([...(existing?.taskIds ?? []), ...taskIds])], note: String(note ?? "").slice(0, 4000), updatedAt: new Date().toISOString() };
    return log(
      { ...s, plans: existing ? s.plans.map((p) => (p.id === existing.id ? plan : p)) : [...s.plans, plan] },
      { action: "weekly.update", entity: "weekly_plan", entityId: plan.id, detail: `Saved weekly update (week of ${weekStart})` },
    );
  },

  /** Called by the upload route once the PDF is stored: this week's weekly report (replaces an earlier one). */
  attachWeeklyReport: (s: AppState, f: Pick<MeetingFile, "id" | "name" | "type" | "size">) => {
    const mine = s.currentUserId;
    const weekStart = updateWeekOf(todayISO());
    const name = String(f.name).slice(0, 200);
    if (String(f.type) !== "application/pdf" && !/\.pdf$/i.test(name)) fail("The weekly report must be a PDF.");
    const report: MeetingFile = { id: String(f.id), name, type: "application/pdf", size: Number(f.size) || 0, uploadedById: mine, uploadedAt: new Date().toISOString() };
    const existing = s.plans.find((p) => p.userId === mine && p.weekStart === weekStart);
    if (existing?.note && existing.report) fail("This week's update is already submitted, so its report can't be replaced.");
    const plan = { ...(existing ?? { id: nid("wp"), userId: mine, weekStart, taskIds: [] }), report, updatedAt: report.uploadedAt };
    return log(
      { ...s, plans: existing ? s.plans.map((p) => (p.id === existing.id ? plan : p)) : [...s.plans, plan] },
      { action: "weekly.report", entity: "weekly_plan", entityId: plan.id, detail: `Attached weekly report "${name}" (week of ${weekStart})` },
    );
  },

  /** Remove the weekly report PDF from one of your own weeks. */
  removeWeeklyReport: (s: AppState, planId: string) => {
    const plan = s.plans.find((p) => p.id === planId && p.userId === s.currentUserId) ?? fail("That weekly update no longer exists.");
    if (!plan.report) return s;
    if (plan.note) fail("This week's update is already submitted, so its report can't be removed.");
    const { report, ...rest } = plan;
    return log(
      { ...s, plans: s.plans.map((p) => (p.id === planId ? rest : p)) },
      { action: "weekly.report.remove", entity: "weekly_plan", entityId: planId, detail: `Removed weekly report "${report.name}" (week of ${plan.weekStart})` },
    );
  },

  /**
   * Check-in planning: the member (or manager) creates their own task with the time it needs
   * and a deadline they propose. `day` = tomorrow's tasks, `week` = this week's tasks.
   * Managers can still change the deadline later from Tasks.
   */
  addPlannedTask: (s: AppState, title: string, scope: "day" | "week", estimateHours: number, dueDate: string, chosenProjectId?: string) => {
    const day = nextWorkday(todayISO());
    const mine = s.currentUserId;
    // the project they picked; without one, the project they worked on most recently
    const lastEntry = [...s.entries].filter((e) => e.userId === mine).sort((a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date))[0];
    const onIt = (id?: string) => {
      const p = projectById(s, id);
      return !!p && p.active && isOnProject(s, p, mine);
    };
    const projectId = chosenProjectId ? String(chosenProjectId) : [lastEntry?.projectId, ...s.tasks.filter((t) => t.assigneeId === mine).map((t) => t.projectId), ...s.projects.map((p) => p.id)].find(onIt) ?? s.projects.find((p) => p.active)?.id ?? "";
    const task: Task = {
      id: nid("tk"),
      title: String(title).slice(0, 200),
      description: "Added by the member in their daily check-in.",
      projectId,
      assigneeId: mine,
      createdById: mine,
      dueDate,
      estimateHours: Number(estimateHours) || 0,
      status: "todo",
      priority: "medium",
      createdAt: new Date().toISOString(),
      ...(scope === "day" ? { plannedFor: day } : { plannedWeek: updateWeekOf(todayISO()) }),
    };
    if (chosenProjectId) checkProjectPeople(s, task);
    return log(
      { ...s, tasks: [...s.tasks, task] },
      { action: "task.plan", entity: "task", detail: `Planned "${task.title}" (${task.estimateHours}h, due ${dueDate}) for ${scope === "day" ? "the next working day" : "this week"}` },
    );
  },

  updatePlannedTask: (s: AppState, taskId: string, patch: Partial<Pick<Task, "title" | "estimateHours" | "dueDate" | "projectId">>) => {
    const t = taskById(s, taskId) ?? fail("That task no longer exists.");
    if (t.assigneeId !== s.currentUserId && !canEditTask(s, me(s), t)) fail("You can only change your own planned tasks.");
    const safe: Partial<Task> = {};
    if (patch.title !== undefined) safe.title = String(patch.title).slice(0, 200);
    if (patch.estimateHours !== undefined) safe.estimateHours = Number(patch.estimateHours) || 0;
    if (patch.dueDate !== undefined) safe.dueDate = String(patch.dueDate);
    if (patch.projectId !== undefined && patch.projectId !== t.projectId) {
      safe.projectId = String(patch.projectId);
      checkProjectPeople(s, { ...t, ...safe });
      // time already logged on the task moves with it
    }
    return log(
      {
        ...s,
        tasks: s.tasks.map((x) => (x.id === taskId ? { ...x, ...safe } : x)),
        entries: safe.projectId ? s.entries.map((e) => (e.taskId === taskId ? { ...e, projectId: safe.projectId! } : e)) : s.entries,
      },
      {
        action: "task.update",
        entity: "task",
        entityId: taskId,
        detail: `Updated planned task "${safe.title ?? t.title}"${safe.dueDate ? ` (deadline ${safe.dueDate})` : ""}${safe.estimateHours ? ` (${safe.estimateHours}h)` : ""}`,
      },
    );
  },

  /** Remove a planned task again — only while no time has been logged on it. */
  removePlannedTask: (s: AppState, taskId: string) => {
    const t = taskById(s, taskId);
    if (!t) return s;
    if (t.assigneeId !== s.currentUserId && !canEditTask(s, me(s), t)) fail("You can only remove your own planned tasks.");
    if (s.entries.some((e) => e.taskId === taskId) || s.timers[s.currentUserId]?.taskId === taskId) return s;
    return log(
      {
        ...s,
        tasks: s.tasks.filter((x) => x.id !== taskId),
        paused: { ...s.paused, [s.currentUserId]: (s.paused[s.currentUserId] ?? []).filter((p) => p.taskId !== taskId) },
      },
      { action: "task.unplan", entity: "task", entityId: taskId, detail: `Removed planned task "${t.title}"` },
    );
  },

  submitTimesheet: (s: AppState, weekStart: string) => {
    const others = s.timesheets.filter((t) => !(t.userId === s.currentUserId && t.weekStart === weekStart));
    return log(
      { ...s, timesheets: [...others, { id: nid("ts"), userId: s.currentUserId, weekStart, status: "submitted", submittedAt: new Date().toISOString() }] },
      { action: "timesheet.submit", entity: "timesheet", detail: `Submitted timesheet for week of ${weekStart}` },
    );
  },

  reviewTimesheet: (s: AppState, userId: string, weekStart: string, status: Extract<TimesheetStatus, "approved" | "rejected">, comment?: string) => {
    const reviewer = me(s);
    if (!(reviewer.role === "admin" || (reviewer.role === "manager" && userById(s, userId)?.managerId === reviewer.id))) fail("Only their manager or an admin can review this timesheet.");
    if (status !== "approved" && status !== "rejected") fail("Unknown review result.");
    return log(
      {
        ...s,
        timesheets: s.timesheets.map((t) =>
          t.userId === userId && t.weekStart === weekStart ? { ...t, status, comment, reviewedById: s.currentUserId, reviewedAt: new Date().toISOString() } : t,
        ),
      },
      {
        action: status === "approved" ? "timesheet.approve" : "timesheet.reject",
        entity: "timesheet",
        detail: `${status === "approved" ? "Approved" : "Rejected"} ${userById(s, userId)?.name}'s timesheet (week of ${weekStart})${comment ? `: ${comment}` : ""}`,
      },
    );
  },

  addUser: (s: AppState, u: Omit<User, "id" | "passwordHash" | "passwordChanged">) => {
    adminOnly(s);
    const username = normalizeUsername(String(u.username ?? ""));
    const problem = usernameProblem(username, s.users);
    if (problem) fail(problem);
    const email = String(u.email ?? "").trim().toLowerCase();
    if (email && !/\S+@\S+\.\S+/.test(email)) fail("Enter a valid email, or leave it empty.");
    if (email && s.users.some((x) => x.email?.toLowerCase() === email)) fail("Someone already uses that email.");
    const user: User = { ...u, username, email, id: nid("u") };
    // a new manager leads a new team of their own
    const withUser = { ...s, users: [...s.users, user] };
    const next = ensureTeamFor(withUser, user);
    const team = next.teams.find((t) => t.managerId === user.id);
    return log(
      team ? { ...next, users: next.users.map((x) => (x.id === user.id ? { ...x, teamId: team.id } : x)) } : next,
      { action: "user.create", entity: "user", detail: `Added user ${user.name} (${user.role})` },
    );
  },

  /** Manager: bring a member the admin added (not yet on another manager's team) into your own team. */
  addToMyTeam: (s: AppState, userId: string) => {
    const lead = me(s);
    if (lead.role !== "manager") fail("Only managers can add people to their team.");
    const u = joinableMembers(s, lead).find((x) => x.id === userId) ?? fail("That person can't be added to your team.");
    const withTeam = ensureTeamFor(s, lead);
    const team = withTeam.teams.find((t) => t.managerId === lead.id)!;
    return log(
      { ...withTeam, users: withTeam.users.map((x) => (x.id === u.id ? { ...x, teamId: team.id, managerId: lead.id } : x)) },
      { action: "user.update", entity: "user", entityId: u.id, detail: `${lead.name} added ${u.name} to ${team.name}` },
    );
  },

  /** Admin: put someone back on the default password (they'll be asked to change it). */
  resetPassword: (s: AppState, userId: string) => {
    adminOnly(s);
    return log(
      { ...s, users: s.users.map((u) => (u.id === userId ? { ...u, passwordHash: undefined, passwordChanged: false } : u)) },
      { action: "user.password", entity: "user", entityId: userId, detail: `Reset ${userById(s, userId)?.name}'s password to the default` },
    );
  },

  updateUser: (s: AppState, id: string, patch: Partial<User>) => {
    adminOnly(s);
    if (id === s.currentUserId && (patch.role !== undefined || patch.active === false)) fail("You can't change your own role or deactivate yourself.");
    const { id: _id, passwordHash: _h, passwordChanged: _p, ...safe } = patch;
    if (safe.email !== undefined) safe.email = String(safe.email).trim().toLowerCase();
    if (safe.username !== undefined) {
      safe.username = normalizeUsername(String(safe.username));
      const problem = usernameProblem(safe.username, s.users, id);
      if (problem) fail(problem);
    }
    // moving someone to another team makes that team's manager their manager too; no team, no manager
    if (safe.teamId !== undefined && !("managerId" in safe)) {
      const lead = s.teams.find((t) => t.id === safe.teamId)?.managerId;
      if (lead && lead !== id) safe.managerId = lead;
      else if (!safe.teamId) safe.managerId = undefined;
    }
    let next: AppState = { ...s, users: s.users.map((u) => (u.id === id ? { ...u, ...safe } : u)) };
    next = ensureTeamFor(next, userById(next, id)!);
    return log(next, {
      action: "user.update",
      entity: "user",
      entityId: id,
      detail: `Updated ${userById(s, id)?.name}: ${Object.entries(safe).map(([k, v]) => `${k} → ${v}`).join(", ")}`,
    });
  },

  /** Admins and managers can start a project; admins change any project, managers the ones they made. */
  addProject: (s: AppState, p: Omit<Project, "id" | "createdById">) => {
    if (me(s).role !== "manager" && me(s).role !== "admin") fail("Only managers and admins can add projects.");
    if (!String(p.name ?? "").trim() || !String(p.code ?? "").trim()) fail("A project needs a name and a code.");
    const project = { ...p, ...cleanProject(s, undefined, p), id: nid("p"), createdById: s.currentUserId } as Project;
    const parent = projectById(s, project.parentId);
    return log(
      { ...s, projects: [...s.projects, project] },
      { action: "project.create", entity: "project", detail: parent ? `Created subproject ${p.name} under ${parent.name}` : `Created project ${p.name}` },
    );
  },

  updateProject: (s: AppState, id: string, patch: Partial<Project>) => {
    const p = s.projects.find((x) => x.id === id) ?? fail("That project no longer exists.");
    if (!canManageProject(me(s), p)) fail("Only an admin or the manager who created this project can change it.");
    const safe = cleanProject(s, id, patch);
    if (safe.name !== undefined && !String(safe.name).trim()) fail("A project needs a name.");
    if (safe.code !== undefined) {
      safe.code = String(safe.code).trim().toUpperCase().slice(0, 4);
      if (!safe.code) fail("A project needs a code.");
    }
    return log(
      { ...s, projects: s.projects.map((x) => (x.id === id ? { ...x, ...safe, id } : x)) },
      {
        action: "project.update",
        entity: "project",
        entityId: id,
        detail: safe.memberIds ? `Set the people on ${p.name} (${safe.memberIds.length ? safe.memberIds.map((u) => userById(s, u)?.name).join(", ") : "open to everyone"})` : `Updated project ${p.name}`,
      },
    );
  },

  /** Only an empty project can go; one with work on it is switched off instead. */
  deleteProject: (s: AppState, id: string) => {
    const p = s.projects.find((x) => x.id === id) ?? fail("That project no longer exists.");
    if (!canManageProject(me(s), p)) fail("Only an admin or the manager who created this project can delete it.");
    const subs = s.projects.filter((x) => x.parentId === id).length;
    if (subs) fail(`"${p.name}" has ${subs} subproject${subs === 1 ? "" : "s"}. Delete or move them first.`);
    const tasks = s.tasks.filter((t) => t.projectId === id).length;
    if (tasks) fail(`"${p.name}" still has ${tasks} task${tasks === 1 ? "" : "s"}. Move or delete them first, or switch the project off.`);
    if (s.entries.some((e) => e.projectId === id)) fail(`Time is logged on "${p.name}", so it can't be deleted. Switch it off instead.`);
    return log({ ...s, projects: s.projects.filter((x) => x.id !== id) }, { action: "project.delete", entity: "project", entityId: id, detail: `Deleted project ${p.name}` });
  },

  /** Anyone can add a client meeting. `id` may come from the browser so files can be attached right after. */
  addMeeting: (s: AppState, m: MeetingInput & { id?: string }) => {
    const id = m.id && /^mt_[a-z0-9]{6,24}$/.test(m.id) && !s.meetings.some((x) => x.id === m.id) ? m.id : nid("mt");
    const meeting = { title: "", client: "", date: todayISO(), attendees: "", brief: "", ...cleanMeeting(s, m), id, files: [], createdById: s.currentUserId, createdAt: new Date().toISOString() } as Meeting;
    if (!meeting.title) fail("A meeting needs a title.");
    return log({ ...s, meetings: [...s.meetings, meeting] }, { action: "meeting.create", entity: "meeting", entityId: id, detail: `Added client meeting "${meeting.title}"${meeting.client ? ` with ${meeting.client}` : ""}` });
  },

  updateMeeting: (s: AppState, id: string, patch: Partial<MeetingInput>) => {
    const m = meetingOf(s, id);
    if (!canEditMeeting(me(s), m)) fail("Only the person who added this meeting, a manager or an admin can change it.");
    const safe = cleanMeeting(s, patch);
    return log(
      { ...s, meetings: s.meetings.map((x) => (x.id === id ? { ...x, ...safe, updatedAt: new Date().toISOString() } : x)) },
      { action: "meeting.update", entity: "meeting", entityId: id, detail: `Updated client meeting "${safe.title ?? m.title}"` },
    );
  },

  deleteMeeting: (s: AppState, id: string) => {
    const m = meetingOf(s, id);
    if (!canDeleteMeeting(me(s), m)) fail("Only the person who added this meeting or an admin can delete it.");
    return log({ ...s, meetings: s.meetings.filter((x) => x.id !== id) }, { action: "meeting.delete", entity: "meeting", entityId: id, detail: `Deleted client meeting "${m.title}"` });
  },

  /** Called by the upload route once the file is stored. Anyone can add KT documents. */
  attachMeetingFile: (s: AppState, meetingId: string, f: Pick<MeetingFile, "id" | "name" | "type" | "size">) => {
    const m = meetingOf(s, meetingId);
    if (m.files.length >= 30) fail("A meeting can have up to 30 documents.");
    const file: MeetingFile = { id: String(f.id), name: String(f.name).slice(0, 200), type: String(f.type).slice(0, 100), size: Number(f.size) || 0, uploadedById: s.currentUserId, uploadedAt: new Date().toISOString() };
    return log(
      { ...s, meetings: s.meetings.map((x) => (x.id === meetingId ? { ...x, files: [...x.files, file] } : x)) },
      { action: "meeting.file", entity: "meeting", entityId: meetingId, detail: `Uploaded "${file.name}" to "${m.title}"` },
    );
  },

  removeMeetingFile: (s: AppState, meetingId: string, fileId: string) => {
    const m = meetingOf(s, meetingId);
    const f = m.files.find((x) => x.id === fileId) ?? fail("That document no longer exists.");
    if (!canRemoveMeetingFile(me(s), m, f)) fail("Only the person who uploaded it, the meeting's owner or an admin can remove this document.");
    return log(
      { ...s, meetings: s.meetings.map((x) => (x.id === meetingId ? { ...x, files: x.files.filter((y) => y.id !== fileId) } : x)) },
      { action: "meeting.file.remove", entity: "meeting", entityId: meetingId, detail: `Removed "${f.name}" from "${m.title}"` },
    );
  },

  updateSettings: (s: AppState, patch: Partial<Settings>) => {
    adminOnly(s);
    return log({ ...s, settings: { ...s.settings, ...patch } }, { action: "settings.update", entity: "settings", detail: `Updated settings: ${Object.keys(patch).join(", ")}` });
  },
};

type Handlers = typeof handlers;
export type ActionType = keyof Handlers;
export type Args<K extends ActionType> =Handlers[K] extends (s: AppState, ...a: infer A) => AppState ? A : never;

export type Action = { [K in ActionType]: { type: K; args: Args<K>; seed: string } }[ActionType];

export const isActionType = (t: unknown): t is ActionType => typeof t === "string" && Object.prototype.hasOwnProperty.call(handlers, t);

/** Apply one action as `actorId`. Throws ActionError when it isn't allowed. */
export function applyAction(state: AppState, actorId: string, action: Action): AppState {
  seed = /^[a-z0-9]{6,24}$/.test(action.seed) ? action.seed : Math.random().toString(36).slice(2, 12);
  seq = 0;
  const s = { ...state, currentUserId: actorId };
  const actor = me(s);
  if (!actor.active) fail("This account has been deactivated.");
  const fn = handlers[action.type] as (s: AppState, ...a: unknown[]) => AppState;
  if (!fn) fail("Unknown action.");
  return fn(s, ...(action.args as unknown[]));
}

export const newSeed = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 16);
