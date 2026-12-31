"use client";

import { CheckCircle2, CloudUpload, FolderKanban, History, KeyRound, Lock, Pencil, Search, Settings2, UserPlus, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Avatar, Badge, Button, Card, CardContent, CardHeader, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, Select, Switch, Tabs } from "@/components/ui";
import { ProjectsBoard } from "@/components/projects-board";
import { DEFAULT_PASSWORD, normalizeUsername, USERNAME_RULE, usernameProblem } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/constants";
import { userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Role, Settings, User } from "@/lib/types";
import { cn, fmtDateTime } from "@/lib/utils";

type Tab = "users" | "projects" | "settings" | "audit";

export default function AdminPage() {
  return (
    <Suspense>
      <Admin />
    </Suspense>
  );
}

function Admin() {
  const { me } = useStore();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get("tab") === "settings" ? "settings" : "users");
  if (me.role !== "admin") {
    return (
      <Card>
        <EmptyState icon={<Lock />} title="Admins only" description="Managing users, projects and settings requires the Admin / HR role. This is enforced by the API, not just hidden here." />
      </Card>
    );
  }
  return (
    <>
      <PageHeader
        title="Administration"
        description="Manage people, projects and company-wide settings."
        actions={
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: "users", label: <><Users className="size-4" /> Users</> },
              { value: "projects", label: <><FolderKanban className="size-4" /> Projects</> },
              { value: "settings", label: <><Settings2 className="size-4" /> Settings</> },
              { value: "audit", label: <><History className="size-4" /> Audit log</> },
            ]}
          />
        }
      />
      {tab === "users" && <UsersTab />}
      {tab === "projects" && <ProjectsBoard />}
      {tab === "settings" && <SettingsTab />}
      {tab === "audit" && <AuditTab />}
    </>
  );
}

