"use client";

import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Lock, Plus, Send, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { SheetBadge, TaskOptions } from "@/components/domain";
import { Avatar, Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, PageHeader, Tabs, Textarea } from "@/components/ui";
import { entriesFor, isManagerish, projectById, sheetStatus, sumMin, taskById, teamMembers, timesheetFor, unavailabilityLabel, unavailableOn, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { cn, downloadCSV, fmtDate, fmtDateTime, fmtDuration, fmtHM, isWeekend, parseHM, shiftISO, weekDates, weekStartOf } from "@/lib/utils";

export default function TimesheetsPage() {
  return (
    <Suspense>
      <TimesheetsView />
    </Suspense>
  );
}

function TimesheetsView() {
  const { state, me, weekStart } = useStore();
  const params = useSearchParams();
  const [week, setWeek] = useState(params.get("week") ? weekStartOf(params.get("week")!) : weekStart);
  // admins don't keep a timesheet of their own — they only review others'
  const [tab, setTab] = useState<"mine" | "approvals">(me.role === "admin" || (params.get("tab") === "approvals" && isManagerish(me)) ? "approvals" : "mine");
  const members = teamMembers(state, me);
  const pendingCount = state.timesheets.filter((t) => t.status === "submitted" && members.some((m) => m.id === t.userId)).length;

  return (
    <>
      <PageHeader
        title="Timesheets"
        description={
          tab === "mine"
            ? "Type hours straight into your week, then submit it for approval at the end of the week."
            : "Review what your team submitted. Approve it, or send it back with a note so they can fix it."
        }
        actions={
          me.role === "manager" && (
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: "mine", label: "My timesheet" },
                { value: "approvals", label: "Approvals", count: pendingCount },
              ]}
            />
          )
        }
      />
      {tab === "mine" ? (
        <>
          <WeekNav week={week} setWeek={setWeek} />
          <MySheet week={week} />
        </>
      ) : (
        <Approvals members={members} />
      )}
    </>
  );
}

