// Run: node --test lib/sync/segment-validation.test.ts   (Node >= 23.6)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applySpeakerSanity,
  fallbackSections,
  textMentionsName,
  validateSections,
  verifyProjectNamed,
  type SegmentProject,
  type SegmentSentence,
  type TranscriptSection,
} from "./segment-validation.ts";

const known = new Set(["p1", "p2"]);
const section = (over: Partial<TranscriptSection>): TranscriptSection => ({
  projectId: "p1",
  label: "Alpha",
  startIndex: 0,
  endIndex: 4,
  confidence: 0.9,
  ...over,
});

test("validateSections: clamps out-of-range indices and drops inverted ranges", () => {
  const out = validateSections(
    [section({ startIndex: -5, endIndex: 100 }), section({ startIndex: 8, endIndex: 3 })],
    10,
    known
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].startIndex, 0);
  assert.equal(out[0].endIndex, 9);
});

test("validateSections: trims overlaps, earlier section keeps contested sentences", () => {
  const out = validateSections(
    [section({ startIndex: 5, endIndex: 9, projectId: "p2" }), section({ startIndex: 0, endIndex: 6 })],
    10,
    known
  );
  assert.deepEqual(
    out.map((s) => [s.projectId, s.startIndex, s.endIndex]),
    [
      ["p1", 0, 6],
      ["p2", 7, 9],
    ]
  );
});

test("validateSections: drops a section fully swallowed by an earlier one", () => {
  const out = validateSections([section({ startIndex: 0, endIndex: 9 }), section({ startIndex: 2, endIndex: 4 })], 10, known);
  assert.equal(out.length, 1);
});

test("validateSections: unknown projectId becomes null, confidence is clamped", () => {
  const out = validateSections([section({ projectId: "ghost", confidence: 7 })], 10, known);
  assert.equal(out[0].projectId, null);
  assert.equal(out[0].confidence, 1);
});

test("validateSections: empty transcript yields no sections", () => {
  assert.deepEqual(validateSections([section({})], 0, known), []);
});

const sentences: SegmentSentence[] = [
  { speaker: "Host", text: "Okay let's start with Acme Portal." },
  { speaker: "Asha K.", text: "We shipped the login flow yesterday." },
  { speaker: "Ravi", text: "I'm blocked on API credentials." },
  { speaker: "Host", text: "Next up is Beta Billing." },
  { speaker: "Meera", text: "Invoices are generating now." },
];

const resolveByFirstToken = (speaker: string, roster: string[]) => {
  const first = speaker.split(/\s+/)[0].toLowerCase();
  return roster.find((n) => n.toLowerCase() === first) ?? null;
};

test("applySpeakerSanity: penalises a section with no roster speaker, keeps one with", () => {
  const roster = new Map([
    ["p1", ["Asha", "Ravi"]],
    ["p2", ["Nobody"]],
  ]);
  const out = applySpeakerSanity(
    [section({ projectId: "p1", startIndex: 0, endIndex: 2 }), section({ projectId: "p2", startIndex: 3, endIndex: 4 })],
    sentences,
    roster,
    resolveByFirstToken
  );
  assert.equal(out[0].confidence, 0.9);
  assert.ok(out[1].confidence < 0.9);
  assert.ok(out[1].confidence < 0.6);
});

test("fallbackSections: splits on facilitator announcements, merges nothing across projects", () => {
  const out = fallbackSections(sentences, [
    { id: "p1", project_name: "Acme Portal", client_name: "Acme" },
    { id: "p2", project_name: "Beta Billing", client_name: "Beta Corp" },
  ]);
  assert.deepEqual(
    out.map((s) => [s.projectId, s.startIndex, s.endIndex]),
    [
      ["p1", 0, 2],
      ["p2", 3, 4],
    ]
  );
});

const registered: SegmentProject[] = [
  { id: "p1", project_name: "Spectra", client_name: "Parag" },
  { id: "p2", project_name: "Miguel", client_name: "Miguel" },
  { id: "p3", project_name: "Shills", client_name: "Mehul" },
  { id: "p4", project_name: "EarthAngel", client_name: "Corry" },
  { id: "p5", project_name: "Sambhav", client_name: "Harshil" },
];

test("textMentionsName: exact, camelCase split, joined and one-edit transcription noise", () => {
  assert.ok(textMentionsName("So let's start with spectra.", "Spectra"));
  assert.ok(textMentionsName("Next is earth angel.", "EarthAngel"));
  assert.ok(textMentionsName("On Sambha.", "Sambhav")); // transcription truncation
  assert.ok(!textMentionsName("What about the skills section?", "Shills")); // no fuzzy on short names
  assert.ok(!textMentionsName("Let's start with ata sas.", "Miguel"));
});

test("verifyProjectNamed: keeps a named project, demotes one that is never named", () => {
  const sents: SegmentSentence[] = [
    { speaker: "Host", text: "Let's start with ata sas." },
    { speaker: "Aqib", text: "Interview reschedule works now." },
    { speaker: "Host", text: "On Sambha." },
    { speaker: "Yash", text: "Feedback went to the client." },
  ];
  const out = verifyProjectNamed(
    [
      section({ projectId: "p2", label: "Miguel", startIndex: 0, endIndex: 1 }), // false match
      section({ projectId: "p5", label: "Sambhav", startIndex: 2, endIndex: 3 }),
    ],
    sents,
    registered
  );
  assert.equal(out[0].projectId, null);
  assert.match(out[0].label, /not named/);
  assert.equal(out[1].projectId, "p5");
});

test("verifyProjectNamed: a project named by its client name still verifies", () => {
  const sents: SegmentSentence[] = [{ speaker: "Host", text: "Parag's project next." }];
  const out = verifyProjectNamed([section({ projectId: "p1", startIndex: 0, endIndex: 0 })], sents, registered);
  assert.equal(out[0].projectId, "p1");
});

test("fallbackSections: a sentence naming two projects never starts a section", () => {
  const out = fallbackSections(
    [{ speaker: "Host", text: "Acme Portal and Beta Billing both slipped." }],
    [
      { id: "p1", project_name: "Acme Portal", client_name: "Acme" },
      { id: "p2", project_name: "Beta Billing", client_name: "Beta Corp" },
    ]
  );
  assert.deepEqual(out, []);
});
