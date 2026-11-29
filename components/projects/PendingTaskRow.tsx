"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { completeTask } from "@/app/projects/complete-task-action";
import { deletePendingTask } from "@/app/projects/delete-task-action";
import { UnverifiedFlag } from "@/components/ui/Badge";
import { daysBetween, formatDate } from "@/lib/format";
import type { PendingTask } from "@/lib/types";

type TaskForRow = Pick<
  PendingTask,
  | "id"
  | "description"
  | "first_mentioned_date"
  | "last_mentioned_date"
  | "due_date"
  | "source_meeting_id"
  | "unverified"
>;

// How long the ticked, struck-through task stays on screen before it is removed.
const REMOVE_DELAY_MS = 800;

type Phase = "idle" | "completing" | "gone";

export function PendingTaskRow({ task, projectId }: { task: TaskForRow; projectId: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function handleDelete() {
    setError(null);
    setDeleting(true);
    let result: Awaited<ReturnType<typeof deletePendingTask>>;
    try {
      result = await deletePendingTask(task.id, projectId);
    } catch {
      result = { ok: false, message: "Couldn't reach the server. Try again." };
    }
    if (!result.ok) {
      setDeleting(false);
      setConfirmingDelete(false);
      setError(result.message);
      return;
    }
    setPhase("gone");
    router.refresh();
  }

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function handleComplete() {
    if (phase !== "idle") return;

    setError(null);
    // Show the tick and strike-through straight away; undo them if the save fails.
    setPhase("completing");

    let result: Awaited<ReturnType<typeof completeTask>>;
    try {
      result = await completeTask(task.id, projectId);
    } catch {
      result = { ok: false, message: "Couldn't reach the server. Try again." };
    }

    if (!result.ok) {
      setPhase("idle");
      setError(result.message);
      return;
    }

    // Saved. Leave the ticked task visible briefly, then remove it and refresh
    // the page data (counts, summary) from the server.
    timer.current = setTimeout(() => {
      setPhase("gone");
      router.refresh();
    }, REMOVE_DELAY_MS);
  }

  if (phase === "gone") return null;

  const done = phase === "completing";

  return (
    <div
      className={`glass-card flex items-start gap-3 rounded-xl px-4 py-3 transition-opacity duration-300 ${
        done ? "opacity-60" : ""
      }`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`Mark as done: ${task.description}`}
        onClick={handleComplete}
        disabled={done}
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] leading-none transition-colors ${
          done
            ? "border-status-good bg-status-good/20 text-status-good"
            : "border-border-subtle hover:border-status-good/70 hover:bg-status-good/10"
        }`}
      >
        {done && "✓"}
      </button>

      <div className="min-w-0 flex-1">
        <p
          className={`text-sm transition-colors ${
            done ? "text-text-secondary line-through" : "text-text-primary"
          }`}
        >
          {task.description}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-secondary">
          <span>Pending {daysBetween(task.first_mentioned_date, task.last_mentioned_date)}d</span>
          <span>Started on {formatDate(task.first_mentioned_date)}</span>
          {task.due_date && <span>Due on {formatDate(task.due_date)}</span>}
          {task.source_meeting_id && <span>from meeting {task.source_meeting_id}</span>}
        </div>
        {error && (
          <p role="alert" className="mt-1.5 text-[11px] text-status-bad">
            {error}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-start gap-2">
        {task.unverified && <UnverifiedFlag />}
        {!done &&
          (confirmingDelete ? (
            <span className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="rounded-lg px-2 py-1 font-medium text-status-bad transition-colors hover:bg-status-bad/10 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Yes, delete"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                disabled={deleting}
                className="rounded-lg px-2 py-1 text-text-secondary transition-colors hover:text-text-primary"
              >
                Keep
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete task: ${task.description}`}
              className="rounded-lg px-2 py-1 text-[11px] text-text-secondary transition-colors hover:text-status-bad"
            >
              Delete
            </button>
          ))}
      </div>
    </div>
  );
}