function WeekNav({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  const { weekStart } = useStore();
  return (
    <div className="mb-4 flex items-center gap-2">
      <Button variant="outline" size="icon-sm" onClick={() => setWeek(shiftISO(week, -7))} aria-label="Previous week">
        <ChevronLeft />
      </Button>
      <span className="min-w-52 text-center text-sm font-semibold">
        {fmtDate(week, { month: "short", day: "numeric" })} – {fmtDate(shiftISO(week, 6), { month: "short", day: "numeric", year: "numeric" })}
      </span>
      <Button variant="outline" size="icon-sm" onClick={() => setWeek(shiftISO(week, 7))} disabled={week >= weekStart} aria-label="Next week">
        <ChevronRight />
      </Button>
      {week !== weekStart && (
        <Button variant="ghost" size="sm" onClick={() => setWeek(weekStart)}>
          This week
        </Button>
      )}
    </div>
  );
}

/** Task × day grid for one person's week. */
function SheetGrid({ user, week }: { user: User; week: string }) {
  const { state, today } = useStore();
  const days = weekDates(week);
  const entries = entriesFor(state, [user.id], days);
  const taskIds = [...new Set(entries.map((e) => e.taskId))];
  const target = state.settings.workdayHours * 60;

  if (!entries.length) return <EmptyState icon={<Lock />} title="No time logged this week" />;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
            <th className="px-5 py-2.5 text-left font-medium">Project / task</th>
            {days.map((d) => (
              <th key={d} className={cn("w-[72px] px-2 py-2.5 text-center font-medium", d === today && "text-primary", isWeekend(d) && "opacity-60")}>
                {fmtDate(d, { weekday: "short" })}
                <div className="font-normal">{fmtDate(d, { day: "numeric" })}</div>
              </th>
            ))}
            <th className="w-20 px-5 py-2.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {taskIds.map((tid) => {
            const t = taskById(state, tid);
            const p = projectById(state, t?.projectId);
            const row = entries.filter((e) => e.taskId === tid);
            return (
              <tr key={tid} className="hover:bg-muted/30">
                <td className="max-w-[280px] px-5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="size-2 shrink-0 rounded-[3px]" style={{ background: p?.color }} />
                    <span className="truncate font-medium">{t?.title}</span>
                  </div>
                  <span className="ml-4 text-xs text-muted-foreground">{p?.code}</span>
                </td>
                {days.map((d) => {
                  const min = sumMin(row.filter((e) => e.date === d));
                  return (
                    <td key={d} className={cn("tabular px-2 py-2.5 text-center", !min && "text-muted-foreground/40", isWeekend(d) && "bg-muted/30")}>
                      {min ? fmtHM(min) : "·"}
                    </td>
                  );
                })}
                <td className="tabular px-5 py-2.5 text-right font-semibold">{fmtHM(sumMin(row))}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 bg-muted/40 font-semibold">
            <td className="px-5 py-3">Daily total</td>
            {days.map((d) => {
              const min = sumMin(entries.filter((e) => e.date === d));
              const short = !isWeekend(d) && d < today && min < target * 0.75;
              return (
                <td key={d} className={cn("tabular px-2 py-3 text-center", short && "text-danger", !min && "text-muted-foreground/40")}>
                  {min ? fmtHM(min) : "–"}
                </td>
              );
            })}
            <td className="tabular px-5 py-3 text-right text-primary">{fmtHM(sumMin(entries))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** The signed-in member's own week, editable: type h:mm (or decimal hours) straight into a cell. */
function EditableGrid({ week }: { week: string }) {
  const { state, me, today, actions } = useStore();
  const days = weekDates(week);
  const entries = entriesFor(state, [me.id], days);
  const [extraRows, setExtraRows] = useState<string[]>([]);
  const [bad, setBad] = useState<string | null>(null);
  const rowIds = [...new Set([...entries.map((e) => e.taskId), ...extraRows])];
  const addable = state.tasks.filter((t) => t.assigneeId === me.id && t.status !== "done" && !rowIds.includes(t.id));
  const target = state.settings.workdayHours * 60;

  const commit = (taskId: string, date: string, raw: string, current: number) => {
    const min = parseHM(raw);
    const key = `${taskId}|${date}`;
    if (min === null || min > 24 * 60) {
      setBad(key);
      return;
    }
    setBad(null);
    if (min !== current) actions.setCellMinutes(taskId, date, min);
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
            <th className="px-5 py-2.5 text-left font-medium">Project / task</th>
            {days.map((d) => (
              <th key={d} className={cn("w-[84px] px-1 py-2.5 text-center font-medium", d === today && "text-primary", isWeekend(d) && "opacity-60")}>
                {fmtDate(d, { weekday: "short" })}, {fmtDate(d, { day: "numeric" })}
              </th>
            ))}
            <th className="w-20 px-5 py-2.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rowIds.map((tid) => {
            const t = taskById(state, tid);
            const p = projectById(state, t?.projectId);
            const row = entries.filter((e) => e.taskId === tid);
            return (
              <tr key={tid}>
                <td className="max-w-[260px] px-5 py-2">
                  <div className="flex items-center gap-2">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: p?.color }} />
                    <span className="truncate font-medium">{t?.title}</span>
                  </div>
                  <span className="ml-4 text-xs" style={{ color: p?.color }}>
                    {p?.name}
                  </span>
                </td>
                {days.map((d) => {
                  const min = sumMin(row.filter((e) => e.date === d));
                  const future = d > today;
                  const key = `${tid}|${d}`;
                  return (
                    <td key={d} className={cn("px-1 py-2 text-center", isWeekend(d) && "bg-muted/30")}>
                      <input
                        key={`${key}|${min}`}
                        defaultValue={min ? fmtHM(min) : ""}
                        disabled={future}
                        inputMode="decimal"
                        placeholder={future ? "" : "0:00"}
                        aria-label={`${t?.title} on ${fmtDate(d, { weekday: "long" })}`}
                        onBlur={(e) => commit(tid, d, e.target.value, min)}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                        className={cn(
                          "tabular h-9 w-[70px] rounded-md border bg-card text-center text-sm outline-none transition placeholder:text-muted-foreground/40 focus:border-ring focus:ring-3 focus:ring-ring/15 disabled:border-transparent disabled:bg-transparent",
                          bad === key && "border-danger ring-3 ring-danger/15",
                        )}
                      />
                    </td>
                  );
                })}
                <td className="tabular px-5 py-2 text-right font-semibold">{fmtHM(sumMin(row))}</td>
              </tr>
            );
          })}
          <tr>
            <td className="px-5 py-2.5" colSpan={9}>
              <div className="flex items-center gap-2">
                <Plus className="size-4 shrink-0 text-primary" />
                <div className="relative flex items-center">
                  <select
                    value=""
                    onChange={(e) => e.target.value && setExtraRows((r) => [...r, e.target.value])}
                    disabled={!addable.length}
                    className="h-8 max-w-xs appearance-none rounded-md bg-transparent pr-6 text-sm font-medium text-primary outline-none hover:underline disabled:text-muted-foreground"
                    aria-label="Add a task row"
                  >
                    <option value="">{addable.length ? "Add a task row…" : "All your open tasks are on the sheet"}</option>
                    <TaskOptions state={state} tasks={addable} />
                  </select>
                  {addable.length > 0 && <ChevronDown className="pointer-events-none absolute right-0 size-4 text-primary" />}
                </div>
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="border-t-2 bg-muted/40 font-semibold">
            <td className="px-5 py-3">Total</td>
            {days.map((d) => {
              const min = sumMin(entries.filter((e) => e.date === d));
              const short = !isWeekend(d) && d < today && min < target * 0.75;
              return (
                <td key={d} className={cn("tabular px-1 py-3 text-center", short && "text-danger", !min && "text-muted-foreground/40")}>
                  {fmtHM(min)}
                </td>
              );
            })}
            <td className="tabular px-5 py-3 text-right text-primary">{fmtHM(sumMin(entries))}</td>
          </tr>
        </tfoot>
      </table>
      {bad && <p className="border-t px-5 py-2.5 text-xs text-danger">That value isn&apos;t a valid duration. Type 1:30 or 1.5.</p>}
    </div>
  );
}