function UsersTab() {
  const { state, me, actions } = useStore();
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const users = state.users
    .filter((u) => roleFilter === "all" || u.role === roleFilter)
    .filter((u) => !q || `${u.name} ${u.username} ${u.email} ${u.title}`.toLowerCase().includes(q.toLowerCase()));
  const managers = state.users.filter((u) => u.role === "manager" || u.role === "admin");

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={`People (${state.users.filter((u) => u.active).length} active)`}
        description={`Roles control what people can see and do. Everyone starts on the default password ${DEFAULT_PASSWORD} and changes it after signing in.`}
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-40 pl-9 sm:w-48" />
            </div>
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as "all" | Role)} className="w-36 [&_select]:h-8">
              <option value="all">All roles</option>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={() => setAdding(true)}>
              <UserPlus /> Add user
            </Button>
          </div>
        }
      />
      <div className="overflow-x-auto border-t">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-5 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">Role</th>
              <th className="px-3 py-2.5 font-medium">Team</th>
              <th className="px-3 py-2.5 font-medium">Manager</th>
              <th className="px-3 py-2.5 font-medium">Capacity</th>
              <th className="px-3 py-2.5 font-medium">Password</th>
              <th className="px-3 py-2.5 font-medium">Active</th>
              <th className="px-5 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "hover:bg-muted/30" : "opacity-50"}>
                <td className="px-5 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} color={u.color} size="sm" />
                    <div className="min-w-0">
                      <p className="font-medium">{u.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        @{u.username}
                        {u.email && ` · ${u.email}`}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <Select value={u.role} onChange={(e) => actions.updateUser(u.id, { role: e.target.value as Role })} disabled={u.id === me.id} className="w-36">
                    {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="px-3 py-2.5">
                  <Select value={u.teamId} onChange={(e) => actions.updateUser(u.id, { teamId: e.target.value })} className="w-40">
                    <option value="">No team</option>
                    {state.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="px-3 py-2.5">
                  <Select value={u.managerId ?? ""} onChange={(e) => actions.updateUser(u.id, { managerId: e.target.value || undefined })} className="w-40">
                    <option value="">—</option>
                    {managers
                      .filter((m) => m.id !== u.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </Select>
                </td>
                <td className="tabular px-3 py-2.5 text-muted-foreground">{u.weeklyCapacity}h / wk</td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    {u.passwordChanged ? (
                      <Badge className="bg-success-soft text-success-soft-foreground">Custom</Badge>
                    ) : (
                      <Badge className="bg-warning-soft text-warning-soft-foreground" title={`Default password: ${DEFAULT_PASSWORD}`}>
                        Default
                      </Badge>
                    )}
                    {u.passwordChanged && (
                      <Button variant="ghost" size="sm" onClick={() => setResetting(u)}>
                        <KeyRound /> Reset
                      </Button>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <Switch checked={u.active} onChange={(v) => actions.updateUser(u.id, { active: v })} label="Active" />
                </td>
                <td className="px-5 py-2.5 text-right">
                  <Button variant="ghost" size="sm" title={`Edit ${u.name}`} aria-label={`Edit ${u.name}`} onClick={() => setEditing(u)}>
                    <Pencil /> Edit
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!users.length && <EmptyState icon={<Users />} title="No users match your filters" />}
      </div>
      {adding && <UserDialog onClose={() => setAdding(false)} />}
      {editing && <UserDialog key={editing.id} user={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!resetting}
        onClose={() => setResetting(null)}
        onConfirm={() => resetting && actions.resetPassword(resetting.id)}
        variant="destructive"
        title="Reset password to default?"
        description={resetting ? `Reset ${resetting.name}'s password to ${DEFAULT_PASSWORD}? They'll be signed out everywhere and asked to change it after signing in.` : ""}
        confirmLabel="Reset password"
      />
    </Card>
  );
}

/** Add a new user, or edit one (`user` given). */
function UserDialog({ onClose, user }: { onClose: () => void; user?: User }) {
  const { state, me, actions } = useStore();
  const [f, setF] = useState({
    name: user?.name ?? "",
    username: user?.username ?? "",
    email: user?.email ?? "",
    title: user?.title ?? "",
    role: user?.role ?? ("employee" as Role),
    teamId: user?.teamId ?? "",
    managerId: user?.managerId,
    weeklyCapacity: String(user?.weeklyCapacity ?? 40),
  });
  const [touched, setTouched] = useState(false);
  const userProblem = usernameProblem(f.username, state.users, user?.id);
  const email = f.email.trim().toLowerCase();
  const emailProblem = !email
    ? null
    : !/\S+@\S+\.\S+/.test(email)
      ? "Enter a valid email, or leave it empty"
      : state.users.some((u) => u.id !== user?.id && u.email?.toLowerCase() === email)
        ? "Someone already uses that email"
        : null;
  const problem = !f.name.trim() ? "Enter their name" : userProblem ?? emailProblem;
  const valid = !problem;
  const palette = ["#4f6355", "#c9a26b", "#5f7f8f", "#b5634b", "#8a8fb0", "#7d9283", "#a8846a", "#9a7f9e"];

  const save = () => {
    setTouched(true);
    if (!valid) return;
    const data = { ...f, name: f.name.trim(), title: f.title.trim(), username: normalizeUsername(f.username), email, weeklyCapacity: Number(f.weeklyCapacity) || 40 };
    if (user) {
      // send only what changed, so e.g. the team change doesn't overwrite a manager picked in the table
      const patch = Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== user[k as keyof User] && !(k === "managerId" && data.teamId === user.teamId)));
      if (Object.keys(patch).length) actions.updateUser(user.id, patch);
    } else {
      actions.addUser({ ...data, color: palette[state.users.length % palette.length], active: true });
    }
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={user ? `Edit ${user.name}` : "Add user"}
      description={user ? undefined : `They sign in with this username and the default password ${DEFAULT_PASSWORD}, then change it from their profile menu.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{user ? "Save changes" : "Add user"}</Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Full name" error={touched && !f.name.trim() ? "Enter their name" : undefined}>
          <Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Username" hint={USERNAME_RULE} error={touched && userProblem ? userProblem : undefined}>
          <Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="e.g. priya.s" autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field label="Work email (optional)" error={touched && emailProblem ? emailProblem : undefined}>
          <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="name@dsrglobal.com" />
        </Field>
        <Field label="Job title">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Role">
          <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} disabled={user?.id === me.id}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Team (optional)" hint={f.role === "manager" ? "A new manager also gets a team of their own" : f.teamId ? "They report to this team's manager" : "A manager can add them to their team later"}>
          <Select
            value={f.teamId}
            onChange={(e) => {
              const t = state.teams.find((x) => x.id === e.target.value);
              setF({ ...f, teamId: t?.id ?? "", managerId: t?.managerId });
            }}
          >
            <option value="">No team</option>
            {state.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Weekly capacity (h)">
          <Input type="number" value={f.weeklyCapacity} onChange={(e) => setF({ ...f, weeklyCapacity: e.target.value })} />
        </Field>
      </div>
    </Dialog>
  );
}

function SettingsTab() {
  const { state, actions } = useStore();
  const [s, setS] = useState<Settings>(state.settings);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(state.settings);
  const save = () => {
    const patch = Object.fromEntries(Object.entries(s).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(state.settings[k as keyof Settings])));
    actions.updateSettings(patch);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader title="Organization" icon={<Settings2 />} />
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Company name" className="col-span-2">
            <Input value={s.companyName} onChange={(e) => setS({ ...s, companyName: e.target.value })} />
          </Field>
          <Field label="Single sign-on provider" className="col-span-2">
            <Select value={s.ssoProvider} onChange={(e) => setS({ ...s, ssoProvider: e.target.value as Settings["ssoProvider"] })}>
              <option value="microsoft">Microsoft 365 (Entra ID)</option>
              <option value="google">Google Workspace</option>
            </Select>
          </Field>
          <Field label="Workday length (h)">
            <Input type="number" min={1} max={12} value={s.workdayHours} onChange={(e) => setS({ ...s, workdayHours: Number(e.target.value) })} />
          </Field>
          <Field label="Over-estimate alert at" hint="Flag tasks when logged time passes this % of the estimate">
            <Select value={String(s.overrunThreshold)} onChange={(e) => setS({ ...s, overrunThreshold: Number(e.target.value) })}>
              {[1, 1.1, 1.25, 1.5, 2].map((v) => (
                <option key={v} value={v}>
                  {Math.round(v * 100)}%
                </option>
              ))}
            </Select>
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title="Reminders & notifications" description="Sent by scheduled background jobs" icon={<History />} />
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Daily check-in reminder" hint="Default 9:00 AM">
              <Input type="time" value={s.checkinReminder} onChange={(e) => setS({ ...s, checkinReminder: e.target.value })} />
            </Field>
            <Field label="Daily check-out reminder" hint="Default 5:00 PM">
              <Input type="time" value={s.checkoutReminder ?? "17:00"} onChange={(e) => setS({ ...s, checkoutReminder: e.target.value })} />
            </Field>
            <Field label="Weekly summary day" className="col-span-2">
              <Select value={s.weeklySummaryDay} onChange={(e) => setS({ ...s, weeklySummaryDay: e.target.value })}>
                {["Monday", "Friday", "Saturday"].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </Select>
            </Field>
          </div>
          {(
            [
              ["email", "Email", "Amazon SES / SendGrid"],
              ["slack", "Slack", "Incoming webhook"],
              ["teams", "Microsoft Teams", "Incoming webhook"],
            ] as const
          ).map(([key, label, hint]) => (
            <label key={key} className="flex items-center justify-between rounded-lg border px-4 py-3">
              <span className="text-sm">
                {label}
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
              <Switch checked={s.channels[key]} onChange={(v) => setS({ ...s, channels: { ...s.channels, [key]: v } })} label={label} />
            </label>
          ))}
        </CardContent>
      </Card>
      <div className="flex justify-end xl:col-span-2">
        <div className="flex gap-2">
          <Button variant="outline" disabled={!dirty} onClick={() => setS(state.settings)}>
            Discard
          </Button>
          <Button disabled={!dirty} onClick={save} variant={saved ? "success" : "default"}>
            {saved ? (
              <>
                <CheckCircle2 className="size-4" /> Saved
              </>
            ) : (
              "Save settings"
            )}
          </Button>
        </div>
      </div>
      <BackupCard />
    </div>
  );
}

type DriveStatus = { configured: boolean; connected: boolean; account?: string; lastBackupAt?: string; lastFile?: string; lastError?: string; error?: string };

/** Nightly copy of all data to the admin's Google Drive (runs at about 2 AM; see vercel.json). */
function BackupCard() {
  const params = useSearchParams();
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [note, setNote] = useState<{ text: string; isError?: boolean } | null>(() => {
    const d = params.get("drive");
    if (!d) return null;
    return d === "connected" ? { text: "Google Drive connected. Backups will run every night." } : { text: d, isError: true };
  });

  const call = useCallback(async (method: "GET" | "POST" | "DELETE") => {
    setBusy(true);
    try {
      const res = await fetch("/api/backup", { method, cache: "no-store" });
      const body = (await res.json()) as DriveStatus;
      setStatus(body);
      if (method === "POST") setNote(body.error ? { text: body.error, isError: true } : { text: `Backup saved to Google Drive as ${body.lastFile}.` });
    } catch {
      setNote({ text: "Can't reach the server.", isError: true });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void call("GET");
  }, [call]);

  return (
    <Card className="xl:col-span-2">
      <CardHeader title="Google Drive backups" description="Every night a full copy of CLOCKIT's data (without passwords) is saved to a “CLOCKIT backups” folder in Google Drive. The newest 30 are kept." icon={<CloudUpload />} />
      <CardContent className="space-y-4">
        {!status ? (
          <p className="text-sm text-muted-foreground">Checking…</p>
        ) : !status.configured ? (
          <p className="text-sm text-muted-foreground">Not set up yet: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the Vercel environment variables, then redeploy.</p>
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1 text-sm">
              <p>
                {status.connected ? (
                  <Badge className="bg-success-soft text-success-soft-foreground">Connected{status.account ? ` · ${status.account}` : ""}</Badge>
                ) : (
                  <Badge className="bg-warning-soft text-warning-soft-foreground">Not connected</Badge>
                )}
              </p>
              <p className="text-muted-foreground">{status.lastBackupAt ? `Last backup ${fmtDateTime(status.lastBackupAt)} · ${status.lastFile}` : "No backup yet"}</p>
              {status.lastError && <p className="text-danger">Last attempt failed: {status.lastError}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {status.connected ? (
                <>
                  <Button variant="outline" disabled={busy} onClick={() => setConfirmDisconnect(true)}>
                    Disconnect
                  </Button>
                  <Button disabled={busy} onClick={() => call("POST")}>
                    <CloudUpload /> {busy ? "Working…" : "Back up now"}
                  </Button>
                </>
              ) : (
                <Button onClick={() => (location.href = "/api/google/connect")}>Connect Google Drive</Button>
              )}
            </div>
          </div>
        )}
        {note && (
          <p className={cn("rounded-lg px-3 py-2 text-sm", note.isError ? "bg-danger-soft text-danger-soft-foreground" : "bg-muted")}>
            {note.text}
          </p>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        onConfirm={() => call("DELETE")}
        variant="destructive"
        title="Disconnect Google Drive?"
        description="Nightly backups will stop until you reconnect a Google Drive account."
        confirmLabel="Disconnect"
      />
    </Card>
  );
}

function AuditTab() {
  const { state } = useStore();
  const [q, setQ] = useState("");
  const rows = state.audit.filter((a) => !q || `${a.action} ${a.detail} ${userById(state, a.actorId)?.name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Audit log"
        description="Who changed what and when — kept for trust and dispute resolution."
        icon={<History />}
        action={
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} className="w-52 pl-9" />
          </div>
        }
      />
      <div className="max-h-[560px] overflow-auto border-t scrollbar-thin">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-5 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">Who</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-5 py-2 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((a) => {
              const u = userById(state, a.actorId);
              return (
                <tr key={a.id} className="hover:bg-muted/40">
                  <td className="tabular px-5 py-2.5 whitespace-nowrap text-muted-foreground">{fmtDateTime(a.at)}</td>
                  <td className="px-3 py-2.5">
                    {u && (
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <Avatar name={u.name} color={u.color} size="xs" /> {u.name}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{a.action}</code>
                  </td>
                  <td className="px-5 py-2.5 text-foreground/90">{a.detail}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <EmptyState icon={<History />} title="No matching events" />}
      </div>
    </Card>
  );
}
