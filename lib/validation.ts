import { PROJECT_TYPES, type Project, type ProjectWithAssignees } from "@/lib/types";

export type AssigneeInput = {
  name: string;
  role: string;
  payoutRole: string;
};

export type AddProjectInput = {
  projectType: string;
  /** Only used when projectType is "Client"; ignored otherwise. */
  clientName: string;
  projectName: string;
  scope: string;
  priority: string;
  devStartDate: string;
  devEndDate: string;
  supportStartDate: string;
  supportEndDate: string;
  /** Only used when projectType is "Client"; ignored otherwise. */
  projectValue: string;
  notes: string;
  assignees: AssigneeInput[];
};

export const PROJECT_TYPE_OPTIONS = PROJECT_TYPES;

export const PRIORITY_OPTIONS = ["High", "Medium", "Low"] as const;
export const PAYOUT_ROLE_OPTIONS = ["Owner", "Support"] as const;

type TimelineFields = {
  devStartDate: string;
  devEndDate: string;
  supportStartDate: string;
  supportEndDate: string;
};

/** Presence + ordering rules for the project timelines. Shared by add and edit
 * so the two never drift. Only client projects have a testing/support timeline
 * (`hasSupport`); SaaS and internal projects get the development timeline alone.
 * Mutates `errors` in place. */
function validateTimelineFields(
  input: TimelineFields,
  errors: Record<string, string>,
  hasSupport: boolean
): void {
  if (!input.devStartDate) errors.devStartDate = "Development start date is required.";
  if (!input.devEndDate) errors.devEndDate = "Development end date is required.";
  if (
    input.devStartDate &&
    input.devEndDate &&
    new Date(input.devEndDate) <= new Date(input.devStartDate)
  ) {
    errors.devEndDate = "Development end date must be after the development start date.";
  }

  if (!hasSupport) return;

  if (!input.supportStartDate) errors.supportStartDate = "Testing/Support start date is required.";
  if (!input.supportEndDate) errors.supportEndDate = "Testing/Support end date is required.";
  if (
    input.devEndDate &&
    input.supportStartDate &&
    new Date(input.supportStartDate) < new Date(input.devEndDate)
  ) {
    errors.supportStartDate = "Testing/Support can't start before development ends.";
  }
  if (
    input.supportStartDate &&
    input.supportEndDate &&
    new Date(input.supportEndDate) <= new Date(input.supportStartDate)
  ) {
    errors.supportEndDate = "Testing/Support end date must be after its start date.";
  }
}

// Display labels only — project_assignees.payout_role keeps storing
// "Owner"/"Support" so the payout-split automation's string match doesn't break.
export const PAYOUT_ROLE_LABEL: Record<string, string> = {
  Owner: "Project Lead",
  Support: "Member",
};

// Lives here rather than in add-project-action.ts because a "use server" file
// may only export async functions in this Next.js version — no plain object
// or type exports alongside the action.
export type AddProjectState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  submitted?: AddProjectInput;
  project?: ProjectWithAssignees;
};

export const initialAddProjectState: AddProjectState = { status: "idle" };

