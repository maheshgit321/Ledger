import { expect, test } from "vitest";
import { init, course } from "./model";
import { restore } from "./store";
import { messages } from "./reminders";
test("backup roundtrip and untrusted file URL", () => {
  const d = init();
  d.courses = [course("A", "Science", 3, "Science")];
  expect(restore(JSON.parse(JSON.stringify(d)))).toEqual(d);
  d.courses[0].files = [{ url: "https://invalid.example" }];
  expect(() => restore(d)).toThrow();
});
test("quiet and clock boundaries", () => {
  const d = init();
  d.sessions = [{ date: d.start, start: "12:00", end: "13:00", id: "1" }];
  expect(messages(d, d.start, "17:59", 0)).toHaveLength(1);
  expect(messages(d, d.start, "18:00", 0)).toHaveLength(2);
  d.quiet = "17:00";
  d.wake = "07:00";
  expect(messages(d, d.start, "18:00", 0)).toHaveLength(0);
});
