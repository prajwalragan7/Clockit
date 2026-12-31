"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { MembersDirectory } from "@/components/members-directory";
import { Avatar, Button, Dialog, PageHeader, Tabs } from "@/components/ui";
import { joinableMembers, teamMembers } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { shiftISO, weekDates } from "@/lib/utils";

export default function TeamPage() {
  const { state, me, today, weekStart } = useStore();
  const [range, setRange] = useState<"week" | "last" | "4w">("week");
  const [adding, setAdding] = useState(false);
  const days =
    range === "week"
      ? weekDates(weekStart).filter((d) => d <= today)
      : range === "last"
        ? weekDates(shiftISO(weekStart, -7))
        : [-21, -14, -7, 0].flatMap((o) => weekDates(shiftISO(weekStart, o))).filter((d) => d <= today);

  return (
    <>
      <PageHeader
        title={me.role === "admin" ? "All members" : "My team"}
        description="Hours against capacity, plan score and overdue work for each person. Open anyone to see their full dashboard."
        actions={
          <>
            {me.role === "manager" && (
              <Button size="sm" onClick={() => setAdding(true)}>
                <UserPlus /> Add to my team
              </Button>
            )}
            <Tabs
              value={range}
              onChange={setRange}
              items={[
                { value: "week", label: "This week" },
                { value: "last", label: "Last week" },
                { value: "4w", label: "4 weeks" },
              ]}
            />
          </>
        }
      />
      <MembersDirectory members={teamMembers(state, me)} days={days} title={me.role === "admin" ? "Members" : "Team"} />
      {adding && <AddToTeamDialog onClose={() => setAdding(false)} />}
    </>
  );
}

/** Manager picks members the admin has added who aren't on another manager's team yet. */
function AddToTeamDialog({ onClose }: { onClose: () => void }) {
  const { state, me, actions } = useStore();
  const people = joinableMembers(state, me);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add to my team"
      description="Members the admin has added who aren't on another manager's team yet."
      footer={
        <Button variant="outline" onClick={onClose}>
          Done
        </Button>
      }
    >
      {people.length ? (
        <ul className="divide-y rounded-xl border">
          {people.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={u.name} color={u.color} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{u.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  @{u.username}
                  {u.title && ` · ${u.title}`}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => actions.addToMyTeam(u.id)}>
                <UserPlus /> Add
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          No one is waiting to join a team. Once the admin adds a new member, they'll appear here.
        </p>
      )}
    </Dialog>
  );
}
