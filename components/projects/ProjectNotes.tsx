"use client";

import { useActionState, useState } from "react";
import { updateProjectNotes } from "@/app/projects/update-notes-action";
import { initialNotesState, MAX_NOTES_LENGTH } from "@/lib/validation";

// Free-form notes for a project, edited in place on the detail page.
export function ProjectNotes({
  projectId,
  initialNotes,
}: {
  projectId: string;
  initialNotes: string | null;
}) {
  const [state, formAction, pending] = useActionState(updateProjectNotes, initialNotesState);
  const [value, setValue] = useState(initialNotes ?? "");

  // What's currently saved: the last successful save, else what the page loaded with.
  const saved = state.status === "success" ? (state.notes ?? "") : (initialNotes ?? "");
  const dirty = value.trim() !== saved.trim();

  return (
    <form action={formAction} className="flex h-full flex-col">
      <input type="hidden" name="projectId" value={projectId} />

      <label
        htmlFor="project-notes"
        className="text-[11px] tracking-[0.08em] text-text-secondary uppercase"
      >
        Notes
      </label>
      <textarea
        id="project-notes"
        name="notes"
        rows={4}
        maxLength={MAX_NOTES_LENGTH}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Add your own comments or notes about this project…"
        className="glass-input mt-2 w-full flex-1 resize-y rounded-xl px-4 py-3 text-sm text-text-primary placeholder:text-text-secondary/50 focus:outline-none"
      />

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
        <p
          role="status"
          className={`text-xs ${state.status === "error" ? "text-status-bad" : "text-text-secondary"}`}
        >
          {pending
            ? "Saving…"
            : state.status === "error"
              ? state.message
              : dirty
                ? "Unsaved changes"
                : state.status === "success"
                  ? state.message
                  : ""}
        </p>
        <button
          type="submit"
          disabled={pending || !dirty}
          className="inline-flex items-center gap-2 rounded-xl bg-accent-primary px-4 py-2 text-xs font-medium text-white transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-8px_rgba(22,22,172,0.6)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
        >
          Save notes
        </button>
      </div>
    </form>
  );
}
