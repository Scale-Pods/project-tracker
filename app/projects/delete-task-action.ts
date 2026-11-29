"use server";

import { revalidatePath } from "next/cache";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import type { ActionResult } from "@/lib/validation";

// Removes a pending task the team has decided is not relevant. This is a real
// delete (the row is gone from pending_tasks), so the full row is first written
// to audit_log. If that record can't be written, the task is not deleted.
export async function deletePendingTask(taskId: string, projectId: string): Promise<ActionResult> {
  if (!taskId || !projectId) return { ok: false, message: "Missing task or project." };

  const supabase = createServiceRoleClient();

  const { data: task, error: readError } = await supabase
    .from("pending_tasks")
    .select("*")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (readError) return { ok: false, message: `Couldn't load the task: ${readError.message}` };
  if (!task) return { ok: false, message: "That task no longer exists." };

  const { error: auditError } = await supabase.from("audit_log").insert({
    project_id: projectId,
    field_changed: "pending_tasks",
    old_value: JSON.stringify(task),
    new_value: null,
    source: "human_review" as const,
    source_meeting_id: task.source_meeting_id,
  });
  if (auditError) return { ok: false, message: `Couldn't record the deletion: ${auditError.message}` };

  const { error } = await supabase
    .from("pending_tasks")
    .delete()
    .eq("id", taskId)
    .eq("project_id", projectId);
  if (error) return { ok: false, message: `Couldn't delete the task: ${error.message}` };

  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}
