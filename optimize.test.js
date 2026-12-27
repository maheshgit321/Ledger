import { test, expect } from "vitest";
import { init, course } from "./model";
import { solve, study } from "./optimize";
test("discrete locks, isolation and scheduling", () => {
  let c = course("X", "X", 4, "Example"),
    d = { ...init(), courses: [c] },
    o = {
      metric: "SGPA",
      goal: 9.1,
      rules: { [c.id]: { floor: "B", ceiling: "S", cost: 1 } },
    };
  const before = JSON.stringify(d);
  expect(solve(d, o).pick).toBe(40);
  o.rules[c.id].lock = "A";
  expect(solve(d, o).pick).toBeUndefined();
  expect(JSON.stringify(d)).toBe(before);
  d.sessions = [{ id: "lab", date: d.start, start: "08:00", end: "10:00" }];
  expect(study(d, d.start, 1, 60)[0].start).toBe("10:00");
});
