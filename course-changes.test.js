import { test, expect } from "vitest";
import { courseChanges } from "./course-changes";
import { course, examples } from "./model";
import { readdirSync, readFileSync } from "node:fs";
const sample = () => {
  const c = course("EX1", "Controls", 4, "Control Systems");
  c.marks = examples("Theory");
  c.marks[0].raw = 0;
  c.files = [
    {
      name: "Notes",
      id: "x",
      kind: "Notes",
      url: "data:text/plain;base64,QQ==",
    },
  ];
  c.topics = [{ id: "topic", unit: "I", topic: "Control", documents: ["x"] }];
  return c;
};
test("formatting, metadata, default controls and object key order produce no revision", () => {
  const c = sample(),
    d = structuredClone(c);
  d.name = "  Control   Systems ";
  d.grading = "Absolute";
  d.updatedAt = 123;
  d.at = 4;
  d.versions = [{}];
  d.z = [2, 1, 0, -1, -2, -3, -4];
  d.marks[0].raw = "0.00";
  d.marks[0].optional = false;
  d.marks = d.marks.map((m) => Object.fromEntries(Object.entries(m).reverse()));
  d.topics[0].notes = "";
  expect(courseChanges(c, d)).toEqual([]);
});
test("assessment identity, score warnings, removal, addition and reorder", () => {
  const c = sample(),
    d = structuredClone(c);
  d.marks.reverse();
  expect(courseChanges(c, d).map((r) => r.field)).toEqual(["Assessment order"]);
  const m = d.marks.at(-1);
  m.name = "Quiz A";
  m.max = 50;
  m.weight = 10;
  m.raw = "";
  const changes = courseChanges(c, d);
  expect(changes.filter((r) => r.recorded)).toHaveLength(4);
  expect(changes.find((r) => r.field.includes("Recorded"))).toMatchObject({
    before: "0",
    after: "—",
  });
  d.marks = structuredClone(c.marks);
  d.marks[0].id = "different";
  expect(courseChanges(c, d).map((r) => r.recorded)).toEqual([true, false]);
});
test("course and nested fields include syllabus, files and individual boundaries without document bytes", () => {
  const c = sample(),
    d = structuredClone(c);
  d.cr = 3;
  d.cuts[0] = 95;
  d.files[0].url += "X";
  d.topics[0].documents = [];
  d.topics[0].revision = "2027-01-04";
  d.topics[0].notes = "Read";
  d.marks[0].min = 6;
  d.grading = "Relative";
  d.passTotal = 42;
  d.notes = "Updated";
  d.faculty = "Example";
  const rows = courseChanges(c, d);
  expect(rows).toHaveLength(11);
  expect(rows.every((r) => r.before !== r.after)).toBe(true);
  expect(rows.filter((r) => r.field.endsWith("boundary"))).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain("base64");
  expect(c.cuts[0]).toBe(90);
});
test("all application dialog calls use the shared UI", () => {
  for (const file of readdirSync(".").filter(
    (f) => /\.(jsx?|tsx?)$/.test(f) && !f.includes(".test."),
  )) {
    expect(readFileSync(file, "utf8"), file).not.toMatch(
      /\b(?:alert|confirm|prompt)\s*\(/,
    );
  }
});
