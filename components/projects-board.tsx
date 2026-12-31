"use client";

import { CornerDownRight, FolderKanban, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { Avatar, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, Select, Switch, Tabs } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/constants";
import { canManageProject, projectById, projectMemberIds, projectsInOrder, sumMin, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Project } from "@/lib/types";
import { cn, fmtDuration } from "@/lib/utils";

const BLANK = { name: "", code: "", client: "", color: "#4f6355", billable: true, parentId: "" };

/** Choose dark or white text for arbitrary custom project badge colors. */
function contrastInk(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#1f2421" : "#ffffff";
}

/**
 * Project cards plus "New project". Admins manage every project; managers add projects and manage
 * their own. Each project has its people (who can get tasks on it) and can have subprojects.
 */
export function ProjectsBoard() {
  const { state, me, actions } = useStore();
  const [adding, setAdding] = useState<{ parentId: string } | null>(null);
  const [editing, setEditing] = useState<Project | null>(null);
  const [people, setPeople] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("active");

  const needle = q.trim().toLowerCase();
  const ordered = projectsInOrder(state).filter((p) => {
    if (filter === "active" && !p.active) return false;
    if (filter === "inactive" && p.active) return false;
    if (!needle) return true;
    return [p.name, p.code, p.client].some((x) => x.toLowerCase().includes(needle));
  });

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search projects, codes or clients…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={filter}
            onChange={setFilter}
            items={[
              { value: "active", label: "Active" },
              { value: "all", label: "All" },
              { value: "inactive", label: "Inactive" },
            ]}
          />
          <Button onClick={() => setAdding({ parentId: "" })}>
            <Plus /> New project
          </Button>
        </div>
      </Card>

      {ordered.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ordered.map((p) => {
            const subIds = state.projects.filter((x) => x.parentId === p.id).map((x) => x.id);
            const ids = new Set([p.id, ...subIds]);
            const tasks = state.tasks.filter((t) => ids.has(t.projectId));
            const hours = sumMin(state.entries.filter((e) => ids.has(e.projectId)));
            const canManage = canManageProject(me, p);
            const parent = p.parentId ? projectById(state, p.parentId) : undefined;
            const memberIds = projectMemberIds(state, p);
            const inherited = !p.memberIds?.length && !!memberIds.length;
            return (
              <Card key={p.id} className={cn("flex flex-col p-5 transition-shadow hover:shadow-[0_4px_14px_rgba(16,24,40,0.06)]", !p.active && "opacity-65", parent && "border-l-4")} style={parent ? { borderLeftColor: parent.color } : undefined}>
                {parent && (
                  <p className="mb-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <CornerDownRight className="size-3.5" /> Subproject of {parent.name}
                  </p>
                )}
                <div className="flex items-start gap-3">
                  <div
                    className="grid size-10 shrink-0 place-items-center rounded-lg text-xs font-bold shadow-xs"
                    style={{ background: p.color, color: contrastInk(p.color) }}
                  >
                    {p.code}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{p.client || "Internal"}</p>
                  </div>
                  {canManage && <Switch checked={p.active} onChange={(v) => actions.updateProject(p.id, { active: v })} label="Active" />}
                </div>

                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => setPeople(p)}
                  aria-label={`People on ${p.name}`}
                  className="mt-4 flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition enabled:hover:bg-muted"
                >
                  <Users className="size-4 shrink-0 text-muted-foreground" />
                  {memberIds.length ? (
                    <>
                      <span className="flex -space-x-1.5">
                        {memberIds.slice(0, 6).map((id) => {
                          const u = userById(state, id);
                          return u && <Avatar key={id} name={u.name} color={u.color} size="xs" className="ring-2 ring-card" />;
                        })}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {memberIds.length} {memberIds.length === 1 ? "person" : "people"}
                        {inherited && ` (same as ${parent?.name})`}
                      </span>
                    </>
                  ) : (
                    <span className="flex-1 text-muted-foreground">Open to everyone</span>
                  )}
                  {canManage && <span className="font-medium text-primary">People</span>}
                </button>

                <div className="mt-auto flex flex-wrap items-center gap-1 pt-3 text-xs">
                  <span className="mr-auto text-muted-foreground">
                    {tasks.length} tasks · {tasks.filter((t) => t.status !== "done").length} open · {fmtDuration(hours)}
                  </span>
                  {canManage && !parent && (
                    <Button variant="ghost" size="sm" onClick={() => setAdding({ parentId: p.id })} aria-label={`Add subproject to ${p.name}`}>
                      <Plus /> Subproject
                    </Button>
                  )}
                  {canManage && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                        <Pencil /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-danger"
                        aria-label={`Delete ${p.name}`}
                        title={`Delete ${p.name}`}
                        onClick={() => setDeleting(p)}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<FolderKanban />}
            title={needle ? "No projects match your search" : filter === "inactive" ? "No inactive projects" : "No projects yet"}
            action={
              !needle && filter !== "inactive" ? (
                <Button onClick={() => setAdding({ parentId: "" })}>
                  <Plus /> New project
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      {adding && <ProjectDialog parentId={adding.parentId} onClose={() => setAdding(null)} />}
      {editing && <ProjectDialog key={editing.id} project={editing} onClose={() => setEditing(null)} />}
      {people && <PeopleDialog key={people.id} project={people} onClose={() => setPeople(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && actions.deleteProject(deleting.id)}
        variant="destructive"
        title="Delete project?"
        description={deleting ? `Delete the project "${deleting.name}"? This can't be undone.` : ""}
        confirmLabel="Delete project"
      />
    </div>
  );
}

/** New project or subproject, or edit one (`project` given). */
function ProjectDialog({ project, parentId, onClose }: { project?: Project; parentId?: string; onClose: () => void }) {
  const { state, me, actions } = useStore();
  const [f, setF] = useState(
    project ? { name: project.name, code: project.code, client: project.client, color: project.color, billable: project.billable, parentId: project.parentId ?? "" } : { ...BLANK, parentId: parentId ?? "" },
  );
  const hasSubs = !!project && state.projects.some((x) => x.parentId === project.id);
  // a subproject goes under a top-level project the person manages
  const parents = state.projects.filter((p) => !p.parentId && p.id !== project?.id && (canManageProject(me, p) || p.id === f.parentId));
  const save = () => {
    const data = { ...f, name: f.name.trim(), client: f.client.trim(), code: f.code.trim().toUpperCase().slice(0, 4) };
    if (project) actions.updateProject(project.id, data);
    else actions.addProject({ ...data, active: true });
    onClose();
  };
  const parent = projectById(state, f.parentId);
  return (
    <Dialog
      open
      onClose={onClose}
      title={project ? `Edit ${project.name}` : parent ? `New subproject of ${parent.name}` : "New project"}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!f.name.trim() || !f.code.trim()} onClick={save}>
            {project ? "Save changes" : parent ? "Create subproject" : "Create project"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Name" className="col-span-2">
          <Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Code" hint="Up to 4 letters">
          <Input value={f.code} maxLength={4} onChange={(e) => setF({ ...f, code: e.target.value })} />
        </Field>
        <Field label="Client">
          <Input value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} />
        </Field>
        <Field label="Color">
          <Input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-9 p-1" />
        </Field>
        <Field label="Part of" hint={hasSubs ? "It has subprojects, so it stays a main project" : "Leave as main project, or put it under another"}>
          <Select value={f.parentId} disabled={hasSubs} onChange={(e) => setF({ ...f, parentId: e.target.value })} aria-label="Part of">
            <option value="">— Main project —</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}

/** Pick who works on a project. Not fixed: tick and untick people any time to move them between projects. */
function PeopleDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { state, actions } = useStore();
  const [picked, setPicked] = useState(new Set(project.memberIds ?? []));
  const [q, setQ] = useState("");
  const parent = project.parentId ? projectById(state, project.parentId) : undefined;
  const people = state.users
    .filter((u) => u.active && u.role !== "admin" && (!q || u.name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name));
  // the person's other projects, so moving someone is one untick + one tick
  const otherProjects = (userId: string) => state.projects.filter((p) => p.id !== project.id && p.memberIds?.includes(userId)).map((p) => p.name);
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`People on ${project.name}`}
      description={
        parent
          ? `Only these people get tasks on this subproject. Tick no one to use the same people as ${parent.name}.`
          : "Only these people get tasks on this project. Tick no one to keep it open to everyone. You can change this any time."
      }
      footer={
        <>
          <span className="mr-auto self-center text-sm text-muted-foreground">{picked.size ? `${picked.size} selected` : parent ? `Same as ${parent.name}` : "Open to everyone"}</span>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              actions.updateProject(project.id, { memberIds: [...picked] });
              onClose();
            }}
          >
            Save people
          </Button>
        </>
      }
    >
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Search people…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
      </div>
      <div className="max-h-[50vh] divide-y overflow-y-auto rounded-xl border scrollbar-thin">
        {people.map((u) => {
          const others = otherProjects(u.id);
          return (
            <label key={u.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-muted/50">
              <input type="checkbox" checked={picked.has(u.id)} onChange={() => toggle(u.id)} className="size-4 accent-[var(--color-primary)]" />
              <Avatar name={u.name} color={u.color} size="xs" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{u.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {ROLE_LABEL[u.role]}
                  {others.length ? ` · also on ${others.join(", ")}` : ""}
                </span>
              </span>
            </label>
          );
        })}
        {!people.length && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No one matches</p>}
      </div>
    </Dialog>
  );
}
