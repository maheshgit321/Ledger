import { stats, add } from "./schedule";
import { forecast, totals, counted, gp, fmt } from "./model";
export function changeLog(before, after) {
  if (!before || before.uid !== after.uid || before.semester !== after.semester)
    return [];
  const changes = [],
    load = totals(after, () => "A").cr;
  for (const c of counted(after)) {
    const prior = counted(before).find((x) => x.id === c.id);
    if (!prior) continue;
    const from = forecast(before, prior).grade,
      to = forecast(after, c).grade;
    if (from === to && gp(before, from) === gp(after, to) && c.cr === prior.cr)
      continue;
    const delta = gp(after, to) * c.cr - gp(before, from) * prior.cr;
    const scores = c.marks.filter(
      (x) => prior.marks.find((y) => x.id === y.id)?.raw !== x.raw,
    );
    const reason =
      c.posted !== prior.posted
        ? "posted grade"
        : c.cr !== prior.cr
          ? "credits changed"
          : scores.length
            ? scores
                .map(
                  (m) =>
                    m.name +
                    " " +
                    (m.raw === "" ? "pending" : m.raw + "/" + m.max),
                )
                .join(", ")
            : "plan, mapping or assumption changed";
    changes.push({
      code: c.code,
      from,
      to,
      reason,
      delta,
      sgDelta: delta / load,
    });
  }
  return changes;
}
export function report(d, end, previous) {
  const start = add(end, -6);
  const week = d.sessions.filter((s) => s.date >= start && s.date <= end);
  const prior = previous
    ? stats(
        previous.sessions.filter((s) => s.date < start),
        previous,
      )
    : null;
  const attendance = stats(week, d),
    current = stats(
      d.sessions.filter((s) => s.date <= end),
      d,
    );
  const topics = d.courses.filter((c) => !c.deleted).flatMap((c) => c.topics);
  const upcoming = [
    ...d.tasks.filter((t) => !t.done),
    ...d.courses
      .filter((c) => !c.deleted)
      .flatMap((c) =>
        c.marks
          .filter((m) => m.raw === "" && m.date)
          .map((m) => ({ date: m.date, title: c.code + " " + m.name })),
      ),
    ...d.events.map((e) => ({ date: e.start, title: e.title })),
  ]
    .filter((t) => t.date > end && t.date <= add(end, 7))
    .map(({ title, date }) => ({ title, date }));
  const t = totals(d, (c) => forecast(d, c).grade);
  return {
    start,
    end,
    attendance,
    classes: week.filter((s) => !["Moved", "Cancelled"].includes(s.status))
      .length,
    attendanceDelta:
      prior?.pct != null && current.pct != null
        ? fmt(current.pct - prior.pct)
        : null,
    topics: topics.length,
    done: topics.filter((x) => x.status === "Done").length,
    upcoming,
    changes: changeLog(previous, d),
    sg: t.sg,
    cg: t.cg,
    source: d.rev,
  };
}
export function dueReports(d, history, date, existing = []) {
  const snapshots = history
    .filter((h) => h.data?.uid === d.uid && h.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  if (!snapshots.length) return [];
  const reports = [];
  for (
    let end = add(date, -new Date(date).getUTCDay());
    end >= snapshots[0].date;
    end = add(end, -7)
  ) {
    const key = "week/" + d.uid + "/" + end;
    const observed = snapshots.findLast((h) => h.date <= end);
    if (
      !observed ||
      observed.date < add(end, -6) ||
      existing.some((r) => r.key === key && r.source === observed.data.rev)
    )
      continue;
    const previous = snapshots.findLast((h) => h.date <= add(end, -7));
    reports.push({
      key,
      ...report(observed.data, end, previous?.data),
      asOf: observed.date,
    });
  }
  return reports;
}
