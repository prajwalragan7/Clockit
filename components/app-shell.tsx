"use client";

import {
  BarChart3,
  CalendarCheck2,
  CalendarRange,
  ChevronDown,
  Handshake,
  LayoutDashboard,
  LineChart,
  FolderKanban,
  KeyRound,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Pause,
  Settings2,
  ShieldCheck,
  Sun,
  Timer,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { canAccess, isMemberRole, portalForRole } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/constants";
import { isOverdue, projectById, taskById, teamMembers } from "@/lib/selectors";
import { useStore, useStoreRaw } from "@/lib/store";
import { cn, fmtClock } from "@/lib/utils";
import { Logo } from "./logo";
import { ChangePasswordDialog } from "./password-dialogs";
import { useNow } from "./domain";
import { NotificationBell, ReminderCenter } from "./reminders";
import { Avatar, Button } from "./ui";

type NavItem = { href: string; label: string; short?: string; icon: ReactNode; section: "My work" | "Team"; badge?: number; dot?: boolean };

export function AppShell({ children }: { children: ReactNode }) {
  const { state, sessionId, loaded, error } = useStoreRaw();
  const router = useRouter();

  useEffect(() => {
    if (loaded && !sessionId && !error) router.replace("/login");
  }, [loaded, sessionId, error, router]);

  if (!state || !sessionId) {
    if (loaded && error) return <LoadError message={error} />;
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          {loaded ? "Redirecting to sign in…" : "Loading workspace…"}
        </div>
      </div>
    );
  }
  return (
    <>
      <Shell>{children}</Shell>
      <ReminderCenter />
      <ErrorToast />
    </>
  );
}

function LoadError({ message }: { message: string }) {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="max-w-md text-center">
        <p className="font-semibold">Couldn&apos;t load CLOCKIT</p>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <Button className="mt-4" onClick={() => location.reload()}>
          Try again
        </Button>
      </div>
    </div>
  );
}

/** A change the server refused (no permission, deleted meanwhile…) or couldn't save. */
function ErrorToast() {
  const { error, actions } = useStoreRaw();
  if (!error) return null;
  return (
    <div role="alert" className="fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md animate-slide-up items-start gap-3 rounded-2xl border border-danger/30 bg-card/95 px-4 py-3 text-sm shadow-xl backdrop-blur-md sm:left-auto lg:bottom-4">
      <span className="flex-1 text-danger">{error}</span>
      <button onClick={actions.dismissError} className="rounded-md p-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label="Dismiss">
        <X className="size-4" />
      </button>
    </div>
  );
}

/** Shown until the person replaces the default password with their own. */
function DefaultPasswordNotice() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary-soft/90 px-4 py-3 shadow-xs sm:mb-6 sm:flex-row sm:items-center sm:rounded-2xl">
      <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-soft-foreground">
        <KeyRound className="size-4" />
      </div>
      <p className="flex-1 text-sm text-primary-soft-foreground">
        <span className="font-semibold">You&apos;re still using the default password.</span> Please set your own so nobody else can sign in as you.
      </p>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Change password
      </Button>
      {open && <ChangePasswordDialog onClose={() => setOpen(false)} />}
    </div>
  );
}

