import { expect, test } from "vitest";
import { coverage, prepared, setStage } from "./syllabus/progress.js";
import { addMissing, missingTopics } from "./syllabus/curriculum.js";
import { courseChanges } from "./course-changes.js";
import { course, id } from "./model.js";
test("counts the curriculum before import, preserves migrated Done and separates stages", () => {
  const c = course("ICPC18");
  const rows = missingTopics(c);
  const legacy = {
    id: id(),
    topic: rows[0].topic,
    status: "Done",
    notes: "old notes",
    count: 5,
  };
  c.topics.push(legacy);
  const snapshot = structuredClone(c);
  expect(coverage(c)).toMatchObject({ done: 1 });
  expect(coverage(c).rows).toHaveLength(17);
  expect(prepared(legacy, "coveredInClass")).toBe(false);
  expect(prepared(legacy, "revised")).toBe(false);
  expect(c).toEqual(snapshot);
  const imported = addMissing(c, rows, id);
  const t = imported.topics[1];
  setStage(t, "revised", true);
  setStage(t, "coveredInClass", true);
  expect(coverage(imported).done).toBe(1);
  setStage(t, "selfStudied", true);
  t.topic = "Changed";
  imported.topics.reverse();
  expect(coverage(imported).done).toBe(2);
  expect(coverage(imported).groups[0].rows[1].topic).toBe("Changed");
  setStage(t, "selfStudied", false);
  expect(t.revised && t.coveredInClass).toBe(true);
  expect(legacy.notes).toBe("old notes");
  expect(legacy.count).toBe(5);
});
test("empty manual outline, new topic, revision review and removal", () => {
  const c = course("EX");
  expect(coverage(c).insights).toEqual([]);
  c.topics.push({
    topic: "Custom",
    unit: "First",
    id: id(),
    status: "Pending",
  });
  const saved = structuredClone(c);
  setStage(c.topics[0], "coveredInClass", true);
  expect(courseChanges(saved, c)).toHaveLength(1);
  expect(coverage(c).insights.some((i) => i.title.includes("Covered"))).toBe(
    true,
  );
  setStage(c.topics[0], "coveredInClass", false);
  expect(courseChanges(saved, c)).toEqual([]);
  c.topics.pop();
  expect(coverage(c).rows).toHaveLength(0);
});
test("full weekly coverage, labs and electives use real topics only", () => {
  for (const [code, n] of [
    ["noc27-hs52", 25],
    ["ICLR13", 12],
    ["ICLR14", 8],
    ["ICPE53", 26],
  ]) {
    const c = course(code);
    const draft = addMissing(c, missingTopics(c), id);
    expect(coverage(draft).rows).toHaveLength(n);
    expect(coverage(draft).done).toBe(0);
    for (const t of draft.topics) setStage(t, "selfStudied", true);
    expect(coverage(draft).done).toBe(n);
    expect(coverage(draft).insights[0].items).toHaveLength(n);
  }
});
