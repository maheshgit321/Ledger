import { outline, norm } from "./curriculum";
export const stages = {
  coveredInClass: "Covered in class",
  selfStudied: "Self-studied",
  revised: "Revised",
};
export const prepared = (t, key) =>
  key === "selfStudied"
    ? (t?.selfStudied ?? t?.status === "Done")
    : t?.[key] === true;
export function setStage(t, key, value) {
  t[key] = value;
  if (key === "selfStudied") t.status = value ? "Done" : "Pending";
}
export function category(c) {
  const code = norm(c.code);
  return code.startsWith("icpc")
    ? "Programme core"
    : code.startsWith("icpe")
      ? "Programme elective"
      : code.startsWith("iclr")
        ? "Laboratory"
        : c.kind;
}
export function coverage(course) {
  const groups = outline(course).map(({ name, rows }, i) => ({
    name,
    anchor: "syllabus-unit-" + i,
    rows: rows.map((r) => ({ ...r, topic: r.record?.topic || r.topic })),
  }));
  const used = new Set(groups.flatMap((g) => g.rows.map((r) => r.record?.id)));
  const manual = new Map();
  for (const record of course.topics || []) {
    if (used.has(record.id) || !record.topic?.trim()) continue;
    const name = record.unit?.trim() || "Unassigned";
    let group = groups.find((g) => g.name === name) || manual.get(name);
    if (!group) {
      group = { name, rows: [] };
      manual.set(name, group);
    }
    group.rows.push({ record, topic: record.topic, id: record.id });
  }
  groups.push(...manual.values());
  const rows = groups.flatMap((g) => g.rows);
  const count = (list, key = "selfStudied") =>
    list.filter((r) => prepared(r.record, key)).length;
  const done = count(rows);
  const populated = groups.filter((g) => g.rows.length);
  const insights = [];
  function add(title, items) {
    if (items.length) insights.push({ title, items });
  }
  add(
    "Topics remaining",
    rows.filter((r) => !prepared(r.record, "selfStudied")),
  );
  add(
    "Covered in class, awaiting self-study",
    rows.filter(
      (r) => r.record?.coveredInClass && !prepared(r.record, "selfStudied"),
    ),
  );
  add(
    "Studied, awaiting revision",
    rows.filter((r) => prepared(r.record, "selfStudied") && !r.record?.revised),
  );
  if (populated.length > 1) {
    add(
      "Units awaiting self-study",
      populated.filter((g) => !count(g.rows)),
    );
    const ratios = populated.map((g) => count(g.rows) / g.rows.length);
    const low = Math.min(...ratios),
      high = Math.max(...ratios);
    if (low !== high)
      for (const [name, n] of [
        ["Least complete", low],
        ["Most complete", high],
      ]) {
        const matches = populated.filter((_, i) => ratios[i] === n);
        if (matches.length === 1) add(name + " · " + matches[0].name, matches);
      }
  }
  return { groups, rows, count, done, insights };
}