function NoAccess() {
  const { me } = useStore();
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
      <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-danger-soft text-danger-soft-foreground">
        <Lock className="size-5" />
      </div>
      <h1 className="text-lg font-semibold">You don&apos;t have access to this page</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        You&apos;re signed in as <b>{me.name}</b> ({ROLE_LABEL[me.role]}). This page is only available to {me.role === "manager" ? "admins" : "managers and admins"}.
      </p>
      <Link href="/dashboard">
        <Button className="mt-6">Back to my dashboard</Button>
      </Link>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { state, me, today } = useStore();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.role = portalForRole(me.role);
    return () => {
      delete root.dataset.role;
    };
  }, [me.role]);
  const allowed = canAccess(me.role, pathname);

  const myOverdue = state.tasks.filter((t) => t.assigneeId === me.id && isOverdue(t, today)).length;
  const checkedIn = state.checkins.some((c) => c.userId === me.id && c.date === today);
  const members = teamMembers(state, me);
  const pendingApprovals = state.timesheets.filter((t) => t.status === "submitted" && members.some((m) => m.id === t.userId)).length;

  // Admins don't track their own time or check in: their menu is only about monitoring and managing people
  const nav = (
    me.role === "admin"
      ? ([
          { href: "/dashboard", label: "Home", short: "Home", icon: <LayoutDashboard />, section: "Team" },
          { href: "/attendance", label: "Attendance", short: "Attend", icon: <UserCheck />, section: "Team" },
          { href: "/checkin", label: "Employee updates", short: "Updates", icon: <MessageSquareText />, section: "Team" },
          { href: "/weekly", label: "Weekly updates", icon: <CalendarRange />, section: "Team" },
          { href: "/meetings", label: "Client meetings", icon: <Handshake />, section: "Team" },
          { href: "/timesheets", label: "Timesheet approvals", icon: <CalendarCheck2 />, section: "Team", badge: pendingApprovals },
          { href: "/tasks", label: "Tasks", short: "Tasks", icon: <ListChecks />, section: "Team" },
          { href: "/team", label: "All members", icon: <Users />, section: "Team" },
          { href: "/analytics", label: "Analytics", icon: <LineChart />, section: "Team" },
          { href: "/reports", label: "Reports", icon: <BarChart3 />, section: "Team" },
          { href: "/admin", label: "Settings", icon: <Settings2 />, section: "Team" },
        ] satisfies NavItem[] as NavItem[])
      : ([
          { href: "/dashboard", label: "Home", short: "Home", icon: <LayoutDashboard />, section: "My work" },
          { href: "/time", label: "Time tracker", short: "Time", icon: <Timer />, section: "My work" },
          { href: "/timesheets", label: "Timesheet", icon: <CalendarCheck2 />, section: "My work", badge: pendingApprovals },
          { href: "/tasks", label: isMemberRole(me.role) ? "My tasks" : "Tasks", short: "Tasks", icon: <ListChecks />, section: "My work", badge: myOverdue },
          { href: "/checkin", label: "Daily check-in", short: "Check-in", icon: <MessageSquareText />, section: "My work", dot: !checkedIn },
          { href: "/weekly", label: "Weekly update", icon: <CalendarRange />, section: "My work" },
          { href: "/meetings", label: "Client meetings", icon: <Handshake />, section: "My work" },
          { href: "/team", label: "My team", icon: <Users />, section: "Team" },
          { href: "/projects", label: "Projects", icon: <FolderKanban />, section: "Team" },
          { href: "/reports", label: "Reports", icon: <BarChart3 />, section: "Team" },
        ] satisfies NavItem[] as NavItem[])
  ).filter((n) => canAccess(me.role, n.href));
  const sections = (["My work", "Team"] as const).filter((s) => nav.some((n) => n.section === s));
  const mobileBar = nav.filter((n) => n.short).slice(0, 4);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/") || (href === "/team" && pathname.startsWith("/members"));

  const sidebar = (
    <div className="sidebar-surface flex h-full flex-col text-sidebar-foreground">
      <div className="flex h-16 items-center justify-between px-5">
        <Logo light />
        <button className="rounded-lg p-1 text-sidebar-muted transition hover:bg-sidebar-active hover:text-white lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X className="size-5" />
        </button>
      </div>
      <div className="px-5 pb-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sidebar-accent/20 bg-sidebar-active/90 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-sidebar-accent uppercase">
          <span className="size-1.5 rounded-full bg-sidebar-accent" />
          {ROLE_LABEL[me.role]}
        </span>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-2 scrollbar-thin">
        {sections.map((section) => (
          <div key={section} className="mb-4 space-y-0.5">
            {sections.length > 1 && (
              <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-wider text-sidebar-muted uppercase">
                {section === "Team" ? (me.role === "admin" ? "Company" : "Team") : section}
              </p>
            )}
            {nav
              .filter((n) => n.section === section)
              .map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 [&_svg]:size-[18px]",
                      active
                        ? "bg-sidebar-active text-white shadow-sm ring-1 ring-sidebar-accent/15"
                        : "text-sidebar-foreground/80 hover:translate-x-0.5 hover:bg-sidebar-active/60 hover:text-white",
                    )}
                  >
                    {active && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-sidebar-accent" />}
                    <span className={cn("transition-colors", active ? "text-sidebar-accent" : "text-sidebar-muted group-hover:text-sidebar-foreground")}>{item.icon}</span>
                    <span className="flex-1 truncate">{item.label}</span>
                    {!!item.badge && (
                      <span className="rounded-full bg-sidebar-accent px-1.5 text-[10px] leading-[18px] font-bold text-sidebar">{item.badge}</span>
                    )}
                    {item.dot && <span className="size-2 rounded-full bg-warning shadow-[0_0_8px_rgba(234,177,98,0.65)]" title="Not submitted today" />}
                  </Link>
                );
              })}
          </div>
        ))}
      </nav>
      <div className="space-y-1 border-t border-sidebar-border p-3">
        <Link
          href="/privacy"
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 [&_svg]:size-[18px]",
            pathname === "/privacy" ? "bg-sidebar-active text-white" : "text-sidebar-foreground/80 hover:translate-x-0.5 hover:bg-sidebar-active/60 hover:text-white",
          )}
        >
          <ShieldCheck className="text-sidebar-accent" />
          Privacy & data
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-sidebar-border lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-950/55 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-slide-in-left shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-64">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-[1440px] px-3.5 py-4 pb-24 sm:px-6 sm:py-6 lg:px-8 lg:py-8 lg:pb-10">
          {!me.passwordChanged && <DefaultPasswordNotice />}
          <div key={pathname} className="animate-page-in">
            {allowed ? children : <NoAccess />}
          </div>
        </main>
      </div>

      {/* Responsive bottom quick-nav on phones & small tablets */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-border/80 bg-card/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-lg lg:hidden"
      >
        {mobileBar.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium transition-colors [&_svg]:size-[19px]",
                active ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active && <span className="absolute -top-1.5 h-0.5 w-7 rounded-full bg-primary" />}
              {item.icon}
              <span className="truncate">{item.short}</span>
              {!!item.badge && (
                <span className="absolute top-0.5 right-[24%] size-2 rounded-full bg-danger ring-2 ring-card" />
              )}
              {!item.badge && item.dot && (
                <span className="absolute top-0.5 right-[24%] size-2 rounded-full bg-warning ring-2 ring-card" />
              )}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <Menu className="size-[19px]" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { state, me } = useStore();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur-lg sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu />
      </Button>
      <div className="hidden min-w-0 items-center text-sm text-muted-foreground md:flex">
        <span className="font-semibold text-foreground">{state.settings.companyName}</span>
        <span className="mx-2 text-muted-foreground/50">/</span>
        <LiveDateTime />
      </div>
      <div className="text-xs text-muted-foreground md:hidden">
        <LiveDateTime compact />
      </div>
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <TimerPill />
        <NotificationBell />
        <ThemeToggle />
        <UserMenu key={me.id} />
      </div>
    </header>
  );
}

