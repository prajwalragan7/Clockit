"use client";

import { ArrowRight, Briefcase, Check, Eye, EyeOff, Lock, Pause, ShieldCheck, UserRound, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNow } from "@/components/domain";
import { Logo } from "@/components/logo";
import { PORTALS, type PortalSlug } from "@/lib/auth";
import { useStoreRaw } from "@/lib/store";
import { cn, fmtClock } from "@/lib/utils";

const ROLES: { slug: PortalSlug; label: string; icon: ReactNode }[] = [
  { slug: "member", label: "Member", icon: <UserRound /> },
  { slug: "manager", label: "Manager", icon: <Users /> },
  { slug: "admin", label: "Admin", icon: <Briefcase /> },
];

/** Input row styling for the calm neutral login palette. */
const field =
  "login-field flex h-12 items-center gap-3 rounded-xl border border-[#e3dfd6] bg-[#fbfaf7] px-4 transition focus-within:border-[#4f6355] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#4f6355]/10";

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}

function Login() {
  const { actions, sessionId } = useStoreRaw();
  const router = useRouter();
  const params = useSearchParams();
  const initial = params.get("role");
  const [role, setRole] = useState<PortalSlug>(initial && initial in PORTALS ? (initial as PortalSlug) : "member");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<{ text: string; portal?: PortalSlug } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (sessionId) router.replace("/dashboard");
  }, [sessionId, router]);

  const p = PORTALS[role];

  const pickRole = (r: PortalSlug) => {
    setRole(r);
    setError(null);
    setUsername("");
    setPassword("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await actions.signIn(role, username, password);
    if (res) {
      setBusy(false);
      return setError({ text: res.error, portal: res.wrongPortal });
    }
    router.push("/dashboard");
  };

  return (
    // Fixed neutral palette, independent of the app's light/dark theme
    <div className="grid min-h-screen bg-[#f5f3ee] text-[#2f3430] [color-scheme:light] lg:grid-cols-[1fr_1.05fr]">
      {/* ---------------- Form ---------------- */}
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo neutral />
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <h1 className="text-[32px] leading-tight font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-2 text-[15px] text-[#77786f]">Sign in to track your time and see how the week is going.</p>

          {/* Role switch */}
          <div className="mt-8">
            <p className="mb-2 text-xs font-medium text-[#77786f]">I&apos;m signing in as</p>
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#ebe8e1] p-1" role="tablist">
              {ROLES.map((r) => (
                <button
                  key={r.slug}
                  type="button"
                  role="tab"
                  aria-selected={role === r.slug}
                  onClick={() => pickRole(r.slug)}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium transition-all [&_svg]:size-4",
                    role === r.slug ? "bg-white text-[#2f3430] shadow-sm" : "text-[#77786f] hover:text-[#2f3430]",
                  )}
                >
                  <span className={role === r.slug ? "text-[#4f6355]" : undefined}>{r.icon}</span>
                  {r.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-[#8a8a80]">{p.tagline}</p>
          </div>

          <div className="mt-6" />

          <form onSubmit={submit} className="space-y-3">
            <label className={field}>
              <UserRound className="size-4 text-[#8a8a80]" />
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={username}
                onChange={(e) => (setUsername(e.target.value), setError(null))}
                placeholder="Username"
                className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#a3a399]"
              />
            </label>
            <label className={field}>
              <Lock className="size-4 text-[#8a8a80]" />
              <input
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => (setPassword(e.target.value), setError(null))}
                placeholder="Password"
                className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#a3a399]"
              />
              <button type="button" onClick={() => setShow((v) => !v)} className="text-[#8a8a80] hover:text-[#2f3430]" aria-label={show ? "Hide password" : "Show password"}>
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </label>

            {error && (
              <div className="flex flex-wrap items-center gap-x-2 rounded-xl bg-[#f6e7e1] px-4 py-2.5 text-sm text-[#9a4a35]">
                {error.text}
                {error.portal && (
                  <button type="button" onClick={() => setRole(error.portal!)} className="font-semibold underline">
                    Switch to {PORTALS[error.portal].title}
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#4f6355] text-[15px] font-semibold text-white shadow-md shadow-[#4f6355]/20 transition hover:bg-[#435649] disabled:opacity-60"
            >
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
            </button>
          </form>
        </div>
        <p className="flex items-center gap-2 text-xs text-[#8a8a80]">
          <ShieldCheck className="size-4 text-[#6f8a76]" /> We track tasks and logged time only — never screenshots, keystrokes or webcam.{" "}
          <a href="/privacy-policy" className="underline underline-offset-2 hover:text-[#4f6355]">
            Privacy
          </a>
        </p>
      </div>

      {/* ---------------- Showcase ---------------- */}
      <Showcase />
    </div>
  );
}

function Showcase() {
  const now = useNow();
  // a friendly running clock for the preview card, ticking live
  const [start] = useState(() => Date.now() - (84 * 60 + 12) * 1000);
  const bars = [6.5, 8, 7.25, 8.5, 4];
  const card = "rounded-2xl bg-white/90 backdrop-blur shadow-[0_20px_50px_-20px_rgba(60,62,50,0.35)]";

  return (
    <div className="relative m-3 hidden overflow-hidden rounded-[28px] bg-gradient-to-br from-[#e6eae1] via-[#e2e0d6] to-[#d8d1c4] lg:block">
      <div className="absolute -top-28 -right-16 size-96 rounded-full bg-[#c7d3c3]/70 blur-3xl" />
      <div className="absolute -bottom-32 -left-16 size-[26rem] rounded-full bg-[#ecdfcb]/80 blur-3xl" />

      <div className="relative flex h-full flex-col justify-between p-12">
        <div className="relative mx-auto mt-8 h-[380px] w-full max-w-[460px]">
          <div className={cn("absolute top-0 left-0 z-10 w-[300px] -rotate-2 p-5", card)}>
            <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-[#4f6355] uppercase">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#7d9283] opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-[#4f6355]" />
              </span>
              Tracking now
            </div>
            <p className="mt-2 text-[15px] font-semibold">Build invoice history page</p>
            <p className="text-xs text-[#8a8a80]">Client Portal Revamp</p>
            <div className="mt-4 flex items-center justify-between">
              <span className="tabular font-mono text-3xl font-semibold tracking-tight">{fmtClock(now - start)}</span>
              <span className="grid size-10 place-items-center rounded-full bg-[#c9a26b] text-white shadow-md">
                <Pause className="size-4 fill-current" />
              </span>
            </div>
          </div>

          <div className={cn("absolute top-28 right-0 w-[230px] rotate-3 p-5", card)}>
            <p className="text-xs font-medium text-[#8a8a80]">This week</p>
            <p className="mt-1 text-2xl font-semibold">34h 15m</p>
            <div className="mt-4 flex h-20 items-end gap-2">
              {bars.map((b, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className={cn("w-full rounded-md", i === 4 ? "bg-[#c7d3c3]" : "bg-[#7d9283]")} style={{ height: `${(b / 9) * 64}px` }} />
                  <span className="text-[10px] text-[#a3a399]">{"MTWTF"[i]}</span>
                </div>
              ))}
            </div>
          </div>

          <div className={cn("absolute bottom-6 left-10 flex items-center gap-3 px-4 py-3", card)}>
            <span className="grid size-9 place-items-center rounded-full bg-[#e3ebe0] text-[#4f6355]">
              <Check className="size-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">Timesheet approved</p>
              <p className="text-xs text-[#8a8a80]">by Priya · 40h · just now</p>
            </div>
          </div>
        </div>

        <div>
          <h2 className="max-w-md text-4xl leading-[1.15] font-semibold tracking-tight text-[#2f3430]">Know where the week went.</h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#5f6158]">
            Start a timer in one click, pause and pick up where you left off, and give your manager a clear picture — without the busywork.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {["One-click timer", "Weekly timesheets", "Team dashboards"].map((t) => (
              <span key={t} className="rounded-full border border-white/70 bg-white/50 px-3 py-1 text-xs font-medium text-[#4f5a51] backdrop-blur">
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
