"use client";

import { ArrowLeft, CalendarCheck2, Lock, Mail, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckinSummary } from "@/components/checkin-summary";
import { SheetBadge } from "@/components/domain";
import { MemberOverview } from "@/components/member-overview";
import { Avatar, Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/constants";
import { entriesFor, sheetStatus, sumMin, teamMembers, userById } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { fmtDate, fmtHM, shiftISO, weekDates } from "@/lib/utils";

export default function MemberPage() {
  const { id } = useParams<{ id: string }>();
  const { state, me, weekStart } = useStore();
  const user = userById(state, id);
  // Admins see everyone; managers only their direct reports
  const allowed = user && teamMembers(state, me).some((m) => m.id === user.id);

  if (!user || !allowed) {
    return (
      <Card>
        <EmptyState
          icon={<Lock />}
          title={user ? "Not in your team" : "Member not found"}
          description={user ? "Managers can only open dashboards of their direct reports." : undefined}
          action={
            <Link href="/team" className="text-sm font-medium text-primary hover:underline">
              Back to members
            </Link>
          }
        />
      </Card>
    );
  }

  const team = state.teams.find((t) => t.id === user.teamId);
  const manager = userById(state, user.managerId);
  const checkins = state.checkins
    .filter((c) => c.userId === user.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  const weeks = [0, -7, -14, -21].map((o) => shiftISO(weekStart, o));

  return (
    <>
      <Link href="/team" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {me.role === "admin" ? "All members" : "My team"}
      </Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <Avatar name={user.name} color={user.color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{user.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{user.title}</span>
            <span>· {team?.name}</span>
            {manager && <span>· reports to {manager.name}</span>}
            <span>· @{user.username}</span>
            {user.email && (
              <span className="inline-flex items-center gap-1">
                · <Mail className="size-3.5" /> {user.email}
              </span>
            )}
          </p>
        </div>
        <Badge className="self-start bg-primary-soft text-primary-soft-foreground sm:self-auto">{ROLE_LABEL[user.role]}</Badge>
      </div>

      <MemberOverview user={user} />

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Recent check-ins" icon={<MessageSquareText />} />
          <ul className="divide-y border-t">
            {checkins.map((c) => (
              <li key={c.id} className="px-5 py-3">
                <CheckinSummary c={c} />
              </li>
            ))}
            {!checkins.length && <EmptyState icon={<MessageSquareText />} title="No check-ins yet" />}
          </ul>
        </Card>
        <Card>
          <CardHeader
            title="Timesheets"
            icon={<CalendarCheck2 />}
            action={
              <Link href="/timesheets?tab=approvals" className="text-xs font-medium text-primary hover:underline">
                Approvals
              </Link>
            }
          />
          <ul className="divide-y border-t">
            {weeks.map((w) => (
              <li key={w} className="flex items-center gap-3 px-5 py-3">
                <div className="flex-1">
                  <p className="text-sm font-medium">Week of {fmtDate(w)}</p>
                  <p className="tabular text-xs text-muted-foreground">{fmtHM(sumMin(entriesFor(state, [user.id], weekDates(w))))} logged</p>
                </div>
                <SheetBadge status={sheetStatus(state, user.id, w)} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
