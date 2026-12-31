"use client";

import { Check, Eye, EyeOff, Minus, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, PageHeader } from "@/components/ui";

const COLLECTED = [
  ["Tasks assigned to you", "Title, project, due date, estimate, status and priority"],
  ["Time you log", "Start/end or duration, the task it's for and your note"],
  ["Daily check-ins", "What you did today, tomorrow's tasks, and blockers — in your own words"],
  ["Timesheet approvals", "When you submitted and who approved or requested changes"],
  ["Audit log", "Who changed what and when, for trust and dispute resolution"],
];

const NOT_COLLECTED = ["Screenshots or screen recording", "Keystrokes, mouse movement or 'activity levels'", "Webcam or microphone", "Websites or apps you use", "Location tracking"];

const MATRIX: [string, boolean | "team" | "own", boolean | "team" | "own", boolean | "team" | "own"][] = [
  ["See & update tasks", "own", "team", true],
  ["Log & edit time", "own", "own", "own"],
  ["Submit check-ins & timesheets", true, true, true],
  ["Assign tasks", false, "team", true],
  ["Approve timesheets", false, "team", true],
  ["View dashboards", "own", "team", true],
  ["Add projects", false, true, true],
  ["Manage users & settings", false, false, true],
  ["Company-wide reports", false, false, true],
];

function Cell({ v }: { v: boolean | "team" | "own" }) {
  if (v === true) return <Check className="mx-auto size-4 text-success" />;
  if (v === false) return <Minus className="mx-auto size-4 text-muted-foreground/50" />;
  return <span className="text-xs font-medium text-primary">{v === "own" ? "Own" : "Their team"}</span>;
}

export default function PrivacyPage() {
  return (
    <>
      <PageHeader title="Privacy & data" description="CLOCKIT measures outcomes — tasks completed and time logged against work — never activity." />
      <div className="mb-6 flex items-start gap-4 rounded-xl border border-success/30 bg-success-soft p-5">
        <ShieldCheck className="mt-0.5 size-6 shrink-0 text-success" />
        <div className="text-sm text-success-soft-foreground">
          <p className="font-semibold">Transparent by design</p>
          <p className="mt-1 leading-relaxed">
            Everything below is the complete list of what's stored. Data stays on company servers, HR/legal reviewed it before launch, and permissions are enforced by the backend — not just by hiding buttons.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="What we collect" icon={<Eye />} />
          <CardContent>
            <ul className="divide-y">
              {COLLECTED.map(([title, desc]) => (
                <li key={title} className="flex gap-3 py-3">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-sm text-muted-foreground">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="What we never collect" icon={<EyeOff />} />
            <CardContent>
              <ul className="space-y-2.5">
                {NOT_COLLECTED.map((t) => (
                  <li key={t} className="flex items-center gap-3 text-sm">
                    <span className="grid size-5 place-items-center rounded-full bg-danger-soft text-danger-soft-foreground">
                      <Minus className="size-3" />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Who can see what" />
            <div className="overflow-x-auto border-t">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2 text-left font-medium">Permission</th>
                    <th className="px-2 py-2 font-medium">Member / Intern</th>
                    <th className="px-2 py-2 font-medium">Manager</th>
                    <th className="px-5 py-2 font-medium">Admin / HR</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {MATRIX.map(([label, e, m, a]) => (
                    <tr key={label}>
                      <td className="px-5 py-2.5">{label}</td>
                      <td className="px-2 py-2.5 text-center">
                        <Cell v={e} />
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <Cell v={m} />
                      </td>
                      <td className="px-5 py-2.5 text-center">
                        <Cell v={a} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
