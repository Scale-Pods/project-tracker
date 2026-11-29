import { SourceBadge, UnverifiedFlag } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { formatDate } from "@/lib/format";
import type { RemarksLogEntry } from "@/lib/types";

// Stable avatar tone per person (Avatar cycles a small palette by index).
function toneIndex(name: string): number {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
}

type Group = { key: string; meetingId: string | null; entries: RemarksLogEntry[] };

// One group per meeting, so each assigned member's update from that stand-up
// reads as a set under a single heading. Entries without a meeting (onboarding
// notes) stay as their own single-entry group. Input is newest-first and group
// order follows the first (newest) entry of each meeting.
function groupByMeeting(remarks: RemarksLogEntry[]): Group[] {
  const groups = new Map<string, Group>();
  for (const r of remarks) {
    const key = r.source_meeting_id ? `meeting:${r.source_meeting_id}` : `entry:${r.id}`;
    const existing = groups.get(key);
    if (existing) existing.entries.push(r);
    else groups.set(key, { key, meetingId: r.source_meeting_id, entries: [r] });
  }
  return Array.from(groups.values());
}

export function ActivityLog({ remarks }: { remarks: RemarksLogEntry[] }) {
  const groups = groupByMeeting(remarks);

  return (
    <section id="activity" className="scroll-mt-24">
      <SectionHeading eyebrow={`${remarks.length} entries`} title="Activity Log" />

      {remarks.length === 0 ? (
        <EmptyState
          title="No recent activity"
          description="Meeting updates from the past week show up here as they come in (up to 6 entries). Older ones are cleared to make room."
        />
      ) : (
        <ol className="relative space-y-6 border-l border-border-subtle pl-6">
          {groups.map((group) => {
            const first = group.entries[0];
            return (
              <li key={group.key} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 -left-[29px] h-2.5 w-2.5 rounded-full border-2 border-bg-deep bg-accent-primary"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <SourceBadge source={first.source} />
                  <span className="text-[11px] text-text-secondary">{formatDate(first.created_at)}</span>
                  {group.entries.length > 1 && (
                    <span className="text-[11px] text-text-secondary">
                      · {group.entries.length} updates
                    </span>
                  )}
                  {group.entries.some((e) => e.unverified) && group.entries.length === 1 && <UnverifiedFlag />}
                </div>

                <ul className="mt-1.5 space-y-2.5">
                  {group.entries.map((r) => (
                    <li key={r.id} className="flex max-w-2xl items-start gap-2.5">
                      {r.author_name && (
                        <span className="mt-0.5">
                          <Avatar name={r.author_name} index={toneIndex(r.author_name)} />
                        </span>
                      )}
                      <div className="min-w-0">
                        {r.author_name && (
                          <p className="text-[11px] font-medium text-text-secondary">{r.author_name}</p>
                        )}
                        <p className="text-sm leading-relaxed text-text-primary">
                          {r.summary}
                          {r.unverified && group.entries.length > 1 && (
                            <span className="ml-2 align-middle">
                              <UnverifiedFlag />
                            </span>
                          )}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>

                {group.meetingId && (
                  <p className="mt-1 text-[11px] text-text-secondary/70">from meeting {group.meetingId}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
