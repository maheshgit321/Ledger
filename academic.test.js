import { test, expect } from "vitest";
import {
  evaluate,
  validate,
  required,
  changeMaximum,
  gradeWitnesses,
  outcome,
} from "./engine";
import {
  init,
  course,
  forecast,
  mark,
  examples,
  totals,
  transcript,
  closeSemester,
  earnedCredits,
  correctGrade,
  attainable,
} from "./model";
import { solve, redistribute, study } from "./optimize";
import { changeLog, dueReports } from "./report";
const create = () => course("EX", "Example", 4, "Example");
const fixture = (c) => ({
  ...init(),
  courses: [c],
  prior: 65,
  points: 489,
  semester: 4,
  post: 4,
  start: "2027-01-04",
  rev: "r1",
});
const lock = (c, g) => ({
  metric: "SGPA",
  goal: 8,
  rules: { [c.id]: { floor: "F", ceiling: "S", lock: g, cost: 1 } },
});
test("a coarse scale rejects A, and changing the score step changes the verified plan", () => {
  const c = create(),
    d = fixture(c);
  c.marks = [{ ...mark("Paper", 100, 10), step: 5 }];
  c.cuts=[90,80,75,70,60,50,0] // Explicit D and E cutoffs for this fixture.
  expect(Object.keys(attainable(c).found).sort()).toEqual(["E", "F", "S"]);
  const result = solve(d, lock(c, "A"));
  expect(result.pick).toBeUndefined();
  expect(result.diagnostics.join("")).toContain("Locked A");
  expect(solve(d, lock(c, "S")).pick).toBe(40);
  c.marks[0].step = 6;
  expect(forecast(d, c).best).toBe("D");
  expect(required(c.marks, 70)).toBeNull();
  c.marks[0].step = 1;
  expect(solve(d, lock(c, "A")).pick).toBe(36);
});
test("verified witnesses match exhaustive small best-of and weighted distributions", () => {
  const c = create();
  for (const cap of [82, 100])
    for (const lock of [0, 2, ""]) {
      const a = [
        { ...mark("I", 25, 4), group: "ca", best: 2, step: 2, averageMin: 50 },
        { ...mark("II", 25, 4), group: "ca", best: 2, step: 2, lock },
        { ...mark("III", 25, 4), group: "ca", best: 2, step: 2 },
        { ...mark("Exam", 50, 5), min: 2 },
      ];
      const brute = new Set();
      for (let i = 0; i <= 4; i += 2)
        for (let j = 0; j <= 4; j += 2)
          for (let k = 0; k <= 4; k += 2)
            for (let l = 0; l <= 5; l++) {
              if (lock !== "" && j !== lock) continue;
              const filled = a.map((m, index) => ({
                ...m,
                raw: [i, j, k, l][index],
              }));
              brute.add(outcome(evaluate(filled, undefined, cap, 45), c.cuts));
            }
      const { found, complete } = gradeWitnesses(a, c.cuts, cap, 45);
      expect(complete).toBe(true);
      expect(Object.keys(found).sort()).toEqual([...brute].sort());
      for (const [g, assignment] of Object.entries(found))
        expect(
          outcome(
            evaluate(
              a.map((m) => ({
                ...m,
                raw: assignment.find((x) => x.id === m.id).v,
              })),
              undefined,
              cap,
              45,
            ),
            c.cuts,
          ),
        ).toBe(g);
    }
});
test("zero, optional redistribution, bonuses and separately required certification components", () => {
  const a = [
    { ...mark("Quiz", 20), optional: true, omitted: true },
    { ...mark("Exam", 80), raw: 60 },
    { ...mark("Extra", 5), bonus: true, raw: 100 },
  ];
  expect(validate(a)).toBe(true);
  expect(evaluate(a).bank).toBe(65);
  a[0].raw = 0;
  expect(validate(a)).toBe(false);
  const c = create(),
    d = fixture(c);
  c.marks = examples("NPTEL");
  c.marks.forEach((m, i) => (m.raw = i === 12 ? 100 : 30));
  c.marks[0].averageMin = 40;
  expect(forecast(d, c).grade).toBe("F");
  c.marks.slice(0, 8).forEach((m) => (m.raw = 100));
  expect(forecast(d, c).grade).toBe("S");
  c.marks.at(-1).min = 60;
  c.marks.at(-1).raw = 59;
  expect(forecast(d, c).grade).toBe("F");
  c.marks.at(-1).raw = 65;
  c.passTotal = 75;
  expect(forecast(d, c).grade).toBe("F");
});
test("changed maxima transfer by stable ID with explicit handling of scores and locks", () => {
  const m = { ...mark("Paper", 100, 30), raw: 24, lock: 15, min: 5 };
  expect(changeMaximum(m, 60, "scale")).toMatchObject({
    id: m.id,
    raw: 48,
    lock: 30,
    min: 10,
  });
  expect(changeMaximum(m, 60, "keep").raw).toBe(24);
  expect(() => changeMaximum(m, 10, "keep")).toThrow();
  expect(m.raw).toBe(24);
});
test("live projection excludes locks, relative unknown, historical cutoffs and posted outcomes", () => {
  const c = create(),
    d = fixture(c);
  c.marks = [
    { ...mark("Paper", 50), raw: 85 },
    { ...mark("Exam", 50), lock: 0 },
  ];
  expect(forecast(d, c).grade).toBe("A");
  expect(attainable(c).found.A).toBeUndefined();
  c.grading = "Relative";
  expect(forecast(d, c).grade).toBe("?");
  expect(solve(d, lock(c, "A")).pick).toBeUndefined();
  c.model = "Z score";
  c.mean = 65;
  c.sd = 12;
  c.uncertainty = 10;
  expect(forecast(d, c).range).toEqual(["B", "A", "S"]);
  c.model = "Historical";
  c.historical = "95,90,85,70,60,50";
  expect(forecast(d, c).grade).toBe("B");
  c.posted = "S";
  expect(forecast(d, c).grade).toBe("S");
  expect(Object.keys(attainable(c).found)).toEqual(["S"]);
});
test("repeat correction, shared degree requirement, delayed NPTEL and revaluation", () => {
  const c = {
    ...create(),
    posted: "A",
    mode: "Repeat",
    replacePrior: true,
    previousCredits: 4,
    previousPoints: 20,
    wasEarned: true,
  };
  const d = fixture(c);
  d.courses.push(
    { ...course("Y", "Y", 3, "Y"), posted: "A" },
    { ...course("NPTEL", "Online", 4, "Online"), substitute: "Y", posted: "S" },
  );
  expect(transcript(d)).toEqual({ prior: 61, points: 469 });
  expect(earnedCredits(d)).toBe(4);
  d.post = 5;
  expect(earnedCredits(d)).toBe(3);
  const next = closeSemester(d, { start: "2027-07-07", end: "2027-11-07" });
  expect(next).toMatchObject({ prior: 68, points: 532, earned: 68 });
  expect(next.courses.map((x) => x.code)).toEqual(["NPTEL"]);
  expect(totals(next, (x) => x.posted).cr).toBe(4);
  const revalued = correctGrade(next, "r1", c.id, "B");
  expect(revalued.points).toBe(528);
  expect(correctGrade(revalued, "r1", c.id, "B").points).toBe(528);
});
test("4/26 causal drop, Sunday report dedupe and catch-up with no invented observations", () => {
  const c = { ...create(), posted: "A" },
    before = fixture(c);
  before.courses.push({ ...course("Y", "Y", 22, "Y"), posted: "S" });
  const after = structuredClone(before);
  after.rev = "r2";
  after.courses[0].posted = "B";
  expect(changeLog(before, after)[0]).toMatchObject({
    delta: -4,
    sgDelta: -4 / 26,
    reason: "posted grade",
  });
  const history = [
    { date: "2027-01-05", data: before },
    { date: "2027-01-13", data: after },
  ];
  const reports = dueReports(after, history, "2027-01-29");
  expect(reports.map((r) => r.end)).toEqual(["2027-01-17", "2027-01-10"]);
  expect(reports[0].changes[0].sgDelta).toBe(-4 / 26);
  expect(dueReports(after, history, "2027-01-29", reports)).toEqual([]);
});
test("locked and missed blocks respect local now, protected meals and festivals", () => {
  const c = create(),
    d = fixture(c),
    now = { date: d.start, time: "10:20" };
  d.tasks = [
    {
      id: "a",
      date: d.start,
      start: "08:00",
      end: "09:00",
      study: true,
      locked: true,
    },
    { id: "b", date: d.start, start: "09:00", end: "10:00", study: true },
  ];
  d.events = [
    {
      start: d.start,
      endInclusive: d.start,
      kind: "Personal",
      time: "10:30",
      until: "11:30",
    },
    { start: "2027-01-05", endInclusive: "2027-01-05", kind: "festival" },
  ];
  const moved = redistribute(d, now);
  expect(moved.moves).toHaveLength(1);
  expect(moved.moves[0]).toMatchObject({ id: "b", start: "11:30" });
  expect(
    study(d, d.start, 20, 60, now).some((x) => x.date === "2027-01-05"),
  ).toBe(false);
});
