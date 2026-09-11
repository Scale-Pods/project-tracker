import { daysBetween } from "@/lib/format";

// Whether a remarks_log entry on the project detail page has gone quiet long
// enough that it should drop out of view — presumed no longer current.
//
// This only ever HIDES from the detail read (lib/queries.ts getProjectDetail),
// and only applies to remarks_log now. Blockers and pending_tasks used to be
// filtered here too, but lib/sync/prune-stale-items.ts prunes them for real
// (hard-deleted) once they go STALE_MEETING_WINDOW meetings without a mention,
// so there's nothing left to hide for those two tables. The Development
// Progress score (lib/progress/) keeps reading the full history
// independently, via its own STALE_DAYS logic.

/** Days without a mention after which an untouched open item is treated as
 * quietly settled. Exported so a change is a one-line reviewable diff (same
 * rationale as the DPI constants in lib/progress/compute.ts). Deliberately
 * shorter than the DPI's STALE_DAYS (14): the score should be slow to call
 * something done, the list can tidy sooner. */
export const QUIET_SETTLE_DAYS = 10;

/** True when an item last discussed on `lastMentionedDate` should be hidden:
 * it's been more than QUIET_SETTLE_DAYS since, AND the project has held at least
 * one processed meeting since then (so a plain gap in meeting cadence never
 * makes items disappear). All dates are plain "YYYY-MM-DD" strings. */
export function isQuietlySettled(
  lastMentionedDate: string,
  projectMeetingDates: string[],
  nowKey: string
): boolean {
  if (daysBetween(lastMentionedDate, nowKey) <= QUIET_SETTLE_DAYS) return false;
  return projectMeetingDates.some((d) => d > lastMentionedDate && d <= nowKey);
}
