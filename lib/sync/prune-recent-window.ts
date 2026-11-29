import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { toDateKey } from "@/lib/format";
import { partitionRemarks, partitionTasks } from "@/lib/retention";

// Keeps each project's activity log and each member's pending tasks to the
// current week (lib/retention.ts has the rules). Runs for the projects a
// meeting just wrote to, i.e. "as soon as a new one comes in": the oldest
// entries — last week's — are deleted to make room for this week's. A project
// nobody has talked about lately is left alone (its old items are only hidden
// by the page), so a quiet week never empties a log.
//
// Only deletes rows that retention.ts marks deletable, which never includes
// manual remarks (onboarding/closure notes) or completed tasks.
export async function pruneRecentWindowForProjects(projectIds: string[]): Promise<void> {
  if (projectIds.length === 0) return;

  const supabase = createServiceRoleClient();
  const nowMs = Date.now();
  const nowKey = toDateKey(new Date());

  for (const projectId of projectIds) {
    // --- activity log ------------------------------------------------------
    const { data: remarks, error: remarksError } = await supabase
      .from("remarks_log")
      .select("*")
      .eq("project_id", projectId);
    if (remarksError) throw new Error(`prune-recent-window: remarks read failed: ${remarksError.message}`);

    const staleRemarks = partitionRemarks(remarks ?? [], nowMs).deletable;
    if (staleRemarks.length > 0) {
      // Audit BEFORE delete, for every remark. Most meeting remarks already have
      // a copy in audit_log from when they were written, but not all (older ones
      // and the task-slippage remarks don't), so don't rely on that: once the
      // row is gone this record is the only place its text survives.
      const { error: auditError } = await supabase.from("audit_log").insert(
        staleRemarks.map((r) => ({
          project_id: projectId,
          field_changed: "remark_deleted",
          old_value: JSON.stringify({
            id: r.id,
            summary: r.summary,
            author_name: r.author_name ?? null,
            created_at: r.created_at,
          }),
          new_value: null,
          source: "staleness_deletion" as const,
          source_meeting_id: r.source_meeting_id,
        }))
      );
      if (auditError) throw new Error(`prune-recent-window: remark audit insert failed: ${auditError.message}`);

      const { error } = await supabase
        .from("remarks_log")
        .delete()
        .in(
          "id",
          staleRemarks.map((r) => r.id)
        )
        .eq("source", "fireflies");
      if (error) throw new Error(`prune-recent-window: remarks delete failed: ${error.message}`);
    }

    // --- pending tasks -------------------------------------------------------
    const { data: tasks, error: tasksError } = await supabase
      .from("pending_tasks")
      .select("*")
      .eq("project_id", projectId)
      .eq("status", "open");
    if (tasksError) throw new Error(`prune-recent-window: tasks read failed: ${tasksError.message}`);

    for (const t of partitionTasks(tasks ?? [], nowKey).deletable) {
      // Audit BEFORE delete (same ordering and reason as prune-stale-items.ts):
      // once the row is gone it's the only source of old_value.
      const { error: auditError } = await supabase.from("audit_log").insert({
        project_id: projectId,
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
        throw new Error(`prune-recent-window: audit insert failed for task ${t.id}: ${auditError.message}`);
      }

      const { error: deleteError } = await supabase
        .from("pending_tasks")
        .delete()
        .eq("id", t.id)
        .eq("status", "open");
      if (deleteError) {
        throw new Error(`prune-recent-window: delete failed for task ${t.id}: ${deleteError.message}`);
      }
    }
  }
}
