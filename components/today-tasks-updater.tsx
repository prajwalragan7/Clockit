"use client";

import { AlertTriangle, ArrowDown, CheckCircle2, Circle, FileUp, ListChecks, OctagonAlert, Sparkles } from "lucide-react";
import { useState } from "react";
import { DueLabel, PriorityLabel, ProjectTag } from "@/components/domain";
import { PdfTaskImportDialog } from "@/components/pdf-task-import";
import { Badge, Button, Card, CardHeader, EmptyState, Progress } from "@/components/ui";
import { canWorkOnTask, isOverdue, projectById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { TaskStatus } from "@/lib/types";
import { cn, fmtDuration } from "@/lib/utils";

/** Tasks assigned to the current user that belong to today (planned today, due today, or overdue). */
function useTodayTasks() {
  const { state, me, today } = useStore();
  return state.tasks
    .filter((t) => t.assigneeId === me.id && (t.plannedFor === today || t.dueDate === today || isOverdue(t, today)))
    .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || a.dueDate.localeCompare(b.dueDate));
}

/**
 * Prominent reminder message shown at the top of Home telling the user to mark
 * today's tasks complete or not (with a quick scroll jump to the updater card).
 */
export function TodayTasksReminder() {
  const tasks = useTodayTasks();
  if (!tasks.length) return null;

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const remaining = tasks.length - doneCount;
  const progress = Math.round((doneCount / tasks.length) * 100);

  const jump = () => {
    document.getElementById("today-tasks-check")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (remaining === 0) {
    return (
      <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-success/30 bg-success-soft/85 px-4 py-3 sm:flex-row sm:items-center">
        <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-success/15 text-success-soft-foreground">
          <Sparkles className="size-4" />
        </div>
        <p className="flex-1 text-sm text-success-soft-foreground">
          <span className="font-semibold">All done for today!</span> You&apos;ve marked all {tasks.length} task{tasks.length === 1 ? "" : "s"} complete.
        </p>
        <Button size="sm" variant="outline" onClick={jump}>
          Review list
        </Button>
      </div>
    );
  }

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary-soft/65 px-4 py-3 sm:mb-6 sm:flex-row sm:items-center sm:rounded-2xl sm:bg-gradient-to-r sm:from-primary-soft/95 sm:via-primary-soft/75 sm:to-card sm:py-3.5 sm:shadow-xs">
      <div className="flex items-start gap-3 sm:min-w-0 sm:flex-1 sm:items-center">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary-soft-foreground sm:size-9 sm:rounded-xl">
          <AlertTriangle className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-snug font-medium text-foreground sm:text-sm">
            <span className="font-semibold">Reminder:</span> You have{" "}
            <span className="font-bold text-primary">{remaining} task{remaining === 1 ? "" : "s"}</span> for today waiting to be marked complete or not.
          </p>
          <div className="mt-2 flex items-center gap-2.5 sm:gap-3">
            <Progress value={progress} tone={progress >= 75 ? "success" : "primary"} className="h-1.5 max-w-[180px] bg-background/70 dark:bg-white/12 sm:max-w-[220px]" />
            <span className="tabular text-[11px] font-medium text-muted-foreground sm:text-xs">
              {doneCount} / {tasks.length} done
            </span>
          </div>
        </div>
      </div>
      <Button size="sm" onClick={jump} className="w-full shrink-0 sm:w-auto">
        Update tasks <ArrowDown />
      </Button>
    </div>
  );
}

/**
 * Interactive section on Home where the user marks each of today's tasks as
 * Complete, Not done (in progress), or Blocked — plus a quick PDF import action.
 */
