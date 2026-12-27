// Presentation only. Never touch the editor draft or the academic engine.
const labels = {
  coveredInClass: "Covered in class",
  selfStudied: "Self-studied",
  revised: "Revised",
  code: "Course code",
  name: "Course name",
  cr: "Credits",
  mode: "GPA treatment",
  kind: "Format",
  faculty: "Professor",
  goal: "Target grade",
  stretch: "Stretch grade",
  posted: "Posted grade",
  notes: "Notes and pass conditions",
  grading: "Grading system",
  passTotal: "Total pass minimum",
  cap: "Mark cap",
  sd: "Standard deviation",
  classSize: "Class size",
  historical: "Historical cutoffs",
  raw: "Recorded marks",
  max: "Maximum marks",
  weight: "Weight",
  min: "Pass minimum",
  step: "Score step",
  lock: "Locked score",
  best: "Count best",
  averageMin: "Average minimum",
  date: "Due date",
  time: "Paper time",
  count: "Revision count",
  revision: "Last revision",
  documents: "Linked files",
  replacePrior: "Deduct earlier attempt",
  wasEarned: "Credit previously earned",
  alreadyMet: "Previously satisfied",
  selection: "Candidate",
  offeringId: "Offering ID",
  syllabusId: "Syllabus link",
  nptelRegistration: "Exam registration",
  substitute: "Substitute course",
};
const ignore = new Set([
  "id",
  "versions",
  "at",
  "createdAt",
  "updatedAt",
  "modifiedAt",
  "timestamp",
  "rev",
]);
const numeric = new Set(
  "cr cap passTotal sd mean rank maximum classSize uncertainty difficulty confidence previousPoints previousCredits previousTerm max raw weight min averageMin lock step best hours count cuts z".split(
    " ",
  ),
);
const flags = new Set(
  "coveredInClass selfStudied revised bonus optional omitted wasEarned alreadyMet replacePrior".split(
    " ",
  ),
);
const label = (k) =>
  labels[k] ||
  k.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
const keys = (a, b) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => !ignore.has(k),
  );
function display(k, value) {
  if (flags.has(k)) return value ? "Yes" : "No";
  if (value == null) return "";
  if (Array.isArray(value)) return value.map((x) => display(k, x)).join(", ");
  if (typeof value === "object")
    return keys(value, {})
      .sort()
      .map((key) => label(key) + " " + display(key, value[key]))
      .join(" · ");
  const v = String(value)
    .trim()
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ");
  if (k === "historical")
    return v
      .split(",")
      .map((s) => display("cuts", s))
      .join(", ");
  if (v && numeric.has(k) && Number.isFinite(Number(v)))
    return String(Number(v)) + (k === "weight" ? "%" : "");
  return v;
}
const groups = { marks: "Assessment", topics: "Syllabus", files: "Attachment" };
const title = (item, group) =>
  item.name ||
  item.topic ||
  item.unit ||
  "Untitled " + groups[group].toLowerCase();
function describe(item, group) {
  const name = title(item, group);
  if (group === "marks")
    return [
      name,
      display("weight", item.weight),
      (display("raw", item.raw) || "Pending") + "/" + item.max,
    ].join(" · ");
  if (group === "topics")
    return [
      name,
      item.status,
      item.coveredInClass && "Covered in class",
      item.revised && "Revised",
    ]
      .filter(Boolean)
      .join(" · ");
  return [name, item.kind || item.status].filter(Boolean).join(" · ");
}
export function courseChanges(before, after) {
  const rows = [];
  const add = (field, old, next, recorded = false) => {
    if (old !== next)
      rows.push({ field, before: old || "—", after: next || "—", recorded });
  };
  const hasScore = (m) => m.raw !== "" && m.raw != null;
  for (const k of keys(before, after)) {
    if (k === "short" || Object.hasOwn(groups, k)) continue;
    if (k === "cuts" || k === "z") {
      const defaults = k === "z" ? [2, 1, 0, -1, -2, -3, -4] : [];
      const a = before[k] || defaults,
        b = after[k] || defaults;
      ["S", "A", "B", "C", "D", "E", "F"].forEach((g, i) =>
        add(
          g + (k === "z" ? " z-score" : " boundary"),
          display(k, a[i]),
          display(k, b[i]),
        ),
      );
    } else
      add(
        label(k),
        display(k, before[k] ?? (k === "grading" ? "Absolute" : "")),
        display(k, after[k] ?? (k === "grading" ? "Absolute" : "")),
      );
  }
  for (const [group, heading] of Object.entries(groups)) {
    const a = before[group] || [],
      b = after[group] || [];
    const old = new Map(a.map((x) => [x.id, x])),
      fresh = new Map(b.map((x) => [x.id, x]));
    const marks = group === "marks";
    if (group === "topics" && a.length !== b.length)
      add("Study tracker topics", String(a.length), String(b.length));
    for (const item of a)
      if (!fresh.has(item.id))
        add(
          heading + " removed",
          describe(item, group),
          "Removed",
          marks && hasScore(item),
        );
    for (const item of b) {
      const prev = old.get(item.id);
      if (!prev) {
        add(heading + " added", "", describe(item, group));
        continue;
      }
      const prefix = title(prev, group) + " · ";
      for (const k of keys(prev, item)) {
        if (group === "topics" && k === "selfStudied") continue;
        const recorded = marks && hasScore(prev);
        if (k === "url") {
          if (prev.url !== item.url)
            add(prefix + "Contents", "Original file", "Replacement file");
        } else if (k === "documents") {
          const names = (ids, d) =>
            (ids || [])
              .map((id) => {
                const f = d.files?.find((f) => f.id === id);
                if (!f) return "Missing file";
                const duplicates = d.files.filter((x) => x.name === f.name);
                return duplicates.length > 1
                  ? f.name + " #" + (duplicates.indexOf(f) + 1)
                  : f.name;
              })
              .sort()
              .join(", ");
          add(prefix + label(k), names(prev[k], before), names(item[k], after));
        } else {
          const field =
            k === "name"
              ? "Name"
              : k === "notes"
                ? "Notes"
                : k === "kind"
                  ? "Category"
                  : label(k);
          add(
            prefix + field,
            display(k, prev[k]),
            display(k, item[k]),
            recorded,
          );
        }
      }
    }
    if (marks) {
      const left = a.filter((x) => fresh.has(x.id)),
        right = b.filter((x) => old.has(x.id));
      if (left.some((x, i) => x.id !== right[i].id)) {
        const order = (items) =>
          items
            .map(
              (x) =>
                x.name +
                (left.filter((y) => y.name === x.name).length > 1
                  ? " #" + (left.indexOf(x) + 1)
                  : ""),
            )
            .join(" · ");
        add(
          "Assessment order",
          order(left),
          order(right.map((x) => old.get(x.id))),
        );
      }
    }
  }
  return rows;
}
