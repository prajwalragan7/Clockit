import type { Priority, Project } from "./types";
import { nextWorkday, shiftISO } from "./utils";

export type TaskBucket = "pending" | "today" | "tomorrow";

export interface ParsedTaskDraft {
  id: string;
  bucket: TaskBucket;
  title: string;
  description: string;
  estimateHours: number;
  dueDate: string; // YYYY-MM-DD
  plannedFor?: string; // YYYY-MM-DD (today or next workday)
  priority: Priority;
  projectId: string;
  selected: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

function isValidYMD(y: number, m: number, d: number) {
  const dt = new Date(y, m, d);
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d;
}

/**
 * Detect whether a line is a section heading for:
 *  - "pending":  Yesterday's pending / Carry forward / Overdue / Pending tasks
 *  - "today":    Today's to-do / Today's tasks / Today
 *  - "tomorrow": Tomorrow's to-do / Tomorrow's tasks / Next day / Tomorrow
 */
function detectSectionBucket(line: string): TaskBucket | null {
  const clean = line
    .replace(/^\s*(?:\d+[.)]\s*|[•◦▪▸►■□\-*]+\s*)/, "")
    .replace(/[\u2018\u2019']/g, "'")
    .replace(/\s*[:\-–—]+\s*$/, "")
    .trim();

  // Only treat relatively short header-like lines as section headings
  if (!clean || clean.length > 60) return null;

  if (/^(?:yesterday(?:'?s)?\s+(?:pending|unfinished|remaining|incomplete|open|to[\s-]?do|tasks?|work)(?:\s+(?:tasks?|list|items?))?|pending\s+(?:from\s+yesterday|tasks?|list|items?|work)|carry[\s-]?(?:over|forward)(?:\s+(?:tasks?|list|items?))?|overdue(?:\s+(?:tasks?|list|items?))?|yesterday)$/i.test(clean)) {
    return "pending";
  }
  if (/^(?:tomorrow(?:'?s)?\s+(?:to[\s-]?do|tasks?|plan|agenda|work)(?:\s+(?:tasks?|list|items?))?|to[\s-]?do\s+(?:for\s+)?tomorrow|tasks?\s+for\s+tomorrow|plan\s+for\s+tomorrow|next\s+(?:working\s+)?day(?:'?s)?(?:\s+(?:tasks?|to[\s-]?do|plan|list))?|tomorrow)$/i.test(clean)) {
    return "tomorrow";
  }
  if (/^(?:today(?:'?s)?\s+(?:to[\s-]?do|tasks?|plan|agenda|work)(?:\s+(?:tasks?|list|items?))?|to[\s-]?do\s+(?:for\s+)?today|tasks?\s+for\s+today|plan\s+for\s+today|today)$/i.test(clean)) {
    return "today";
  }

  return null;
}

/** Default due date, plannedFor, and priority for a given section bucket. */
export function defaultsForBucket(bucket: TaskBucket, today: string): { dueDate: string; plannedFor: string; priority: Priority } {
  if (bucket === "pending") {
    return { dueDate: shiftISO(today, -1), plannedFor: today, priority: "high" };
  }
  if (bucket === "tomorrow") {
    const tom = nextWorkday(today);
    return { dueDate: tom, plannedFor: tom, priority: "medium" };
  }
  return { dueDate: today, plannedFor: today, priority: "medium" };
}

/** Extract a priority hint from a line and return the cleaned line. */
function extractPriority(text: string): { priority: Priority | null; rest: string } {
  let rest = text;

  const mapVal = (val: string): Priority => {
    const v = val.toLowerCase();
    if (v === "critical" || v === "blocker" || v === "p0" || v === "urgent") return "urgent";
    if (v === "p1" || v === "high") return "high";
    if (v === "med" || v === "normal" || v === "p2" || v === "medium") return "medium";
    return "low";
  };

  // 1) Explicit "priority: high"
  const explicit = rest.match(/[,|;(\[\s]*\bpriority\s*[:=-]\s*(urgent|critical|blocker|high|medium|med|normal|low|p0|p1|p2|p3)\b[,|;)\]\s]*/i);
  if (explicit) {
    rest = rest.replace(explicit[0], " ");
    return { priority: mapVal(explicit[1]), rest };
  }

  // 2) Parenthetical / bracketed / comma-separated standalone priority token like "(low)", "[high]", ", medium)"
  const paren = rest.match(/([(\[,|;]\s*)(urgent|critical|blocker|high|medium|med|low|p0|p1|p2|p3)(\s*[)\],|;]|$)/i);
  if (paren) {
    const token = paren[2];
    const start = paren.index ?? 0;
    const before = rest.slice(0, start + paren[1].length);
    const after = rest.slice(start + paren[1].length + token.length);
    rest = `${before}${after}`;
    return { priority: mapVal(token), rest };
  }

  return { priority: null, rest };
}

/** Extract an estimate in hours (supports "2h", "1.5 hrs", "1:30", "45m", "90 min", "est: 3h"). */
function extractEstimate(text: string): { hours: number | null; rest: string } {
  let rest = text;

  // "est: 1:30" or "(1:30)"
  const hm = rest.match(/(?:est(?:imate)?\s*[:=-]\s*)?\b(\d{1,2}):([0-5]\d)(?:\s*(?:h|hrs?|hours?))?\b/i);
  if (hm && !/\b(?:am|pm)\b/i.test(rest.slice((hm.index ?? 0), (hm.index ?? 0) + hm[0].length + 4))) {
    const hours = Math.round((Number(hm[1]) + Number(hm[2]) / 60) * 100) / 100;
    if (hours > 0 && hours <= 200) {
      rest = rest.replace(hm[0], " ");
      return { hours, rest };
    }
  }

  // "est: 2.5h", "2 hrs", "3 hours", "1.5h"
  const hr = rest.match(/(?:est(?:imate)?\s*[:=-]\s*)?\b(\d+(?:\.\d+)?)\s*(?:hrs?|hours?|h)\b/i);
  if (hr) {
    const hours = Math.round(parseFloat(hr[1]) * 100) / 100;
    if (hours > 0 && hours <= 200) {
      rest = rest.replace(hr[0], " ");
      return { hours, rest };
    }
  }

  // "45m", "90 min", "30 mins"
  const mn = rest.match(/(?:est(?:imate)?\s*[:=-]\s*)?\b(\d+)\s*(?:mins?|minutes?|m)\b/i);
  if (mn) {
    const hours = Math.max(0.25, Math.round((Number(mn[1]) / 60) * 100) / 100);
    if (hours <= 24) {
      rest = rest.replace(mn[0], " ");
      return { hours, rest };
    }
  }

  return { hours: null, rest };
}

/** Extract a due date (ISO, DD/MM/YYYY, "Dec 31", "31 Dec", "today", "tomorrow", "yesterday"). */
function extractDueDate(text: string, today: string): { dueDate: string | null; rest: string } {
  const year = Number(today.slice(0, 4));
  let rest = text;

  const kw = rest.match(/[\[(|,\s]*\b(?:due\s*(?:date)?\s*[:=-]\s*|by\s+)(yesterday|today|tomorrow)\b[\])|\s]*/i);
  if (kw) {
    const k = kw[1].toLowerCase();
    const dueDate = k === "today" ? today : k === "yesterday" ? shiftISO(today, -1) : nextWorkday(today);
    rest = rest.replace(kw[0], " ");
    return { dueDate, rest };
  }

  const iso = rest.match(/[\[(|,\s]*(?:due\s*(?:date)?\s*[:=-]\s*|by\s+)?(\d{4})-(\d{2})-(\d{2})\b[\])|\s]*/i);
  if (iso) {
    const [y, m, d] = [Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])];
    if (isValidYMD(y, m, d)) {
      rest = rest.replace(iso[0], " ");
      return { dueDate: toISO(y, m, d), rest };
    }
  }

  const dmy = rest.match(/[\[(|,\s]*(?:due\s*(?:date)?\s*[:=-]\s*|by\s+)?(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b[\])|\s]*/i);
  if (dmy) {
    const [a, b, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
    const [d, m] = a > 12 ? [a, b - 1] : b > 12 ? [b, a - 1] : [a, b - 1];
    if (isValidYMD(y, m, d)) {
      rest = rest.replace(dmy[0], " ");
      return { dueDate: toISO(y, m, d), rest };
    }
  }

  const monDay = rest.match(/[\[(|,\s]*(?:due\s*(?:date)?\s*[:=-]\s*|by\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b[\])|\s]*/i);
  if (monDay) {
    const m = MONTHS[monDay[1].toLowerCase()];
    const d = Number(monDay[2]);
    let y = monDay[3] ? Number(monDay[3]) : year;
    if (isValidYMD(y, m, d)) {
      let candidate = toISO(y, m, d);
      if (!monDay[3] && candidate < today && shiftISO(today, -30) > candidate) {
        y += 1;
        candidate = toISO(y, m, d);
      }
      rest = rest.replace(monDay[0], " ");
      return { dueDate: candidate, rest };
    }
  }

  const dayMon = rest.match(/[\[(|,\s]*(?:due\s*(?:date)?\s*[:=-]\s*|by\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b[\])|\s]*/i);
  if (dayMon) {
    const d = Number(dayMon[1]);
    const m = MONTHS[dayMon[2].toLowerCase()];
    let y = dayMon[3] ? Number(dayMon[3]) : year;
    if (isValidYMD(y, m, d)) {
      let candidate = toISO(y, m, d);
      if (!dayMon[3] && candidate < today && shiftISO(today, -30) > candidate) {
        y += 1;
        candidate = toISO(y, m, d);
      }
      rest = rest.replace(dayMon[0], " ");
      return { dueDate: candidate, rest };
    }
  }

  return { dueDate: null, rest };
}

/** Match a project code or project name inside text. */
function matchProject(text: string, projects: Project[]): string | null {
  const lower = text.toLowerCase();
  const byName = [...projects]
    .sort((a, b) => b.name.length - a.name.length)
    .find((p) => p.name.length >= 3 && lower.includes(p.name.toLowerCase()));
  if (byName) return byName.id;

  const byCode = projects.find((p) => p.code && new RegExp(`(?:^|[\\s\\[\\(:/-])${p.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[\\s\\]\\):/,-])`).test(text));
  return byCode?.id ?? null;
}

const NOISE_LINE = /^(?:page\s+\d+(?:\s+of\s+\d+)?|task(?:s)?\s+list|to[\s-]?do(?:\s+list)?|action\s+items?|deliverables?|schedule|summary|agenda|notes?|title\s+description|task\s+project|date[:\s].*|\d{1,4}[/-]\d{1,2}[/-]\d{1,4}|none|nil|n\/a|-+)$/i;
const BULLET_PREFIX = /^\s*(?:[•◦▪▸►✓✔☐☑■□\-*+]|\d{1,2}[.)]|\[\s?[xX ]?\s?\])\s+/;

function cleanTitle(raw: string) {
  return raw
    // Remove empty or punctuation-only parentheticals / brackets left after extracting metadata
    .replace(/\([\s,;|–—-]*\)/g, "")
    .replace(/\[[\s,;|–—-]*\]/g, "")
    .replace(/\s*[|,;–—-]\s*$/g, "")
    .replace(/^\s*[|,;–—:-]\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 180);
}

/**
 * Parse raw text extracted from a PDF into editable task drafts grouped into:
 *  - `pending`  (Yesterday's pending / carry forward / overdue)
 *  - `today`    (Today's to-do list)
 *  - `tomorrow` (Tomorrow's to-do list)
 */
export function parseTasksFromText(
  rawText: string,
  projects: Project[],
  today: string,
  defaultProjectId: string,
): ParsedTaskDraft[] {
  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\t+/g, " ").trim())
    .filter(Boolean);

  if (!lines.length) return [];

  const drafts: ParsedTaskDraft[] = [];
  let activeBucket: TaskBucket = "today";
  let activeProject = defaultProjectId;
  let seq = 0;

  const pushDraft = (partial: Partial<ParsedTaskDraft> & { title: string; bucket?: TaskBucket }) => {
    const title = cleanTitle(partial.title);
    if (title.length < 3 || NOISE_LINE.test(title) || detectSectionBucket(title)) return;
    const bucket = partial.bucket ?? activeBucket;
    const defs = defaultsForBucket(bucket, today);
    drafts.push({
      id: `imp_${++seq}`,
      bucket,
      title,
      description: (partial.description ?? "").trim(),
      estimateHours: partial.estimateHours && partial.estimateHours > 0 ? partial.estimateHours : 2,
      dueDate: partial.dueDate ?? defs.dueDate,
      plannedFor: partial.plannedFor ?? defs.plannedFor,
      priority: partial.priority ?? defs.priority,
      projectId: partial.projectId ?? activeProject,
      selected: true,
    });
  };

  // Mode 1: Does the PDF contain our 3 daily sections ("Yesterday's pending", "Today's to-do", "Tomorrow's to-do")?
  const hasSections = lines.some((l) => detectSectionBucket(l) !== null);
  if (hasSections) {
    let seenSection = false;
    let current: (Partial<ParsedTaskDraft> & { title: string; bucket: TaskBucket }) | null = null;
    const flush = () => {
      if (current) pushDraft(current);
      current = null;
    };
    for (const line of lines) {
      const bucket = detectSectionBucket(line);
      if (bucket) {
        flush();
        seenSection = true;
        activeBucket = bucket;
        continue;
      }
      // Skip document titles/headers/dates above the first section heading
      if (!seenSection) {
        const proj = matchProject(line, projects);
        if (proj) activeProject = proj;
        continue;
      }
      if (NOISE_LINE.test(line)) continue;

      // Project sub-heading like "Client Portal Revamp:"
      if (!BULLET_PREFIX.test(line) && line.endsWith(":")) {
        const proj = matchProject(line, projects);
        if (proj) {
          flush();
          activeProject = proj;
          continue;
        }
      }

      // A bullet/numbered item OR a standalone line inside a section becomes a task
      const isBullet = BULLET_PREFIX.test(line);
      if (isBullet || !current || line.length <= 120) {
        flush();
        const body = isBullet ? line.replace(BULLET_PREFIX, "") : line;
        const proj = matchProject(body, projects);
        const defs = defaultsForBucket(activeBucket, today);
        const { dueDate, rest: r1 } = extractDueDate(body, today);
        const { hours, rest: r2 } = extractEstimate(r1);
        const { priority, rest: r3 } = extractPriority(r2);
        current = {
          bucket: activeBucket,
          title: r3,
          dueDate: dueDate ?? defs.dueDate,
          plannedFor: defs.plannedFor,
          estimateHours: hours ?? 2,
          priority: priority ?? defs.priority,
          projectId: proj ?? activeProject,
        };
      } else {
        current.description = [current.description, line].filter(Boolean).join(" ");
      }
    }
    flush();
    if (drafts.length) return drafts.slice(0, 60);
  }

  // Mode 2: Explicit "Task: / Title:" structured blocks
  const kvStarts = lines.filter((l) => /^(?:task|title|item|deliverable)\s*[:=-]\s*.+/i.test(l)).length;
  if (kvStarts >= 1 && (kvStarts >= 2 || lines.some((l) => /^(?:due|estimate|est|priority|description|desc|project)\s*[:=-]/i.test(l)))) {
    let cur: Partial<ParsedTaskDraft> | null = null;
    for (const line of lines) {
      const bucket = detectSectionBucket(line);
      if (bucket) {
        if (cur?.title) pushDraft(cur as Partial<ParsedTaskDraft> & { title: string });
        cur = null;
        activeBucket = bucket;
        continue;
      }
      const m = line.match(/^(task|title|item|deliverable|description|desc|notes?|due(?:\s*date)?|deadline|estimate|est|hours?|time|priority|project|status|list)\s*[:=-]\s*(.+)$/i);
      if (!m) {
        if (cur) cur.description = [cur.description, line].filter(Boolean).join(" ");
        continue;
      }
      const key = m[1].toLowerCase();
      const val = m[2].trim();
      if (/^(task|title|item|deliverable)$/.test(key)) {
        if (cur?.title) pushDraft(cur as Partial<ParsedTaskDraft> & { title: string });
        cur = { bucket: activeBucket, title: val, projectId: matchProject(val, projects) ?? activeProject };
      } else if (cur) {
        if (/^(description|desc|notes?)$/.test(key)) cur.description = [cur.description, val].filter(Boolean).join(" ");
        else if (/^(due|deadline)/.test(key)) cur.dueDate = extractDueDate(val, today).dueDate ?? cur.dueDate;
        else if (/^(estimate|est|hours?|time)$/.test(key)) cur.estimateHours = extractEstimate(val).hours ?? cur.estimateHours;
        else if (key === "priority") cur.priority = extractPriority(`priority: ${val}`).priority ?? cur.priority;
        else if (key === "project") cur.projectId = matchProject(val, projects) ?? cur.projectId;
        else if (/^(status|list)$/.test(key)) cur.bucket = detectSectionBucket(val) ?? cur.bucket;
      }
    }
    if (cur?.title) pushDraft(cur as Partial<ParsedTaskDraft> & { title: string });
    if (drafts.length) return drafts.slice(0, 60);
  }

  // Mode 3: Bullet / numbered / checklist lines without section headings
  const hasBullets = lines.some((l) => BULLET_PREFIX.test(l));
  if (hasBullets) {
    let current: (Partial<ParsedTaskDraft> & { title: string }) | null = null;
    for (const line of lines) {
      if (!BULLET_PREFIX.test(line) && line.endsWith(":")) {
        const proj = matchProject(line, projects);
        if (proj) activeProject = proj;
        continue;
      }
      if (BULLET_PREFIX.test(line)) {
        if (current) pushDraft(current);
        const body = line.replace(BULLET_PREFIX, "");
        const proj = matchProject(body, projects);
        const { dueDate, rest: r1 } = extractDueDate(body, today);
        const { hours, rest: r2 } = extractEstimate(r1);
        const { priority, rest: r3 } = extractPriority(r2);
        const bucket: TaskBucket = dueDate && dueDate < today ? "pending" : dueDate && dueDate > today ? "tomorrow" : "today";
        const defs = defaultsForBucket(bucket, today);
        current = {
          bucket,
          title: r3,
          dueDate: dueDate ?? defs.dueDate,
          plannedFor: defs.plannedFor,
          estimateHours: hours ?? 2,
          priority: priority ?? defs.priority,
          projectId: proj ?? activeProject,
        };
      } else if (current && !NOISE_LINE.test(line) && line.length < 220) {
        current.description = [current.description, line].filter(Boolean).join(" ");
      }
    }
    if (current) pushDraft(current);
    if (drafts.length) return drafts.slice(0, 60);
  }

  // Mode 4: Fallback plain non-noise lines
  for (const line of lines) {
    if (line.length < 4 || NOISE_LINE.test(line)) continue;
    if (line.endsWith(":")) {
      const proj = matchProject(line, projects);
      if (proj) activeProject = proj;
      continue;
    }
    const proj = matchProject(line, projects);
    const { dueDate, rest: r1 } = extractDueDate(line, today);
    const { hours, rest: r2 } = extractEstimate(r1);
    const { priority, rest: r3 } = extractPriority(r2);
    const bucket: TaskBucket = dueDate && dueDate < today ? "pending" : dueDate && dueDate > today ? "tomorrow" : "today";
    const defs = defaultsForBucket(bucket, today);
    pushDraft({
      bucket,
      title: r3,
      dueDate: dueDate ?? defs.dueDate,
      plannedFor: defs.plannedFor,
      estimateHours: hours ?? 2,
      priority: priority ?? defs.priority,
      projectId: proj ?? activeProject,
    });
    if (drafts.length >= 25) break;
  }

  return drafts;
}
