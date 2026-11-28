import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server-client";
import { milestoneKey } from "@/lib/format";
import type { FirefliesMeetingDetails } from "@/lib/fireflies/client";
import type { SyncContext } from "@/lib/sync/fetch-sync-context";
import { resolveSpeaker } from "@/lib/sync/resolve-speaker";
import type { ApplicableExtractionResult, ExtractionSegment, SegmentWithMeta } from "@/lib/sync/sync-extraction";

// Confidence-routing thresholds, prompt.md Section 6.5. Claude assigns a
// confidence per statement; this is the one place that decides where it
// actually lands. Never trust Claude's own opinion on which table to write.
const LIVE_THRESHOLD = 0.8;
const REVIEW_THRESHOLD = 0.5;

type QueueItem = { field_name: string; proposed_value: string; confidence: number };

type SegmentWrites = {
  blockers: Record<string, unknown>[];
  pending_tasks: Record<string, unknown>[];
  milestones: Record<string, unknown>[];
  remarks: Record<string, unknown>[];
  pending_review_queue: QueueItem[];
  stage_change: { new_stage: string; confidence: number; unverified: boolean } | null;
  awaiting_closure: boolean;
  // Project-wise mode only. Present => apply_transcript_segment also records
  // that this project was discussed in this meeting (project_meeting_log).
  speakers?: string[];
};

function confidenceTier(confidence: number): "live" | "unverified" | "review" {
  if (confidence >= LIVE_THRESHOLD) return "live";
  if (confidence >= REVIEW_THRESHOLD) return "unverified";
  return "review";
}

// Backstop for the "Catchup Tech Team | ScalePods" roll-call format: 8
// people each give updates project-by-project, so the same project is
// routinely discussed by multiple different speakers at non-adjacent points
// in the transcript. The RULESET instructs Claude to merge all mentions of
// one project into a single segment, but that's a prompt instruction, not a
// schema guarantee — nothing stops the model from emitting two segments
// with the same projectId if it treats two speakers' updates as separate.
// Without this, two segments for the same project would each independently
// call apply_transcript_segment against the *same* pre-fetched open
// blockers/tasks snapshot (fetchSyncContext runs once, before any writes),
// so a blocker or task two speakers both mentioned could be inserted twice.
// Merging here — same defensive posture as MIN_PROJECT_MATCH_CONFIDENCE
// below, which backstops Claude's project-matching in code rather than
// trusting it — makes exactly one write per project regardless of how many
// segments the model produced for it.
//
// In project-wise mode the same function covers a project that is revisited
// later in the meeting (two sections, one project) — it still yields exactly
// one write per project.
function mergeSegmentsByProject(
  segments: (SegmentWithMeta & { projectId: string })[]
): (SegmentWithMeta & { projectId: string })[] {
  const byProject = new Map<string, SegmentWithMeta & { projectId: string }>();

  for (const segment of segments) {
    const existing = byProject.get(segment.projectId);
    if (!existing) {
      byProject.set(segment.projectId, { ...segment });
      continue;
    }

    existing.blockers = [...existing.blockers, ...segment.blockers];
    existing.pendingTasks = [...existing.pendingTasks, ...segment.pendingTasks];
    existing.milestones = [...existing.milestones, ...segment.milestones];
    existing.remarks = [...existing.remarks, ...segment.remarks];
    existing.awaitingClosure = existing.awaitingClosure || segment.awaitingClosure;
    if (segment.speakers) {
      existing.speakers = Array.from(new Set([...(existing.speakers ?? []), ...segment.speakers]));
    }
    existing.projectMatchConfidence = Math.max(
      existing.projectMatchConfidence,
      segment.projectMatchConfidence
    );
    // Later-discussed segment's stage change wins when both are present —
    // segments are emitted in transcript order, so this favors whatever was
    // said most recently about the project's phase, same as how a single
    // segment's own last-mentioned-date logic already prefers newer signal.
    // A confident stage change is also never dropped in favor of a merely
    // higher-confidence-but-earlier one being null.
    if (segment.stageChange) {
      existing.stageChange = segment.stageChange;
    }
  }

  return Array.from(byProject.values());
}

