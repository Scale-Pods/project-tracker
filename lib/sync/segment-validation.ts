// Pure (no I/O, no server-only, no path aliases) so it can be unit-tested with
// node:test. Everything the LLM segmenter returns is untrusted: this module is
// the deterministic gate that turns its output into sections the rest of the
// pipeline can rely on — ordered, non-overlapping, in range, pointing only at
// real projects — and the fallback used when the model's output is unusable.

export type SegmentSentence = { speaker: string | null; text: string };

// Inclusive sentence-array positions (not Fireflies' own `index` field).
export type TranscriptSection = {
  projectId: string | null;
  label: string;
  startIndex: number;
  endIndex: number;
  confidence: number;
};

export type SegmentProject = { id: string; project_name: string; client_name: string | null };

// Below this a section is treated as unmatched downstream (same 0.5 floor as
// MIN_PROJECT_MATCH_CONFIDENCE in apply-writes.ts).
export const SPEAKER_MISMATCH_PENALTY = 0.6;
const FALLBACK_CONFIDENCE = 0.6;
const FALLBACK_MAX_ANNOUNCEMENT_CHARS = 160;
const FALLBACK_MIN_NAME_CHARS = 3;

export function validateSections(
  raw: TranscriptSection[],
  sentenceCount: number,
  knownProjectIds: Set<string>
): TranscriptSection[] {
  if (sentenceCount <= 0) return [];

  const cleaned: TranscriptSection[] = [];
  for (const s of raw) {
    if (!Number.isFinite(s.startIndex) || !Number.isFinite(s.endIndex)) continue;

    const startIndex = Math.max(0, Math.floor(s.startIndex));
    const endIndex = Math.min(sentenceCount - 1, Math.floor(s.endIndex));
    if (startIndex > endIndex) continue;

    cleaned.push({
      projectId: s.projectId && knownProjectIds.has(s.projectId) ? s.projectId : null,
      label: (s.label ?? "").trim() || "Unlabelled section",
      startIndex,
      endIndex,
      confidence: Number.isFinite(s.confidence) ? Math.min(1, Math.max(0, s.confidence)) : 0,
    });
  }

  cleaned.sort((a, b) => a.startIndex - b.startIndex || a.endIndex - b.endIndex);

  // Trim overlaps so each sentence belongs to at most one section; the earlier
  // section keeps the contested sentences.
  const result: TranscriptSection[] = [];
  let lastEnd = -1;
  for (const s of cleaned) {
    const startIndex = Math.max(s.startIndex, lastEnd + 1);
    if (startIndex > s.endIndex) continue;
    result.push({ ...s, startIndex });
    lastEnd = s.endIndex;
  }

  return result;
}

// --- Name verification --------------------------------------------------------
//
// The facilitator calls out registered project names, so a section only counts
// as project X if X's project name or client name is actually said at its
// call-out. Without this the LLM can attach an unregistered workstream ("ata
// sas", "proposal automation") to a registered project just because a member
// of that project happens to be speaking — a wrong-project write.

const CALLOUT_LOOKBEHIND = 1;
const CALLOUT_LOOKAHEAD = 5;
const MIN_FUZZY_LENGTH = 7;

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function nameTokens(name: string): string[] {
  // "EarthAngel" -> "earth angel"
  return normalizeWords(name.replace(/([a-z])([A-Z])/g, "$1 $2")).filter((t) => t.length >= 3);
}

function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// Exact match always counts; one edit of slack (transcription noise such as
// "Sambha" for "Sambhav") only for longer words, so a short project name like
// "Shills" is never confused with "skills".
function wordMatches(word: string, token: string): boolean {
  if (word === token) return true;
  return Math.max(word.length, token.length) >= MIN_FUZZY_LENGTH && withinOneEdit(word, token);
}

export function textMentionsName(text: string, name: string): boolean {
  const tokens = nameTokens(name);
  if (tokens.length === 0) return false;

  const words = normalizeWords(text);

  // "earth angel" spoken for "EarthAngel", or "earthangel" in one word.
  if (tokens.length > 1) {
    const joined = tokens.join("");
    for (let i = 0; i < words.length; i++) {
      if (wordMatches(words[i], joined)) return true;
      if (i + 1 < words.length && wordMatches(words[i] + words[i + 1], joined)) return true;
    }
  }

  return tokens.every((token) => words.some((w) => wordMatches(w, token)));
}

