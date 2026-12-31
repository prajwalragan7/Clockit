import type {
  AppState,
  AuditLog,
  DailyCheckin,
  Priority,
  Project,
  Task,
  TaskStatus,
  TimeEntry,
  TimesheetApproval,
  User,
  WeeklyPlan,
} from "./types";
import { addDays, isWeekend, parseISODate, shiftISO, startOfWeek, toISODate } from "./utils";

export const STATE_VERSION = 6;

/** Deterministic PRNG so demo data looks the same on every reset. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTES = [
  "Implementation",
  "Code review feedback",
  "Pairing session",
  "Testing & fixes",
  "Research spike",
  "Docs update",
  "Stakeholder sync",
  "Refactoring",
  "",
];

const BLOCKERS = [
  "Waiting on API credentials from client",
  "Need design sign-off before continuing",
  "Flaky staging environment slowing tests",
  "Unclear acceptance criteria — need a quick call",
];

export function createSeed(now: Date = new Date()): AppState {
  const r = rng(20261023);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const d = (offset: number) => toISODate(addDays(today, offset));
  const ws = startOfWeek(today);
  const thisWeek = toISODate(ws);
  const lastWeek = toISODate(addDays(ws, -7));
  const twoWeeksAgo = toISODate(addDays(ws, -14));
  const todayISO = d(0);

  const users: User[] = [
    { id: "u_hannah", name: "Hannah Brooks", username: "hannah", email: "hannah.brooks@dsrglobal.com", role: "admin", teamId: "t_ops", title: "HR & Operations Admin", color: "#5f7f8f", weeklyCapacity: 40, active: true },
    { id: "u_priya", name: "Priya Nair", username: "priya", email: "priya.nair@dsrglobal.com", role: "manager", teamId: "t_eng", managerId: "u_hannah", title: "Engineering Manager", color: "#a8846a", weeklyCapacity: 40, active: true },
    { id: "u_arjun", name: "Arjun Mehta", username: "arjun", email: "arjun.mehta@dsrglobal.com", role: "employee", teamId: "t_eng", managerId: "u_priya", title: "Frontend Engineer", color: "#4f6355", weeklyCapacity: 40, active: true },
    { id: "u_sara", name: "Sara Kim", username: "sara", email: "sara.kim@dsrglobal.com", role: "employee", teamId: "t_eng", managerId: "u_priya", title: "Backend Engineer", color: "#b5634b", weeklyCapacity: 40, active: true },
  ];

  const teams = [
    { id: "t_eng", name: "Engineering", managerId: "u_priya" },
    { id: "t_ops", name: "Operations", managerId: "u_hannah" },
  ];

  const projects: Project[] = [
    { id: "p_cpr", name: "Client Portal Revamp", code: "CPR", color: "#5f7f8f", client: "Northwind Logistics", billable: true, active: true },
    { id: "p_mob", name: "Mobile App v2", code: "MOB", color: "#7d9283", client: "Northwind Logistics", billable: true, active: true },
    { id: "p_dat", name: "Data Platform", code: "DAT", color: "#c9a26b", client: "Contoso Retail", billable: true, active: true },
    { id: "p_brd", name: "Brand Refresh", code: "BRD", color: "#b88a8a", client: "Internal — Marketing", billable: false, active: true },
    { id: "p_int", name: "Internal Tools", code: "INT", color: "#8a8fb0", client: "Internal", billable: false, active: true },
  ];

  const managerOf = (uid: string) => users.find((u) => u.id === uid)?.managerId ?? "u_hannah";
  let taskSeq = 0;
  const T = (
    title: string,
    projectId: string,
    assigneeId: string,
    dueOffset: number,
    estimateHours: number,
    status: TaskStatus,
    priority: Priority,
    description = "",
  ): Task => {
    const task: Task = {
      id: `tk_${++taskSeq}`,
      title,
      description: description || `${title} for the ${projects.find((p) => p.id === projectId)?.name} project.`,
      projectId,
      assigneeId,
      createdById: managerOf(assigneeId),
      dueDate: d(dueOffset),
      estimateHours,
      status,
      priority,
      createdAt: `${d(dueOffset - 14 - Math.floor(r() * 5))}T09:00:00`,
    };
    if (status === "done") task.completedAt = `${d(Math.min(dueOffset, 0) - Math.floor(r() * 2))}T16:30:00`;
    return task;
  };

  const tasks: Task[] = [
    T("Redesign dashboard layout", "p_cpr", "u_arjun", -12, 16, "done", "high"),
    T("Implement responsive navigation", "p_cpr", "u_arjun", -5, 12, "done", "medium"),
    T("Build invoice history page", "p_cpr", "u_arjun", -2, 14, "in_progress", "high", "List, filter and download past invoices. Uses the Payments API v2 endpoints."),
    T("Accessibility audit fixes", "p_cpr", "u_arjun", 3, 10, "in_progress", "medium"),
    T("Dark mode support", "p_cpr", "u_arjun", 9, 12, "todo", "low"),
    T("Payments API v2 endpoints", "p_cpr", "u_sara", -10, 24, "done", "urgent"),
    T("Rate limiting middleware", "p_dat", "u_sara", -4, 8, "done", "medium"),
    T("Event ingestion pipeline", "p_dat", "u_sara", 2, 32, "in_progress", "high"),
    T("Migrate reports to read replica", "p_dat", "u_sara", -1, 10, "blocked", "high", "Move heavy reporting queries off the primary DB. Blocked on DBA access."),
    T("Schema docs for analytics team", "p_dat", "u_sara", 8, 6, "todo", "low"),
    T("Q4 roadmap planning", "p_int", "u_priya", 2, 8, "in_progress", "high"),
    T("Hiring loop: backend role", "p_int", "u_priya", -3, 6, "done", "medium"),
    T("Holiday calendar & policies", "p_int", "u_hannah", 6, 4, "todo", "low"),
  ];

  // ---- A year of history: one finished "monthly" task per person per month (before the current 3 weeks)
  const HISTORY_DAYS = 365;
  const RECENT_DAYS = 18; // the detailed, current tasks above cover this window
  const THEMES: Record<string, [string, string][]> = {
    u_arjun: [["Client portal features", "p_cpr"], ["UI polish & bug fixes", "p_cpr"], ["Mobile web screens", "p_mob"]],
    u_sara: [["Payments & billing APIs", "p_cpr"], ["Data pipeline work", "p_dat"], ["Performance tuning", "p_dat"]],
    u_priya: [["Team planning & 1:1s", "p_int"], ["Hiring & onboarding", "p_int"], ["Delivery reviews", "p_cpr"]],
  };
  const history: Task[] = [];
  const firstDay = d(-HISTORY_DAYS);
  const lastHistoryDay = d(-RECENT_DAYS - 1);
  for (const user of users.filter((u) => THEMES[u.id])) {
    for (let k = 0; k <= 12; k++) {
      const mStart = toISODate(new Date(today.getFullYear(), today.getMonth() - k, 1));
      const mEnd = toISODate(new Date(today.getFullYear(), today.getMonth() - k + 1, 0));
      const from = mStart < firstDay ? firstDay : mStart;
      const to = mEnd > lastHistoryDay ? lastHistoryDay : mEnd;
      if (from > to) continue;
      const [theme, projectId] = THEMES[user.id][k % THEMES[user.id].length];
      const month = parseISODate(mStart).toLocaleDateString("en-US", { month: "short", year: "numeric" });
      history.push({
        id: `tk_h_${user.id}_${k}`,
        title: `${theme} — ${month}`,
        description: `Monthly work stream for ${month}.`,
        projectId,
        assigneeId: user.id,
        createdById: user.managerId ?? user.id,
        dueDate: to,
        estimateHours: 0, // calibrated from logged time below
        status: "done",
        priority: "medium",
        createdAt: `${from}T09:00:00`,
        completedAt: `${to}T17:00:00`,
      });
    }
  }
  tasks.push(...history);

  // ---- Time entries: a year of weekdays (admins don't track their own time)
  const entries: TimeEntry[] = [];
  let entrySeq = 0;
  const projectBillable = (pid: string) => projects.find((p) => p.id === pid)?.billable ?? false;

  for (const user of users.filter((u) => u.role !== "admin")) {
    const userTasks = tasks.filter((t) => t.assigneeId === user.id && !t.id.startsWith("tk_h_"));
    const userHistory = history.filter((t) => t.assigneeId === user.id);
    if (!userTasks.length) continue;
    // one week of annual leave somewhere in the year, plus the odd day off
    const leaveStart = -300 + Math.floor(r() * 240);
    for (let off = -HISTORY_DAYS; off <= 0; off++) {
      const date = d(off);
      if (isWeekend(date)) continue;
      if (off >= leaveStart && off < leaveStart + 7) continue;
      if (r() < 0.04) continue;
      const active =
        off < -RECENT_DAYS
          ? userHistory.filter((t) => t.createdAt.slice(0, 10) <= date && t.dueDate >= date)
          : userTasks.filter((t) => t.createdAt.slice(0, 10) <= date && (!t.completedAt || t.completedAt.slice(0, 10) >= date));
      const pool = active.length ? active : off < -RECENT_DAYS ? userHistory : userTasks;
      if (!pool.length) continue;
      const base = user.role === "employee" ? 420 + Math.floor(r() * 7) * 15 : user.role === "manager" ? 240 + Math.floor(r() * 6) * 15 : 180 + Math.floor(r() * 5) * 15;
      // Today: only time that has already happened (one block from 9:00 that ends before "now")
      const sinceNine = Math.floor((now.getTime() - new Date(`${date}T09:00:00`).getTime()) / 60_000) - 10;
      if (off === 0 && sinceNine < 30) continue;
      const target = off === 0 ? Math.min(base, Math.floor(sinceNine / 15) * 15) : base;
      const chunks = off === 0 ? 1 : pool.length > 1 && target > 240 ? (r() < 0.5 ? 2 : 3) : 1;
      let remaining = target;
      let cursor = new Date(`${date}T09:00:00`);
      for (let i = 0; i < chunks; i++) {
        const dur = i === chunks - 1 ? remaining : Math.max(60, Math.round((remaining / (chunks - i)) * (0.7 + r() * 0.6) / 15) * 15);
        remaining -= dur;
        const task = pool[Math.floor(r() * pool.length)];
        const start = new Date(cursor);
        const end = new Date(start.getTime() + dur * 60_000);
        entries.push({
          id: `te_${++entrySeq}`,
          userId: user.id,
          taskId: task.id,
          projectId: task.projectId,
          date,
          start: start.toISOString(),
          end: end.toISOString(),
          durationMin: dur,
          note: NOTES[Math.floor(r() * NOTES.length)],
          billable: projectBillable(task.projectId),
          source: r() < 0.7 ? "timer" : "manual",
        });
        cursor = new Date(end.getTime() + (i === 0 ? 60 : 15) * 60_000);
      }
    }
  }

  // ---- Calibrate estimates against generated time so most tasks look realistic
  const OVERRUN = new Set(["Build invoice history page", "Migrate reports to read replica"]);
  for (const t of tasks) {
    const loggedH = entries.filter((e) => e.taskId === t.id).reduce((a, e) => a + e.durationMin, 0) / 60;
    if (!loggedH) continue;
    const ratio = OVERRUN.has(t.title) ? 1.35 + r() * 0.3 : t.status === "done" ? 0.8 + r() * 0.35 : 0.35 + r() * 0.5;
    t.estimateHours = Math.max(2, Math.round(loggedH / ratio));
  }

  // ---- Daily check-ins
  const checkins: DailyCheckin[] = [];
  let ciSeq = 0;
  for (const user of users.filter((u) => u.role !== "admin")) {
    const userTasks = tasks.filter((t) => t.assigneeId === user.id);
    for (let off = -18; off <= 0; off++) {
      const date = d(off);
      if (isWeekend(date)) continue;
      // check-ins happen at the end of the day, so today's isn't in yet
      if (off === 0 || r() < 0.08) continue;
      const open = userTasks.filter((t) => t.status !== "done" || (t.completedAt ?? "") >= date);
      const a = open[Math.floor(r() * open.length)] ?? userTasks[0];
      const b = open[Math.floor(r() * open.length)] ?? userTasks[0];
      const blocked = userTasks.find((t) => t.status === "blocked");
      checkins.push({
        id: `ci_${++ciSeq}`,
        userId: user.id,
        date,
        doneToday: `Progressed "${a.title}". Reviewed open PRs and replied to comments.`,
        tomorrowTaskIds: [],
        weekTaskIds: [],
        blockers: blocked && off > -4 ? "Waiting on DBA access for the read replica" : r() < 0.12 ? BLOCKERS[Math.floor(r() * BLOCKERS.length)] : "",
        weeklyUpdate: parseISODate(date).getDay() === 5 ? `Good week — moved "${b.title}" forward; next week I'll focus on closing it out.` : "",
        submittedAt: `${date}T17:${String(5 + Math.floor(r() * 40)).padStart(2, "0")}:00`,
      });
    }
  }

  // ---- Tasks members typed into yesterday's check-in ("tomorrow's tasks") — they show up in Start working today
  let prevDay = shiftISO(todayISO, -1);
  while (isWeekend(prevDay)) prevDay = shiftISO(prevDay, -1);
  for (const [uid, titles] of [
    ["u_arjun", [["Fix date filter on invoice list", "p_cpr"], ["Reply to design review comments", "p_cpr"]]],
    ["u_sara", [["Write rollback script for replica migration", "p_dat"]]],
  ] as const) {
    const ids: string[] = [];
    for (const [title, projectId] of titles) {
      const t = T(title, projectId, uid, 0, 2, "todo", "medium", "Added by the member in their daily check-in.");
      t.createdById = uid;
      t.createdAt = `${prevDay}T17:20:00`;
      t.plannedFor = todayISO;
      tasks.push(t);
      ids.push(t.id);
    }
    const ci = checkins.find((c) => c.userId === uid && c.date === prevDay);
    if (ci) ci.tomorrowTaskIds = ids;
  }

  // ---- Weekly plans (planned tasks per week)
  const plans: WeeklyPlan[] = [];
  for (const user of users.filter((u) => u.role !== "admin")) {
    for (const wk of [lastWeek, thisWeek]) {
      const wkEnd = toISODate(addDays(new Date(`${wk}T00:00:00`), 6));
      const ids = tasks
        .filter((t) => t.assigneeId === user.id && t.dueDate >= wk && t.dueDate <= wkEnd)
        .map((t) => t.id);
      const extra = tasks
        .filter((t) => t.assigneeId === user.id && wk === thisWeek && t.status === "in_progress" && !ids.includes(t.id))
        .map((t) => t.id);
      const taskIds = [...ids, ...extra].slice(0, 5);
      if (taskIds.length) plans.push({ id: `wp_${user.id}_${wk}`, userId: user.id, weekStart: wk, taskIds });
    }
  }

  // ---- Timesheet approvals
  const timesheets: TimesheetApproval[] = [];
  for (const user of users.filter((u) => u.role !== "admin")) {
    const approver = user.managerId ?? "u_hannah";
    timesheets.push({
      id: `ts_${user.id}_${twoWeeksAgo}`,
      userId: user.id,
      weekStart: twoWeeksAgo,
      status: "approved",
      submittedAt: `${toISODate(addDays(new Date(`${twoWeeksAgo}T00:00:00`), 4))}T17:10:00`,
      reviewedById: approver,
      reviewedAt: `${toISODate(addDays(new Date(`${twoWeeksAgo}T00:00:00`), 7))}T10:00:00`,
    });
    const pending = user.id === "u_arjun";
    timesheets.push({
      id: `ts_${user.id}_${lastWeek}`,
      userId: user.id,
      weekStart: lastWeek,
      status: pending ? "submitted" : "approved",
      submittedAt: `${toISODate(addDays(new Date(`${lastWeek}T00:00:00`), 4))}T17:20:00`,
      ...(pending
        ? {}
        : {
            reviewedById: approver,
            reviewedAt: `${toISODate(addDays(new Date(`${lastWeek}T00:00:00`), 7))}T11:00:00`,
          }),
    });
  }

  const audit: AuditLog[] = [
    { id: "a_1", at: `${d(-1)}T17:40:00`, actorId: "u_priya", action: "timesheet.approve", entity: "timesheet", detail: "Approved Sara Kim's timesheet" },
    { id: "a_2", at: `${d(-2)}T09:05:00`, actorId: "u_priya", action: "task.assign", entity: "task", entityId: "tk_4", detail: "Assigned \"Accessibility audit fixes\" to Arjun Mehta" },
    { id: "a_4", at: `${d(-2)}T10:12:00`, actorId: "u_hannah", action: "project.create", entity: "project", entityId: "p_int", detail: "Created project Internal Tools" },
    { id: "a_5", at: `${d(-3)}T14:30:00`, actorId: "u_sara", action: "task.status", entity: "task", entityId: "tk_9", detail: "Changed \"Migrate reports to read replica\" to Blocked" },
  ];

  return {
    version: STATE_VERSION,
    seededOn: todayISO,
    currentUserId: "u_arjun",
    users,
    teams,
    projects,
    tasks,
    entries,
    timers: {},
    paused: {},
    // Sara has a half day later this week (or next, if the week is nearly over)
    attendance: [],
    yoga: [],
    meetings: [],
    unavailability: [
      {
        id: "un_1",
        userId: "u_sara",
        date: toISODate(addDays(ws, today.getDay() >= 4 || today.getDay() === 0 ? 10 : 3)),
        kind: "half",
        reason: "Doctor's appointment",
      },
    ],
    checkins,
    plans,
    timesheets,
    audit,
    settings: {
      companyName: "DSR Global Solutions",
      ssoProvider: "microsoft",
      workdayHours: 8,
      overrunThreshold: 1.25,
      checkinReminder: "09:00",
      checkoutReminder: "17:00",
      weeklySummaryDay: "Friday",
      channels: { email: true, slack: false, teams: true },
    },
  };
}
