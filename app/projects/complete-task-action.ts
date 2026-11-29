"use server";

import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { toDateKey } from "@/lib/format";
import { writeSnapshotForProject } from "@/lib/progress/snapshot";
import type { CompleteTaskResult } from "@/lib/validation";

// Marks one pending task done from the project detail page.
//
// The row is kept (status "done" + completed_date) rather than hard-deleted:
// the Development Progress score counts completed tasks, so deleting them
// would drop a project's progress the moment someone ticks a box. The page only
// lists open tasks, so a completed one disappears from view.
//
// Deliberately does NOT call revalidatePath: the caller shows the tick and
// strike-through for a moment and then refreshes the route itself
// (components/projects/PendingTaskRow.tsx). A revalidation here would re-render
// the list immediately and skip that confirmation.
export async function completeTask(taskId: string, projectId: string): Promise<CompleteTaskResult> {
  if (!taskId || !projectId) {
    return { ok: false, message: "Missing task or project." };
  }

  const supabase = createServiceRoleClient();

  const { data: task, error: readError } = await supabase
    .from("pending_tasks")
    .select("id, description, assignee_name, status")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .maybeSingle();

  if (readError) return { ok: false, message: `Couldn't load the task: ${readError.message}` };
  if (!task) return { ok: false, message: "That task no longer exists." };
  if (task.status.toLowerCase() === "done") return { ok: true }; // already done — idempotent

  const today = toDateKey(new Date());

  const { error: updateError } = await supabase
    .from("pending_tasks")
    .update({ status: "done", completed_date: today })
    .eq("id", taskId)
    .eq("status", "open");

  if (updateError) return { ok: false, message: `Couldn't complete the task: ${updateError.message}` };

  // Same trail the automation leaves; source "human_review" marks it as a
  // manual change. Best-effort — the completion above is what matters.
  const { error: auditError } = await supabase.from("audit_log").insert({
    project_id: projectId,
    field_changed: "pending_tasks",
    old_value: null,
    new_value: `completed: ${task.description}`,
    source: "human_review" as const,
    source_meeting_id: null,
  });
  if (auditError) {
    console.error(`completeTask: audit insert failed for ${taskId}: ${auditError.message}`);
  }

  // Refresh today's progress point so the trend reflects the completion
  // (swallows its own errors).
  await writeSnapshotForProject(projectId, today, null);

  return { ok: true };
}