/** Shared client+server validation so the two never drift out of sync. */
export function validateAddProjectInput(input: AddProjectInput): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  if (!PROJECT_TYPE_OPTIONS.includes(input.projectType as (typeof PROJECT_TYPE_OPTIONS)[number])) {
    errors.projectType = "Select a project type.";
  }
  if (!input.projectName.trim()) errors.projectName = "Project name is required.";
  if (!input.scope.trim()) errors.scope = "Scope is required.";
  if (!PRIORITY_OPTIONS.includes(input.priority as (typeof PRIORITY_OPTIONS)[number])) {
    errors.priority = "Select a priority.";
  }
  const isClient = input.projectType === "Client";
  validateTimelineFields(input, errors, isClient);

  // Client name and deal size belong to client projects only.
  if (isClient) {
    if (!input.clientName.trim()) errors.clientName = "Client name is required.";
    const problem = dealSizeError(input.projectValue);
    if (problem) errors.projectValue = problem;
  }

  const namedAssignees = input.assignees.filter((a) => a.name.trim());
  if (namedAssignees.length === 0) {
    errors.assignees = "At least one assignee with a name is required.";
  } else {
    for (const assignee of namedAssignees) {
      if (!PAYOUT_ROLE_OPTIONS.includes(assignee.payoutRole as (typeof PAYOUT_ROLE_OPTIONS)[number])) {
        errors.assignees = "Each assignee needs a valid payout role.";
        break;
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/** Error text for a deal size, or null when it's a valid positive amount. */
function dealSizeError(raw: string): string | null {
  const dealSize = Number(raw.replace(/,/g, ""));
  if (!raw || Number.isNaN(dealSize) || dealSize <= 0) return "Enter a valid deal size.";
  return null;
}

export type EditAssigneeInput = AssigneeInput & { id?: string };

export type EditProjectInput = {
  projectId: string;
  /** Whether the project is a client project (deal size is edited only then). */
  isClient: boolean;
  scope: string;
  priority: string;
  projectValue: string;
  devStartDate: string;
  devEndDate: string;
  supportStartDate: string;
  supportEndDate: string;
  assignees: EditAssigneeInput[];
};

export type EditProjectState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  submitted?: EditProjectInput;
  project?: Project;
};

export const initialEditProjectState: EditProjectState = { status: "idle" };

/** Mirrors validateAddProjectInput, scoped to the fields an edit is allowed to touch. */
export function validateEditProjectInput(input: EditProjectInput): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  if (!input.projectId) errors.projectId = "Project ID is required.";
  if (!input.scope.trim()) errors.scope = "Scope is required.";
  if (!PRIORITY_OPTIONS.includes(input.priority as (typeof PRIORITY_OPTIONS)[number])) {
    errors.priority = "Select a priority.";
  }

  validateTimelineFields(input, errors, input.isClient);

  // The deal size is only edited for client projects (input.isClient says which).
  if (input.isClient) {
    const problem = dealSizeError(input.projectValue);
    if (problem) errors.projectValue = problem;
  }

  const namedAssignees = input.assignees.filter((a) => a.name.trim());
  if (namedAssignees.length === 0) {
    errors.assignees = "At least one assignee with a name is required.";
  } else {
    for (const assignee of namedAssignees) {
      if (!PAYOUT_ROLE_OPTIONS.includes(assignee.payoutRole as (typeof PAYOUT_ROLE_OPTIONS)[number])) {
        errors.assignees = "Each assignee needs a valid payout role.";
        break;
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export type ClosureInput = {
  projectId: string;
  actualEndDate: string;
  /** Optional: null means no client satisfaction score was given. */
  clientRating: number | null;
  notes?: string;
  testimonialReceivedAssigneeIds?: string[];
};

export type ClosureState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  project?: {
    actual_end_date: string;
    client_rating: number | null;
    awaiting_closure_data: boolean;
  };
};

export const initialClosureState: ClosureState = { status: "idle" };

export function validateClosureInput(input: ClosureInput): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  if (!input.projectId) errors.projectId = "Project ID is required.";
  if (!input.actualEndDate) errors.actualEndDate = "Completion date is required.";
  // The client satisfaction score is optional, but if one is given it must be
  // a whole number from 1 to 10.
  if (
    input.clientRating !== null &&
    (!Number.isInteger(input.clientRating) || input.clientRating < 1 || input.clientRating > 10)
  ) {
    errors.clientRating = "Client rating must be a whole number from 1 to 10.";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// Result of marking a pending task done from the detail page. Lives here for
// the same reason as the other action state types: a "use server" file may only
// export async functions.
export type CompleteTaskResult = { ok: true } | { ok: false; message: string };

// Comments on a project, posted from the detail page. Each one is a new row;
// existing comments are never edited or deleted.
export const MAX_COMMENT_LENGTH = 5000;

export type CommentState = {
  status: "idle" | "error" | "success";
  message?: string;
};

export const initialCommentState: CommentState = { status: "idle" };

// Result of a one-off server action called directly from a client component
// (editing or deleting a comment, deleting a pending task).
export type ActionResult = { ok: true } | { ok: false; message: string };
