import Link from "next/link";
import {
  StatusBadge,
  PriorityBadge,
  ProjectTypeBadge,
  StageBadge,
  UnverifiedFlag,
} from "@/components/ui/Badge";
import { TruncatedText } from "@/components/ui/TruncatedText";
import { EditProjectButton } from "@/components/projects/EditProjectButton";
import { ProjectComments } from "@/components/projects/ProjectComments";
import {
  formatCurrency,
  formatDate,
  formatDateRange,
  formatDelay,
  isProjectCompleted,
} from "@/lib/format";
import type { LatestUpdate, Project, ProjectAssignee, ProjectComment } from "@/lib/types";

export function ProjectHeader({
  project,
  assignees,
  latestUpdate,
  comments,
}: {
  project: Project;
  assignees: ProjectAssignee[];
  latestUpdate: LatestUpdate | null;
  comments: ProjectComment[];
}) {
  const completed = isProjectCompleted(project);
  // A finished project reads "Delayed by 40D"; a running one "40d behind schedule".
  const delayLabel = completed
    ? formatDelay(project)
    : project.dev_delay_days > 0
      ? `${project.dev_delay_days}d behind schedule`
      : null;

  return (
    <header
      id="overview"
      className="glass-header relative scroll-mt-24 overflow-hidden rounded-3xl p-6 sm:p-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-accent-primary/20 blur-3xl"
      />

      <div className="relative">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-sm text-text-secondary transition-colors hover:text-accent-primary"
        >
          <span aria-hidden="true">←</span> All projects
        </Link>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold text-balance text-text-primary sm:text-4xl">
                {project.project_name}
              </h1>
              {project.unverified && <UnverifiedFlag />}
            </div>
            {project.client_name && (
              <p className="mt-1.5 text-base text-text-secondary">{project.client_name}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <StatusBadge status={project.actual_end_date ? "Completed" : project.status} />
            <EditProjectButton project={project} assignees={assignees} />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <ProjectTypeBadge type={project.project_type} />
          <StageBadge stage={project.stage} />
          {/* Priority only matters while the project is still running. */}
          {!completed && <PriorityBadge priority={project.priority} />}
          {delayLabel && (
            <span className="inline-flex items-center rounded-full border border-status-bad/60 bg-status-bad/20 px-2.5 py-1 text-xs font-semibold text-status-bad shadow-[0_0_16px_-6px_var(--color-status-bad)]">
              {delayLabel}
            </span>
          )}
        </div>

        {project.scope && (
          <div className="mt-6 max-w-3xl">
            <p className="text-[11px] tracking-[0.08em] text-text-secondary uppercase">Scope</p>
            <div className="mt-1.5">
              <TruncatedText text={project.scope} />
            </div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-border-subtle pt-6 sm:grid-cols-3 lg:grid-cols-5">
          {project.project_value !== null && (
            <Stat label="Deal size" value={formatCurrency(project.project_value)} />
          )}
          <Stat
            label="Development timeline"
            value={formatDateRange(project.dev_start_date, project.dev_end_date)}
          />
          {project.support_start_date && project.support_end_date && (
            <Stat
              label="Testing/Support timeline"
              value={formatDateRange(project.support_start_date, project.support_end_date)}
            />
          )}
          <Stat label="Added on" value={formatDate(project.created_at)} />
          <Stat label="Last updated" value={formatDate(project.updated_at)} />
        </div>

        {/* Stacked, each full width, so neither card leaves an empty column beside it. */}
        <div className="mt-6 space-y-4 border-t border-border-subtle pt-6">
          {completed && project.actual_end_date ? (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-xl border border-status-good/40 bg-status-good/10 px-5 py-4">
              <p className="text-[11px] tracking-[0.08em] text-text-secondary uppercase">
                Project completed
              </p>
              <p className="text-lg font-semibold text-status-good">
                Completed on {formatDate(project.actual_end_date)}
              </p>
            </div>
          ) : (
            <LatestUpdateBlock latestUpdate={latestUpdate} />
          )}

          <ProjectComments projectId={project.id} comments={comments} />
        </div>
      </div>
    </header>
  );
}

const MAX_UPDATE_ENTRIES = 4;

// The most recent meeting's updates, one line per member — shown inside the
// header card. Hidden for completed projects (they show the completion date instead).
function LatestUpdateBlock({ latestUpdate }: { latestUpdate: LatestUpdate | null }) {
  return (
    <div className="rounded-xl border border-border-subtle bg-surface-elevated/40 p-4">
      <p className="text-[11px] tracking-[0.08em] text-text-secondary uppercase">
        Latest update
        {latestUpdate && (
          <span className="tracking-normal normal-case"> · {formatDate(latestUpdate.date)}</span>
        )}
      </p>

      {latestUpdate ? (
        <>
          <ul className="mt-2 space-y-2">
            {latestUpdate.entries.slice(0, MAX_UPDATE_ENTRIES).map((entry, i) => (
              <li key={i} className="text-sm leading-relaxed text-text-primary">
                {entry.author && <span className="font-medium">{entry.author}: </span>}
                {entry.summary}
              </li>
            ))}
          </ul>
          {latestUpdate.entries.length > MAX_UPDATE_ENTRIES && (
            <p className="mt-2 text-[11px] text-text-secondary">
              +{latestUpdate.entries.length - MAX_UPDATE_ENTRIES} more in the Activity Log
            </p>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-text-secondary">No meeting updates yet.</p>
      )}
    </div>
  );
}

function Stat({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-[11px] tracking-[0.08em] text-text-secondary uppercase">{label}</p>
      <p className="mt-1 truncate text-sm font-medium tabular-nums text-text-primary">{value}</p>
    </div>
  );
}
