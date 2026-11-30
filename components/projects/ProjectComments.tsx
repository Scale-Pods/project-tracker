"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { addProjectComment } from "@/app/projects/add-comment-action";
import { deleteProjectComment, updateProjectComment } from "@/app/projects/manage-comment-action";
import { initialCommentState, MAX_COMMENT_LENGTH } from "@/lib/validation";
import type { ProjectComment } from "@/lib/types";

// Timestamps are always rendered in India time so the server render and the
// browser agree on the text (no hydration mismatch, whatever the viewer's zone).
const timestampFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function formatCommentTimestamp(iso: string): string {
  return timestampFormatter.format(new Date(iso));
}

// Comment thread for one project, newest first. Posting adds a comment; editing
// and deleting change an existing one (the edit is marked with its time).
export function ProjectComments({
  projectId,
  comments,
}: {
  projectId: string;
  comments: ProjectComment[];
}) {
  return (
    <section
      aria-label="Comments"
      className="flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-elevated/30"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
        <h3 className="text-[11px] font-medium tracking-[0.08em] text-text-secondary uppercase">
          Comments
        </h3>
        <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] tabular-nums text-text-secondary">
          {comments.length}
        </span>
      </div>

      {/* The main area: posted comments, newest first. Scrolls on its own. */}
      <div className="h-56 overflow-y-auto px-4 py-4">
        {comments.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-sm text-text-secondary">No comments yet</p>
            <p className="mt-1 text-xs text-text-secondary/70">
              Comments you post appear here, newest first.
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {comments.map((c) => (
              <CommentItem key={c.id} comment={c} projectId={projectId} />
            ))}
          </ol>
        )}
      </div>

      {/* Slim input bar pinned at the bottom, small next to the comment area above. */}
      <div className="border-t border-border-subtle px-4 py-3">
        <Composer projectId={projectId} />
      </div>
    </section>
  );
}

function Composer({ projectId }: { projectId: string }) {
  const [state, formAction, pending] = useActionState(addProjectComment, initialCommentState);
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the box once a comment is posted, ready for the next one.
  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction}>
      <input type="hidden" name="projectId" value={projectId} />
      <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-white/5 py-1.5 pr-1.5 pl-3.5 transition-colors focus-within:border-accent-primary/60">
        <textarea
          name="body"
          rows={1}
          maxLength={MAX_COMMENT_LENGTH}
          required
          aria-label="Write a comment"
          placeholder="Write a comment…"
          onKeyDown={(e) => {
            // Enter posts; Shift+Enter adds a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="field-sizing-content max-h-28 min-h-7 flex-1 resize-none bg-transparent py-1 text-sm leading-relaxed text-text-primary placeholder:text-text-secondary/50 focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-medium text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Posting…" : "Post"}
        </button>
      </div>
      <p
        role="status"
        className={`mt-1.5 min-h-4 px-1 text-[11px] ${
          state.status === "error" ? "text-status-bad" : "text-text-secondary/70"
        }`}
      >
        {state.status === "error" ? state.message : "Enter to post · Shift+Enter for a new line"}
      </p>
    </form>
  );
}

function CommentItem({ comment, projectId }: { comment: ProjectComment; projectId: string }) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await updateProjectComment(comment.id, projectId, draft);
      if (result.ok) setEditing(false);
      else setError(result.message);
    });
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      const result = await deleteProjectComment(comment.id, projectId);
      if (!result.ok) {
        setError(result.message);
        setConfirmingDelete(false);
      }
      // On success the page revalidates and this comment drops out of the list.
    });
  }

  const edited = comment.edited_at !== null;

  return (
    <li className="rounded-xl border border-border-subtle bg-surface-elevated/40 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <time dateTime={comment.created_at} className="text-[11px] text-text-secondary">
          {formatCommentTimestamp(comment.created_at)}
          {/* Just a marker that it was changed; the edit time isn't shown. */}
          {edited && <span className="ml-2 text-text-secondary/70">· edited</span>}
        </time>

        {!editing && (
          <div className="flex items-center gap-2 text-[11px]">
            {confirmingDelete ? (
              <>
                <span className="text-text-secondary">Delete this comment?</span>
                <button
                  type="button"
                  onClick={remove}
                  disabled={pending}
                  className="rounded-lg px-2 py-1 font-medium text-status-bad transition-colors hover:bg-status-bad/10 disabled:opacity-50"
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={pending}
                  className="rounded-lg px-2 py-1 text-text-secondary transition-colors hover:text-text-primary"
                >
                  Keep
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(comment.body);
                    setEditing(true);
                  }}
                  className="rounded-lg px-2 py-1 text-text-secondary transition-colors hover:text-text-primary"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="rounded-lg px-2 py-1 text-text-secondary transition-colors hover:text-status-bad"
                >
                  Delete
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {editing ? (
        <div className="mt-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            maxLength={MAX_COMMENT_LENGTH}
            className="glass-input w-full resize-y rounded-xl px-3 py-2 text-sm text-text-primary focus:outline-none"
          />
          <div className="mt-2 flex items-center justify-end gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
              disabled={pending}
              className="rounded-lg px-3 py-1.5 text-text-secondary transition-colors hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={pending || draft.trim() === "" || draft.trim() === comment.body.trim()}
              className="rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save edit"}
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-text-primary">{comment.body}</p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-[11px] text-status-bad">
          {error}
        </p>
      )}
    </li>
  );
}