function sheetCsv(state: ReturnType<typeof useStore>["state"], users: User[], week: string) {
  const days = weekDates(week);
  const rows: (string | number)[][] = [["Employee", "Email", "Date", "Project", "Task", "Hours", "Note", "Timesheet status"]];
  for (const u of users) {
    for (const e of entriesFor(state, [u.id], days).sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([u.name, u.email, e.date, projectById(state, e.projectId)?.name ?? "", taskById(state, e.taskId)?.title ?? "", (e.durationMin / 60).toFixed(2), e.note, sheetStatus(state, u.id, week)]);
    }
  }
  downloadCSV(`timesheet_${week}.csv`, rows);
}

function MySheet({ week }: { week: string }) {
  const { state, me, today, actions } = useStore();
  const [confirm, setConfirm] = useState(false);
  const sheet = timesheetFor(state, me.id, week);
  const status = sheet?.status ?? "draft";
  const days = weekDates(week);
  const entries = entriesFor(state, [me.id], days);
  const total = sumMin(entries);
  // working days with no time — days marked fully unavailable in the check-in don't count
  const missingDays = days.filter(
    (d) => !isWeekend(d) && d <= today && !entries.some((e) => e.date === d) && !unavailableOn(state, me.id, d).some((u) => u.kind === "full"),
  );
  const reviewer = userById(state, sheet?.reviewedById);
  // timesheets go to the person's manager (set in Settings → Users); admins can approve anyone's
  const approver = userById(state, me.managerId);
  const approverName = approver ? `${approver.name} (${approver.title})` : "an admin";

  return (
    <>
      {status === "rejected" && (
        <div className="mb-4 flex gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-semibold">{reviewer?.name ?? "Your manager"} requested changes</p>
            <p className="mt-0.5">{sheet?.comment}</p>
            <p className="mt-1 text-xs opacity-80">Update your hours below (or on the Time tracker page), then resubmit.</p>
          </div>
        </div>
      )}
      <Card className="overflow-hidden">
        <CardHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              My timesheet <SheetBadge status={status} />
            </span>
          }
          description={
            <>
              <b className="tabular text-foreground">{fmtDuration(total)}</b> logged of {me.weeklyCapacity}h
              {status === "approved" && reviewer
                ? ` · approved by ${reviewer.name} on ${fmtDateTime(sheet!.reviewedAt!)}`
                : sheet?.submittedAt && status === "submitted"
                  ? ` · submitted ${fmtDateTime(sheet.submittedAt)}, waiting for ${approver?.name ?? "an admin"}`
                  : " · goes to team leader"}
            </>
          }
          action={
            <>
              <Button variant="outline" size="sm" onClick={() => sheetCsv(state, [me], week)} disabled={!entries.length}>
                <Download /> CSV
              </Button>
              {(status === "draft" || status === "rejected") && (
                <Button size="sm" onClick={() => setConfirm(true)} disabled={!entries.length}>
                  <Send /> {status === "rejected" ? "Resubmit" : "Submit for approval"}
                </Button>
              )}
            </>
          }
        />
        {status === "draft" || status === "rejected" ? <EditableGrid week={week} /> : <SheetGrid user={me} week={week} />}
      </Card>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title="Submit timesheet?"
        description={`${fmtDuration(total)} for the week of ${fmtDate(week, { month: "long", day: "numeric" })} goes to ${approverName} for approval. Your entries for that week are locked until they approve it or send it back.`}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                actions.submitTimesheet(week);
                setConfirm(false);
              }}
            >
              Submit
            </Button>
          </>
        }
      >
        {missingDays.length > 0 ? (
          <p className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            No time logged on {missingDays.map((d) => fmtDate(d, { weekday: "long" })).join(", ")}. Submit anyway if that&apos;s correct (leave, holiday).
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Every working day has time logged. Looks good!</p>
        )}
      </Dialog>
    </>
  );
}

