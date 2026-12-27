import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import catalog from "./syllabus/ice-s4.json";
import {
  addMissing,
  missingTopics,
  lookup,
  syllabusFor,
  personalOffering,
  offeringDates,
  offeringId,
  outline,
} from "./syllabus/curriculum";
import { course, examples, init, id } from "./model";
import { digest, pack, unpack } from "./attachments";
import { restore, openLedger, persist, expandHistory } from "./store";
import { merge } from "./sync-merge";
import { courseChanges } from "./course-changes";
import { reconcile } from "./schedule";
const codes = Object.keys(catalog).slice(0, 8);
const courses = codes.map((k, i) =>
  course(k, k, [3, 3, 4, 2, 3, 3, 2, 2][i], catalog[k].title),
);
const elective = course("NPTEL", "NPTEL elective", 4, "NPTEL elective");
const sample = () =>
  init({
    name: "Synthetic",
    school: "Institute",
    dept: "ICE",
    semester: 4,
    start: "2027-01-04",
    classworkEndInclusive: "2027-04-21",
    courses: structuredClone([...courses, elective]),
  });
test("eight exact ICE outlines, pages, counts and code variants", () => {
  const lengths = courses.map((c) => missingTopics(c).length);
  expect(lengths.slice(0, 6).reduce((a, b) => a + b)).toBe(114);
  expect(lengths.slice(-2)).toEqual([12, 8]);
  for (const code of codes) {
    const hit = lookup(code.toLowerCase());
    expect(hit[0]).toBe(code);
    expect(hit[1].pdfPages.length).toBe(2);
    expect(new Set(missingTopics({ code }).map((t) => t.syllabusId)).size).toBe(
      missingTopics({ code }).length,
    );
  }
  for (const variant of [
    " ICPC 19 a ",
    "ICPC19A",
    "icpc19–a",
    "ＩＣＰＣ１９－Ａ",
  ])
    expect(lookup(variant)[0]).toBe("ICPC19-A");
  expect(lookup("ICPC19")).toBeUndefined();
  expect(missingTopics({ code: "OTHER" })).toEqual([]);
});
test("partial import protects custom data, stable identities, repeated requests, renamed topics and deliberate removals", () => {
  for (const original of courses) {
    const req = missingTopics(original),
      manual = {
        ...req[0],
        id: id(),
        syllabusId: undefined,
        topic: req[0].topic.toUpperCase(),
        notes: "Keep",
        count: 7,
        questions: "Why?",
        confidence: 5,
        status: "Done",
        revision: "2027-01-02",
      };
    const c = {
      ...original,
      topics: [
        manual,
        { id: id(), topic: "Extra reading", status: "Learning" },
      ],
    };
    expect(missingTopics(c)).toHaveLength(req.length - 1);
    const partial = addMissing(c, req.slice(0, 3), id);
    partial.topics[2].topic = "Renamed";
    partial.topics[2].status = "Done";
    const full = addMissing(partial, req, id);
    expect(addMissing(full, req, id)).toBe(full);
    expect(full.topics).toHaveLength(req.length + 1);
    expect(full.topics[0]).toStrictEqual(manual);
    expect(full.topics[2].topic).toBe("Renamed");
    expect(
      outline(full)
        .flatMap((s) => s.rows)
        .filter((r) => r.record.status === "Done"),
    ).toHaveLength(2);
    expect(full.topics.slice(3).every((t) => t.status === "Pending")).toBe(
      true,
    );
    expect(full.marks).toEqual(original.marks);
    const removed = { ...full, topics: full.topics.slice(0, -1) };
    expect(missingTopics(removed)).toHaveLength(1);
    expect(
      courseChanges(full, removed).some((x) => x.field === "Syllabus removed"),
    ).toBe(true);
    expect(removed.topics).toHaveLength(req.length);
  }
});
test("only the confirmed term gets the ESD draft, preserving credits, identity and marks", async () => {
  const d = sample(),
    c = d.courses.at(-1),
    key = await digest("synthetic|institute|ice|4|20270104");
  c.marks = examples("NPTEL");
  c.marks[0].raw = 0;
  expect(await personalOffering(d, c)).toBeNull();
  const next = { ...c, ...(await personalOffering(d, c, key)) };
  expect(next).toMatchObject({
    id: c.id,
    short: "ESD",
    offeringId,
    code: "NPTEL",
    kind: "NPTEL",
    cr: 4,
    marks: c.marks,
  });
  expect(d.courses).toHaveLength(9);
  expect(d.courses.reduce((n, x) => n + x.cr, 0)).toBe(26);
  expect(d.courses[2].cr).toBe(4);
  for (const patch of [
    { semester: 5 },
    { start: "2028-01-04" },
    { name: "Another" },
  ])
    expect(await personalOffering({ ...d, ...patch }, c, key)).toBeNull();
  for (const patch of [
    { offeringId: "elsewhere" },
    { selection: "Other" },
    { name: "Other" },
  ])
    expect(await personalOffering(d, { ...c, ...patch }, key)).toBeNull();
  expect(syllabusFor({ ...c, name: next.name })).toBeUndefined();
  expect(outline(next)).toHaveLength(12);
  expect(missingTopics(next)).toHaveLength(25);
  expect(next.nptelRegistration).toBeUndefined();
  const dates = offeringDates(next, []);
  expect(dates.map((e) => e.start)).toEqual([
    "2027-01-18",
    "2027-02-12",
    "2027-04-09",
    "2027-04-16",
  ]);
  expect(
    offeringDates(
      next,
      dates.map((e) => ({ ...e, id: id() })),
    ),
  ).toHaveLength(0);
  expect(reconcile({ ...d, events: dates }, d.start).sessions).toEqual([]);
});
test("legacy topic fields, history, JSON restore and sync transport round trip", async () => {
  const db = openLedger(id()),
    d = sample();
  d.courses[0].topics.push({
    id: id(),
    topic: "Custom",
    count: 8,
    notes: "Retain",
    status: "Learning",
    revision: d.start,
  });
  try {
    const first = await persist(d, "Original", db);
    const next = structuredClone(first);
    next.courses[0] = addMissing(
      next.courses[0],
      missingTopics(next.courses[0]),
      id,
    );
    const saved = await persist(next, "Syllabus", db);
    const read = restore(JSON.parse(JSON.stringify(saved)));
    const packed = await pack(read),
      synced = await unpack(packed.state, async (hash) =>
        packed.files.get(hash),
      );
    const remote = merge(first, first, synced);
    expect(remote.conflicts).toHaveLength(0);
    expect(remote.state.courses[0].topics).toEqual(saved.courses[0].topics);
    expect(
      (await expandHistory((await db.history.toArray())[0], db)).courses[0]
        .topics,
    ).toEqual(first.courses[0].topics);
  } finally {
    await db.delete();
  }
});
