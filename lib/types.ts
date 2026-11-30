// Hand-written types matching Supabase_Schema_Design.md, covering both the
// tables the dashboard reads and the ones the Fireflies sync pipeline
// (lib/sync/**) writes to.

export type ProjectStatus = "On Track" | "At Risk" | "Delayed";
export type Priority = "High" | "Medium" | "Low";
export type PayoutRole = "Owner" | "Support";

export const CANONICAL_STAGES = [
  "Onboarding",
  "In Progress",
  "Client Review",
  "On Hold",
  "Completed",
] as const;

// "Client" projects have a client name and a deal size. "SaaS Product" and
// "Internal" projects have neither.
export const PROJECT_TYPES = ["Client", "SaaS Product", "Internal"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export function isClientProject(project: { project_type: string }): boolean {
  return project.project_type === "Client";
}

export type Project = {
  id: string;
  project_type: ProjectType;
  /** Null for SaaS Product and Internal projects. */
  client_name: string | null;
  project_name: string;
  scope: string;
  priority: string;
  status: string;
  stage: string;
  dev_start_date: string;
  dev_end_date: string;
  /** Null for SaaS Product and Internal projects (no testing/support timeline). */
  support_start_date: string | null;
  support_end_date: string | null;
  actual_end_date: string | null;
  notes: string | null;
  /** Null for SaaS Product and Internal projects (there is no deal). */
  project_value: number | null;
  client_rating: number | null;
  dev_delay_days: number;
  awaiting_closure_data: boolean;
  unverified: boolean;
  created_at: string;
  updated_at: string;
};

export type ProjectAssignee = {
  id: string;
  project_id: string;
  name: string;
  role: string;
  payout_role: string;
  testimonial_received: boolean;
  added_at: string;
};

export type RemarksLogEntry = {
  id: string;
  project_id: string;
  source: "manual_onboarding" | "fireflies";
  summary: string;
  unverified: boolean;
  source_meeting_id: string | null;
  // Roster name of the member who gave this update (project-wise sync). Null
  // for onboarding notes, rows written before project-wise sync, and updates
  // that couldn't be attributed to a single resolved speaker.
  author_name?: string | null;
  created_at: string;
};

// One row per (project, meeting) in which the project was explicitly discussed,
// whether or not anything was written. See supabase/migrations/.
export type ProjectMeetingLogEntry = {
  id: string;
  project_id: string;
  fireflies_transcript_id: string;
  meeting_date: string;
  speakers: string[];
  created_at: string;
};

export type Blocker = {
  id: string;
  project_id: string;
  description: string;
  side: string;
  status: string;
  unverified: boolean;
  first_seen_date: string;
  last_mentioned_date: string;
  resolved_date: string | null;
  source_meeting_id: string | null;
};

export type PendingTask = {
  id: string;
  project_id: string;
  assignee_name: string;
  description: string;
  status: string;
  unverified: boolean;
  first_mentioned_date: string;
  last_mentioned_date: string;
  completed_date: string | null;
  due_date: string | null;
  source_meeting_id: string | null;
};

export type Milestone = {
  id: string;
  project_id: string;
  name: string;
  status: string;
  updated_at: string;
};

export type ProjectStage = {
  name: string;
  sort_order: number;
  completion_fraction: number;
  is_terminal: boolean;
};

// One captured point on a project's Development Progress Index (DPI) curve.
// Written by lib/progress/snapshot.ts after each processed Fireflies meeting
// (source_meeting_id set) and once daily by the cron sweep (source_meeting_id
// null). Idempotent per (project_id, as_of_date) — a re-run updates the row.
export type ProgressSnapshot = {
  id: string;
  project_id: string;
  as_of_date: string;
  source_meeting_id: string | null;
  dpi: number;
  stage_score: number;
  milestone_score: number | null;
  task_score: number | null;
  blocker_penalty: number;
  weights: { stage: number; milestone: number; task: number };
  tasks_in_scope: number;
  tasks_confirmed_done: number;
  tasks_presumed_done: number;
  milestones_total: number;
  milestones_done: number;
  low_signal: boolean;
  created_at: string;
};

export type PendingReviewQueueEntry = {
  id: string;
  project_id: string;
  field_name: string;
  proposed_value: string | null;
  confidence: number | null;
  source_meeting_id: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

export type NeedsRegistrationQueueEntry = {
  id: string;
  fireflies_transcript_id: string;
  meeting_title: string | null;
  attendees: string[] | null;
  raw_snippet: string | null;
  status: "pending" | "resolved" | "dismissed";
  resolved_project_id: string | null;
  resolved_at: string | null;
  created_at: string;
};

export type ProcessedTranscript = {
  id: string;
  fireflies_transcript_id: string;
  processed_at: string;
  meeting_date: string | null;
  meeting_title: string | null;
};

export type AuditLogEntry = {
  id: string;
  project_id: string;
  field_changed: string;
  old_value: string | null;
  new_value: string | null;
  source:
    | "onboarding"
    | "fireflies"
    | "delay_computation"
    | "payout_engine"
    | "human_review"
    | "staleness_deletion"
    // No longer written: an earlier version of prune-stale-items.ts marked
    // stale tasks "done" instead of deleting them. Kept in the union only
    // because historical audit_log rows still carry this value.
    | "staleness_completion";
  source_meeting_id: string | null;
  confidence: number | null;
  changed_at: string;
};

export type SyncRunStatus = "success" | "failed" | "skipped_duplicate" | "no_confident_match";
export type SyncRunTrigger = "webhook" | "cron";

export type SyncRun = {
  id: string;
  fireflies_transcript_id: string;
  trigger: SyncRunTrigger;
  status: SyncRunStatus;
  error_message: string | null;
  llm_raw_response: string | null;
  started_at: string;
  finished_at: string | null;
};

// The dev-or-support window "Timeline progress" should measure against for
// this project right now — resolved server-side (lib/format.ts, resolveTimelineWindow)
// since it depends on project_stages, which the list/detail queries fetch once
// and components don't otherwise have access to.
export type TimelineWindow = { start: string; end: string };

// A project row plus the lightweight assignee-name join used on the list page.
export type ProjectWithAssignees = Project & {
  assignees: Pick<ProjectAssignee, "id" | "name">[];
};

// One comment in a project's running comment thread. Append-only: written once
// from the detail page and never edited or deleted.
export type ProjectComment = {
  id: string;
  project_id: string;
  body: string;
  created_at: string;
  /** Set when the comment was last edited; null if never edited. */
  edited_at: string | null;
};

// The project's most recent meeting update, shown in the detail page's header
// card: every member's update from the newest meeting that has one.
export type LatestUpdate = {
  /** YYYY-MM-DD meeting date (falls back to the remark's timestamp). */
  date: string;
  entries: { author: string | null; summary: string }[];
};

// Team bandwidth model: each person is meant to be payout_role "Owner" (lead)
// on exactly 1 active project and "Support" (member) on exactly 2. Deviating
// either direction is a workload signal, computed in lib/format.ts.
export type BandwidthStatus = "overloaded" | "balanced" | "light";

export type WorkloadProjectRef = Pick<Project, "id" | "project_name" | "client_name" | "status">;

export type TeamMemberWorkload = {
  name: string;
  leadProjects: WorkloadProjectRef[];
  memberProjects: WorkloadProjectRef[];
  bandwidth: BandwidthStatus;
};

// Everything the detail page needs for one project, fetched in parallel.
export type ProjectDetail = {
  project: Project;
  assignees: ProjectAssignee[];
  blockers: Blocker[];
  pendingTasks: PendingTask[];
  milestones: Milestone[];
  remarks: RemarksLogEntry[];
  comments: ProjectComment[];
  latestUpdate: LatestUpdate | null;
  timelineWindow: TimelineWindow;
  // Development Progress Index: `current` recomputed live from the rows above
  // (never lags the last snapshot), `series` the persisted history for the
  // trend chart. See lib/progress/.
  progress: {
    current: import("@/lib/progress/compute").DpiResult;
    series: ProgressSnapshot[];
  };
};

export type Database = {
  public: {
    Tables: {
      projects: {
        Row: Project;
        Insert: Partial<Project> &
          Pick<
            Project,
            | "client_name"
            | "project_name"
            | "scope"
            | "priority"
            | "dev_start_date"
            | "dev_end_date"
            | "support_start_date"
            | "support_end_date"
            | "project_value"
          >;
        Update: Partial<Project>;
        Relationships: [];
      };
      project_assignees: {
        Row: ProjectAssignee;
        Insert: Partial<ProjectAssignee> &
          Pick<ProjectAssignee, "project_id" | "name" | "role" | "payout_role">;
        Update: Partial<ProjectAssignee>;
        Relationships: [];
      };
      remarks_log: {
        Row: RemarksLogEntry;
        Insert: Partial<RemarksLogEntry> &
          Pick<RemarksLogEntry, "project_id" | "source" | "summary">;
        Update: Partial<RemarksLogEntry>;
        Relationships: [];
      };
      blockers: {
        Row: Blocker;
        Insert: Partial<Blocker> & Pick<Blocker, "project_id" | "description" | "side" | "status">;
        Update: Partial<Blocker>;
        Relationships: [];
      };
      pending_tasks: {
        Row: PendingTask;
        Insert: Partial<PendingTask> &
          Pick<PendingTask, "project_id" | "assignee_name" | "description" | "status">;
        Update: Partial<PendingTask>;
        Relationships: [];
      };
      milestones: {
        Row: Milestone;
        Insert: Partial<Milestone> & Pick<Milestone, "project_id" | "name" | "status">;
        Update: Partial<Milestone>;
        Relationships: [];
      };
      progress_snapshots: {
        Row: ProgressSnapshot;
        Insert: Partial<ProgressSnapshot> &
          Pick<
            ProgressSnapshot,
            | "project_id"
            | "as_of_date"
            | "dpi"
            | "stage_score"
            | "blocker_penalty"
            | "weights"
          >;
        Update: Partial<ProgressSnapshot>;
        Relationships: [];
      };
      project_stages: {
        Row: ProjectStage;
        Insert: ProjectStage;
        Update: Partial<ProjectStage>;
        Relationships: [];
      };
      pending_review_queue: {
        Row: PendingReviewQueueEntry;
        Insert: Partial<PendingReviewQueueEntry> &
          Pick<PendingReviewQueueEntry, "project_id" | "field_name">;
        Update: Partial<PendingReviewQueueEntry>;
        Relationships: [];
      };
      needs_registration_queue: {
        Row: NeedsRegistrationQueueEntry;
        Insert: Partial<NeedsRegistrationQueueEntry> & Pick<NeedsRegistrationQueueEntry, "fireflies_transcript_id">;
        Update: Partial<NeedsRegistrationQueueEntry>;
        Relationships: [];
      };
      processed_transcripts: {
        Row: ProcessedTranscript;
        Insert: Partial<ProcessedTranscript> & Pick<ProcessedTranscript, "fireflies_transcript_id">;
        Update: Partial<ProcessedTranscript>;
        Relationships: [];
      };
      audit_log: {
        Row: AuditLogEntry;
        Insert: Partial<AuditLogEntry> &
          Pick<AuditLogEntry, "project_id" | "field_changed" | "source">;
        Update: Partial<AuditLogEntry>;
        Relationships: [];
      };
      project_comments: {
        Row: ProjectComment;
        Insert: Pick<ProjectComment, "project_id" | "body"> & Partial<ProjectComment>;
        Update: Partial<Pick<ProjectComment, "body" | "edited_at">>;
        Relationships: [];
      };
      project_meeting_log: {
        Row: ProjectMeetingLogEntry;
        Insert: Partial<ProjectMeetingLogEntry> &
          Pick<ProjectMeetingLogEntry, "project_id" | "fireflies_transcript_id" | "meeting_date">;
        Update: Partial<ProjectMeetingLogEntry>;
        Relationships: [];
      };
      sync_runs: {
        Row: SyncRun;
        Insert: Partial<SyncRun> & Pick<SyncRun, "fireflies_transcript_id" | "trigger" | "status">;
        Update: Partial<SyncRun>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      apply_transcript_segment: {
        Args: {
          p_project_id: string;
          p_writes: Record<string, unknown>;
          p_transcript_id: string;
          p_meeting_date: string;
          p_meeting_title: string;
          p_is_last_segment: boolean;
        };
        Returns: Record<string, unknown>;
      };
      log_unmatched_meeting: {
        Args: {
          p_transcript_id: string;
          p_meeting_date: string;
          p_meeting_title: string;
          p_attendees: string[];
          p_raw_snippet: string;
        };
        Returns: undefined;
      };
    };
  };
};