export function verifyProjectNamed(
  sections: TranscriptSection[],
  sentences: SegmentSentence[],
  projects: SegmentProject[]
): TranscriptSection[] {
  const byId = new Map(projects.map((p) => [p.id, p] as const));

  return sections.map((section) => {
    if (!section.projectId) return section;

    const project = byId.get(section.projectId);
    const from = Math.max(0, section.startIndex - CALLOUT_LOOKBEHIND);
    const to = Math.min(sentences.length - 1, section.startIndex + CALLOUT_LOOKAHEAD);
    const callout = sentences
      .slice(from, to + 1)
      .map((s) => s.text)
      .join(" ");

    // A SaaS or internal project has no client name, so only its project name counts.
    const named =
      !!project &&
      (textMentionsName(callout, project.project_name) ||
        (project.client_name !== null && textMentionsName(callout, project.client_name)));

    // Not named at the call-out: demote to unmatched (a human sees it in the
    // needs-registration queue) rather than guess a registered project.
    return named
      ? section
      : { ...section, projectId: null, label: `${section.label} (registered project not named)` };
  });
}

// A section for project X in which nobody on X's roster speaks is suspicious
// (wrong boundary, or the model matched the wrong project). Don't discard it —
// lower its confidence so it flows to the unmatched queue for a human instead
// of silently writing into the wrong project.
export function applySpeakerSanity(
  sections: TranscriptSection[],
  sentences: SegmentSentence[],
  rosterByProject: Map<string, string[]>,
  resolveName: (speaker: string, rosterNames: string[]) => string | null
): TranscriptSection[] {
  return sections.map((section) => {
    if (!section.projectId) return section;

    const roster = rosterByProject.get(section.projectId) ?? [];
    const speakers = new Set<string>();
    for (let i = section.startIndex; i <= section.endIndex; i++) {
      const speaker = sentences[i]?.speaker;
      if (speaker) speakers.add(speaker);
    }

    const anyOnRoster = Array.from(speakers).some((sp) => resolveName(sp, roster) !== null);
    return anyOnRoster
      ? section
      : { ...section, confidence: section.confidence * SPEAKER_MISMATCH_PENALTY };
  });
}

// Deterministic fallback when the LLM segmenter fails or returns nothing valid:
// a short sentence that names exactly one project is treated as the facilitator
// announcing it, and that section runs until the next announcement of a
// *different* project. Intentionally conservative — an ambiguous sentence
// (names two projects) never starts a section.
export function fallbackSections(
  sentences: SegmentSentence[],
  projects: SegmentProject[]
): TranscriptSection[] {
  const needles = projects.map((p) => ({
    id: p.id,
    names: [p.project_name, p.client_name]
      .filter((n): n is string => n !== null)
      .map((n) => n.trim().toLowerCase())
      .filter((n) => n.length >= FALLBACK_MIN_NAME_CHARS),
  }));

  const boundaries: { index: number; projectId: string }[] = [];
  let currentProject: string | null = null;

  sentences.forEach((sentence, index) => {
    const text = sentence.text.trim().toLowerCase();
    if (text.length === 0 || text.length > FALLBACK_MAX_ANNOUNCEMENT_CHARS) return;

    const hits = needles.filter((n) => n.names.some((name) => text.includes(name)));
    if (hits.length !== 1) return;

    const projectId = hits[0].id;
    if (projectId === currentProject) return;

    boundaries.push({ index, projectId });
    currentProject = projectId;
  });

  return boundaries.map((b, i) => ({
    projectId: b.projectId,
    label: projects.find((p) => p.id === b.projectId)?.project_name ?? "Project",
    startIndex: b.index,
    endIndex: i + 1 < boundaries.length ? boundaries[i + 1].index - 1 : sentences.length - 1,
    confidence: FALLBACK_CONFIDENCE,
  }));
}
