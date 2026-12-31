"use client";

import { BarChart3, PieChart as PieIcon } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtDuration } from "@/lib/utils";

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const tooltipStyle = {
  separator: ": ",
  contentStyle: {
    background: "var(--card)",
    border: "1px solid var(--border)",
    borderRadius: 10,
    boxShadow: "0 8px 24px rgba(15,23,42,0.12)",
    fontSize: 12,
    color: "var(--foreground)",
  },
  labelStyle: { color: "var(--foreground)", fontWeight: 600, marginBottom: 4 },
  itemStyle: { color: "var(--foreground)", padding: 0 },
  cursor: { fill: "var(--muted)", opacity: 0.6 },
};
const legendStyle = { fontSize: 12, color: "var(--muted-foreground)" };
const hoursFmt = (v: unknown) => fmtDuration(Number(v) * 60);

function ChartEmpty({ height, label, icon }: { height: number; label: string; icon?: "bar" | "pie" }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground" style={{ height }}>
      {icon === "pie" ? <PieIcon className="size-6 opacity-50" /> : <BarChart3 className="size-6 opacity-50" />}
      <p>{label}</p>
    </div>
  );
}

export function DailyHoursChart({
  data,
  target,
  height = 240,
  emptyLabel = "No hours logged in this period yet",
}: {
  data: { day: string; hours: number }[];
  target?: number;
  height?: number;
  emptyLabel?: string;
}) {
  const hasAny = data.some((d) => d.hours > 0);
  if (!hasAny) return <ChartEmpty height={height} label={emptyLabel} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 14, right: 8, left: -18, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tick={tick} />
        <YAxis
          tickLine={false}
          axisLine={false}
          tick={tick}
          unit="h"
          allowDecimals={false}
          domain={[0, (max: number) => Math.max(Math.ceil(max), (target ?? 0) + 2)]}
        />
        <Tooltip {...tooltipStyle} formatter={hoursFmt} />
        {target !== undefined && (
          <ReferenceLine
            y={target}
            stroke="var(--muted-foreground)"
            strokeDasharray="4 4"
            label={{ value: `${target}h target`, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 11 }}
          />
        )}
        <Bar dataKey="hours" name="Hours" fill="var(--chart-1)" radius={[5, 5, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Stacked bars per x-value with an optional dashed capacity line (company / team overall graph). */
export function StackedBarChart({
  data,
  series,
  lineKey,
  lineName = "Capacity",
  height = 300,
  emptyLabel = "No hours logged in this range yet",
}: {
  data: Record<string, string | number>[];
  series: { key: string; name: string; color: string }[];
  lineKey?: string;
  lineName?: string;
  height?: number;
  emptyLabel?: string;
}) {
  const hasAny = data.some((row) => series.some((s) => Number(row[s.key] ?? 0) > 0));
  if (!hasAny) return <ChartEmpty height={height} label={emptyLabel} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={tick} interval="preserveStartEnd" minTickGap={10} />
        <YAxis tickLine={false} axisLine={false} tick={tick} unit="h" />
        <Tooltip {...tooltipStyle} formatter={hoursFmt} />
        <Legend wrapperStyle={legendStyle} iconType="circle" iconSize={8} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} stackId="a" fill={s.color} radius={i === series.length - 1 ? [5, 5, 0, 0] : 0} />
        ))}
        {lineKey && <Line type="stepAfter" dataKey={lineKey} name={lineName} stroke="var(--muted-foreground)" strokeDasharray="5 4" dot={false} strokeWidth={1.5} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function PeopleHoursChart({ data, height = 260 }: { data: { name: string; hours: number; capacity: number }[]; height?: number }) {
  if (!data.length) return <ChartEmpty height={height} label="No member hours to show" />;
  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }} barGap={-14} barSize={14}>
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" tickLine={false} axisLine={false} tick={tick} unit="h" />
          <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} tick={tick} width={92} />
          <Tooltip {...tooltipStyle} formatter={hoursFmt} />
          <Bar dataKey="capacity" name="Capacity (to date)" fill="var(--muted)" radius={7} />
          <Bar dataKey="hours" name="Logged" radius={7}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.hours > d.capacity * 1.1 ? "var(--chart-5)" : d.hours < d.capacity * 0.75 ? "var(--chart-4)" : "var(--chart-1)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-1)]" /> On track (75–110%)</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-4)]" /> Under 75%</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--chart-5)]" /> Over 110%</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-muted" /> Capacity</span>
      </div>
    </div>
  );
}

export function DonutChart({
  data,
  height = 220,
  centerLabel,
  centerValue,
  emptyLabel = "No time logged yet",
}: {
  data: { name: string; value: number; color: string }[];
  height?: number;
  centerLabel?: string;
  centerValue?: string | number;
  emptyLabel?: string;
}) {
  if (!data.length || data.every((d) => d.value <= 0)) {
    return <ChartEmpty height={height} label={emptyLabel} icon="pie" />;
  }
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip {...tooltipStyle} formatter={hoursFmt} />
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      {centerValue !== undefined && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="tabular text-2xl font-semibold">{centerValue}</div>
            <div className="text-xs text-muted-foreground">{centerLabel}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TrendChart({ data, height = 220 }: { data: { label: string; hours: number }[]; height?: number }) {
  if (!data.some((d) => d.hours > 0)) return <ChartEmpty height={height} label="No trend data yet" />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={tick} interval="preserveStartEnd" minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} tick={tick} unit="h" />
        <Tooltip {...tooltipStyle} cursor={{ stroke: "var(--border)" }} formatter={hoursFmt} />
        <Area type="monotone" dataKey="hours" name="Team hours" stroke="var(--chart-1)" strokeWidth={2} fill="url(#trendFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
