export type Role = "employee" | "intern" | "manager" | "admin";
export type TaskStatus = "todo" | "in_progress" | "blocked" | "done";
export type Priority = "low" | "medium" | "high" | "urgent";
export type TimesheetStatus = "draft" | "submitted" | "approved" | "rejected";

export interface User {
  id: string;
  name: string;
  /** What they sign in with; set by the admin. Lowercase, unique. */
  username: string;
  /** Optional contact email ("" when not given). */
  email: string;
  role: Role;
  teamId: string;
  managerId?: string;
  title: string;
  color: string;
  weeklyCapacity: number;
  active: boolean;
  /** Hash of the person's own password; absent = still on the default password. Server only. */
  passwordHash?: string;
  /** What the browser sees instead of the hash: has this person set their own password? */
  passwordChanged?: boolean;
}

export interface Team {
  id: string;
  name: string;
  managerId: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  color: string;
  client: string;
  billable: boolean;
  active: boolean;
  /** Who made it; a manager can edit or delete projects they created. */
  createdById?: string;
  /** People working on it; tasks on it go to these people. Empty = open to everyone. Change any time. */
  memberIds?: string[];
  /** Set on a subproject: the project it belongs to (one level only). */
  parentId?: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  projectId: string;
  assigneeId: string;
  createdById: string;
  dueDate: string; // YYYY-MM-DD
  estimateHours: number;
  status: TaskStatus;
  priority: Priority;
  createdAt: string;
  completedAt?: string;
  /** Set when a member added this task themselves in a daily check-in: the day they plan to do it. */
  plannedFor?: string;
  /** Set when a member listed this task under "This week's tasks" in a check-in: that week's Monday. */
  plannedWeek?: string;
}

export interface TimeEntry {
  id: string;
  userId: string;
  taskId: string;
  projectId: string;
  date: string; // YYYY-MM-DD
  start?: string; // ISO datetime
  end?: string;
  durationMin: number;
  note: string;
  billable: boolean;
  source: "timer" | "manual";
}

export interface ActiveTimer {
  userId: string;
  taskId: string;
  startedAt: string;
  note: string;
  billable: boolean;
}

/** A task whose timer was paused (or switched away from) and can be continued later. */
export interface PausedTimer {
  taskId: string;
  note: string;
  billable: boolean;
  pausedAt: string;
}

export interface DailyCheckin {
  id: string;
  userId: string;
  date: string;
  doneToday: string;
  /** Tasks the member created for the next working day in this check-in. */
  tomorrowTaskIds: string[];
  /** Tasks the member listed for the current week, with time needed and a deadline. */
  weekTaskIds: string[];
  blockers: string;
  weeklyUpdate: string;
  submittedAt: string;
}

/** Time a member can't work in a given week (leave, appointment…), entered in the daily check-in. */
export interface Unavailability {
  id: string;
  userId: string;
  date: string;
  kind: "full" | "half" | "hours";
  from?: string; // HH:mm, when kind === "hours"
  to?: string;
  reason: string;
}

/** A person pressing "Mark present" on Home for a day. */
/** Surya Shakti: one person's yoga count for a day (the default rounds plus any more). */
export interface YogaLog {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  count: number; // default 3
  more: number; // extra rounds on top
  at: string; // ISO time last saved
}

export interface Attendance {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD, the person's own local date
  at: string; // ISO time they pressed it
  /** When they pressed "Mark logout" at the end of the day. */
  outAt?: string;
}

/** A document attached to a client meeting (the file itself is stored separately on the server). */
export interface MeetingFile {
  id: string;
  name: string;
  type: string;
  size: number;
  uploadedById: string;
  uploadedAt: string;
}

/** A client meeting: the brief and its KT documents. Everyone in the company can read them. */
export interface Meeting {
  id: string;
  title: string;
  client: string;
  projectId?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  attendees: string;
  brief: string;
  files: MeetingFile[];
  createdById: string;
  createdAt: string;
  updatedAt?: string;
}

export interface WeeklyPlan {
  id: string;
  userId: string;
  weekStart: string;
  taskIds: string[];
  /** The member's weekly update for that week (Weekly update page). */
  note?: string;
  /** The weekly report PDF attached to that week's update. */
  report?: MeetingFile;
  updatedAt?: string;
}

export interface TimesheetApproval {
  id: string;
  userId: string;
  weekStart: string;
  status: TimesheetStatus;
  submittedAt?: string;
  reviewedById?: string;
  reviewedAt?: string;
  comment?: string;
}

export interface AuditLog {
  id: string;
  at: string;
  actorId: string;
  action: string;
  entity: string;
  entityId?: string;
  detail: string;
}

export interface Settings {
  companyName: string;
  ssoProvider: "microsoft" | "google";
  workdayHours: number;
  overrunThreshold: number; // e.g. 1.25 = flag at 125% of estimate
  checkinReminder: string; // HH:mm (default 09:00)
  checkoutReminder?: string; // HH:mm (default 17:00)
  weeklySummaryDay: string;
  channels: { email: boolean; slack: boolean; teams: boolean };
}

export interface AppState {
  version: number;
  seededOn: string;
  currentUserId: string;
  users: User[];
  teams: Team[];
  projects: Project[];
  tasks: Task[];
  entries: TimeEntry[];
  timers: Record<string, ActiveTimer>;
  paused: Record<string, PausedTimer[]>;
  checkins: DailyCheckin[];
  unavailability: Unavailability[];
  attendance: Attendance[];
  yoga: YogaLog[];
  meetings: Meeting[];
  plans: WeeklyPlan[];
  timesheets: TimesheetApproval[];
  audit: AuditLog[];
  settings: Settings;
}