/** Today's date with the current time beside it, e.g. "Monday, October 26 · 2:45 PM". */
function LiveDateTime({ compact }: { compact?: boolean }) {
  const [mounted, setMounted] = useState(false);
  const nowMs = useNow(1000);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <span className="inline-block h-4 w-40 whitespace-nowrap" aria-hidden />;
  const now = new Date(nowMs);
  const date = now.toLocaleDateString("en-US", compact ? { weekday: "short", month: "short", day: "numeric" } : { weekday: "long", month: "long", day: "numeric" });
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <span className="whitespace-nowrap">
      {date}
      <span className="mx-1.5 text-muted-foreground/50">·</span>
      <span className="tabular font-medium text-foreground">{time}</span>
    </span>
  );
}

function TimerPill() {
  const { state, me, today, actions } = useStore();
  const now = useNow();
  const timer = state.timers[me.id];
  // only shown while a timer runs — starting one happens on the Time tracker
  if (!timer) return null;
  const task = taskById(state, timer.taskId);
  const project = projectById(state, task?.projectId);
  // same reading as the Time tracker: today's total on this task, counting up
  const before = state.entries.filter((e) => e.userId === me.id && e.taskId === timer.taskId && e.date === today).reduce((a, e) => a + e.durationMin, 0);
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary-soft py-0.5 pr-0.5 pl-2.5 shadow-xs sm:gap-2 sm:py-1 sm:pr-1 sm:pl-3">
      <span className="relative flex size-2 shrink-0">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-primary" />
      </span>
      <Link href="/time" className="hidden max-w-[180px] truncate text-xs font-medium text-primary-soft-foreground md:block" title={task?.title}>
        {task?.title}
      </Link>
      <span className="size-1.5 rounded-full max-md:hidden" style={{ background: project?.color }} />
      <span className="tabular font-mono text-xs font-semibold text-primary-soft-foreground sm:text-sm">{fmtClock(before * 60_000 + now - Date.parse(timer.startedAt))}</span>
      <button
        onClick={actions.pauseTimer}
        className="grid size-6 place-items-center rounded-full bg-warning text-warning-foreground transition active:scale-95 hover:bg-warning/85 sm:size-7"
        aria-label="Pause timer"
        title="Pause — you can continue it later"
      >
        <Pause className="size-3 fill-current" />
      </button>
    </div>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("dsr-theme", next ? "dark" : "light");
    } catch {}
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme" title={dark ? "Switch to light mode" : "Switch to dark mode"}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

function UserMenu() {
  const { state, me, actions } = useStore();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const team = state.teams.find((t) => t.id === me.teamId);
  const manager = state.users.find((u) => u.id === me.managerId);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-xl py-1 pr-2 pl-1 transition-all hover:bg-muted/80 active:scale-[0.98]">
        <Avatar name={me.name} color={me.color} size="sm" />
        <div className="hidden text-left leading-tight sm:block">
          <div className="text-sm font-medium">{me.name}</div>
          <div className="text-[11px] text-muted-foreground">{ROLE_LABEL[me.role]}</div>
        </div>
        <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 animate-scale-in overflow-hidden rounded-2xl border bg-card/98 shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-4">
            <Avatar name={me.name} color={me.color} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{me.name}</p>
              <p className="truncate text-xs text-muted-foreground">@{me.username}{me.email && ` · ${me.email}`}</p>
            </div>
          </div>
          <dl className="space-y-1.5 px-4 py-3 text-xs">
            {[
              ["Role", ROLE_LABEL[me.role]],
              ["Team", team?.name ?? "—"],
              ["Reports to", manager?.name ?? "—"],
              ["Capacity", `${me.weeklyCapacity}h / week`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="truncate font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="border-t p-1.5">
            <button
              onClick={() => {
                setOpen(false);
                setChangingPw(true);
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <KeyRound className="size-4" /> Change password
            </button>
            <button
              onClick={() => {
                actions.signOut();
                router.replace("/login");
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </div>
      )}
      {changingPw && <ChangePasswordDialog onClose={() => setChangingPw(false)} />}
    </div>
  );
}
