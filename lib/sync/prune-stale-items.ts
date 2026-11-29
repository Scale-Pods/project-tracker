import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { fetchProjectMeetingDates } from "@/lib/progress/current";

// A project needs at least this many total distinct meeting dates before
// "not mentioned in the last N meetings" is even a meaningful judgment —
// below this, pruning is skipped entirely for that project. Exported so a
// change to the threshold is a one-line reviewable diff (same rationale as
// the retention constants in lib/retention.ts and STALE_DAYS in lib/progress/compute.ts).
export const STALE_MEETING_WINDOW = 6;

async function prune(projectIds: string[] | null): Promise<void> {
  const supabase = createServiceRoleClient();

  let projectsQuery = supabase.from("projects").select("id").is("actual_end_date", null);
  if (projectIds) projectsQuery = projectsQuery.in("id", projectIds);

  const { data: projects, error: projectsError } = await projectsQuery;
  if (projectsError) throw new Error(projectsError.message);

  for (const project of projects ?? []) {
    const meetingDates = await fetchProjectMeetingDates(project.id);
    if (meetingDates.length < STALE_MEETING_WINDOW) continue; // not enough history yet

    // Ascending sorted dates — the last STALE_MEETING_WINDOW are the most
    // recent meetings; index 0 of that slice is the earliest one in that
    // window. Anything last mentioned before it predates all of them.
    const staleThreshold = meetingDates.slice(-STALE_MEETING_WINDOW)[0];

    const [blockersRes, tasksRes] = await Promise.all([
      supabase.from("blockers").select("*").eq("project_id", project.id).neq("status", "resolved"),
      supabase.from("pending_tasks").select("*").eq("project_id", project.id).eq("status", "open"),
    ]);
    if (blockersRes.error) throw new Error(blockersRes.error.message);
    if (tasksRes.error) throw new Error(tasksRes.error.message);

    const staleBlockers = (blockersRes.data ?? []).filter((b) => b.last_mentioned_date < staleThreshold);
    const staleTasks = (tasksRes.data ?? []).filter((t) => t.last_mentioned_date < staleThreshold);

    for (const b of staleBlockers) {
      // Audit BEFORE delete: the row (and thus the only source for
      // old_value) won't exist after the delete. If the process dies
      // between this insert and the delete below, the worst case is a
      // duplicate breadcrumb on the next run (harmless, audit_log is
      // additive) followed by the delete completing.
      const { error: auditError } = await supabase.from("audit_log").insert({
        project_id: project.id,
        field_changed: "blocker_deleted",
        old_value: JSON.stringify({
          id: b.id,
          description: b.description,
          side: b.side,
          status: b.status,
          first_seen_date: b.first_seen_date,
          last_mentioned_date: b.last_mentioned_date,
        }),
        new_value: null,
        source: "staleness_deletion" as const,
        source_meeting_id: b.source_meeting_id,
      });
      if (auditError) {
        throw new Error(`prune-stale-items audit insert failed for blocker ${b.id}: ${auditError.message}`);
      }

      const { error: deleteError } = await supabase
        .from("blockers")
        .delete()
        .eq("id", b.id)
        .neq("status", "resolved");
      if (deleteError) {
        throw new Error(`prune-stale-items delete failed for blocker ${b.id}: ${deleteError.message}`);
      }
    }

    for (const t of staleTasks) {
      // Same audit-before-delete ordering as blockers above, and for the
      // same reason: once the row is gone it's the only source of old_value.
      const { error: auditError } = await supabase.from("audit_log").insert({
        project_id: project.id,
        field_changed: "task_deleted",
        old_value: JSON.stringify({
          id: t.id,
          assignee_name: t.assignee_name,
          description: t.description,
          status: t.status,
          first_mentioned_date: t.first_mentioned_date,
          last_mentioned_date: t.last_mentioned_date,
          due_date: t.due_date,
        }),
        new_value: null,
        source: "staleness_deletion" as const,
        source_meeting_id: t.source_meeting_id,
      });
      if (auditError) {
        throw new Error(`prune-stale-items audit insert failed for task ${t.id}: ${auditError.message}`);
      }

      const { error: deleteError } = await supabase
        .from("pending_tasks")
        .delete()
        .eq("id", t.id)
        .eq("status", "open");
      if (deleteError) {
        throw new Error(`prune-stale-items delete failed for task ${t.id}: ${deleteError.message}`);
      }
    }
  }
}

export async function pruneStaleItemsForProjects(projectIds: string[]): Promise<void> {
  if (projectIds.length === 0) return;
  await prune(projectIds);
}

export async function pruneStaleItemsPortfolioWide(): Promise<void> {
  await prune(null);
}
