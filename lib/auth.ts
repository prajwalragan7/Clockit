import type { Role } from "./types";

/**
 * Every account starts on this default password; people change it after their first sign-in
 * (profile menu → Change password). An admin can reset someone back to it.
 */
export const DEFAULT_PASSWORD = "DSR@2026";

export type PortalSlug = "admin" | "manager" | "member";

export const PORTALS: Record<PortalSlug, { role: Role; title: string; tagline: string; can: string[]; accent: string }> = {
  admin: {
    role: "admin",
    title: "Admin & HR",
    tagline: "Company-wide dashboards, people, projects and settings.",
    can: ["See every member's dashboard", "Company-wide hours & delivery graphs", "Manage users, projects and settings", "Audit log and exports"],
    accent: "#5f7f8f",
  },
  manager: {
    role: "manager",
    title: "Manager",
    tagline: "Assign work, approve timesheets and watch your team's progress.",
    can: ["Your team's dashboards", "Assign tasks with due dates", "Approve timesheets", "Read daily check-ins & blockers"],
    accent: "#a8846a",
  },
  member: {
    role: "employee",
    title: "Team member",
    tagline: "Track your time, update your tasks and submit your timesheet.",
    can: ["Your own dashboard only", "Start/stop timer & manual entries", "Fill in your weekly timesheet", "Daily check-in & weekly plan"],
    accent: "#4f6355",
  },
};

export const portalForRole = (role: Role): PortalSlug => (role === "admin" ? "admin" : role === "manager" ? "manager" : "member");

/** People sign in with a username the admin gives them. Stored lowercase. */
export const USERNAME_RULE = "3–30 characters: letters, numbers, dot, dash or underscore";
export const normalizeUsername = (v: string) => v.trim().toLowerCase();

/** Why a username can't be used, or null when it's fine. `selfId` skips that person's own username. */
export function usernameProblem(name: string, users: { id: string; username?: string }[], selfId?: string) {
  const u = normalizeUsername(name);
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) return `Username must be ${USERNAME_RULE}`;
  if (users.some((x) => x.id !== selfId && x.username === u)) return "Someone already uses that username";
  return null;
}

export const MIN_PASSWORD_LENGTH = 8;

/** Why a new password isn't acceptable, or null when it's fine. */
export function passwordProblem(pw: string, confirm: string) {
  if (pw.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use at least one letter and one number";
  if (pw === DEFAULT_PASSWORD) return "Choose something different from the default password";
  if (pw !== confirm) return "The two passwords don't match";
  return null;
}

/** Route → roles allowed. Anything not listed is open to every signed-in user. Mirrors backend guards. */
const RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin", roles: ["admin"] },
  { prefix: "/attendance", roles: ["admin"] },
  { prefix: "/reports", roles: ["manager", "admin"] },
  { prefix: "/team", roles: ["manager", "admin"] },
  { prefix: "/members", roles: ["manager", "admin"] },
  { prefix: "/projects", roles: ["manager", "admin"] },
  { prefix: "/analytics", roles: ["admin"] },
  // admins monitor others; they don't track their own time
  { prefix: "/time", roles: ["employee", "intern", "manager"] },
];

/** Members and interns get exactly the same screens and permissions. */
export const isMemberRole = (role: Role) => role === "employee" || role === "intern";

export function canAccess(role: Role, pathname: string) {
  const rule = RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
  return !rule || rule.roles.includes(role);
}
