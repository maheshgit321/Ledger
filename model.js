import { evaluate, sum, gradeAt, gradeWitnesses } from "./engine";
export const id = () => crypto.randomUUID(),
  grades = ["S", "A", "B", "C", "D", "E", "F"];
export const mark = (name = "Assessment", weight = 0, max = 100) => ({
  name,
  id: id(),
  weight,
  max,
  min: 0,
  step: 1,
  group: "",
  best: 1,
  lock: "",
  raw: "",
  bonus: false,
  date: "",
});
export function examples(kind) {
  if (kind === "NPTEL")
    return [
      ...Array.from({ length: 12 }, (_, i) => ({
        ...mark("Week " + (i + 1), 25 / 8),
        group: "weekly",
        best: 8,
      })),
      mark("Exam", 75),
    ];
  return kind === "Lab"
    ? [mark("Work", 50), mark("Viva", 20), mark("Practical", 30)]
    : [
        mark("CA1", 20, 30),
        mark("CA2", 20, 30),
        mark("Quiz", 10, 10),
        mark("Final", 50),
      ];
}
export function course(
  code = "",
  short = "",
  cr = 3,
  name = "",
  goal = "A",
  stretch = "A",
) {
  return {
    id: id(),
    name,
    code,
    short,
    cr,
    goal,
    stretch,
    mode: "Credited",
    kind:
      code === "NPTEL" ? "NPTEL" : code.startsWith("ICLR") ? "Lab" : "Theory",
    posted: "",
    marks: [],
    notes: "",
    room: "",
    faculty: "",
    cap: 100,
    cuts: [90, 80, 70, 60, 50, 40, 0],
    topics: [],
    difficulty: 3,
    confidence: 3,
  };
}
export function init(p = {}) {
  return {
    version: 1,
    uid: id(),
    name: "Student",
    dept: "",
    school: "",
    semester: 1,
    start: today(),
    classworkEndInclusive: "",
    prior: 0,
    points: 0,
    reported: "",
    last: "",
    loads: "",
    degree: 160,
    goal: "Above 8 CGPA",
    map: [10, 9, 8, 7, 6, 5, 0],
    courses: (p.subjects || []).map((a) => course(...a)),
    assume: true,
    events: [],
    slots: [],
    sessions: [],
    tasks: [],
    files: [],
    scenarios: [],
    threshold: 75,
    buffer: 80,
    evening: "18:00",
    morning: "08:00",
    paper: "Grid",
    density: 16,
    ink: "#164bb8",
    target: 8,
    post: p.semester || 1,
    ...p,
    subjects: undefined,
  };
}
export const today = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export const counted = (d) =>
  d.courses.filter(
    (c) =>
      !c.deleted &&
      ["Credited", "Repeat"].includes(c.mode) &&
      (c.kind !== "NPTEL" || d.post === d.semester),
  );
export const goal = (d, c) =>
  d.goal === "9.00 SGPA" ? "A" : d.goal === "9.45+ SGPA" ? c.stretch : c.goal;
export const gp = (d, g) => d.map[grades.indexOf(g)];
export const descending = (arr) =>
  Array.isArray(arr) &&
  arr.length === 7 &&
  arr.every((x, i) => Number.isFinite(x) && (!i || x <= arr[i - 1]));
