"use server";

import { revalidatePath } from "next/cache";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { MAX_COMMENT_LENGTH, type ActionResult } from "@/lib/validation";

// Edit and delete for posted comments. Posting (add-comment-action.ts) is the
// only way a comment is created; these two change one that already exists.

export async function updateProjectComment(
  commentId: string,
  projectId: string,
  body: string
): Promise<ActionResult> {
  const text = body.trim();
  if (!commentId || !projectId) return { ok: false, message: "Missing comment or project." };
  if (!text) return { ok: false, message: "A comment can't be empty." };
  if (text.length > MAX_COMMENT_LENGTH) {
    return {
      ok: false,
      message: `Comment is too long (${text.length.toLocaleString()} of ${MAX_COMMENT_LENGTH.toLocaleString()} characters).`,
    };
  }

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("project_comments")
    .update({ body: text, edited_at: new Date().toISOString() })
    .eq("id", commentId)
    .eq("project_id", projectId)
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, message: `Couldn't save the edit: ${error.message}` };
  if (!data) return { ok: false, message: "That comment no longer exists." };

  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function deleteProjectComment(commentId: string, projectId: string): Promise<ActionResult> {
  if (!commentId || !projectId) return { ok: false, message: "Missing comment or project." };

  const supabase = createServiceRoleClient();

  const { data: comment, error: readError } = await supabase
    .from("project_comments")
    .select("id, body, created_at, edited_at")
    .eq("id", commentId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (readError) return { ok: false, message: `Couldn't load the comment: ${readError.message}` };
  if (!comment) return { ok: false, message: "That comment no longer exists." };

  // Record the text in audit_log BEFORE removing it, so a deleted comment is
  // never lost without a trace. If the record can't be written, don't delete.
  const { error: auditError } = await supabase.from("audit_log").insert({
    project_id: projectId,
    field_changed: "project_comments",
    old_value: JSON.stringify(comment),
    new_value: null,
    source: "human_review" as const,
    source_meeting_id: null,
  });
  if (auditError) return { ok: false, message: `Couldn't record the deletion: ${auditError.message}` };

  const { error } = await supabase
    .from("project_comments")
    .delete()
    .eq("id", commentId)
    .eq("project_id", projectId);
  if (error) return { ok: false, message: `Couldn't delete the comment: ${error.message}` };

  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}
