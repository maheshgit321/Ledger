export { stats, path, units, endForecast, selectedAt } from "./attendance";
export const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const add = (date, n) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const day = (date) => days[new Date(date).getUTCDay()];
export const covers = (e, date) => e.start <= date && e.endInclusive >= date;
export const active = (s) => !["Cancelled", "Moved"].includes(s.status);
export const overlap = (a, b) =>
  a.date === b.date &&
  a.start < b.end &&
  a.end > b.start &&
  (!a.id || a.id !== b.id) &&
  active(a) &&
  active(b);
export const clock = (millis = Date.now()) =>
  new Date(millis + 19800000).toISOString().slice(11, 16);
export const elapsed = (s, date, time) =>
  s.date < date || (s.date === date && s.end <= time);
export const validDate = (s) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
export const validTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const interval = (s) =>
  validTime(s.start) && validTime(s.end) && s.start < s.end;
export const compare = (x, y) =>
  (x.date + x.start).localeCompare(y.date + y.start);
export function parse(text, courses = [], aliases = {}) {
  const time = (x) => x.replace(".", ":").padStart(5, "0");
  return text
    .split("\n")
    .filter((x) => x.trim())
    .map((line) => {
      const m = line.match(
        /(sun|mon|tue|wed|thu|fri|sat)[a-z]*[\s,;]+(\d{1,2}[:.]\d\d)\s*[-–— ]+\s*(\d{1,2}[:.]\d\d)[\s,;]+([^\s,;]+)[\s,;]*(.*)/i,
      );
      const blank = {
        weekday: "",
        start: "",
        end: "",
        code: "",
        room: "",
        cycle: "Every",
        units: 1,
        source: line,
      };
      if (!m) return blank;
      const meta = {},
        extra = m[5]
          .replace(
            /(?:^|[ ;,]+)(room|venue|lecturer|faculty|section|batch|cycle|week|units)\s*[:=]\s*(.+?)(?=\s+\w+\s*[:=]|[,;]|$)/gi,
            (_, k, v) => {
              meta[k.toLowerCase()] = v.trim();
              return " ";
            },
          )
          .trim();
      const alias = m[4].toUpperCase(),
        matches = courses.filter((c) =>
          [
            c.code,
            c.short,
            c.name,
            ...(Array.isArray(c.aliases) ? c.aliases : []),
          ].some((s) => s?.toUpperCase() === alias),
        );
      const match =
        aliases[alias] || (matches.length === 1 ? matches[0].code : alias);
      const type = /^(break|lunch|free)$/i.test(alias) ? "Break" : "Class";
      return {
        ...blank,
        type,
        weekday: days.find((x) => x.toLowerCase() === m[1].toLowerCase()),
        start: time(m[2]),
        end: time(m[3]),
        alias,
        code: match,
        room: meta.room || meta.venue || extra,
        lecturer: meta.lecturer || meta.faculty || "",
        section: meta.section || "",
        batch: meta.batch || "",
        cycle: (meta.week || meta.cycle || "").toUpperCase() || "Every",
        units: meta.units ? Number(meta.units) || 0 : 1,
      };
    });
}
function protectedSlot(x) {
  return !!(x.manual || x.status || x.od || x.evidence || x.parent);
}
function termCheck(d, from) {
  if (
    !validDate(from) ||
    !validDate(d.start) ||
    !validDate(d.classworkEndInclusive) ||
    d.classworkEndInclusive < d.start ||
    Date.parse(d.classworkEndInclusive) - Date.parse(d.start) > 400 * 86400000
  )
    throw Error("Choose valid term dates spanning up to 400 days.");
}
function scheduleVersion(d) {
  if (d.templateVersions?.length) return d.templateVersions;
  return d.slots?.length
    ? [{ id: "previous", from: d.effective?.from || d.start, slots: d.slots }]
    : [];
}
export function templatesAt(d, date) {
  return (
    scheduleVersion(d)
      .filter((x) => x.from <= date)
      .sort((a, b) => b.from.localeCompare(a.from))[0]?.slots || []
  );
}
// Assign stable identity even to unversioned v1 data. Prefer an exact interval before
// matching moved slots by course and weekday. A template edit never edits its history.
function keyed(d, slots, previous = []) {
  const available = new Set(previous);
  const take = (s, dayOnly = false) =>
    [...available].find(
      (x) =>
        x.cid === s.cid &&
        x.weekday === s.weekday &&
        (dayOnly || x.start === s.start) &&
        x.cycle === s.cycle,
    );
  const rows = slots
    .filter((s) => s.type !== "Break")
    .map((s) => {
      const c = d.courses.find((c) =>
        s.cid ? c.id === s.cid : c.code === s.code,
      );
      return {
        ...s,
        cid: c?.id,
        code: c?.code || s.code,
        cycle: s.cycle || "Every",
        units: s.units || 1,
      };
    });
  for (const s of rows) {
    const old = s.slotId
      ? [...available].find((x) => x.slotId === s.slotId)
      : take(s);
    if (old) {
      s.slotId = old.slotId;
      available.delete(old);
    }
  }
  const used = new Set(rows.map((x) => x.slotId));
  for (const s of rows)
    if (!s.slotId) {
      const old = take(s, true);
      if (old) {
        s.slotId = old.slotId;
        available.delete(old);
      } else {
        let key = [s.cid || s.code, s.weekday, s.start, s.cycle].join(":");
        while (used.has(key)) key += "+";
        s.slotId = key;
      }
      used.add(s.slotId);
    }
  return rows;
}
function generate(d, versions, from) {
  termCheck(d, from);
  const activeVersions = versions
    .map((v) => ({ ...v, slots: keyed(d, v.slots) }))
    .sort((a, b) => a.from.localeCompare(b.from));
  const previous = d.sessions.filter((s) => s.date >= from);
  const result = d.sessions.filter((s) => s.date < from || protectedSlot(s));
  const keys = new Set(result.map((x) => x.id));
  let v;
  const priorSlots = keyed(d, d.slots || []);
  for (
    let date = d.start > from ? d.start : from;
    date <= d.classworkEndInclusive;
    date = add(date, 1)
  ) {
    while (activeVersions[0]?.from <= date) v = activeVersions.shift();
    if (!v) continue;
    const ev = d.events.filter((e) => covers(e, date));
    const substitutes = ev.filter((e) => days.includes(e.weekday));
    const sub = substitutes[0];
    if (substitutes.some((x) => x.weekday !== sub.weekday))
      throw Error("Conflicting substitute weekdays on " + date);
    if (
      !sub &&
      (["Sat", "Sun"].includes(day(date)) ||
        ev.some((e) => /^(holiday|festival)$/i.test(e.kind)))
    )
      continue;
    const old = previous.filter(
      (x) => x.date === date && !x.parent && !x.extra,
    );
    const claimed = new Set();
    const wanted = v.slots.filter((s) => {
      if (
        s.startsOn > date ||
        s.weekday !== (sub?.weekday || day(date)) ||
        !d.courses.some((c) => !c.deleted && c.id === s.cid)
      )
        return false;
      const week = Math.floor(
        (Date.parse(date) - Date.parse(s.anchor || d.start)) / 604800000,
      );
      return (
        s.cycle === "Every" || Math.abs(week) % 2 === (s.cycle === "A" ? 0 : 1)
      );
    });
    // Grouping by exact time first avoids pairing a moved slot to an unrelated same-day class.
    const matches = new Map();
    for (const match of [
      (x, s) => x.slotId === s.slotId,
      (x, s) => x.start === s.start,
      (x, s) =>
        !x.slotId &&
        priorSlots.some((p) => p.slotId === s.slotId && p.start === x.start),
    ]) {
      for (const s of wanted)
        if (!matches.has(s)) {
          const x = old.find(
            (x) => !claimed.has(x) && x.cid === s.cid && match(x, s),
          );
          if (x) {
            claimed.add(x);
            matches.set(s, x);
          }
        }
    }
    for (const s of wanted) {
      const x = matches.get(s);
      if (x && protectedSlot(x)) continue;
      const id = x?.id || [date, s.cid, s.start].join("/");
      if (keys.has(id))
        throw Error("Duplicate session on " + date + " at " + s.start);
      keys.add(id);
      result.push({ ...s, id, date, status: "" });
    }
  }
  return result.sort(compare);
}
export function expand(d, slots, from) {
  const previous = keyed(d, d.slots || []);
  return generate(d, [{ from, slots: keyed(d, slots, previous) }], from);
}
export function reconcile(d, from) {
  const versions = scheduleVersion(d);
  if (!versions.length) return d;
  // Legacy v1 never stored the preceding weekly template. Preserve earlier materialized dates.
  const first = versions.reduce(
    (min, v) => (v.from < min ? v.from : min),
    versions[0].from,
  );
  const cutoff = from < first && !d.templateVersions?.length ? first : from;
  return { ...d, sessions: generate(d, versions, cutoff) };
}
export function revise(d, slots, from, metadata = {}) {
  termCheck(d, from);
  if (from < d.start || from > d.classworkEndInclusive)
    throw Error("Effective date must be inside the term.");
  const prior = keyed(d, templatesAt(d, from));
  const nextSlots = keyed(d, slots, prior);
  const versions = scheduleVersion(d).filter((v) => v.from !== from);
  const version = {
    id: "schedule-" + from,
    from,
    slots: nextSlots,
    ...metadata,
  };
  const templateVersions = [...versions, version].sort((a, b) =>
    a.from.localeCompare(b.from),
  );
  const next = {
    ...d,
    templateVersions,
    slots: templateVersions.at(-1).slots,
    effective: { ...metadata, from },
  };
  return reconcile(next, from);
}
export function scheduleDiff(before, after) {
  const old = new Map(before.map((s) => [s.id, s])),
    changes = [];
  const label = (s) =>
    [s.date, s.start + "–" + s.end, s.code, s.room, s.units + " units"]
      .filter(Boolean)
      .join(" ");
  for (const s of after) {
    const x = old.get(s.id);
    if (!x) changes.push("+ " + label(s));
    else if (
      label(s) !== label(x) ||
      s.lecturer !== x.lecturer ||
      s.batch !== x.batch ||
      s.section !== x.section
    )
      changes.push(label(x) + " → " + label(s));
    old.delete(s.id);
  }
  for (const x of old.values()) changes.push("− " + label(x));
  return changes;
}
export function move(a, s, patch) {
  const byId = new Map(a.map((x) => [x.id, x]));
  if (byId.size !== a.length)
    throw Error("Resolve duplicate session IDs before rescheduling.");
  let root = byId.get(s.id);
  if (!root) throw Error("The class no longer exists.");
  const visited = new Set();
  while (root.parent && byId.has(root.parent)) {
    if (visited.has(root.id)) throw Error("Invalid replacement chain");
    visited.add(root.id);
    root = byId.get(root.parent);
  }
  const chain = [root];
  while (true) {
    const children = a.filter((x) => x.parent === chain.at(-1).id);
    if (!children.length) break;
    if (children.length > 1 || chain.includes(children[0]))
      throw Error("Resolve the conflicting replacement chain first.");
    chain.push(children[0]);
  }
  const last = chain.at(-1);
  if (last.status && !["Cancelled", "Moved"].includes(last.status))
    throw Error(
      "Correct the attendance or OD decision to pending before moving this class.",
    );
  const target = { ...last, ...patch };
  if (target.date && (!validDate(target.date) || !interval(target)))
    throw Error("Check date, start and end time.");
  const newId = last === root ? root.id + "+" : last.id;
  if (last === root && byId.has(newId))
    throw Error("Replacement identifier already exists.");
  const history = chain
    .slice(1)
    .map((x) => ({
      date: x.date,
      start: x.start,
      end: x.end,
      room: x.room || "",
      status: x.status,
    }));
  const moved = {
    ...root,
    manual: true,
    status: "Moved",
    to: target.date || "",
    replacementId: newId,
    moveHistory: [...(root.moveHistory || []), ...history],
  };
  const next = a
    .filter((x) => x === root || !chain.includes(x))
    .map((x) => (x === root ? moved : x));
  if (target.date) {
    const child = {
      ...target,
      id: newId,
      parent: root.id,
      status: "",
      manual: true,
    };
    for (const k of ["to", "od", "partial", "replacementId", "moveHistory"])
      delete child[k];
    next.push(child);
  }
  return next;
}
export function bulkDecision(sessions, date, now, time, status) {
  if (!["Present", "Cancelled"].includes(status))
    throw Error("Choose an allowed bulk action.");
  return sessions.map((s) =>
    s.date === date && !s.status && elapsed(s, now, time)
      ? { ...s, status, manual: true }
      : s,
  );
}