export function TodayTasksUpdater({ className }: { className?: string }) {
  const { state, me, today, actions } = useStore();
  const [importOpen, setImportOpen] = useState(false);
  const tasks = useTodayTasks();

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const remaining = tasks.length - doneCount;
  const progress = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  const setStatus = (taskId: string, status: TaskStatus) => {
    actions.updateTask(taskId, { status });
  };

  return (
    <>
      <Card id="today-tasks-check" className={cn("scroll-mt-20 overflow-hidden", className)}>
        <CardHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              Today&apos;s task check-in
              {tasks.length > 0 && (
                <Badge className={remaining === 0 ? "bg-success-soft text-success-soft-foreground" : "bg-warning-soft text-warning-soft-foreground"}>
                  {remaining === 0 ? "All complete" : `${remaining} left`}
                </Badge>
              )}
            </span>
          }
          description={
            tasks.length
              ? `${doneCount} of ${tasks.length} completed · mark each task complete or not as you finish your day`
              : "No tasks are due or planned for today yet — upload a task PDF to fill them automatically."
          }
          icon={<ListChecks />}
          action={
            <Button size="sm" variant="soft" onClick={() => setImportOpen(true)}>
              <FileUp /> Import PDF
            </Button>
          }
        />

        {tasks.length > 0 && (
          <div className="px-5 pb-3">
            <Progress value={progress} tone={remaining === 0 ? "success" : "primary"} className="h-1.5" />
          </div>
        )}

        {tasks.length ? (
          <ul className="divide-y border-t">
            {tasks.map((t) => {
              const done = t.status === "done";
              const blocked = t.status === "blocked";
              const canEdit = canWorkOnTask(state, me, t);
              return (
                <li
                  key={t.id}
                  className={cn(
                    "flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center",
                    done ? "bg-success-soft/20" : blocked ? "bg-danger-soft/20" : "hover:bg-muted/35",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setStatus(t.id, done ? "in_progress" : "done")}
                        aria-label={done ? `Mark "${t.title}" as not complete` : `Mark "${t.title}" as complete`}
                        className="mt-0.5 shrink-0 text-muted-foreground transition hover:scale-110 disabled:opacity-50"
                      >
                        {done ? (
                          <CheckCircle2 className="size-5 text-success" />
                        ) : blocked ? (
                          <OctagonAlert className="size-5 text-danger" />
                        ) : (
                          <Circle className="size-5 text-muted-foreground/60 hover:text-primary" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate text-sm font-medium", done && "text-muted-foreground line-through")}>{t.title}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <ProjectTag project={projectById(state, t.projectId)} />
                          <PriorityLabel priority={t.priority} />
                          <span className="tabular">{fmtDuration(t.estimateHours * 60)}</span>
                          <DueLabel task={t} today={today} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Quick 1-click Complete / Not done / Blocked selector */}
                  <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:shrink-0 sm:flex-wrap sm:items-center" role="group" aria-label={`Status for ${t.title}`}>
                    <Button
                      size="sm"
                      variant={done ? "success" : "outline"}
                      disabled={!canEdit}
                      onClick={() => setStatus(t.id, "done")}
                      aria-pressed={done}
                      className="px-2 sm:px-3"
                    >
                      <CheckCircle2 /> <span className="sm:hidden">Done</span><span className="hidden sm:inline">Complete</span>
                    </Button>
                    <Button
                      size="sm"
                      variant={!done && !blocked ? "soft" : "outline"}
                      disabled={!canEdit}
                      onClick={() => setStatus(t.id, t.status === "todo" ? "todo" : "in_progress")}
                      aria-pressed={!done && !blocked}
                      className="px-2 sm:px-3"
                    >
                      <span className="sm:hidden">Open</span><span className="hidden sm:inline">Not done</span>
                    </Button>
                    <Button
                      size="sm"
                      variant={blocked ? "destructive-soft" : "ghost"}
                      disabled={!canEdit}
                      onClick={() => setStatus(t.id, blocked ? "in_progress" : "blocked")}
                      aria-pressed={blocked}
                      title="Mark as blocked"
                      className="px-2 sm:px-3"
                    >
                      <OctagonAlert /> Blocked
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={<ListChecks />}
            title="No tasks scheduled for today"
            description="Upload a PDF list of tasks and we'll extract them and pre-fill the form for you to confirm."
            action={
              <Button onClick={() => setImportOpen(true)}>
                <FileUp /> Import tasks from PDF
              </Button>
            }
          />
        )}
      </Card>

      {importOpen && <PdfTaskImportDialog onClose={() => setImportOpen(false)} />}
    </>
  );
}
