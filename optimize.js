import {
  counted,
  grades,
  forecast,
  gp,
  totals,
  transcript,
  attainable,
  goal,
  today,
} from "./model";
import { need, required, sum } from "./engine";
import { add, covers, overlap, clock } from "./schedule";
export function solve(d, o) {
  const a = counted(d),
    cr = totals(d, () => "A").cr,
    base = transcript(d);
  const target =
    need(
      o.goal,
      cr + (o.metric === "CGPA" ? base.prior : 0),
      o.metric === "CGPA" ? base.points : 0,
      o.strict,
    ) + (o.style === "Buffered" ? o.margin : 0);
  const diagnostics = [],
    courses = {};
  let dp = new Map([[0, { cost: 0, plan: {} }]]);
  for (const c of a) {
    const { grade } = forecast(d, c),
      r = o.rules[c.id],
      next = new Map(),
      outcomes = attainable(c);
    courses[c.id] = outcomes;
    const possible = grades.filter((g) => outcomes.found[g]);
    const allowed = possible.filter(
      (g) =>
        (!r.lock || g === r.lock) &&
        (c.posted ||
          (gp(d, g) <= gp(d, r.ceiling) && gp(d, g) >= gp(d, r.floor))),
    );
    if (!outcomes.complete) diagnostics.push(c.code + " · " + outcomes.reason);
    if (!allowed.length && possible.length)
      diagnostics.push(
        c.code +
          " · " +
          (r.lock ? "Locked " + r.lock : "Limits") +
          " conflicts with reachable grades. Choose " +
          possible.join(", ") +
          ".",
      );
    for (const [pts, node] of dp)
      for (const g of allowed) {
        const delta = Math.max(
            0,
            gp(d, g) - gp(d, grade === "?" ? "A" : grade),
          ),
          cost =
            node.cost + r.cost * (o.style === "Balanced" ? delta ** 2 : delta),
          p = pts + c.cr * gp(d, g);
        if (!next.has(p) || next.get(p).cost > cost)
          next.set(p, { cost, plan: { ...node.plan, [c.id]: g } });
      }
    dp = next;
  }
  const keys = [...dp.keys()],
    best = Math.max(...keys);
  const pick = keys
    .filter((n) => n >= target)
    .sort((x, y) =>
      o.style === "Minimum" ? x - y : dp.get(x).cost - dp.get(y).cost || x - y,
    )[0];
  return { target, best, pick, ...dp.get(pick), diagnostics, courses };
}
export const toMinutes = (t) =>
  Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const time = (i) =>
  String(Math.floor(i / 60)).padStart(2, "0") +
  ":" +
  String(i % 60).padStart(2, "0");
export function hoursToStudy(d, start, hours, minutes, now) {
  const ranges = [];
  if (minutes < 10 || minutes > 240 || !(hours > 0)) return ranges;
  for (let i = 0; i < 7; i++) {
    const date = add(start, i);
    if (now && date < now.date) continue;
    const calendar = d.events.filter((e) => covers(e, date));
    if (
      calendar.some(
        (e) => ["festival", "Personal", "Exam"].includes(e.kind) && !e.time,
      )
    )
      continue;
    const commitments = [
      ...d.sessions,
      ...d.tasks,
      ...calendar
        .filter((e) => e.time)
        .map((e) => ({ date, start: e.time, end: e.until || "23:59" })),
    ];
    const first =
      now && date === now.date
        ? Math.max(480, Math.ceil(toMinutes(now.time) / 15) * 15)
        : 480;
    for (
      let t = first;
      t + minutes <= 1260 && ranges.length < Math.floor((hours * 60) / minutes);
      t += 15
    ) {
      const b = { date, start: time(t), end: time(t + minutes) };
      if (commitments.some((x) => overlap({ ...b, id: "proposed" }, x)))
        continue;
      ranges.push(b);
      t += minutes - 15;
    }
  }
  return ranges;
}
export function study(d, start, hours, minutes, now) {
  const ranked = d.courses
    .filter((c) => !c.deleted && !c.posted && c.mode !== "Excluded")
    .map((c) => {
      const r = forecast(d, c);
      const dates = [
        ...c.marks.filter((m) => m.raw === "" && m.date).map((m) => m.date),
        ...c.topics
          .filter((t) => t.reminder && t.status !== "Done")
          .map((t) => t.reminder),
        ...d.tasks
          .filter((x) => !x.study && !x.done && x.cid === c.id && x.date)
          .map((x) => x.date),
      ];
      const days = Math.min(
        30,
        ...dates
          .filter((date) => date >= start)
          .map((date) => (Date.parse(date) - Date.parse(start)) / 86400000),
      );
      const g = goal(d, c),
        leverage = Math.max(0, gp(d, g) - (gp(d, r.grade) ?? 0));
      const next =
        r.valid && c.marks.length
          ? required(c.marks, r.cuts[grades.indexOf(g)], c.cap, c.passTotal)
          : null;
      const pressure = next?.length
        ? sum(next, (m) => m.v / m.max) / next.length
        : 0;
      const confidence = c.topics.length
        ? sum(c.topics, (t) => Number(t.confidence) || c.confidence) /
          c.topics.length
        : c.confidence;
      const score =
        (c.cr *
          (1 + leverage) *
          (1 + c.difficulty + 5 - confidence) *
          (101 - r.coverage) *
          (1 + pressure)) /
        (1 + days);
      return { c, days, leverage, pressure, score, used: 0 };
    })
    .filter((x) => x.score > 0);
  if (!ranked.length) return [];
  return hoursToStudy(d, start, hours, Number(minutes), now).map((b) => {
    const r = ranked.sort(
      (a, b) => b.score / (1 + b.used) - a.score / (1 + a.used),
    )[0];
    r.used++;
    return {
      ...b,
      cid: r.c.id,
      title: "Study · " + r.c.name,
      study: true,
      locked: false,
      reason:
        r.c.cr +
        " cr · deadline horizon " +
        r.days +
        " days · grade gap " +
        r.leverage +
        " · required pace " +
        (r.pressure ? Math.round(100 * r.pressure) + "%" : "—") +
        " · priority " +
        r.score.toFixed(1),
    };
  });
}
export function redistribute(d, now = { date: today(), time: clock() }) {
  const tasks = d.tasks.map((t) => ({ ...t })),
    moves = [];
  for (const t of tasks.filter(
    (t) =>
      t.study &&
      !t.done &&
      !t.locked &&
      (t.date < now.date || (t.date === now.date && t.end <= now.time)),
  )) {
    const minutes = toMinutes(t.end) - toMinutes(t.start);
    const [next] = hoursToStudy(
      { ...d, tasks },
      now.date,
      minutes / 60 + 0.001,
      minutes,
      now,
    );
    if (next) {
      moves.push({ id: t.id, title: t.title, from: t.date, ...next });
      Object.assign(t, next);
    }
  }
  return { tasks, moves };
}