// Exported so the dry-run tooling can show the final live-vs-review routing of
// an extraction without calling the write RPCs.
export function buildSegmentWrites(
  segment: SegmentWithMeta,
  context: SyncContext
): SegmentWrites {
  const writes: SegmentWrites = {
    blockers: [],
    pending_tasks: [],
    milestones: [],
    remarks: [],
    pending_review_queue: [],
    stage_change: null,
    awaiting_closure: segment.awaitingClosure,
    ...(segment.speakers ? { speakers: segment.speakers } : {}),
  };

  const rosterNames = new Set(
    context.roster.filter((r) => r.project_id === segment.projectId).map((r) => r.name)
  );
  const rosterNameList = Array.from(rosterNames);

  // Deterministic attribution: the model reports the transcript speaker label,
  // and the roster name is resolved here in code. Anything that doesn't resolve
  // stays unattributed (null) rather than guessed.
  const resolveAuthor = (speaker: string | null): string | null => {
    if (!speaker) return null;
    const resolution = resolveSpeaker(speaker, rosterNameList);
    return resolution.status === "resolved" ? resolution.name : null;
  };

  for (const b of segment.blockers) {
    if (b.confidence < 0 || b.confidence > 1) continue; // malformed, drop silently
    if (b.status === "resolved" && !b.resolvedDate) {
      // Can't satisfy the paired-column constraint — never write, never
      // reshape the value to slip past it (prompt.md rule 15).
      writes.pending_review_queue.push({
        field_name: "blockers.status",
        proposed_value: `resolved without resolved_date: ${b.description}`,
        confidence: b.confidence,
      });
      continue;
    }

    const tier = confidenceTier(b.confidence);
    if (tier === "review") {
      writes.pending_review_queue.push({
        field_name: "blockers",
        proposed_value: b.description,
        confidence: b.confidence,
      });
      continue;
    }

    writes.blockers.push({
      action: b.action,
      matchedBlockerId: b.matchedBlockerId,
      description: b.description,
      side: b.side,
      status: b.status,
      raised_by: b.raisedBy,
      first_seen_date: b.firstSeenDate,
      last_mentioned_date: b.lastMentionedDate,
      resolved_date: b.resolvedDate,
      unverified: tier === "unverified",
      confidence: b.confidence,
    });
  }

  for (const t of segment.pendingTasks) {
    if (t.confidence < 0 || t.confidence > 1) continue;

    if (!rosterNames.has(t.assigneeName)) {
      // Ambiguous/unresolved assignee — a task with the wrong assignee is
      // worse than no task (prompt.md Section 6.3). Never insert with a
      // placeholder; the NOT NULL constraint wouldn't allow it anyway.
      writes.pending_review_queue.push({
        field_name: "pending_tasks.assignee_name",
        proposed_value: `${t.assigneeName}: ${t.description}`,
        confidence: t.confidence,
      });
      continue;
    }

    if (t.status === "done" && !t.completedDate) {
      writes.pending_review_queue.push({
        field_name: "pending_tasks.status",
        proposed_value: `done without completed_date: ${t.description}`,
        confidence: t.confidence,
      });
      continue;
    }

    const tier = confidenceTier(t.confidence);
    if (tier === "review") {
      writes.pending_review_queue.push({
        field_name: "pending_tasks",
        proposed_value: t.description,
        confidence: t.confidence,
      });
      continue;
    }

    writes.pending_tasks.push({
      action: t.action,
      matchedTaskId: t.matchedTaskId,
      assignee_name: t.assigneeName,
      description: t.description,
      status: t.status,
      first_mentioned_date: t.firstMentionedDate,
      last_mentioned_date: t.lastMentionedDate,
      completed_date: t.completedDate,
      due_date: t.dueDate,
      unverified: tier === "unverified",
      confidence: t.confidence,
    });
  }

  // Existing milestones for this project, indexed by their identity key, so a
  // recurring checkpoint updates its row instead of spawning a near-duplicate.
  // Existing milestones for this project, indexed by their identity key, so a
  // recurring checkpoint updates its row instead of spawning a near-duplicate.
  const existingMilestones = context.milestones.filter((m) => m.project_id === segment.projectId);
  const milestoneIdByKey = new Map(
    existingMilestones.map((m) => [milestoneKey(m.name), m.id] as const)
  );
  const validMilestoneIds = new Set(existingMilestones.map((m) => m.id));
  // Collapse multiple mentions of one checkpoint in the same segment to a single
  // write (last mention wins), keyed by the existing row it resolves to or, for
  // a genuinely new one, its milestone key.
  const milestoneWrites = new Map<string, Record<string, unknown>>();

  for (const m of segment.milestones) {
    if (m.confidence < 0 || m.confidence > 1) continue;

    if (m.confidence < REVIEW_THRESHOLD) {
      // Rule 4 applies to every extracted item, not just blockers/tasks —
      // never write below 0.5 confidence, route to pending_review_queue
      // instead. milestones has no unverified column, so 0.5-0.8 still
      // writes live below with no marking (the schema can't represent it);
      // only the <0.5 floor needs a queue destination.
      writes.pending_review_queue.push({
        field_name: "milestones",
        proposed_value: `${m.name}: ${m.status}`,
        confidence: m.confidence,
      });
      continue;
    }

    // Trust a valid matched id from Claude; otherwise fall back to the
    // milestone-key match. This is the code backstop that catches the model
    // proposing an "insert" for a checkpoint we already track (same defensive
    // posture as mergeSegmentsByProject / MIN_PROJECT_MATCH_CONFIDENCE).
    const key = milestoneKey(m.name);
    const matchedId =
      m.action === "update" && m.matchedMilestoneId && validMilestoneIds.has(m.matchedMilestoneId)
        ? m.matchedMilestoneId
        : (milestoneIdByKey.get(key) ?? null);

    milestoneWrites.set(matchedId ?? `new:${key}`, {
      action: matchedId ? "update" : "insert",
      matchedMilestoneId: matchedId,
      name: m.name,
      status: m.status,
    });
  }
  writes.milestones.push(...milestoneWrites.values());

  for (const r of segment.remarks) {
    if (r.confidence < 0 || r.confidence > 1) continue;

    const tier = confidenceTier(r.confidence);
    if (tier === "review") {
      writes.pending_review_queue.push({
        field_name: "remarks_log",
        proposed_value: r.summary,
        confidence: r.confidence,
      });
      continue;
    }

    // Project-wise mode only (speakers is set by that path): the facilitator is
    // never an assigned member, so a remark whose named speaker doesn't resolve
    // to this project's roster is not a member's update. Enforced here in code
    // because the prompt rule alone isn't reliable. A null speaker (an update
    // that combines several people) is still allowed.
    if (segment.speakers && r.speaker && resolveAuthor(r.speaker) === null) {
      writes.pending_review_queue.push({
        field_name: "remarks_log (non-member speaker)",
        proposed_value: `${r.speaker}: ${r.summary}`,
        confidence: r.confidence,
      });
      continue;
    }

    writes.remarks.push({
      summary: r.summary,
      author_name: resolveAuthor(r.speaker),
      unverified: tier === "unverified",
      confidence: r.confidence,
    });
  }

  if (segment.stageChange) {
    const validStage = context.stages.some((s) => s.name === segment.stageChange!.newStage);
    const tier = confidenceTier(segment.stageChange.confidence);

    if (validStage && tier !== "review") {
      // Same confidence-routing table as every other write type (Section
      // 6.5) — a stage change isn't a special case. 0.5-0.8 still lands
      // live, but flags projects.unverified so a human knows this row's
      // stage came from a medium-confidence extraction.
      writes.stage_change = {
        new_stage: segment.stageChange.newStage,
        confidence: segment.stageChange.confidence,
        unverified: tier === "unverified",
      };
    } else {
      // Unmapped stage (prompt.md Section 6.4 / Example 4) or <0.5
      // confidence: never force it. Claude separately records the
      // observation as a remark per the ruleset; this just keeps the
      // uncertain/invalid stage value out of the live column.
      writes.pending_review_queue.push({
        field_name: "projects.stage",
        proposed_value: segment.stageChange.newStage,
        confidence: segment.stageChange.confidence,
      });
    }
  }

  return writes;
}

