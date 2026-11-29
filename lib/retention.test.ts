// Run: node --test lib/retention.test.ts   (Node >= 23.6)
import { test } from "node:test";
import assert from "node:assert/strict";
import { partitionRemarks, partitionTasks, visibleBlockers } from "./retention.ts";

const NOW_KEY = "2026-11-29";
const NOW_MS = Date.parse("2026-11-29T12:00:00Z");

const daysAgoTs = (d: number, id = "") => new Date(NOW_MS - d * 86_400_000).toISOString().replace("Z", "") + id;
const daysAgoKey = (d: number) => new Date(Date.parse(NOW_KEY) - d * 86_400_000).toISOString().slice(0, 10);

// --- blockers ---
test("visibleBlockers: open always shown; resolved only within 7 days", () => {
  const blockers = [
    { id: "open", status: "persisting", resolved_date: null, last_mentioned_date: daysAgoKey(60) },
    { id: "new", status: "new", resolved_date: null, last_mentioned_date: daysAgoKey(1) },
    { id: "r3", status: "resolved", resolved_date: daysAgoKey(3), last_mentioned_date: daysAgoKey(3) },
    { id: "r7", status: "resolved", resolved_date: daysAgoKey(7), last_mentioned_date: daysAgoKey(7) },
    { id: "r8", status: "resolved", resolved_date: daysAgoKey(8), last_mentioned_date: daysAgoKey(8) },
    { id: "r90", status: "resolved", resolved_date: daysAgoKey(90), last_mentioned_date: daysAgoKey(90) },
  ];
  assert.deepEqual(
    visibleBlockers(blockers, NOW_KEY).map((b) => b.id),
    ["open", "new", "r3", "r7"]
  );
});

test("visibleBlockers: resolved with no dates at all is hidden", () => {
  assert.equal(visibleBlockers([{ status: "resolved", resolved_date: null, last_mentioned_date: null }], NOW_KEY).length, 0);
});

// --- activity log ---
const remark = (id: string, source: string, ageDays: number) => ({ id, source, created_at: daysAgoTs(ageDays) });

test("partitionRemarks: caps at 6 newest this week, deletes older + overflow once something is current", () => {
  const remarks = [
    remark("a", "fireflies", 0.1),
    remark("b", "fireflies", 0.5),
    remark("c", "fireflies", 1),
    remark("d", "fireflies", 2),
    remark("e", "fireflies", 3),
    remark("f", "fireflies", 4),
    remark("g", "fireflies", 5), // 7th fresh -> overflow
    remark("old", "fireflies", 9), // last week
  ];
  const { visible, deletable } = partitionRemarks(remarks, NOW_MS);
  assert.deepEqual(visible.map((r) => r.id), ["a", "b", "c", "d", "e", "f"]);
  assert.deepEqual(deletable.map((r) => r.id).sort(), ["g", "old"]);
});

test("partitionRemarks: with nothing from this week, old entries are hidden but NOT deleted", () => {
  const { visible, deletable } = partitionRemarks([remark("old1", "fireflies", 9), remark("old2", "fireflies", 20)], NOW_MS);
  assert.equal(visible.length, 0);
  assert.equal(deletable.length, 0);
});

test("partitionRemarks: manual entries are never hidden or deleted and don't count toward the cap", () => {
  const remarks = [
    remark("onboarding", "manual_onboarding", 90),
    ...Array.from({ length: 8 }, (_, i) => remark(`f${i}`, "fireflies", i * 0.5)),
  ];
  const { visible, deletable } = partitionRemarks(remarks, NOW_MS);
  assert.ok(visible.some((r) => r.id === "onboarding"));
  assert.equal(visible.filter((r) => r.source === "fireflies").length, 6);
  assert.ok(!deletable.some((r) => r.id === "onboarding"));
  assert.equal(deletable.length, 2);
});

test("partitionRemarks: identical timestamps (one meeting) resolve deterministically", () => {
  const same = "2026-11-28T10:00:00.000000";
  const remarks = Array.from({ length: 8 }, (_, i) => ({ id: `id-${i}`, source: "fireflies", created_at: same }));
  const a = partitionRemarks(remarks, NOW_MS);
  const b = partitionRemarks([...remarks].reverse(), NOW_MS);
  assert.deepEqual(a.visible.map((r) => r.id), b.visible.map((r) => r.id));
  assert.equal(a.visible.length, 6);
  assert.equal(a.deletable.length, 2);
});

// --- tasks ---
const task = (id: string, assignee: string, ageDays: number, status = "open") => ({
  id,
  assignee_name: assignee,
  status,
  first_mentioned_date: daysAgoKey(ageDays + 1),
  last_mentioned_date: daysAgoKey(ageDays),
});

test("partitionTasks: per member, shows only last week's open tasks, max 6", () => {
  const tasks = [
    ...Array.from({ length: 8 }, (_, i) => task(`asha-${i}`, "Asha", i)), // ages 0..7 days: 8 fresh
    task("asha-old", "Asha", 12),
    task("ravi-1", "Ravi", 2),
  ];
  const { visible, deletable } = partitionTasks(tasks, NOW_KEY);
  assert.equal(visible.filter((t) => t.assignee_name === "Asha").length, 6);
  assert.equal(visible.filter((t) => t.assignee_name === "Ravi").length, 1);
  // the 2 oldest fresh + the stale one are deletable
  assert.deepEqual(deletable.map((t) => t.id).sort(), ["asha-6", "asha-7", "asha-old"]);
});

test("partitionTasks: a member with nothing current keeps (hides) old tasks instead of losing them", () => {
  const { visible, deletable } = partitionTasks([task("m1", "Meera", 15), task("m2", "Meera", 20)], NOW_KEY);
  assert.equal(visible.length, 0);
  assert.equal(deletable.length, 0);
});

test("partitionTasks: completed tasks are hidden and never deleted", () => {
  const { visible, deletable } = partitionTasks([task("d1", "Asha", 1, "done"), task("o1", "Asha", 1)], NOW_KEY);
  assert.deepEqual(visible.map((t) => t.id), ["o1"]);
  assert.equal(deletable.length, 0);
});

test("partitionTasks: one member's new task does not delete another member's old tasks", () => {
  const { deletable } = partitionTasks([task("a1", "Asha", 1), task("r-old", "Ravi", 20)], NOW_KEY);
  assert.equal(deletable.length, 0);
});
