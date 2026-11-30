import type { BandwidthStatus } from "@/lib/types";

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatDate(value: string | null): string {
  if (!value) return "—";
  return dateFormatter.format(new Date(value));
}

const shortDateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
});

export function formatDateRange(start: string, end: string): string {
  return `${shortDateFormatter.format(new Date(start))} → ${dateFormatter.format(new Date(end))}`;
}

export function formatRelativeTime(value: string): string {
  const then = new Date(value).getTime();
  const now = Date.now();
  const diffMs = now - then;
  const diffSeconds = Math.round(diffMs / 1000);

  const divisions: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 60 * 60 * 24 * 365],
    ["month", 60 * 60 * 24 * 30],
    ["week", 60 * 60 * 24 * 7],
    ["day", 60 * 60 * 24],
    ["hour", 60 * 60],
    ["minute", 60],
  ];

  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

  if (diffSeconds < 60) return "Added just now";

  for (const [unit, secondsInUnit] of divisions) {
    if (diffSeconds >= secondsInUnit) {
      const amount = Math.floor(diffSeconds / secondsInUnit);
      return `Added ${rtf.format(-amount, unit)}`;
    }
  }

  return "Added just now";
}

/** Clamped 0-100 progress through the planned schedule. */
export function computeTimelineProgress(
  startDate: string,
  plannedEndDate: string,
  actualEndDate: string | null
): number {
  if (actualEndDate) return 100;

  const start = new Date(startDate).getTime();
  const end = new Date(plannedEndDate).getTime();
  const now = Date.now();

  if (end <= start) return 0;

  const ratio = (now - start) / (end - start);
  return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
}

export type TimelineWindow = { start: string; end: string };

/** Which calendar window "Timeline progress" should measure against: the
 * dev window while the project's current stage is at or below the
 * Development-stage boundary, the support window once it's past that —
 * mirroring the same phase split used for delay computation (recompute-delay.ts),
 * so the progress bar and the delay/status badge always agree on which
 * window is "current". Without this, a project that has moved into
 * Testing/UAT/Client Review would stay pinned at a clamped 100% against a
 * dev window that already closed, instead of reflecting the window it's
 * actually in now. */
export function resolveTimelineWindow(
  project: {
    dev_start_date: string;
    dev_end_date: string;
    support_start_date: string | null;
    support_end_date: string | null;
  },
  stageFraction: number,
  devBoundaryFraction: number
): TimelineWindow {
  // SaaS and internal projects have no support window, so they always use the
  // development window.
  const supportStart = project.support_start_date;
  const supportEnd = project.support_end_date;
  if (stageFraction <= devBoundaryFraction || !supportStart || !supportEnd) {
    return { start: project.dev_start_date, end: project.dev_end_date };
  }
  return { start: supportStart, end: supportEnd };
}

/** The delay badge text for a project, or null when it has no delay.
 * While a project is still running it is "behind"; once completed, the same
 * days are the final delay, worded "Delayed by 40D" (the completed record of
 * how late it finished). */
export function formatDelay(project: {
  dev_delay_days: number;
  actual_end_date: string | null;
}): string | null {
  if (project.dev_delay_days <= 0) return null;
  return project.actual_end_date
    ? `Delayed by ${project.dev_delay_days}D`
    : `${project.dev_delay_days}d behind`;
}

/** Whole days between two dates, floored at 0 (never negative). */
export function daysBetween(start: string, end: string): number {
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  return Math.max(0, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
}

// "Milestone progress" (done_tasks / total_tasks) was removed — it read ~0% for
// any active project because the extraction pipeline almost never flips a task
// to "done". It is replaced by the Development Progress Index in lib/progress/,
// which blends lifecycle stage, milestone checkpoints, and task resolution
// (with stale tasks counted as presumed-complete) and is tracked over time.

/** A stable identity key for a milestone so its prose variants collapse to one:
 * "Phase 3", "Phase 3 complete and tested" and "Phase 3 — safe outbound
 * execution" all -> "phase 3"; "Milestone 1 — Attraction Engine" -> "milestone 1".
 * Falls back to the fully-normalised name when there's no Phase/Milestone tag.
 * Used by the sync write layer to dedupe against existing milestones and by
 * lib/progress/reconstruct.ts to fold audit history onto the live rows. */
export function milestoneKey(name: string): string {
  const tag = name.toLowerCase().match(/\b(phase|milestone|sprint|stage)s?\s*#?\s*(\d+)\b/);
  if (tag) return `${tag[1]} ${tag[2]}`;
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Bandwidth read against the allocation model: 1 lead project + 2 member
 * projects is "balanced". Exceeding either is "overloaded" (tight bandwidth);
 * falling short of either without exceeding the other is "light" (spare capacity). */
export function computeBandwidthStatus(
  leadCount: number,
  memberCount: number
): BandwidthStatus {
  if (leadCount > 1 || memberCount > 2) return "overloaded";
  if (leadCount === 1 && memberCount === 2) return "balanced";
  return "light";
}

/** YYYY-MM-DD for a Date, in local time. ISO-formatted date strings sort and
 * compare correctly as plain strings, which sidesteps timezone parsing
 * pitfalls when comparing against the `date`-typed columns from Supabase
 * (already plain "YYYY-MM-DD" strings with no time component). */
export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** A project is completed once it has an actual end date (set by the closure
 * flow). Every "this project is done" decision in the UI goes through this so
 * existing and future completed projects are treated identically. */
export function isProjectCompleted(project: { actual_end_date: string | null }): boolean {
  return Boolean(project.actual_end_date);
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
