import React, { useState, useEffect } from "react";
import { B } from "./ui";
import { today, forecast, gp, goal } from "./model";
import { clock, elapsed, overlap, add } from "./schedule";
export function messages(d, date, time, risk) {
  const active = d.sessions.filter((s) => s.date === date && !s.status);
  const notices = [];
  if (
    d.mute ||
    d.snooze > Date.now() ||
    (d.quiet &&
      d.wake &&
      (d.quiet > d.wake
        ? time >= d.quiet || time < d.wake
        : time >= d.quiet && time < d.wake))
  )
    return notices;
  if (time >= d.morning && active.length)
    notices.push(active.length + " classes pending today");
  if (
    time >=
      (d.after && active.length
        ? active
            .map((x) => x.end)
            .sort()
            .at(-1)
        : d.evening) &&
    d.sessions.some((x) => !x.status && elapsed(x, date, time))
  )
    notices.push("Attendance check-in due");
  if (risk) notices.push(risk + " subjects below threshold");
  if (d.sessions.some((s) => s.status === "Moved" && !s.to))
    notices.push("Make-up date needed");
  if (active.some((s) => active.some((x) => overlap(s, x))))
    notices.push("Timetable clash");
  if (
    d.events.some(
      (e) =>
        /exam|assessment|final/i.test(e.kind) &&
        e.start <= add(date, 2) &&
        e.endInclusive >= date,
    )
  )
    notices.push("Exam window · check calendar");
  if (d.tasks.some((t) => !t.done && t.date <= add(date, 1)))
    notices.push("Work due");
  for (const c of d.courses.filter((c) => !c.deleted)) {
    if (
      c.topics.some((t) => t.reminder && t.reminder <= date) ||
      c.marks.some((m) => m.date && m.date <= add(date, 1) && m.raw === "")
    )
      notices.push(c.code + " deadline");
    if (gp(d, forecast(d, c).grade) < gp(d, goal(d, c)))
      notices.push(c.code + " recovery");
  }
  return notices;
}
export function Reminders({ d, risk, save, go }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const n = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(n);
  }, []);
  const list = messages(d, today(), clock(), risk),
    key = "Ledger:" + d.uid + today() + list.join();
  useEffect(() => {
    if (
      list.length &&
      d.notify &&
      "Notification" in window &&
      Notification.permission === "granted" &&
      !localStorage.getItem(key) &&
      navigator.serviceWorker?.controller
    )
      navigator.serviceWorker.ready
        .then((r) =>
          r.showNotification("Ledger", {
            body: "Open your academic notebook for reminders.",
            tag: "ledger",
          }),
        )
        .then(() => localStorage.setItem(key, "1"))
        .catch(() => {});
  });
  return list.length ? (
    <article data-notice="" key={key} role="status">
      <b>{list.join(" · ")}</b> <B run={() => go("Today")}>Review today</B>{" "}
      <B run={() => save({ ...d, snooze: Date.now() + 3600000 })}>Snooze 1 h</B>
    </article>
  ) : null;
}
