"use server";

import { revalidatePath } from "next/cache";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { MAX_NOTES_LENGTH, type NotesState } from "@/lib/validation";

export async function updateProjectNotes(
  _prevState: NotesState,
  formData: FormData
): Promise<NotesState> {
  const projectId = String(formData.get("projectId") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  if (!projectId) {
    return { status: "error", message: "Project ID is missing." };
  }

  if (notes.length > MAX_NOTES_LENGTH) {
    return {
      status: "error",
      message: `Notes are too long (${notes.length.toLocaleString()} of ${MAX_NOTES_LENGTH.toLocaleString()} characters).`,
    };
  }

  const supabase = createServiceRoleClient();

  // An empty box clears the note (stored as NULL, same as a project created
  // without one).
  const { error } = await supabase
    .from("projects")
    .update({ notes: notes || null })
    .eq("id", projectId);

  if (error) {
    return { status: "error", message: `Couldn't save notes: ${error.message}` };
  }

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);

  return { status: "success", message: "Notes saved.", notes };
}
