import { test, expect } from "vitest";
import { init, course, examples } from "./model";
import { proposals, review } from "./proposals";
import { privateScore } from "./imports";
function setup() {
  const d = init(),
    c = course("EX1", "Control Systems", 3, "Control Systems");
  c.marks = examples("Theory");
  d.courses.push(c);
  const parse = (text) =>
    proposals(d, text, { date: "2027-01-04" }, "Paste")[0];
  return { d, c, parse };
}
test("revised deadlines need a specific matching record and repeated approvals fail", () => {
  const { d, parse } = setup();
  const r = parse("Essay due 2027-01-06"),
    first = review(d, r).next;
  expect(() => review(first, r)).toThrow(/Duplicate/);
  const change = parse("Essay extended from 2027-01-06 to 2027-01-09");
  expect(() => review(first, change)).toThrow(/Same title/);
  expect(review(first, { ...change, replace: r.id }).next.tasks).toMatchObject([
    { date: "2027-01-09", id: r.id },
  ]);
  expect(parse("Essay tomorrow").date).toBe("2027-01-05");
});
test("protect short IDs and multiword names, discard identifiable rows", () => {
  const { parse } = setup(),
    rows = "A\tFirst Person\t5\nB\tSecond Person\t8\nC\tThird Person\t2";
  expect(() => parse(rows)).toThrow(/private roll/);
  const score = privateScore(rows, "B", 3, 10);
  expect(score.raw).toBe(8);
  expect(score.statistics.mean).toBe(5);
  expect(JSON.stringify(score)).not.toContain("Person");
});
test("full replacement keeps zeroes and archives removed grades, changed maxima require policy", () => {
  const { d, c, parse } = setup();
  c.marks[0].raw = 0;
  c.marks[1].raw = 24;
  const proposal = {
    ...parse("Control Systems CA1 40%"),
    plan: "!CA1=40=60, Viva=60=20",
  };
  expect(() => review(d, proposal)).toThrow(/policy/);
  const revised = review(d, { ...proposal, policy: "scale" }).next.courses[0];
  expect(revised.marks).toHaveLength(2);
  expect(revised.marks[0]).toMatchObject({
    raw: 0,
    id: c.marks[0].id,
    max: 60,
  });
  expect(revised.versions.at(-1).plan.marks[1].raw).toBe(24);
  expect(c.marks[0].max).toBe(30);
});
test("attendance exceptions, ambiguous matches and lab moves", () => {
  const { d, c, parse } = setup();
  expect(
    parse("I attended everything today except Control Systems"),
  ).toMatchObject({ kind: "Present except", cid: c.id });
  c.kind = "Lab";
  d.sessions.push({
    id: "a",
    cid: c.id,
    date: "2027-01-08",
    start: "08:00",
    end: "10:00",
  });
  const m = parse("Move Friday’s lab to Monday at 2 PM");
  expect(m).toMatchObject({
    kind: "Move",
    session: "a",
    date: "2027-01-11",
    start: "14:00",
    end: "16:00",
  });
  d.sessions.push({ ...d.sessions[0], id: "b" });
  expect(parse("Move Friday’s lab to Monday at 2 PM").session).toBe("");
  expect(parse("Venue: C102").room).toBe("C102");
});
import { DatabaseSync } from "node:sqlite";
import { scheduler } from "./job-service.mjs";
test("SQLite scheduler enforces auth, deduplicates refreshes and removes subscriptions", async () => {
  const db = new DatabaseSync(":memory:"),
    sent = [];
  const { server, tick } = scheduler(
    db,
    "fake",
    "http://localhost",
    async (_, data) => sent.push(JSON.parse(data)),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const job = { id: "1", page: "Today", day: "2027-01-04", time: "08:00" };
    const record = {
      id: crypto.randomUUID(),
      subscription: { endpoint: "https://fcm.googleapis.com/example" },
      jobs: [job],
    };
    const post = async (body, token = "fake") =>
      (
        await fetch("http://127.0.0.1:" + server.address().port, {
          method: "POST",
          headers: { authorization: "Bearer " + token },
          body: JSON.stringify(body),
        })
      ).status;
    expect(await post(record, "wrong")).toBe(403);
    expect(await post(record)).toBe(200);
    const now = Date.parse("2027-01-04T02:30:00Z");
    await tick(now - 1000);
    expect(sent).toHaveLength(0);
    await tick(now);
    await post(record);
    await tick(now + 60000);
    expect(sent).toEqual([{ page: "Today", tag: "1" }]);
    await post({ ...record, remove: true });
    expect(db.prepare("select * from jobs").all()).toHaveLength(0);
  } finally {
    server.close();
    db.close();
  }
});
