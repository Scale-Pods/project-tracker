import { NextRequest, NextResponse } from "next/server";
import { searchMeetings } from "@/lib/fireflies/client";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { processTranscript } from "@/lib/sync/process-transcript";
import { recomputeDelayPortfolioWide } from "@/lib/sync/recompute-delay";
import { pruneStaleItemsPortfolioWide } from "@/lib/sync/prune-stale-items";
import { backfillAllSeries, writeSnapshotsPortfolioWide } from "@/lib/progress/snapshot";

export const runtime = "nodejs";
// Processing several transcripts sequentially (each a Claude call) can
// comfortably exceed 300s, especially for a long meeting — raised to the
// Vercel Pro/Fluid compute ceiling. The route is idempotent per transcript
// (processed_transcripts + the RPC's own guards), so even if a run is still
// cut off, re-triggering safely picks up wherever it left off.
export const maxDuration = 800;

// The reconciliation pass always looks at just the most recent N occurrences
// of one recurring meeting, not a date window or an account-wide listing —
// keeps each cron run's Fireflies listing and Claude spend bounded, and
// keeps this in sync with the Fireflies webhook, which is itself filtered
// to only fire for this same meeting title.
const RECONCILE_MEETING_COUNT = 10;
const RECONCILE_MEETING_TITLE = "Catchup Tech Team | ScalePods";

// Caps how many transcripts one invocation processes, so a backlog (several
// missed webhooks, or a one-off manual backfill) can never make a single
// request exceed maxDuration — a long transcript alone can take a couple of
// minutes. Any remainder just gets picked up by the next run (daily cron,
// or a manual re-trigger), since processing is idempotent per transcript.
const BATCH_LIMIT = 3;

// Daily safety net: reconciles any of the last 10 occurrences of the
// Catchup Tech Team stand-up the webhook missed, then does a portfolio-wide
// delay/status sweep so calendar-day drift (a project silently becoming
// overdue with no new transcript) still gets corrected.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // One-off: rebuild every project's DPI curve from audit_log + task history.
  // Run once after first deploy (`?backfill=1`); safe to re-run (rows upsert).
  if (request.nextUrl.searchParams.get("backfill") === "1") {
    const backfilled = await backfillAllSeries();
    return NextResponse.json({ backfilled });
  }

  const supabase = createServiceRoleClient();

  const meetings = await searchMeetings(RECONCILE_MEETING_COUNT, RECONCILE_MEETING_TITLE);

  const { data: processed, error: processedError } = await supabase
    .from("processed_transcripts")
    .select("fireflies_transcript_id")
    .in(
      "fireflies_transcript_id",
      meetings.map((m) => m.id)
    );

  if (processedError) {
    return NextResponse.json({ error: processedError.message }, { status: 500 });
  }

  const processedIds = new Set((processed ?? []).map((p) => p.fireflies_transcript_id));

  // Oldest first (prompt.md Section 5 Step 4: "so later meetings correctly
  // supersede earlier ones") — searchMeetings returns newest-first, so
  // reverse before filtering/batching.
  const unprocessed = meetings
    .filter((m) => !processedIds.has(m.id))
    .sort((a, b) => new Date(a.dateString).getTime() - new Date(b.dateString).getTime());

  const batch = unprocessed.slice(0, BATCH_LIMIT);

  const results = [];
  for (const meeting of batch) {
    const result = await processTranscript(meeting.id, { trigger: "cron" });
    results.push({ meetingId: meeting.id, ...result });
  }

  // Runs before the delay sweep below: it reads open client-side blockers to
  // floor project status at "At Risk," so a blocker about to be deleted for
  // staleness should not still get to force that this same run.
  await pruneStaleItemsPortfolioWide();
  await recomputeDelayPortfolioWide();
  // Daily "today" DPI point for every active project, so the curve keeps
  // moving even on days with no meeting (elapsed time vs. stalled progress).
  await writeSnapshotsPortfolioWide();

  return NextResponse.json({
    checked: meetings.length,
    unprocessedFound: unprocessed.length,
    processedThisRun: results.length,
    remaining: unprocessed.length - batch.length,
    results,
  });
}