export function boundaries(c) {
  const relative = c.grading === "Relative";
  const z = c.z || [2, 1, 0, -1, -2, -3, -4];
  const historical = String(c.historical || "")
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
  if (historical.length === 6) historical.push(0);
  if (!relative) return { valid: descending(c.cuts), cuts: c.cuts };
  if (c.model === "Historical")
    return {
      valid:
        descending(historical) && historical.every((x) => x >= 0 && x <= 100),
      cuts: historical,
    };
  const valid =
    c.model === "Z score" &&
    Number.isFinite(c.sd) &&
    c.sd > 0 &&
    Number.isFinite(c.mean) &&
    c.mean >= 0 &&
    c.mean <= 100 &&
    descending(z);
  return { valid, cuts: valid ? z.map((n) => c.mean + c.sd * n) : [] };
}
export function forecast(d, c) {
  const a = c.marks.map((m) => (m.lock === "" ? m : { ...m, lock: "" }));
  const r = evaluate(a, undefined, c.cap, c.passTotal || 0),
    best = evaluate(a, 1, c.cap, c.passTotal || 0);
  const { valid, cuts } = boundaries(c);
  const grade = (n) => (valid ? gradeAt(n, cuts) : "?");
  const minimum = evaluate(
    a.map((m) => ({ ...m, raw: m.raw === "" ? 0 : m.raw })),
    undefined,
    c.cap,
    c.passTotal || 0,
  );
  const floor =
    c.posted || (!a.length || !minimum.pass ? "F" : grade(minimum.bank));
  const projected = r.coverage
    ? Math.max(r.bank, Math.min(c.cap, best.bank, (r.bank * 100) / r.coverage))
    : 0;
  const fail = !r.pass || !best.pass;
  return {
    ...r,
    floor,
    cuts,
    valid,
    projected,
    failures: best.failures,
    range: [-1, 0, 1].map(
      (i) =>
        c.posted ||
        (fail
          ? "F"
          : grade(
              Math.max(
                r.bank,
                Math.min(best.bank, projected + i * (c.uncertainty || 0)),
              ),
            )),
    ),
    grade:
      c.posted ||
      (fail
        ? "F"
        : !valid
          ? "?"
          : r.coverage
            ? grade(projected)
            : d.assume
              ? "A"
              : "?"),
    best:
      c.posted ||
      (!a.length ? (valid ? "S" : "?") : fail ? "F" : grade(best.bank)),
  };
}
const witnessCache = new Map();
export function attainable(c) {
  if (c.posted)
    return {
      found: { [c.posted]: [] },
      complete: true,
      reason: "Posted grade",
    };
  const { valid, cuts } = boundaries(c);
  if (!valid)
    return {
      found: {},
      complete: false,
      reason: "Provide an explicit model and boundaries",
    };
  if (!c.marks.length)
    return {
      found: Object.fromEntries(grades.map((g) => [g, []])),
      complete: true,
      reason: "No plan yet · all letters assumed possible",
    };
  const key = JSON.stringify([c.marks, cuts, c.cap, c.passTotal]);
  if (!witnessCache.has(key)) {
    const answer = gradeWitnesses(c.marks, cuts, c.cap, c.passTotal || 0);
    if (witnessCache.size >= 64)
      witnessCache.delete(witnessCache.keys().next().value);
    witnessCache.set(key, {
      ...answer,
      reason: answer.complete
        ? "Verified scoring steps and pass rules"
        : "Incomplete search · only verified outcomes shown",
    });
  }
  return witnessCache.get(key);
}
export const fmt = (n) => (Number.isFinite(n) ? n.toFixed(3) : "—");
export function transcript(d) {
  const repeats = counted(d).filter(
    (c) => c.mode === "Repeat" && c.replacePrior,
  );
  return {
    prior: d.prior - sum(repeats, (c) => +c.previousCredits || 0),
    points: d.points - sum(repeats, (c) => +c.previousPoints || 0),
  };
}
export function totals(d, f) {
  const a = counted(d),
    cr = sum(a, (c) => c.cr),
    pts = sum(a, (c) => c.cr * gp(d, f(c))),
    base = transcript(d);
  return {
    cr,
    pts,
    sg: fmt(pts / cr),
    cg: fmt((pts + base.points) / (cr + base.prior)),
  };
}
export function earnedCredits(d) {
  const eligible = d.courses.filter(
    (c) =>
      !c.deleted &&
      c.mode !== "Excluded" &&
      c.posted &&
      c.posted !== "F" &&
      (c.kind !== "NPTEL" || d.post === d.semester),
  );
  const requirements = new Map();
  for (const c of eligible) {
    if ((c.mode === "Repeat" && c.wasEarned) || (c.substitute && c.alreadyMet))
      continue;
    const key = (c.substitute || c.code).trim().toUpperCase();
    requirements.set(key, Math.max(requirements.get(key) || 0, c.cr));
  }
  return sum([...requirements.values()], (n) => n);
}
export function closeSemester(d, o) {
  const t = totals(d, (c) => c.posted),
    base = transcript(d);
  if (
    !t.cr ||
    !Number.isFinite(t.pts) ||
    !o.start ||
    o.end < o.start ||
    o.start <= d.start ||
    base.prior < 0 ||
    base.points < 0
  )
    throw Error("Check posted grades, repeat deductions and next term dates.");
  const record = { ...d };
  delete record.terms;
  const semester = d.semester + 1;
  return {
    ...d,
    terms: [...(d.terms || []), record],
    semester,
    start: o.start,
    classworkEndInclusive: o.end,
    prior: base.prior + t.cr,
    points: base.points + t.pts,
    last: +t.sg,
    reported: "",
    earned: (d.earned ?? d.prior) + earnedCredits(d),
    courses: d.courses.filter(
      (c) => !c.deleted && c.kind === "NPTEL" && d.post >= semester,
    ),
    sessions: [],
    slots: [],
    events: [],
    sources: [],
    templateVersions: [],
    effective: undefined,
    calendarSources: [],
    tasks: [],
    scenarios: [],
    source: "",
    cumulativeWorkingDayByDate: {},
  };
}
export function correctGrade(d, rev, cid, grade) {
  const term = d.terms.find((t) => t.rev === rev),
    c = term?.courses.find((x) => x.id === cid);
  if (!c || !counted(term).includes(c) || !grades.includes(grade) || !c.posted)
    throw Error("Choose a posted course and replacement grade.");
  const termAfter = {
    ...term,
    courses: term.courses.map((x) =>
      x.id === cid ? { ...x, posted: grade } : x,
    ),
  };
  const priorDelta = (gp(term, grade) - gp(term, c.posted)) * c.cr;
  const earnedDelta = earnedCredits(termAfter) - earnedCredits(term);
  const superseded = [...d.terms, d].some(
    (t) =>
      t.semester > term.semester &&
      counted(t).some(
        (x) =>
          x.mode === "Repeat" &&
          x.replacePrior &&
          x.previousCode === c.code &&
          Number(x.previousTerm) === term.semester,
      ),
  );
  if (superseded)
    throw Error(
      "This result was already replaced. Revalue the latest attempt.",
    );
  return {
    ...d,
    terms: d.terms.map((t) => (t.rev === rev ? termAfter : t)),
    points: d.points + priorDelta,
    reported: "",
    earned: (d.earned ?? d.prior) + earnedDelta,
    last:
      term.semester === d.semester - 1
        ? +totals(termAfter, (x) => x.posted).sg
        : d.last,
  };
}

export function revision(c) {
  const {
    marks,
    cap,
    cuts,
    grading,
    mean,
    sd,
    model,
    z,
    historical,
    passTotal,
  } = c;
  return structuredClone({
    marks,
    cap,
    cuts,
    grading,
    mean,
    sd,
    model,
    z,
    historical,
    passTotal,
  });
}
