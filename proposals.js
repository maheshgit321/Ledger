import { today, id, grades, totals, goal, mark, revision } from "./model";
import { validStep, validate, changeMaximum } from "./engine";
import { privateScore, noticeDates, times, looksLikeRoster } from "./imports";
import {
  add,
  day,
  move,
  elapsed,
  clock,
  overlap,
  reconcile,
  validDate,
  interval,
  scheduleDiff,
  compare,
} from "./schedule";
const norm = (x) =>
  String(x || "")
    .toLowerCase()
    .replace(/ct\s*(?=\d)/g, "ca")
    .replace(/[^a-z0-9]/g, "");
const topic = (x) =>
  norm(
    x.replace(
      /\d{4}-\d\d-\d\d|\b(?:due|deadline|revised|rescheduled|extended|postponed|to|from|tomorrow|on)\b/gi,
      " ",
    ),
  );
const identity = (x) =>
  [
    x.kind,
    x.cid,
    x.mid,
    x.date,
    x.until,
    x.start,
    x.end,
    x.session,
    x.weekday,
    x.eventKind,
    x.raw,
    x.max,
    x.room,
    x.grade,
    norm(x.title),
    x.plan,
  ].join("|");
export function proposals(d, text, o, origin) {
  if (!validDate(o.date)) throw Error("Confirm message date.");
  if (!o.roll && looksLikeRoster(text))
    throw Error(
      "This looks like a mark sheet. Enter your private roll number before review.",
    );
  const score = o.roll ? privateScore(text, o.roll, o.column, o.maximum) : null;
  const lines = score
    ? ["Private score"]
    : text
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
  if (!lines.length || lines.length > 100 || lines.some((x) => x.length > 1200))
    throw Error("Review 1–100 short notices at a time.");
  return lines.map((title) => {
    const x = norm(title),
      courses = d.courses.filter(
        (c) =>
          !c.deleted &&
          [c.code, c.name.replace(/ I$/i, ""), c.short].some(
            (k) => k && x.includes(norm(k)),
          ),
      );
    const c = courses.length === 1 ? courses[0] : null;
    const marks =
      c?.marks.filter((m) => m.name && x.includes(norm(m.name))) || [];
    const m = marks.length === 1 ? marks[0] : null;
    const pts = title.match(
      /\b(\d+(?:\.\d+)?)\s*(?:out of|\/)\s*(\d+(?:\.\d+)?)(?![\d/])/i,
    );
    const labs = d.sessions
      .filter(
        (s) =>
          s.date >= o.date &&
          day(s.date) === "Fri" &&
          !s.status &&
          d.courses.find((j) => j.id === s.cid)?.kind === "Lab",
      )
      .sort(compare);
    const possible = labs.filter(
      (s) => s.date === labs[0]?.date && (!c || c.id === s.cid),
    );
    const moveLab = /move.*fri.*lab.*mon/i.test(title);
    const s = moveLab && possible.length === 1 ? possible[0] : null;
    let { date, until } = noticeDates(title, o.date);
    if (until && /revised|extended|postponed|rescheduled/i.test(title)) {
      date = until;
      until = "";
    }
    const [start, end] = times(title);
    let suggestedEnd = end;
    if (s && start && !end) {
      const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      const finish = minutes(start) + minutes(s.end) - minutes(s.start);
      if (finish > minutes(start) && finish < 1440)
        suggestedEnd =
          String(Math.floor(finish / 60)).padStart(2, "0") +
          ":" +
          String(finish % 60).padStart(2, "0");
    }
    const eventKind = ["holiday", "festival", "assessment", "Exam"].find((k) =>
      title.toLowerCase().includes(k.toLowerCase()),
    );
    const what = title.match(/(?:what if|simulate).*?\b([SABCDEF])\b/i);
    const plan = [
      ...title.matchAll(/([\w -]+?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%/g),
    ]
      .map(([, name, n]) => {
        const mark = c?.marks.find((j) => norm(name).endsWith(norm(j.name)));
        return mark ? mark.name + "=" + n : "";
      })
      .filter(Boolean);
    const kind =
      score || pts
        ? "Score"
        : what
          ? "Scenario"
          : /attended everything/i.test(title)
            ? "Present except"
            : moveLab
              ? "Move"
              : eventKind
                ? "Event"
                : /make.up|extra class/i.test(title)
                  ? "Extra"
                  : plan.length
                    ? "Weights"
                    : /venue|room/i.test(title)
                      ? "Venue"
                      : /syllabus/i.test(title)
                        ? "Note"
                        : "Task";
    return {
      id: id(),
      title,
      kind,
      date: s ? add(s.date, 3) : date,
      until,
      cid: c?.id || "",
      mid: m?.id || "",
      session: s?.id || "",
      start: start || "",
      end: suggestedEnd || "",
      room:
        title.match(/(?:venue|room)\s*(?:is|to|:)?\s*([a-z0-9-]+)/i)?.[1] || "",
      eventKind: eventKind || "Exam",
      weekday: "",
      grade: what?.[1]?.toUpperCase() || "A",
      plan: plan.join(", "),
      raw: pts ? +pts[1] : "",
      max: pts ? +pts[2] : "",
      policy: "",
      replace: "",
      ...score,
      source: {
        at: Date.now(),
        message: o.date,
        method: score ? "Private table" : origin,
        snippet: title,
        match:
          courses.length > 1
            ? "Several courses"
            : c
              ? "Suggested match"
              : "Manual check",
      },
    };
  });
}
export function review(d, r) {
  let next = structuredClone(d),
    summary = [],
    key = identity(r);
  const c = next.courses.find((x) => x.id === r.cid && !x.deleted),
    m = c?.marks.find((x) => x.id === r.mid),
    s = next.sessions.find((x) => x.id === r.session);
  function check(ok, why) {
    if (!ok) throw Error(why);
  }
  check(
    r.title.trim() && validDate(r.source.message),
    "Confirm text and message date.",
  );
  check(
    !d.imports?.some((x) => x.key === key),
    "Duplicate · this exact change was already approved.",
  );
  if (
    [
      "Present except",
      "Score",
      "Weights",
      "Note",
      "Extra",
      "Scenario",
    ].includes(r.kind)
  )
    check(c, "Resolve the course match.");
  const prefix = c ? c.code + " · " : "";
  if (r.kind === "Score") {
    check(m, "Select the assessment by name and ID.");
    const old = { ...m };
    if (r.max !== m.max) {
      check(
        r.max > 0 && r.policy,
        "Maximum differs. Choose a conversion or adjust the proposal.",
      );
      Object.assign(m, changeMaximum(m, r.max, r.policy));
    }
    check(
      r.raw !== "" && validStep(m, r.raw),
      "Check the raw score, allowed step and maximum.",
    );
    summary.push(
      prefix +
        m.name +
        " " +
        (old.raw === "" ? "pending" : old.raw) +
        "/" +
        old.max +
        " → " +
        r.raw +
        "/" +
        m.max,
    );
    m.raw = r.raw;
    if (r.statistics && r.applyStats) {
      const { mean, sd, maximum, ...others } = r.statistics;
      Object.assign(c, others, {
        mean: (mean * 100) / r.max,
        sd: (sd * 100) / r.max,
        maximum: (maximum * 100) / r.max,
      });
      summary.push(
        "Copy aggregate statistics as percentages to the relative model.",
      );
    }
    check(validate(c.marks), "Invalid mark plan.");
  } else if (r.kind === "Weights") {
    const replacing = r.plan.trim().startsWith("!");
    const used = new Set();
    for (const item of r.plan.trim().replace(/^!/, "").split(",")) {
      const [name, w, max] = item.trim().split("="),
        a = c.marks.filter((j) => norm(j.name) === norm(name));
      if (replacing && !a.length && name.trim() && +max > 0) {
        const added = mark(name.trim(), +w, +max);
        c.marks.push(added);
        a.push(added);
        summary.push("Add " + name);
      }
      check(
        a.length && !used.has(a[0].id),
        "Unknown or repeated component. New components require a maximum and a full replacement.",
      );
      used.add(a[0].id);
      check(
        a.length === 1 && w?.trim() && Number.isFinite(+w),
        "Use unique assessment names and numeric weights.",
      );
      const j = a[0],
        old = j.weight + "% / " + j.max;
      if (max && j.max !== +max)
        Object.assign(j, changeMaximum(j, +max, r.policy));
      j.weight = +w;
      summary.push(
        prefix + j.name + " " + old + " → " + j.weight + "% / " + j.max,
      );
    }
    if (replacing) {
      for (const j of c.marks.filter((x) => !used.has(x.id)))
        summary.push(
          "Archive " +
            j.name +
            " · " +
            (j.raw === "" ? "pending" : j.raw + "/" + j.max) +
            " in prior plan",
        );
      c.marks = c.marks.filter((x) => used.has(x.id));
    }
    check(
      validate(c.marks),
      "Counted weights must total 100%. Check minima, groups and maxima.",
    );
  } else if (r.kind === "Scenario") {
    check(grades.includes(r.grade), "Choose a valid grade.");
    const scenario = {
      id: r.id,
      name: r.title,
      rules: Object.fromEntries(
        d.courses.map((j) => [
          j.id,
          {
            g: c.id === j.id ? r.grade : goal(d, j),
            floor: "E",
            ceiling: "S",
            cost: 1,
            lock: "",
          },
        ]),
      ),
      ...totals(d, (j) => (c.id === j.id ? r.grade : goal(d, j))),
    };
    next.scenarios.push(scenario);
    summary.push(
      prefix + "simulated " + r.grade + " · open Simulator to compare",
    );
  } else if (r.kind === "Note") {
    c.notes += "\n" + r.title;
    summary.push(prefix + "append note · " + r.title);
  } else if (r.kind === "Present except") {
    const a = next.sessions.filter(
      (j) =>
        j.date === r.source.message &&
        !j.status &&
        elapsed(j, today(), clock()),
    );
    check(
      a.some((j) => j.cid === c.id),
      "Exception must match a finished pending class on the message date.",
    );
    for (const j of a) {
      j.status = j.cid === c.id ? "Absent" : "Present";
      j.manual = true;
      summary.push(j.start + " " + j.code + " → " + j.status);
    }
  } else if (r.kind === "Venue") {
    check(
      s && !s.status && r.room,
      "Select a pending session and specify room.",
    );
    summary.push(
      s.code +
        " " +
        s.date +
        " " +
        s.start +
        " " +
        (s.room || "unassigned") +
        " → " +
        r.room,
    );
    s.room = r.room;
    s.manual = true;
  } else {
    check(
      validDate(r.date) &&
        (!r.until || (validDate(r.until) && r.until >= r.date)),
      "Confirm date and year, including window end.",
    );
    if (["Move", "Extra"].includes(r.kind)) {
      check(interval(r), "Verify start and end times.");
      const patch = { date: r.date, start: r.start, end: r.end, room: r.room };
      check(
        r.kind === "Extra" || (s && !s.status),
        "Select a pending original session.",
      );
      const clashes = next.sessions.filter(
        (j) => j.id !== s?.id && overlap(patch, j),
      );
      if (clashes.length)
        summary.push(
          "Clash · " + clashes.map((j) => j.code + " " + j.start).join(", "),
        );
      check(
        !clashes.some(
          (j) =>
            j.cid === (r.kind === "Move" ? s.cid : c.id) &&
            j.start === patch.start,
        ),
        "Duplicate meeting.",
      );
      if (r.kind === "Move") next.sessions = move(next.sessions, s, patch);
      else
        next.sessions.push({
          ...patch,
          id: r.id,
          cid: c.id,
          code: c.code,
          manual: true,
          extra: true,
          units: 1,
          status: "",
        });
      summary.push(
        (r.kind === "Move"
          ? s.date + " " + s.start + " " + s.code + " → "
          : prefix) +
          r.date +
          " " +
          r.start +
          "–" +
          r.end +
          " " +
          r.room,
      );
    } else {
      const event = r.kind === "Event",
        items = event ? next.events : next.tasks;
      const old = items.find((t) => t.id === r.replace),
        similar = items.find((t) => topic(t.title) === topic(r.title));
      check(
        !r.replace || old || r.replace === "new",
        "The original entry has changed. Choose it again.",
      );
      check(
        !similar || old || r.replace === "new",
        "Same title found. Select the entry to revise or explicitly keep both.",
      );
      check(
        !similar || (similar.date || similar.start) !== r.date || old,
        "Duplicate date and title.",
      );
      const update = event
        ? {
            title: r.title,
            start: r.date,
            endInclusive: r.until || r.date,
            kind: r.eventKind,
            time: r.start,
            until: r.end,
            weekday: r.weekday,
          }
        : { title: r.title, date: r.date, start: r.start, end: r.end };
      if (r.start || r.end)
        check(
          interval(r),
          "Confirm both times or clear them for an all-day entry.",
        );
      if (old) Object.assign(old, update);
      else items.push({ id: r.id, ...update });
      summary.push(
        (old
          ? "Replace " +
            (event ? d.events : d.tasks).find((j) => j.id === old.id).title +
            " → "
          : "Add ") +
          r.title +
          " · " +
          r.date,
      );
      if (event) {
        next = reconcile(next, today());
        summary.push(...scheduleDiff(d.sessions, next.sessions));
      }
    }
  }
  if (c && ["Weights", "Score"].includes(r.kind)) {
    const previous = d.courses.find((x) => x.id === c.id);
    if (
      r.kind === "Weights" ||
      previous.marks.find((x) => x.id === r.mid)?.max !== r.max
    )
      c.versions = [
        ...(c.versions || []),
        { id: id(), at: Date.now(), plan: revision(previous) },
      ];
  }
  next.proposals = (next.proposals || []).filter((x) => x.id !== r.id);
  next.imports = [
    ...(d.imports || []),
    { id: r.id, source: r.source, kind: r.kind, at: Date.now(), key, summary },
  ];
  return { next, summary };
}
