import catalog from "./ice-s4.json";
import { digest } from "../attachments";

export const norm = (x) =>
  String(x ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export const offeringId = "noc27-hs52";
const esd = catalog[offeringId];
const entries = new Map(
  Object.entries(catalog).map((pair) => [norm(pair[0]), pair]),
);
export function lookup(code) {
  return entries.get(norm(code));
}
export function syllabusFor(c) {
  const key = norm(c.code);
  if (key !== "nptel" && key !== norm(offeringId)) return lookup(key);
  if (c.selection && norm(c.selection) !== norm(esd.title)) return;
  const result = lookup(c.offeringId || c.code);
  return result?.[0] === offeringId ? result : undefined;
}

// Restrict the existing preset upgrade to its original profile and term.
// Compare locally without bundling the preset, name or student record.
const presetKey =
  "f289f1f7d3a4302aa5c156bd46284a0ec68073ba525f0325f65ecaaf13691178";
export async function personalOffering(d, c, expected = presetKey) {
  if (
    d.semester !== 4 ||
    d.start !== "2027-01-04" ||
    norm(d.dept) !== "ice" ||
    c.kind !== "NPTEL" ||
    norm(c.code) !== "nptel" ||
    c.cr !== esd.credits ||
    c.offeringId ||
    !["nptel", "nptelelective", norm(esd.title)].includes(norm(c.name)) ||
    (c.selection && norm(c.selection) !== norm(esd.title))
  )
    return null;
  const identity = [d.name, d.school, d.dept, d.semester, d.start]
    .map(norm)
    .join("|");
  if ((await digest(identity)) !== expected) return null;
  return {
    name: esd.title,
    short: "ESD",
    selection: esd.title,
    offeringId,
    faculty: c.faculty || esd.instructor,
  };
}

export function offeringDates(course, events) {
  if (syllabusFor(course)?.[0] !== offeringId) return [];
  return [
    ["start", "Course begins", esd.start, "Personal"],
    [
      "registration",
      "Exam registration deadline",
      esd.examRegistrationDeadline,
      "Deadline",
    ],
    ["end", "Course ends", esd.end, "Personal"],
    ["exam", "Scheduled exam", esd.examDate, "Exam"],
  ]
    .map(([eventType, label, start, kind]) => ({
      id: offeringId + "-" + eventType,
      offeringId,
      eventType,
      kind,
      start,
      endInclusive: start,
      title: "NPTEL · ESD · " + label,
    }))
    .filter(
      (row) =>
        !events.some(
          (e) =>
            e.id === row.id ||
            (norm(e.offeringId) === norm(row.offeringId) &&
              e.eventType === row.eventType),
        ),
    );
}

const itemId = (key, a, b) => "ice-s4-v1-" + key + "-" + a + "-" + b;
const topicKey = norm;

// Give stable links priority over legacy title matches. A custom row can
// satisfy one item only, even after a linked topic has been renamed.
export function outline(course) {
  const hit = syllabusFor(course);
  if (!hit) return [];
  const [key, data] = hit,
    topics = course.topics || [];
  const linked = new Map(topics.map((t) => [t.syllabusId || t.id, t]));
  const custom = new Map();
  for (const t of topics)
    if (!t.syllabusId && !String(t.id).startsWith("ice-s4-v1-"))
      custom.set(topicKey(t.topic), t);
  return data.sections.map((s, a) => ({
    ...s,
    rows: s.topics.map((topic, b) => {
      const id = itemId(key, a, b);
      const record = linked.get(id) || custom.get(topicKey(topic));
      return { id, topic, record };
    }),
  }));
}
export function missingTopics(course) {
  return outline(course).flatMap((s) =>
    s.rows
      .filter((r) => !r.record)
      .map((r) => ({
        syllabusId: r.id,
        unit: s.name,
        topic: r.topic,
        status: "Pending",
        confidence: 3,
        count: 0,
        revision: "",
        reminder: "",
        notes: "",
        questions: "",
      })),
  );
}
export function addMissing(course, rows, newId) {
  const requested = new Set(rows.map((r) => r.syllabusId));
  const fresh = missingTopics(course).filter((t) =>
    requested.has(t.syllabusId),
  );
  if (!fresh.length) return course;
  return {
    ...course,
    topics: [
      ...(course.topics || []),
      ...fresh.map((t) => ({ ...t, id: newId() })),
    ],
  };
}
