import type { Priority, Role, TaskStatus, TimesheetStatus } from "./types";

export const STATUS_META: Record<TaskStatus, { label: string; badge: string; dot: string }> = {
  todo: { label: "To do", badge: "bg-muted text-muted-foreground", dot: "bg-[#a3a399]" },
  in_progress: { label: "In progress", badge: "bg-primary-soft text-primary-soft-foreground", dot: "bg-primary" },
  blocked: { label: "Blocked", badge: "bg-danger-soft text-danger-soft-foreground", dot: "bg-danger" },
  done: { label: "Done", badge: "bg-success-soft text-success-soft-foreground", dot: "bg-success" },
};

export const STATUS_ORDER: TaskStatus[] = ["todo", "in_progress", "blocked", "done"];

export const PRIORITY_META: Record<Priority, { label: string; className: string }> = {
  low: { label: "Low", className: "text-muted-foreground" },
  medium: { label: "Medium", className: "text-info" },
  high: { label: "High", className: "text-warning-soft-foreground" },
  urgent: { label: "Urgent", className: "text-danger" },
};

export const SHEET_META: Record<TimesheetStatus, { label: string; badge: string }> = {
  draft: { label: "Draft", badge: "bg-muted text-muted-foreground" },
  submitted: { label: "Pending approval", badge: "bg-warning-soft text-warning-soft-foreground" },
  approved: { label: "Approved", badge: "bg-success-soft text-success-soft-foreground" },
  rejected: { label: "Changes requested", badge: "bg-danger-soft text-danger-soft-foreground" },
};

export const ROLE_LABEL: Record<Role, string> = {
  employee: "Employee",
  intern: "Intern",
  manager: "Manager",
  admin: "Admin / HR",
};
