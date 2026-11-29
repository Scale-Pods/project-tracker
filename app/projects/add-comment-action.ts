"use server";

import { revalidatePath } from "next/cache";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { MAX_COMMENT_LENGTH, type CommentState } from "@/lib/validation";

// Appends one comment. This is the only write path for comments: there is no
// update or delete, so a posted comment and its timestamp are permanent.
export async function addProjectComment(
  _prevState: CommentState,
  formData: FormData
): Promise<CommentState> {
  const projectId = String(formData.get("projectId") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();

  if (!projectId) return { status: "error", message: "Project ID is missing." };
  if (!body) return { status: "error", message: "Write something before posting." };
  if (body.length > MAX_COMMENT_LENGTH) {
    return {
      status: "error",
      message: `Comment is too long (${body.length.toLocaleString()} of ${MAX_COMMENT_LENGTH.toLocaleString()} characters).`,
    };
  }

  const supabase = createServiceRoleClient();
  const { error } = await supabase.from("project_comments").insert({ project_id: projectId, body });

  if (error) return { status: "error", message: `Couldn't post the comment: ${error.message}` };

  revalidatePath(`/projects/${projectId}`);
  return { status: "success", message: "Comment posted." };
}
