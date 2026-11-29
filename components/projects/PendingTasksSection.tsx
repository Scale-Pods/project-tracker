import { EmptyState } from "@/components/ui/EmptyState";
import { PendingTaskRow } from "@/components/projects/PendingTaskRow";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TASK_MAX_PER_MEMBER } from "@/lib/retention";
import type { PendingTask } from "@/lib/types";

// `tasks` is already the recent, open set (lib/retention.ts partitionTasks):
// the last week's open tasks, at most TASK_MAX_PER_MEMBER per team member.
// Ticking one marks it done and removes it from the list.
export function PendingTasksSection({
  tasks,
  projectId,
}: {
  tasks: PendingTask[];
  projectId: string;
}) {
  const groups = new Map<string, PendingTask[]>();
  for (const t of tasks) {
    const list = groups.get(t.assignee_name) ?? [];
    list.push(t);
    groups.set(t.assignee_name, list);
  }

  return (
    <section id="tasks" className="scroll-mt-24">
      <SectionHeading eyebrow={`${tasks.length} open`} title="Pending Tasks" />

      {tasks.length === 0 ? (
        <EmptyState
          title="No pending tasks"
          description={`Open to-do items from the past week will appear here, grouped by who owns them (up to ${TASK_MAX_PER_MEMBER} each). Tick one to mark it done.`}
        />
      ) : (
        <div className="space-y-6">
          {Array.from(groups.entries()).map(([assignee, items]) => (
            <div key={assignee}>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-medium text-text-primary">
                {assignee}
                <span className="text-xs font-normal text-text-secondary">{items.length} open</span>
              </h3>
              <div className="space-y-2">
                {items.map((t) => (
                  <PendingTaskRow key={t.id} task={t} projectId={projectId} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
