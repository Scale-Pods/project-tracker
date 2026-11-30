import "server-only";
import { unstable_cache } from "next/cache";
import { generateText } from "@/lib/ai/claude-client";
import type { Blocker, Milestone, PendingTask, Project, RemarksLogEntry } from "@/lib/types";

// The summary is built ONLY from rows the page has already loaded from the
// database: the project's current (recent, non-stale) blockers, pending tasks,
// activity log and milestones. It never reads Fireflies transcripts or meeting
// summaries — those are processed once, by the sync pipeline, into those rows.
//
// And it keeps the model's job small: a few hundred input tokens, a ~100-word
// reply, no reasoning. The caps below bound the prompt however much data a
// project has, and the result is cached (see getProjectSummary) so an unchanged
// project costs no model call at all.
const MAX_BLOCKERS = 6;
const MAX_TASKS = 10;
const MAX_ACTIVITY = 5;
const MAX_LINE_CHARS = 220;

function clip(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > MAX_LINE_CHARS ? `${oneLine.slice(0, MAX_LINE_CHARS - 1)}…` : oneLine;
}

type SummaryInput = {
  project: Project;
  blockers: Blocker[];
  pendingTasks: PendingTask[];
  milestones: Milestone[];
  remarks: RemarksLogEntry[];
  developmentProgress: { dpi: number; lowSignal: boolean; trend: string };
};

export type SummaryResult = { ok: true; summary: string } | { ok: false; message: string };

function buildSummaryPrompt({
  project,
  blockers,
  pendingTasks,
  milestones,
  remarks,
  developmentProgress,
}: SummaryInput): string {
  const openBlockers = blockers.filter((b) => b.status.toLowerCase() !== "resolved");
  const openTasks = pendingTasks.filter((t) => t.status.toLowerCase() !== "done");
  const doneMilestones = milestones.filter((m) => m.status.toLowerCase() === "done").length;
  const progressLine = developmentProgress.lowSignal
    ? "Development progress: not enough meeting activity to score yet"
    : `Development progress: ${developmentProgress.dpi}% (${developmentProgress.trend})`;

  // Nothing in the prompt may depend on the clock (e.g. "open for N days"):
  // the prompt is the cache key, so a value that ticks every day would force a
  // fresh model call daily for a project whose data hasn't changed. Fixed dates
  // (first_seen_date) only change when the data does.
  const blockerLines = openBlockers.length
    ? openBlockers
        .slice(0, MAX_BLOCKERS)
        .map((b) => `- (${b.side}, raised ${b.first_seen_date}) ${clip(b.description)}`)
        .join("\n")
    : "None.";

  const taskLines = openTasks.length
    ? openTasks
        .slice(0, MAX_TASKS)
        .map((t) => `- ${t.assignee_name}: ${clip(t.description)}`)
        .join("\n")
    : "None.";

  const recentActivity = remarks.length
    ? remarks
        .slice(0, MAX_ACTIVITY)
        .map((r) => `- ${clip(r.summary)}`)
        .join("\n")
    : "None recorded.";

  // A completed project is a finished record: summarise the outcome, not the
  // blockers and tasks that were open when work stopped (those are hidden on
  // the page too and would only read as stale).
  if (project.actual_end_date) {
    const ratingLine =
      project.client_rating !== null ? `Client satisfaction: ${project.client_rating}/10` : null;
    return `You are writing a status summary for an internal project-tracking dashboard. This project is COMPLETED. Using ONLY the facts listed below, write a highly professional, well-structured, accurate summary of how the project went and its outcome in 80 words or fewer. Do not mention milestones, open blockers or pending tasks. Do not invent any detail not present below. Do not use markdown formatting. Return only the summary paragraph, nothing else.

Project: ${project.project_name}${project.client_name ? ` (client: ${project.client_name})` : ` (${project.project_type})`}
Completed on: ${project.actual_end_date}
Final delay: ${project.dev_delay_days} day(s)${ratingLine ? `\n${ratingLine}` : ""}

Recent activity (most recent first):
${recentActivity}`;
  }

  return `You are writing a status summary for an internal project-tracking dashboard. Using ONLY the facts listed below, write a highly professional, well-structured, accurate, task-level summary of this project in 100 words or fewer. Cover ongoing activity, open blockers, and open pending tasks. Do not invent any detail not present below. Do not use markdown formatting. Return only the summary paragraph, nothing else.

Project: ${project.project_name}${project.client_name ? ` (client: ${project.client_name})` : ` (${project.project_type})`}
Status: ${project.status} | Stage: ${project.stage} | Delay: ${project.dev_delay_days} day(s)
${progressLine}
Milestones: ${doneMilestones}/${milestones.length} done

Open blockers:
${blockerLines}

Open pending tasks:
${taskLines}

Recent activity (most recent first):
${recentActivity}`;
}

const cachedGenerateSummary = unstable_cache(
  (prompt: string) => {
    // This body only runs on a cache MISS, i.e. exactly when the model is
    // actually called — one log line per call makes the real load visible.
    console.info("project summary: generating (cache miss)");
    return generateText(prompt);
  },
  ["project-summary"],
  { revalidate: 3600 }
);

// Cache key is the prompt itself, which is a deterministic function of the
// project's stored data (and not of the clock) — so a completed task, a new
// blocker, etc. changes the prompt text and busts the cache immediately, while
// reloading an unchanged project, from any number of visitors, makes no model
// call. The 1-hour revalidate is just a safety-net ceiling.
export async function getProjectSummary(input: SummaryInput): Promise<SummaryResult> {
  const prompt = buildSummaryPrompt(input);

  try {
    const summary = await cachedGenerateSummary(prompt);
    return { ok: true, summary };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error generating summary.";
    // The page only shows a generic "unavailable" line, so log the real cause
    // where it can be found in the server logs (this used to fail silently).
    console.error(`getProjectSummary failed for ${input.project.id}: ${message}`);
    return { ok: false, message };
  }
}
