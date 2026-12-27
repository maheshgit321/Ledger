import { test, expect } from "vitest";
import { need, gpa, evaluate, required, validate, type Mark } from "./engine";
test("transcript", () => {
  expect(
    [234, 238, 239, 240, 246, 260].map((p) => gpa(p, 26, 489, 65).toFixed(3)),
  ).toEqual(["7.945", "7.989", "8.000", "8.011", "8.077", "8.231"]);
  expect(need(8, 91, 489, true)).toBe(240);
  expect(need(8, 87, 489, true)).toBe(208);
  expect(need(8, 87, 489)).toBe(207);
  expect([234, 240, 246].map((p) => gpa(p, 26).toFixed(3))).toEqual([
    "9.000",
    "9.231",
    "9.462",
  ]);
});
test("weighted scores", () => {
  const a: Mark[] = [24, 27, 9, ""].map((v, i) => ({
    id: String(i),
    name: "",
    raw: v as Mark["raw"],
    max: [30, 30, 10, 100][i],
    weight: [20, 20, 10, 50][i],
    min: 0,
    step: 1,
    lock: "",
    group: "",
    bonus: false,
    best: 1,
  }));
  expect(validate(a)).toBe(true);
  expect(evaluate(a).bank).toBe(43);
  expect(required(a, 80)?.[0].v).toBe(74);
  expect(required(a, 94)).toBeNull();
  a[3].raw = 0;
  expect(evaluate(a).coverage).toBe(100);
  expect(required(a, 43)).toEqual([]);
  a[3].min = 1;
  expect(required(a, 40)).toBeNull();
  a[0].group = a[1].group = "weekly";
  expect(evaluate(a).bank).toBe(27);
  expect(validate(a)).toBe(false);
});
test("exact decimal targets and locked step allocation", () => {
  expect(need(8.000000000001, 91, 489)).toBe(240);
  expect(need(9.45, 20)).toBe(189);
  const a: Mark[] = [0, 1].map((i) => ({
    id: String(i),
    name: "",
    raw: "",
    max: 100,
    weight: 50,
    min: 10,
    step: 2,
    lock: i ? 60 : "",
    group: "",
    best: 1,
    bonus: false,
  }));
  expect(required(a, 70.1)?.map((m) => m.v)).toEqual([82, 60]);
  expect(required(a, 90)).toBeNull();
});
