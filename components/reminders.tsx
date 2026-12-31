"use client";

import { Bell, BellOff, BellRing, CheckCircle2, Clock, Flame, LogOut, MessageSquareText, Send, Sunrise, Sunset, UserCheck, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { HoldToConfirmButton } from "@/components/hold-button";
import { isOverdue } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { cn, isWeekend } from "@/lib/utils";

type ReminderKind = "checkin" | "checkout";

export const DEFAULT_CHECKIN_TIME = "09:00";
export const DEFAULT_CHECKOUT_TIME = "17:00";

/** Format "09:00" / "17:00" into "9:00 AM" / "5:00 PM". */
export function formatClockTime(hhmm?: string) {
  const clean = (hhmm ?? "").slice(0, 5);
  const m = clean.match(/^(\d{2}):(\d{2})$/);
  if (!m) return hhmm || "—";
  const h = Number(m[1]);
  const min = m[2];
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${min} ${suffix}`;
}

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function currentMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function notifPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function sendDesktopNotification(title: string, body: string, tag: string) {
  if (notifPermission() !== "granted") return false;
  try {
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}

/** Shared status of today's 9:00 AM check-in & 5:00 PM check-out reminders for the signed-in user. */
export function useDailyReminders() {
  const { state, me, today } = useStore();
  const [nowMin, setNowMin] = useState<number | null>(null);

  useEffect(() => {
    setNowMin(currentMinutes());
    const id = setInterval(() => setNowMin(currentMinutes()), 30_000);
    return () => clearInterval(id);
  }, []);

  const checkinTime = state.settings.checkinReminder || DEFAULT_CHECKIN_TIME;
  const checkoutTime = state.settings.checkoutReminder || DEFAULT_CHECKOUT_TIME;
  const mark = state.attendance.find((a) => a.userId === me.id && a.date === today);
  const dailyCheckinDone = state.checkins.some((c) => c.userId === me.id && c.date === today);
  const weekend = isWeekend(today);
  const enabled = true;

  const checkinDone = !!mark;
  const checkoutDone = !!mark?.outAt;

  const checkinDue = enabled && !weekend && nowMin !== null && nowMin >= toMinutes(checkinTime) && !checkinDone;
  const checkoutDue = enabled && !weekend && nowMin !== null && nowMin >= toMinutes(checkoutTime) && (!checkoutDone || !dailyCheckinDone);

  return {
    enabled,
    weekend,
    checkinTime,
    checkoutTime,
    checkinDone,
    checkoutDone,
    dailyCheckinDone,
    checkinDue,
    checkoutDue,
    mark,
  };
}

/**
 * Fires in-app toast & optional browser desktop notification at the configured
 * daily check-in (9:00 AM) and check-out (5:00 PM) times.
 * Deduplicated once per day per kind in localStorage.
 */
export function ReminderCenter() {
  const { me, today, actions } = useStore();
  const r = useDailyReminders();
  const [toast, setToast] = useState<{ kind: ReminderKind; test?: boolean } | null>(null);

  const storageKey = (kind: ReminderKind) => `clockit-reminder:${me.id}:${kind}:${today}`;

  const trigger = useCallback(
    (kind: ReminderKind, test = false) => {
      setToast({ kind, test });
      const title =
        kind === "checkin"
          ? `Check-in reminder (${formatClockTime(r.checkinTime)})`
          : `Check-out reminder (${formatClockTime(r.checkoutTime)})`;
      const body =
        kind === "checkin"
          ? "Good morning! Remember to mark yourself present and start tracking today's work."
          : "It's end of day! Submit your daily check-in, update today's tasks, and mark logout.";
      sendDesktopNotification(title, body, `clockit-${kind}-${today}`);
      if (!test) {
        try {
          localStorage.setItem(storageKey(kind), "1");
        } catch {}
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me.id, today, r.checkinTime, r.checkoutTime],
  );

  // Listen for manual test triggers from the notification bell
  useEffect(() => {
    const onTest = (e: Event) => {
      const kind = (e as CustomEvent<ReminderKind>).detail ?? "checkin";
      trigger(kind, true);
    };
    window.addEventListener("clockit:test-reminder", onTest);
    return () => window.removeEventListener("clockit:test-reminder", onTest);
  }, [trigger]);

  // Automatic daily schedule check (prioritizes checkout if past checkout time)
  useEffect(() => {
    if (!r.enabled || r.weekend) return;
    const dueKind: ReminderKind | null = r.checkoutDue ? "checkout" : r.checkinDue ? "checkin" : null;
    if (!dueKind) return;
    try {
      if (localStorage.getItem(storageKey(dueKind))) return;
    } catch {}
    trigger(dueKind, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.enabled, r.weekend, r.checkinDue, r.checkoutDue, today]);

  if (!toast) return null;

  const isIn = toast.kind === "checkin";
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-20 left-4 z-40 mx-auto max-w-sm animate-slide-up overflow-hidden rounded-2xl border border-primary/30 bg-card/98 p-4 shadow-2xl backdrop-blur-md sm:left-auto lg:bottom-5"
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl",
            isIn ? "bg-primary-soft text-primary-soft-foreground" : "bg-warning-soft text-warning-soft-foreground",
          )}
        >
          {isIn ? <Sunrise className="size-5" /> : <Sunset className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">
                {isIn ? "Daily check-in reminder" : "Daily check-out reminder"}
                {toast.test && <span className="ml-1.5 rounded bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">Test</span>}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Scheduled for {formatClockTime(isIn ? r.checkinTime : r.checkoutTime)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded-md p-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              aria-label="Dismiss reminder"
            >
              <X className="size-4" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {isIn
              ? "Mark yourself present to start your day and review today's tasks."
              : "Don't forget to submit your daily check-in, update today's tasks, and mark logout."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {isIn ? (
              <>
                {!r.checkinDone && (
                  <HoldToConfirmButton
                    size="sm"
                    tone="success"
                    holdingLabel="Checking in…"
                    doneLabel="Checked in!"
                    onConfirm={() => {
                      actions.markPresent(today);
                      setTimeout(() => setToast(null), 500);
                    }}
                  >
                    <UserCheck /> Hold to check in
                  </HoldToConfirmButton>
                )}
                <Link href="/dashboard" onClick={() => setToast(null)}>
                  <Button size="sm" variant="outline">
                    View tasks
                  </Button>
                </Link>
              </>
            ) : (
              <>
                {!r.dailyCheckinDone && (
                  <Link href="/checkin" onClick={() => setToast(null)}>
                    <Button size="sm">
                      <MessageSquareText /> Daily check-in
                    </Button>
                  </Link>
                )}
                {r.checkinDone && !r.checkoutDone && (
                  <HoldToConfirmButton
                    size="sm"
                    tone="primary"
                    holdingLabel="Checking out…"
                    doneLabel="Checked out!"
                    onConfirm={() => {
                      actions.markLogout(today);
                      setTimeout(() => setToast(null), 500);
                    }}
                  >
                    <LogOut /> Hold to check out
                  </HoldToConfirmButton>
                )}
                {!r.checkinDone && (
                  <Link href="/dashboard" onClick={() => setToast(null)}>
                    <Button size="sm" variant="outline">
                      Open Home
                    </Button>
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Interactive notification bell dropdown in the topbar. */
export function NotificationBell() {
  const { state, me, today, actions } = useStore();
  const r = useDailyReminders();
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setPerm(notifPermission()), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const overdue = state.tasks.filter((t) => t.assigneeId === me.id && isOverdue(t, today)).length;
  const unreadCount = (r.checkinDue ? 1 : 0) + (r.checkoutDue ? 1 : 0) + (overdue > 0 ? 1 : 0);

  const enableDesktop = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const res = await Notification.requestPermission();
    setPerm(res);
    if (res === "granted") {
      sendDesktopNotification("CLOCKIT reminders enabled", `You'll be reminded at ${formatClockTime(r.checkinTime)} (check-in) and ${formatClockTime(r.checkoutTime)} (check-out).`, "clockit-enabled");
    }
  };

  const fireTest = (kind: ReminderKind) => {
    window.dispatchEvent(new CustomEvent("clockit:test-reminder", { detail: kind }));
    setOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" size="icon" onClick={() => setOpen((o) => !o)} aria-label="Notifications and reminders" className="relative">
        {unreadCount > 0 ? <BellRing /> : <Bell />}
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 grid size-2.5 place-items-center rounded-full bg-danger ring-2 ring-background" />
        )}
      </Button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 animate-scale-in overflow-hidden rounded-2xl border bg-card/98 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Reminders</p>
              <p className="text-[11px] text-muted-foreground">
                {r.enabled ? `${formatClockTime(r.checkinTime)} check-in · ${formatClockTime(r.checkoutTime)} check-out` : "Company alerts"}
              </p>
            </div>
            {unreadCount > 0 && <Badge className="bg-danger-soft text-danger-soft-foreground">{unreadCount} active</Badge>}
          </div>

          <div className="divide-y">
            {r.enabled && (
              <>
                <div className="flex items-start gap-3 px-4 py-3">
                  <div className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl", r.checkinDone ? "bg-success-soft text-success-soft-foreground" : r.checkinDue ? "bg-primary-soft text-primary-soft-foreground" : "bg-muted text-muted-foreground")}>
                    {r.checkinDone ? <CheckCircle2 className="size-4" /> : <Sunrise className="size-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">Check-in reminder</p>
                      <Badge className={r.checkinDone ? "bg-success-soft text-success-soft-foreground" : r.checkinDue ? "bg-warning-soft text-warning-soft-foreground" : "bg-muted text-muted-foreground"}>
                        {r.checkinDone ? "Done" : r.checkinDue ? "Due now" : formatClockTime(r.checkinTime)}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">Daily at {formatClockTime(r.checkinTime)} · mark present</p>
                    {!r.checkinDone && (
                      <div className="mt-2 flex gap-1.5">
                        <Button size="sm" variant="success" className="h-7 px-2.5 text-xs" onClick={() => (actions.markPresent(today), setOpen(false))}>
                          Mark present
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => fireTest("checkin")}>
                          <Send className="size-3" /> Test
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3 px-4 py-3">
                  <div className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl", r.checkoutDone && r.dailyCheckinDone ? "bg-success-soft text-success-soft-foreground" : r.checkoutDue ? "bg-warning-soft text-warning-soft-foreground" : "bg-muted text-muted-foreground")}>
                    {r.checkoutDone && r.dailyCheckinDone ? <CheckCircle2 className="size-4" /> : <Sunset className="size-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">Check-out reminder</p>
                      <Badge className={r.checkoutDone && r.dailyCheckinDone ? "bg-success-soft text-success-soft-foreground" : r.checkoutDue ? "bg-warning-soft text-warning-soft-foreground" : "bg-muted text-muted-foreground"}>
                        {r.checkoutDone && r.dailyCheckinDone ? "Done" : r.checkoutDue ? "Due now" : formatClockTime(r.checkoutTime)}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">Daily at {formatClockTime(r.checkoutTime)} · update tasks &amp; logout</p>
                    {!(r.checkoutDone && r.dailyCheckinDone) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {!r.dailyCheckinDone && (
                          <Link href="/checkin" onClick={() => setOpen(false)}>
                            <Button size="sm" variant="soft" className="h-7 px-2.5 text-xs">
                              Daily check-in
                            </Button>
                          </Link>
                        )}
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => fireTest("checkout")}>
                          <Send className="size-3" /> Test
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            <Link href="/tasks?filter=overdue" onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 transition hover:bg-muted/50">
              <div className={cn("grid size-8 shrink-0 place-items-center rounded-xl", overdue ? "bg-danger-soft text-danger-soft-foreground" : "bg-success-soft text-success-soft-foreground")}>
                {overdue ? <Flame className="size-4" /> : <CheckCircle2 className="size-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{overdue ? `${overdue} overdue task${overdue === 1 ? "" : "s"}` : "No overdue tasks"}</p>
                <p className="text-xs text-muted-foreground">{overdue ? "Click to review and update status" : "You're all caught up"}</p>
              </div>
            </Link>
          </div>

          {r.enabled && (
            <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {perm === "granted" ? (
                  <>
                    <BellRing className="size-3.5 text-success" /> Desktop alerts on
                  </>
                ) : perm === "denied" ? (
                  <>
                    <BellOff className="size-3.5 text-danger" /> Blocked in browser
                  </>
                ) : perm === "unsupported" ? (
                  <>
                    <Clock className="size-3.5" /> In-app reminders only
                  </>
                ) : (
                  <>
                    <Bell className="size-3.5" /> Desktop alerts off
                  </>
                )}
              </span>
              {perm === "default" && (
                <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={enableDesktop}>
                  Enable
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Compact reminder schedule strip shown on /checkin. */
export function ReminderScheduleStrip() {
  const r = useDailyReminders();
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  useEffect(() => setPerm(notifPermission()), []);

  if (!r.enabled) return null;

  const enable = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const res = await Notification.requestPermission();
    setPerm(res);
  };

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary-soft/55 px-4 py-3 sm:flex-row sm:items-center">
      <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground">
        <BellRing className="size-4" />
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-foreground">
          Daily reminders:{" "}
          <span className="font-semibold text-primary">{formatClockTime(r.checkinTime)} check-in</span>
          <span className="mx-1.5 text-muted-foreground">·</span>
          <span className="font-semibold text-primary">{formatClockTime(r.checkoutTime)} check-out</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {perm === "granted"
            ? "Browser & in-app notifications are active for weekdays."
            : perm === "denied"
              ? "Desktop notifications are blocked in your browser — in-app reminders will still appear."
              : "Enable browser alerts to get notified even when this tab is in the background."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {perm === "default" && (
          <Button size="sm" variant="outline" onClick={enable}>
            <Bell /> Enable alerts
          </Button>
        )}
        <Button size="sm" variant="soft" onClick={() => window.dispatchEvent(new CustomEvent("clockit:test-reminder", { detail: r.checkinDone ? "checkout" : "checkin" }))}>
          <Send /> Preview
        </Button>
      </div>
    </div>
  );
}
