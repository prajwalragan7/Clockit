import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function shiftISO(iso: string, days: number) {
  return toISODate(addDays(parseISODate(iso), days));
}

/** Monday-based week start. */
export function startOfWeek(d: Date) {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return r;
}

export function weekStartOf(iso: string) {
  return toISODate(startOfWeek(parseISODate(iso)));
}

/**
 * The week a weekly update (and its week tasks) belongs to. It rolls over on Sunday:
 * from Sunday, the update is for the week starting the next day.
 */
export function updateWeekOf(iso: string) {
  return weekStartOf(shiftISO(iso, 1));
}

export function weekDates(weekStart: string) {
  const s = parseISODate(weekStart);
  return Array.from({ length: 7 }, (_, i) => toISODate(addDays(s, i)));
}

export function isWeekend(iso: string) {
  const day = parseISODate(iso).getDay();
  return day === 0 || day === 6;
}

export function daysBetween(a: string, b: string) {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

export function fmtDuration(min: number) {
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function fmtHours(min: number, digits = 1) {
  return (min / 60).toFixed(digits).replace(/\.0+$/, "");
}

export function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return parseISODate(iso).toLocaleDateString("en-US", opts);
}

export function fmtTime(isoDateTime: string) {
  return new Date(isoDateTime).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function fmtDateTime(isoDateTime: string) {
  return new Date(isoDateTime).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function dueLabel(due: string, today: string) {
  const diff = daysBetween(today, due);
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  if (diff < 0) return `${-diff}d overdue`;
  return `Due in ${diff}d`;
}

export function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function pct(n: number, d: number) {
  return d ? Math.round((n / d) * 100) : 0;
}

export function downloadCSV(filename: string, rows: (string | number | boolean | undefined)[][]) {
  const csv = rows
    .map((r) =>
      r
        .map((v) => {
          const s = v === undefined ? "" : String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\r\n");
  // BOM so Excel opens UTF-8 correctly
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function todayISO() {
  return toISODate(new Date());
}

/** Clockify-style duration: 7:05 */
export function fmtHM(min: number) {
  const total = Math.max(0, Math.round(min));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Parse "1:30", "1.5", "2" or "" into minutes; null when invalid. */
export function parseHM(input: string): number | null {
  const s = input.trim();
  if (!s) return 0;
  const hm = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (hm) return Number(hm[2]) < 60 ? Number(hm[1]) * 60 + Number(hm[2]) : null;
  const dec = s.match(/^\d*\.?\d+$/);
  return dec ? Math.round(parseFloat(s) * 60) : null;
}

/** Next Monday–Friday date after `iso`. */
export function nextWorkday(iso: string) {
  let d = shiftISO(iso, 1);
  while (isWeekend(d)) d = shiftISO(d, 1);
  return d;
}

/** `iso` moved forward by `n` Monday–Friday days (a weekend start counts from the next Monday). */
export function addWorkdays(iso: string, n: number) {
  let d = isWeekend(iso) ? nextWorkday(iso) : iso;
  for (let i = 0; i < n; i++) d = nextWorkday(d);
  return d;
}

/** Deadline for `hours` of work starting on `start`, at `perDay` hours a day: 6h → same day, 10h → next workday. */
export function deadlineForHours(start: string, hours: number, perDay: number) {
  return addWorkdays(start, Math.max(0, Math.ceil(hours / perDay) - 1));
}
