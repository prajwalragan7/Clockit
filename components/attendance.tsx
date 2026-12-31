"use client";

import { CheckCircle2, LogOut, UserCheck } from "lucide-react";
import Link from "next/link";
import { HoldToConfirmButton } from "@/components/hold-button";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui";
import { useStore } from "@/lib/store";
import type { AppState, Attendance } from "@/lib/types";
import { fmtDuration, fmtTime } from "@/lib/utils";

/** Minutes between checking in and checking out. */
export const workedMinutes = (a: Attendance) => (a.outAt ? Math.max(0, Math.round((new Date(a.outAt).getTime() - new Date(a.at).getTime()) / 60_000)) : 0);

/** "9:05 AM – 6:10 PM · 9h 5m", or "In since 9:05 AM". */
export const attendanceLabel = (a: Attendance) => (a.outAt ? `${fmtTime(a.at)} – ${fmtTime(a.outAt)} · ${fmtDuration(workedMinutes(a))}` : `In since ${fmtTime(a.at)}`);

/** People whose attendance is tracked: all active users (Employee/Intern, Manager, and Admin). */
export const attendees = (s: AppState) => s.users.filter((u) => u.active);

/**
 * Always-visible check-in & check-out hold-to-confirm controls for all 3 sides
 * (Employee / Intern, Manager, and Admin & HR). Clean 2-column grid on mobile.
 */
export function MarkPresentButton() {
  const { state, me, today, actions } = useStore();
  const mark = state.attendance.find((a) => a.userId === me.id && a.date === today);

  if (mark?.outAt) {
    return (
      <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:items-center">
        <span className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border bg-muted/60 px-3 text-xs font-medium text-muted-foreground sm:h-9.5 sm:justify-start sm:text-sm">
          <CheckCircle2 className="size-4 shrink-0 text-success" />
          <span className="truncate">{attendanceLabel(mark)}</span>
        </span>
        <HoldToConfirmButton
          tone="primary"
          holdingLabel="Checking out…"
          doneLabel="Updated!"
          title="Press and hold to update your check-out time to now"
          ariaLabel="Hold to update check-out"
          onConfirm={() => actions.markLogout(today)}
          className="w-full sm:w-auto"
        >
          <LogOut /> Hold to check out
        </HoldToConfirmButton>
      </div>
    );
  }

  if (mark) {
    return (
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
        <span className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl border border-success/25 bg-success-soft px-3 text-xs font-medium text-success-soft-foreground sm:justify-start sm:text-sm">
          <CheckCircle2 className="size-4 shrink-0" />
          <span className="truncate">In · {fmtTime(mark.at)}</span>
        </span>
        <HoldToConfirmButton
          tone="primary"
          holdingLabel="Checking out…"
          doneLabel="Checked out!"
          title="Press and hold to check out for today"
          ariaLabel="Hold to check out"
          onConfirm={() => actions.markLogout(today)}
          className="w-full px-3 text-xs sm:w-auto sm:px-4 sm:text-sm"
        >
          <LogOut /> <span className="sm:hidden">Check out</span><span className="hidden sm:inline">Hold to check out</span>
        </HoldToConfirmButton>
      </div>
    );
  }

  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
      <HoldToConfirmButton
        tone="success"
        holdingLabel="Checking in…"
        doneLabel="Checked in!"
        title="Press and hold to check in for today"
        ariaLabel="Hold to check in"
        onConfirm={() => actions.markPresent(today)}
        className="w-full px-3 text-xs sm:w-auto sm:px-4 sm:text-sm"
      >
        <UserCheck /> <span className="sm:hidden">Check in</span><span className="hidden sm:inline">Hold to check in</span>
      </HoldToConfirmButton>
      <HoldToConfirmButton
        tone="primary"
        disabled
        title="Check in first to enable check-out"
        ariaLabel="Check out (check in first)"
        onConfirm={() => {}}
        className="w-full px-3 text-xs sm:w-auto sm:px-4 sm:text-sm"
      >
        <LogOut /> <span className="sm:hidden">Check out</span><span className="hidden sm:inline">Hold to check out</span>
      </HoldToConfirmButton>
    </div>
  );
}

/** Admin Home: who has checked in today. */
export function AttendanceToday({ className }: { className?: string }) {
  const { state, today } = useStore();
  const people = attendees(state);
  const marks = new Map(state.attendance.filter((a) => a.date === today).map((a) => [a.userId, a]));
  const present = people.filter((u) => marks.has(u.id));
  const missing = people.filter((u) => !marks.has(u.id));
  return (
    <Card className={className}>
      <CardHeader
        title={`Attendance today · ${present.length}/${people.length} present`}
        icon={<UserCheck />}
        action={
          <Link href="/attendance" className="text-sm font-medium text-primary hover:underline">
            Open
          </Link>
        }
      />
      <ul className="max-h-72 divide-y overflow-y-auto border-t scrollbar-thin">
        {[...present, ...missing].map((u) => {
          const a = marks.get(u.id);
          return (
            <li key={u.id} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
              <Avatar name={u.name} color={u.color} size="xs" />
              <span className="min-w-0 flex-1 truncate">{u.name}</span>
              {a ? (
                <Badge
                  title={attendanceLabel(a)}
                  className={a.outAt ? "bg-muted text-muted-foreground" : "bg-success-soft text-success-soft-foreground"}
                >
                  {a.outAt ? `Out · ${fmtDuration(workedMinutes(a))}` : `In · ${fmtTime(a.at)}`}
                </Badge>
              ) : (
                <Badge className="bg-muted text-muted-foreground">Not marked</Badge>
              )}
            </li>
          );
        })}
        {!people.length && <li className="px-4 py-4 text-sm text-muted-foreground sm:px-5">No members yet.</li>}
      </ul>
    </Card>
  );
}
