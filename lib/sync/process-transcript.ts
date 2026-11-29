import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { getMeetingDetails, getMeetingSummary } from "@/lib/fireflies/client";
import { fetchSyncContext } from "@/lib/sync/fetch-sync-context";
import {
  extractFromSections,
  extractFromTranscript,
  type ApplicableExtractionResult,
} from "@/lib/sync/sync-extraction";
import { segmentTranscript } from "@/lib/sync/segment-transcript";
import type { FirefliesMeetingDetails, FirefliesMeetingSummary } from "@/lib/fireflies/client";
import type { SyncContext } from "@/lib/sync/fetch-sync-context";
import { applyExtractionResult, buildRawSnippet, touchedProjectIds } from "@/lib/sync/apply-writes";
import { recomputeDelayForProjects } from "@/lib/sync/recompute-delay";
import { pruneRecentWindowForProjects } from "@/lib/sync/prune-recent-window";
import { writeSnapshotForProject } from "@/lib/progress/snapshot";
import type { SyncRunTrigger } from "@/lib/types";

export type ProcessResult =
  | { status: "success" }
  | { status: "no_confident_match" }
  | { status: "skipped_duplicate" }
  | { status: "failed"; error: string };

async function extractProjectWise(
  transcript: FirefliesMeetingDetails,
  context: SyncContext,
  summary: FirefliesMeetingSummary | null
): Promise<{ result: ApplicableExtractionResult; rawResponse: string }> {
  const { sections, method } = await segmentTranscript(transcript, context);

  // No project call-outs could be found at all (a meeting that isn't run as a
  // project-by-project roll-call, e.g. a client call or a free-form catch-up).
  // Don't drop it as unmatched — hand it to the whole-transcript extraction,
  // which still matches projects by content and speaker roster.
  if (!sections.some((s) => s.projectId !== null)) {
    const legacy = await extractFromTranscript(transcript, context, summary);
    return {
      result: legacy.result,
      rawResponse: JSON.stringify({ segmentationMethod: "none_used_whole_transcript", ...JSON.parse(legacy.rawResponse) }),
    };
  }

  const { result, rawResponse } = await extractFromSections(transcript, sections, context);

  // Keep how the sections were found alongside the extraction in sync_runs, so
  // a bad boundary is diagnosable from the run row (and dry runs are reviewable).
  return { result, rawResponse: JSON.stringify({ segmentationMethod: method, ...JSON.parse(rawResponse) }) };
}

// Shared by the webhook route and the cron route so classification/write
// rules can never diverge between the two triggers. Never throws — every
// failure is caught, logged to sync_runs, and returned as a typed result so
// callers can decide how to respond (webhook still 200s to Fireflies; cron
// moves on to the next transcript) without ever reporting success it didn't
// achieve (prompt.md rule 25).
export async function processTranscript(
  transcriptId: string,
  options: { trigger: SyncRunTrigger; dryRun?: boolean }
): Promise<ProcessResult> {
  const supabase = createServiceRoleClient();
  const dryRun = options.dryRun ?? false;

  // Idempotency layer 1: cheap check before spending an LLM call. The
  // advisory lock inside the RPCs is the layer-2 guard against a true race;
  // ON CONFLICT DO NOTHING on the final insert is layer 3.
  const { data: existing, error: existingError } = await supabase
    .from("processed_transcripts")
    .select("id")
    .eq("fireflies_transcript_id", transcriptId)
    .maybeSingle();

  if (existingError) {
    return { status: "failed", error: `processed_transcripts lookup failed: ${existingError.message}` };
  }

  if (existing) {
    return { status: "skipped_duplicate" };
  }

  const { data: runRow, error: runInsertError } = await supabase
    .from("sync_runs")
    .insert({ fireflies_transcript_id: transcriptId, trigger: options.trigger, status: "failed" })
    .select("id")
    .single();

  if (runInsertError || !runRow) {
    return { status: "failed", error: `sync_runs insert failed: ${runInsertError?.message}` };
  }

  try {
    const transcript = await getMeetingDetails(transcriptId);
    const context = await fetchSyncContext();

    // Orientation-only aid for long meetings — never the sole extraction
    // source (see sync-extraction.ts's ruleset). Optional: if Fireflies'
    // summary endpoint fails, proceed with the transcript alone rather than
    // failing the whole sync over a non-essential fetch.
    const summary = await getMeetingSummary(transcriptId).catch(() => null);

    // project_wise: segment the stand-up into per-project sections, then
    // extract each in isolation (project already known). Anything else keeps
    // the legacy single-pass roll-call extraction until the flag is flipped.
    const { result, rawResponse } =
      process.env.SYNC_MODE === "project_wise"
        ? await extractProjectWise(transcript, context, summary)
        : await extractFromTranscript(transcript, context, summary);

    if (dryRun) {
      await supabase
        .from("sync_runs")
        .update({ status: "success", llm_raw_response: rawResponse, finished_at: new Date().toISOString() })
        .eq("id", runRow.id);
      return { status: "success" };
    }

    const outcome = await applyExtractionResult(result, context, {
      transcriptId,
      meetingDate: transcript.dateString,
      meetingTitle: transcript.title,
      attendees: transcript.participants,
      rawSnippet: buildRawSnippet(transcript),
    });

    if (outcome.status === "success") {
      const touched = touchedProjectIds(result);
      // New items just landed for these projects: delete last week's oldest
      // activity-log entries and member tasks to make room for this week's.
      // A pruning failure must not fail a transcript that was already applied.
      try {
        await pruneRecentWindowForProjects(touched);
      } catch (err) {
        console.error(
          `processTranscript: prune-recent-window failed for ${transcriptId}:`,
          err instanceof Error ? err.message : err
        );
      }
      await recomputeDelayForProjects(touched);
      // Capture a DPI point for each touched project, dated to this meeting.
      // writeSnapshotForProject swallows its own errors — a snapshot failure
      // must never turn a successful apply into a failure.
      for (const pid of touched) {
        await writeSnapshotForProject(pid, transcript.dateString, transcriptId);
      }
    }

    await supabase
      .from("sync_runs")
      .update({
        status: outcome.status,
        llm_raw_response: rawResponse,
        finished_at: new Date().toISOString(),
      })
      .eq("id", runRow.id);

    return outcome;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);

    await supabase
      .from("sync_runs")
      .update({ status: "failed", error_message: message, finished_at: new Date().toISOString() })
      .eq("id", runRow.id);

    return { status: "failed", error: message };
  }
}
