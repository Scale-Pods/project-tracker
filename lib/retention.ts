// How much recent history the project detail page keeps and shows. Pure (no
// I/O, no path aliases) so the same rules drive both what is DISPLAYED
// (lib/queries.ts) and what is DELETED (lib/sync/prune-recent-window.ts) and
// can be unit-tested with node:test — display and deletion can never disagree
// about which items are "current".
//
// The rules (all "recent" means within the last week):
//   - Resolved blockers stay visible for 7 days after they were resolved.
//   - Activity log: only the last week, at most 6 entries.
//   - Pending tasks: per team member, only the last week, at most 6 open tasks.
// Hiding is by time; deletion happens only when something new has arrived, so
// the oldest items are removed to make room for the current week's.

export const RESOLVED_BLOCKER_VISIBLE_DAYS = 7;
export const ACTIVITY_WINDOW_DAYS = 7;
export const ACTIVITY_MAX_ENTRIES = 6;
export const TASK_WINDOW_DAYS = 7;
export const TASK_MAX_PER_MEMBER = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from `dateKey` ("YYYY-MM-DD") to `nowKey`; negative if in the future. */
function daysSince(dateKey: string, nowKey: string): number {
  return (Date.parse(nowKey) - Date.parse(dateKey)) / DAY_MS;
}

// Supabase returns `timestamp without time zone` columns with no offset; the
// database clock is UTC, so read them as UTC rather than the server's local time.
function parseTimestamp(value: string): number {
  return Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`);
}

// --- Blockers ---------------------------------------------------------------

type BlockerLike = {
  status: string;
  resolved_date: string | null;
  last_mentioned_date: string | null;
};

/** Open blockers always show; a resolved one only until it is
 * RESOLVED_BLOCKER_VISIBLE_DAYS old. Hidden, not deleted — history stays in the
 * database for the progress score. */
export function visibleBlockers<T extends BlockerLike>(blockers: T[], nowKey: string): T[] {
  return blockers.filter((b) => {
    if (b.status.toLowerCase() !== "resolved") return true;
    const resolvedOn = b.resolved_date ?? b.last_mentioned_date;
    if (!resolvedOn) return false;
    return daysSince(resolvedOn, nowKey) <= RESOLVED_BLOCKER_VISIBLE_DAYS;
  });
}

// --- Activity log -----------------------------------------------------------

type RemarkLike = { id: string; source: string; created_at: string };

function newestFirst<T extends RemarkLike>(a: T, b: T): number {
  return parseTimestamp(b.created_at) - parseTimestamp(a.created_at) || (a.id < b.id ? 1 : -1);
}

/**
 * Splits a project's remarks into what to show and what may be deleted.
 *
 * Only meeting-derived ("fireflies") entries are windowed and capped. Manual
 * entries (the onboarding note, closure notes) are never hidden or deleted.
 * Deletion is only ever proposed once the current week has at least one entry:
 * the older ones are then removed to make room, instead of the log going blank.
 */
export function partitionRemarks<T extends RemarkLike>(
  remarks: T[],
  nowMs: number
): { visible: T[]; deletable: T[] } {
  const manual = remarks.filter((r) => r.source !== "fireflies");
  const meeting = remarks.filter((r) => r.source === "fireflies").sort(newestFirst);

  const fresh = meeting.filter((r) => (nowMs - parseTimestamp(r.created_at)) / DAY_MS <= ACTIVITY_WINDOW_DAYS);
  const stale = meeting.filter((r) => !fresh.includes(r));

  const kept = fresh.slice(0, ACTIVITY_MAX_ENTRIES);
  const overflow = fresh.slice(ACTIVITY_MAX_ENTRIES);

  return {
    visible: [...manual, ...kept].sort(newestFirst),
    deletable: fresh.length > 0 ? [...stale, ...overflow] : [],
  };
}

// --- Pending tasks ----------------------------------------------------------

type TaskLike = {
  id: string;
  assignee_name: string;
  status: string;
  first_mentioned_date: string;
  last_mentioned_date: string | null;
};

function lastTouched(t: TaskLike): string {
  return t.last_mentioned_date ?? t.first_mentioned_date;
}

function mostRecentTask(a: TaskLike, b: TaskLike): number {
  return (
    (lastTouched(b) < lastTouched(a) ? -1 : lastTouched(b) > lastTouched(a) ? 1 : 0) ||
    (b.first_mentioned_date < a.first_mentioned_date ? -1 : b.first_mentioned_date > a.first_mentioned_date ? 1 : 0) ||
    (a.id < b.id ? 1 : -1)
  );
}

/**
 * Splits a project's tasks into what to show and what may be deleted, per team
 * member. Only open tasks are ever shown (a completed task is removed from the
 * list; its row is kept for the progress score). Per member: tasks touched in
 * the last TASK_WINDOW_DAYS, newest first, at most TASK_MAX_PER_MEMBER. Older
 * or overflowing tasks are deletable only once that member has a current one.
 */
export function partitionTasks<T extends TaskLike>(
  tasks: T[],
  nowKey: string
): { visible: T[]; deletable: T[] } {
  const byMember = new Map<string, T[]>();
  for (const t of tasks) {
    if (t.status.toLowerCase() === "done") continue;
    const list = byMember.get(t.assignee_name) ?? [];
    list.push(t);
    byMember.set(t.assignee_name, list);
  }

  const visible: T[] = [];
  const deletable: T[] = [];

  for (const list of byMember.values()) {
    list.sort(mostRecentTask);
    const fresh = list.filter((t) => daysSince(lastTouched(t), nowKey) <= TASK_WINDOW_DAYS);
    const stale = list.filter((t) => !fresh.includes(t));

    visible.push(...fresh.slice(0, TASK_MAX_PER_MEMBER));
    if (fresh.length > 0) {
      deletable.push(...stale, ...fresh.slice(TASK_MAX_PER_MEMBER));
    }
  }

  return { visible, deletable };
}