// Same 0.5 floor as every other confidence-routing decision (rule 5:
// "never guess a project match"). This is enforced here in code rather
// than trusted from Claude's own noConfidentMatch/unmatchedSnippet
// self-gating — a segment can carry a non-null projectId with a
// low-confidence match if the model didn't follow its own instructions,
// and this is the backstop that catches it.
const MIN_PROJECT_MATCH_CONFIDENCE = 0.5;

function buildSegmentSnippet(segment: ExtractionSegment): string {
  const parts = [
    ...segment.blockers.map((b) => b.description),
    ...segment.pendingTasks.map((t) => t.description),
    ...segment.remarks.map((r) => r.summary),
  ];
  return parts.join(" | ").slice(0, 500) || "Low-confidence project match with no other captured content.";
}

export type ApplyOutcome =
  | { status: "success" }
  | { status: "no_confident_match" };

export async function applyExtractionResult(
  result: ApplicableExtractionResult,
  context: SyncContext,
  meta: {
    transcriptId: string;
    meetingDate: string;
    meetingTitle: string;
    attendees: string[];
    rawSnippet: string;
  }
): Promise<ApplyOutcome> {
  const supabase = createServiceRoleClient();

  if (result.notAProjectMeeting || result.noConfidentMatch) {
    const { error } = await supabase.rpc("log_unmatched_meeting", {
      p_transcript_id: meta.transcriptId,
      p_meeting_date: meta.meetingDate,
      p_meeting_title: meta.meetingTitle,
      p_attendees: meta.attendees,
      p_raw_snippet: meta.rawSnippet,
    });
    if (error) throw new Error(`log_unmatched_meeting failed: ${error.message}`);
    return { status: "no_confident_match" };
  }

  const matchedSegments = mergeSegmentsByProject(
    result.segments.filter(
      (s): s is SegmentWithMeta & { projectId: string } =>
        s.projectId !== null && s.projectMatchConfidence >= MIN_PROJECT_MATCH_CONFIDENCE
    )
  );

  const explicitUnmatched = result.segments.filter((s) => s.projectId === null && s.unmatchedSnippet);
  const lowConfidenceMatches = result.segments.filter(
    (s) => s.projectId !== null && s.projectMatchConfidence < MIN_PROJECT_MATCH_CONFIDENCE
  );
  const unmatchedSnippets = [
    ...explicitUnmatched.map((s) => s.unmatchedSnippet!),
    ...lowConfidenceMatches.map(buildSegmentSnippet),
  ];

  for (let i = 0; i < matchedSegments.length; i++) {
    const segment = matchedSegments[i];
    const writes = buildSegmentWrites(segment, context);
    const isLastSegment = unmatchedSnippets.length === 0 && i === matchedSegments.length - 1;

    const { error } = await supabase.rpc("apply_transcript_segment", {
      p_project_id: segment.projectId,
      p_writes: writes,
      p_transcript_id: meta.transcriptId,
      p_meeting_date: meta.meetingDate,
      p_meeting_title: meta.meetingTitle,
      p_is_last_segment: isLastSegment,
    });

    if (error) throw new Error(`apply_transcript_segment failed for project ${segment.projectId}: ${error.message}`);
  }

  if (unmatchedSnippets.length > 0) {
    const residue = unmatchedSnippets.join("\n---\n").slice(0, 500);
    const { error } = await supabase.rpc("log_unmatched_meeting", {
      p_transcript_id: meta.transcriptId,
      p_meeting_date: meta.meetingDate,
      p_meeting_title: meta.meetingTitle,
      p_attendees: meta.attendees,
      p_raw_snippet: residue,
    });
    if (error) throw new Error(`log_unmatched_meeting (residue) failed: ${error.message}`);
  }

  if (matchedSegments.length === 0 && unmatchedSnippets.length === 0) {
    // Extraction returned no segments at all without flagging either scope
    // gate — treat conservatively as unmatched so the transcript still gets
    // recorded and a human can inspect it, rather than silently dropping it.
    const { error } = await supabase.rpc("log_unmatched_meeting", {
      p_transcript_id: meta.transcriptId,
      p_meeting_date: meta.meetingDate,
      p_meeting_title: meta.meetingTitle,
      p_attendees: meta.attendees,
      p_raw_snippet: meta.rawSnippet,
    });
    if (error) throw new Error(`log_unmatched_meeting (empty result) failed: ${error.message}`);
    return { status: "no_confident_match" };
  }

  return { status: "success" };
}

export function buildRawSnippet(transcript: FirefliesMeetingDetails): string {
  return transcript.sentences
    .slice(0, 20)
    .map((s) => `${s.speaker_name ?? "Unknown"}: ${s.text}`)
    .join("\n")
    .slice(0, 500);
}

// Only projects that were actually written to: segments dropped for a
// low-confidence project match (below MIN_PROJECT_MATCH_CONFIDENCE) go to the
// unmatched queue, so they must not trigger delay recompute or a snapshot.
export function touchedProjectIds(result: ApplicableExtractionResult): string[] {
  return Array.from(
    new Set(
      result.segments
        .filter((s) => s.projectId !== null && s.projectMatchConfidence >= MIN_PROJECT_MATCH_CONFIDENCE)
        .map((s) => s.projectId as string)
    )
  );
}
