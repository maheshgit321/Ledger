import { test, expect } from "vitest";
import { parse, expand, stats, path, move, elapsed } from "./schedule";
test("calendar revisions and alternate weeks", () => {
  const slots = parse("Monday 09:00-11:00 LAB R1\nTue 12:00-13:00 ???");
  const d = {
    start: "2027-04-01",
    classworkEndInclusive: "2027-04-21",
    courses: [{ id: 1, code: "LAB" }],
    sessions: [],
    events: ["05", "12", "17"].map((x, i) => ({
      start: "2027-04-" + x,
      endInclusive: "2027-04-" + x,
      kind: ["holiday", "festival", "sub"][i],
      weekday: i === 2 ? "Mon" : "",
    })),
  };
  let a = expand(d, slots, d.start);
  expect(a.map((x) => x.date)).toEqual(["2027-04-17", "2027-04-19"]);
  d.sessions = a;
  expect(expand(d, slots, d.start)).toEqual(a);
  a[0].status = "Present";
  slots[0].start = "10:00";
  expect(expand(d, slots, "2027-04-18")[0]).toEqual(a[0]);
  d.sessions = [];
  slots[0].cycle = "A";
  slots[0].anchor = "2027-04-19";
  expect(expand(d, slots, d.start)).toHaveLength(1);
  let b = move(a, a[1], { date: "2027-04-20" });
  b = move(b, b.at(-1), { date: "2027-04-21" });
  expect(b.filter((x) => !x.status)).toHaveLength(1);
  expect(move(b, b.at(-1), { date: "" }).filter((x) => !x.status)).toHaveLength(
    0,
  );
  expect(elapsed(a[1], "2027-04-19", "10:30")).toBe(false);
});
test("recovery and decisions", () => {
  let r = stats(
    [
      ...Array(9).fill("Present"),
      "Absent",
      "Absent",
      "Absent",
      "Cancelled",
      "",
      "Moved",
    ].map((status) => ({ status })),
    {},
  );
  expect(r.pct).toBe(75);
  expect(path({ ...r, total: 13 }, 75, 3).recover).toBe(3);
  expect(path({ ...r, total: 13 }, 75, 2).recover).toBe("Impossible");
  expect(path({ ...r, total: 11 }, 75, 6).safe).toBe(1);
  const a = [
    { status: "Partial", units: 2 },
    { status: "OD", od: "Requested" },
  ];
  expect(stats(a, { periods: true }).attended).toBe(1);
  expect(stats(a, { periods: true }, true).attended).toBe(2);
  a[1].od = "Rejected";
  expect(stats(a, {}).total).toBe(2);
});
import { boundaries } from "./grid";
test("ruled lab spans two periods", () => {
  const a = new Uint8Array(300 * 200 * 4).fill(255);
  for (let y = 0; y < 200; y++)
    for (let x = 0; x < 300; x++)
      if (
        [1, 60, 120, 190].includes(y) ||
        [1, 60, 290].includes(x) ||
        (x === 170 && (y < 60 || y > 120))
      )
        a.fill(0, (y * 300 + x) * 4, (y * 300 + x) * 4 + 3);
  const rows = boundaries(a, 300, 200);
  expect(rows[1][1].span).toBe(2);
  expect(rows[2][1].span).toBe(1);
});