function Approvals({ members }: { members: User[] }) {
  const { state, weekStart } = useStore();
  const [week, setWeek] = useState(shiftISO(weekStart, -7));
  const queue = state.timesheets
    .filter((t) => t.status === "submitted" && members.some((m) => m.id === t.userId))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart) || (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""));
  const [done, setDone] = useState<string | null>(null);

  return (
    <>
      <section className="mb-8">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-lg font-semibold">Waiting for your review</h2>
          {queue.length > 0 && <span className="rounded-full bg-warning-soft px-2 text-sm font-semibold text-warning-soft-foreground">{queue.length}</span>}
        </div>
        {done && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success-soft-foreground">
            <Check className="size-4" /> {done}
          </div>
        )}
        {queue.length ? (
          <div className="space-y-4">
            {queue.map((t, i) => (
              <ReviewCard key={t.id} userId={t.userId} week={t.weekStart} defaultOpen={i === 0} onDone={setDone} />
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState icon={<Check />} title="You're all caught up" description="When someone in your team submits a timesheet, it shows up here for you to approve." />
          </Card>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">All team timesheets</h2>
        <WeekNav week={week} setWeek={setWeek} />
        <TeamWeek week={week} members={members} />
      </section>
    </>
  );
}

/** One submitted timesheet to review: summary, the hours grid, and Approve / Request changes. */
function ReviewCard({ userId, week, defaultOpen, onDone }: { userId: string; week: string; defaultOpen: boolean; onDone: (msg: string) => void }) {
  const { state, today, actions } = useStore();
  const [open, setOpen] = useState(defaultOpen);
  const [rejecting, setRejecting] = useState(false);
  const [comment, setComment] = useState("");
  const m = userById(state, userId)!;
  const sheet = timesheetFor(state, userId, week)!;
  const days = weekDates(week);
  const total = sumMin(entriesFor(state, [userId], days));
  const away = state.unavailability.filter((u) => u.userId === userId && days.includes(u.date));
  const missing = days.filter(
    (d) => !isWeekend(d) && d <= today && !entriesFor(state, [userId], [d]).length && !away.some((u) => u.date === d && u.kind === "full"),
  );
  const first = m.name.split(" ")[0];

  return (
    <Card className="overflow-hidden border-warning/40">
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={m.name} color={m.color} />
          <div className="min-w-0">
            <p className="font-semibold">
              {m.name} <span className="font-normal text-muted-foreground">· week of {fmtDate(week, { month: "short", day: "numeric" })} – {fmtDate(shiftISO(week, 6), { month: "short", day: "numeric" })}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              <b className="tabular text-foreground">{fmtDuration(total)}</b> of {m.weeklyCapacity}h · submitted {sheet.submittedAt ? fmtDateTime(sheet.submittedAt) : "—"}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {missing.length > 0 && (
                <Badge className="bg-danger-soft text-danger-soft-foreground">
                  <AlertTriangle className="size-3" /> No time on {missing.map((d) => fmtDate(d, { weekday: "short" })).join(", ")}
                </Badge>
              )}
              {away.map((u) => (
                <Badge key={u.id} className="bg-warning-soft text-warning-soft-foreground">
                  Away {fmtDate(u.date, { weekday: "short" })} · {unavailabilityLabel(u)}
                </Badge>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
            <ChevronDown className={cn("transition", open && "rotate-180")} /> {open ? "Hide hours" : "Review hours"}
          </Button>
          <Button variant="outline" onClick={() => setRejecting(true)}>
            <X className="text-danger" /> Request changes
          </Button>
          <Button
            variant="success"
            onClick={() => {
              actions.reviewTimesheet(userId, week, "approved");
              onDone(`Approved ${first}'s timesheet for the week of ${fmtDate(week)}.`);
            }}
          >
            <Check /> Approve
          </Button>
        </div>
      </div>
      {open && (
        <div className="border-t bg-muted/20">
          <SheetGrid user={m} week={week} />
        </div>
      )}

      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        size="sm"
        title={`Request changes from ${first}`}
        description="The timesheet goes back to them with your note, and their entries unlock so they can fix them."
        footer={
          <>
            <Button variant="outline" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!comment.trim()}
              onClick={() => {
                actions.reviewTimesheet(userId, week, "rejected", comment.trim());
                setRejecting(false);
                onDone(`Sent ${first}'s timesheet back with your note.`);
              }}
            >
              Send back
            </Button>
          </>
        }
      >
        <Field label="What needs to change?">
          <Textarea autoFocus value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. Thursday has no time logged — please add it." />
        </Field>
      </Dialog>
    </Card>
  );
}

/** Status of every team member's timesheet for one week (read-only overview + export). */
function TeamWeek({ week, members }: { week: string; members: User[] }) {
  const { state } = useStore();
  const [expanded, setExpanded] = useState<string | null>(null);
  const days = weekDates(week);

  // Group by manager: each manager first, with the people who report to them underneath.
  // Anyone whose manager isn't in the list goes into a final "Other" group.
  const managers = members.filter((m) => m.role === "manager");
  const groups = [
    ...managers.map((mgr) => ({ head: mgr as User | null, team: members.filter((m) => m.managerId === mgr.id) })),
    { head: null, team: members.filter((m) => m.role !== "manager" && !managers.some((mgr) => mgr.id === m.managerId)) },
  ].filter((g) => g.head || g.team.length);

  const row = (m: User, indent: boolean) => {
    const sheet = timesheetFor(state, m.id, week);
    const status = sheet?.status ?? "draft";
    const total = sumMin(entriesFor(state, [m.id], days));
    const open = expanded === m.id;
    return (
      <div key={m.id}>
        <button
          onClick={() => setExpanded(open ? null : m.id)}
          className={cn("flex w-full items-center gap-3 py-3 pr-5 text-left hover:bg-muted/40", indent ? "pl-12" : "pl-5")}
        >
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
          <Avatar name={m.name} color={m.color} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {m.name}
              {m.role === "manager" && <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary-soft-foreground">Manager</span>}
            </span>
            <span className="block text-xs text-muted-foreground">
              {status === "approved"
                ? `Approved by ${userById(state, sheet?.reviewedById)?.name ?? "—"}`
                : status === "rejected"
                  ? "Sent back — waiting for them to resubmit"
                  : status === "submitted"
                    ? "Waiting for review (see above)"
                    : "Not submitted yet"}
            </span>
          </span>
          <span className="tabular text-sm font-semibold">{fmtDuration(total)}</span>
          <span className="shrink-0 text-right">
            <SheetBadge status={status} />
          </span>
        </button>
        {open && (
          <div className="border-t bg-muted/20">
            <SheetGrid user={m} week={week} />
          </div>
        )}
      </div>
    );
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={`Week of ${fmtDate(week, { month: "long", day: "numeric" })}`}
        description={`${members.length} people${managers.length ? " · grouped by manager" : ""}`}
        action={
          <Button variant="outline" size="sm" onClick={() => sheetCsv(state, members, week)}>
            <Download /> Export week
          </Button>
        }
      />
      <div className="border-t">
        {groups.map((g, i) => (
          <div key={g.head?.id ?? "other"} className={cn(i > 0 && "border-t-2")}>
            {managers.length > 0 && (
              <p className="bg-muted/50 px-5 py-2 text-xs font-semibold text-muted-foreground">
                {g.head ? `${g.head.name}'s team · ${g.team.length} ${g.team.length === 1 ? "person" : "people"}` : "Other"}
              </p>
            )}
            <div className="divide-y">
              {g.head && row(g.head, false)}
              {g.team.map((m) => row(m, !!g.head))}
            </div>
          </div>
        ))}
        {!members.length && <EmptyState icon={<Lock />} title="No direct reports" />}
      </div>
    </Card>
  );
}
