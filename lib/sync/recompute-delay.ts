import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server-client";

// Ports prompt.md Section 7, against the columns actually present on the
// live projects table: dev_start_date, dev_end_date, dev_delay_days
// (prompt.md's prose says start_date/planned_end_date/delay_days, but the
// schema was renamed in a prior migration — see the plan file's Context
// section).
//
// Deviation from prompt.md: the projects table now carries two windows —
// dev_start_date/dev_end_date and support_start_date/support_end_date (see
// migration "Split project timeline into Development and Testing/Support
// phases") — and project_stages still ranks stages all the way through
// Testing/UAT/Client Review/Completed. Which window a project is judged
// against is picked from its current stage, using the Development-stage
// completion_fraction as the boundary: at or before that stage, the dev
// window (dev_end_date) applies; once the stage has moved past it (Testing
// onward), the support window (support_end_date) applies instead. Without
// this split, a project correctly in Testing/UAT would read as increasingly
// "delayed" against a dev window that's already, intentionally, closed.
// Only ever runs on projects with actual_end_date IS NULL;
// projects_closure_status_chk would reject a status write on a closed
// project anyway, but this filters them out before ever trying.
//
// Delay is purely calendar, against whichever end date applies: not past it
// -> "On Track" / 0 days; past it -> "Delayed" / the literal number of days
// overdue. This used to also run an in-flight projection before a project
// was overdue (first a finish-date extrapolation, then a bounded
// planned-progress-shortfall estimate) so early risk could be flagged before
// the deadline — but any such estimate necessarily guesses at a project's
// future pace from a stage ladder that moves in large, lumpy jumps, and in
// practice that guess read as noise ("39 days delayed" on a project 18 days
// into a 60-day window that wasn't even overdue). Removed entirely: a
// project is either past its deadline or it isn't. The one pre-deadline
// signal that still applies is a concrete one — a stale open client-side
// blocker floors status at "At Risk" (see computeForProject).
type ProjectForDelay = {
  id: string;
  dev_start_date: string;
  dev_end_date: string;
  /** Null for SaaS and internal projects, which have no support window. */
  support_start_date: string | null;
  support_end_date: string | null;
  stage: string;
  status: string;
  dev_delay_days: number;
};

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / MS_PER_DAY);
}

function computeForProject(
  project: ProjectForDelay,
  completionFraction: number,
  devBoundaryFraction: number,
  hasStaleClientBlocker: boolean,
  today: Date
): { status: string; delay_days: number } {
  const inDevPhase = completionFraction <= devBoundaryFraction;
  // Projects with no support window (SaaS, internal) are measured on their
  // development end date at every stage.
  const plannedEnd = new Date(
    inDevPhase || !project.support_end_date ? project.dev_end_date : project.support_end_date
  );

  // Purely calendar: past the applicable planned end date -> Delayed by the
  // literal number of days overdue; not past it -> On Track. No projection.
  let result: { status: string; delay_days: number } =
    today > plannedEnd
      ? { status: "Delayed", delay_days: daysBetween(plannedEnd, today) }
      : { status: "On Track", delay_days: 0 };

  // Blocker override: a stale open client-side blocker floors status at
  // "At Risk" regardless of the calendar check above.
  if (hasStaleClientBlocker && result.status === "On Track") {
    result = { ...result, status: "At Risk" };
  }

  return result;
}

async function recompute(projectIds: string[] | null): Promise<void> {
  const supabase = createServiceRoleClient();
  const today = new Date();

  let projectsQuery = supabase
    .from("projects")
    .select(
      "id, dev_start_date, dev_end_date, support_start_date, support_end_date, stage, status, dev_delay_days"
    )
    .is("actual_end_date", null);

  if (projectIds) {
    projectsQuery = projectsQuery.in("id", projectIds);
  }

  const [projectsRes, stagesRes, blockersRes] = await Promise.all([
    projectsQuery,
    supabase.from("project_stages").select("name, completion_fraction"),
    supabase
      .from("blockers")
      .select("project_id, first_seen_date")
      .eq("side", "client")
      .neq("status", "resolved"),
  ]);

  if (projectsRes.error) throw new Error(projectsRes.error.message);
  if (stagesRes.error) throw new Error(stagesRes.error.message);
  if (blockersRes.error) throw new Error(blockersRes.error.message);

  const fractionByStage = new Map((stagesRes.data ?? []).map((s) => [s.name, Number(s.completion_fraction)]));

  // The Development-stage fraction is the boundary between the dev window
  // and the support window (see comment above computeForProject). If the
  // stage has been renamed away, fall back to 1 so every stage resolves to
  // the dev window — i.e. the pre-fix, single-window behaviour — rather
  // than guessing at a replacement fraction.
  const devBoundaryFraction = fractionByStage.get("Development") ?? 1;

  const staleClientBlockerProjects = new Set(
    (blockersRes.data ?? [])
      .filter((b) => daysBetween(new Date(b.first_seen_date), today) > 5)
      .map((b) => b.project_id)
  );

  for (const project of projectsRes.data ?? []) {
    const fraction = fractionByStage.get(project.stage);
    if (fraction === undefined) {
      // No matching project_stages row — report rather than guess (prompt.md
      // Section 7, "never hard-code a completion fraction").
      console.error(`recompute-delay: project ${project.id} has stage "${project.stage}" with no project_stages row; skipped.`);
      continue;
    }

    const computed = computeForProject(
      project,
      fraction,
      devBoundaryFraction,
      staleClientBlockerProjects.has(project.id),
      today
    );

    if (computed.status === project.status && computed.delay_days === project.dev_delay_days) {
      continue; // no audit noise for an unchanged recomputation
    }

    const { error: updateError } = await supabase
      .from("projects")
      .update({ status: computed.status, dev_delay_days: computed.delay_days })
      .eq("id", project.id)
      .is("actual_end_date", null);

    if (updateError) throw new Error(`recompute-delay update failed for ${project.id}: ${updateError.message}`);

    const { error: auditError } = await supabase.from("audit_log").insert([
      {
        project_id: project.id,
        field_changed: "status",
        old_value: project.status,
        new_value: computed.status,
        source: "delay_computation" as const,
      },
      {
        project_id: project.id,
        field_changed: "dev_delay_days",
        old_value: String(project.dev_delay_days),
        new_value: String(computed.delay_days),
        source: "delay_computation" as const,
      },
    ]);

    if (auditError) throw new Error(`recompute-delay audit_log insert failed for ${project.id}: ${auditError.message}`);
  }
}

export async function recomputeDelayForProjects(projectIds: string[]): Promise<void> {
  if (projectIds.length === 0) return;
  await recompute(projectIds);
}

export async function recomputeDelayPortfolioWide(): Promise<void> {
  await recompute(null);
}
