import Coverage from "./syllabus/Coverage.jsx";
import { category, setStage } from "./syllabus/progress";
import IceSyllabus from "./syllabus/IceSyllabus.jsx";
import {
  personalOffering,
  syllabusFor,
  addMissing,
  offeringDates,
  offeringId,
} from "./syllabus/curriculum";
import { StudyTracker } from "./tools";
import { BookOpen, ListChecks, Paperclip } from "lucide-react";
import { ask, inform, input } from "./dialogs";
import { revision } from "./model";
import { attainable, transcript, today } from "./model";
import { reconcile, stats } from "./schedule";
import { courseChanges } from "./course-changes";

import React, { useState, useEffect } from "react";
import { B, F } from "./ui";
import { grades, forecast, course, examples, id, mark, totals } from "./model";
import { validate, required, validStep, changeMaximum } from "./engine";
export function Courses({ d, open, save }) {
  const [q, Q] = useState("");
  return (
    <>
      <div className="row">
        <input
          placeholder="Search courses and archive"
          aria-label="Search courses"
          onChange={(e) => Q(e.target.value)}
        />
        <B className="primary" run={() => open(course())}>
          Add course
        </B>
      </div>
      {d.courses
        .filter((c) =>
          (c.code + c.name + c.notes).toLowerCase().includes(q.toLowerCase()),
        )
        .map((c) => (
          <article key={c.id}>
            <b>
              {c.code} · {c.cr} cr · {c.deleted ? "Archived" : c.mode}
            </b>
            <h2>{c.name}</h2>
            <p>
              {c.faculty} {c.room} · Forecast {forecast(d, c).grade}
            </p>
            {c.deleted ? (
              <B
                run={() => {
                  if (d.courses.some((j) => !j.deleted && j.code === c.code))
                    return inform("An active course already uses this code.");
                  save(
                    reconcile(
                      {
                        ...d,
                        courses: d.courses.map((j) =>
                          j.id === c.id ? { ...c, deleted: undefined } : j,
                        ),
                      },
                      today(),
                    ),
                    "Restore course",
                  );
                }}
              >
                Restore
              </B>
            ) : (
              <B run={() => open(c)}>Edit course plan</B>
            )}
          </article>
        ))}
    </>
  );
}
export function Editor({ d, selected, save, go, Extras }) {
  const [c, C] = useState(() => structuredClone(selected)),
    refresh = () => C({ ...c }),
    f = (k, l, options, type) => (
      <F
        key={k}
        {...{
          k,
          l,
          options,
          type:
            type ||
            (["cr", "difficulty", "confidence", "cap"].includes(k)
              ? "number"
              : undefined),
          o: c,
          change: refresh,
        }}
      />
    ),
    a = c.marks,
    r = forecast(d, c),
    valid =
      (!a.length || validate(a)) &&
      a.every(
        (m) =>
          m.name.trim() &&
          (selected.marks.find((x) => x.id === m.id)?.raw === m.raw ||
            validStep(m, m.raw)),
      ),
    witnesses = valid && a.length ? attainable(c) : null,
    register = stats(
      d.sessions.filter((s) => s.cid === c.id),
      d,
    );
  async function maximum(m) {
    const max = Number(
      await input(
        "New maximum",
        "Enter the maximum marks for " + m.name + ".",
        m.max,
      ),
    );
    if (!max || max === m.max) return;
    const policy =
      m.raw !== "" || m.lock !== "" || m.min
        ? await input(
            "Adjust recorded marks",
            "Type scale to adjust score, lock and minimum proportionally or keep to retain raw values",
          )
        : "keep";
    if (!policy) return;
    try {
      Object.assign(m, changeMaximum(m, max, policy));
      refresh();
    } catch (e) {
      inform(e.message);
    }
  }
  async function restorePlan(version) {
    const old = structuredClone(version.plan);
    if (
      !(await ask(
        "restore",
        "Restore course plan",
        "Restore draft",
        "Restore this plan as a draft? Matching saved marks are retained by ID. Removed scores remain in history.",
      ))
    )
      return;
    for (const m of old.marks) {
      const current = a.find((x) => x.id === m.id);
      if (!current) continue;
      if (current.raw === "" && current.lock === "") {
        m.raw = "";
        m.lock = "";
        continue;
      }
      if (m.max === current.max) {
        m.raw = current.raw;
        m.lock = current.lock;
        continue;
      }
      const policy = await input(
        "Transfer recorded marks",
        "Maximum changed for " +
          m.name +
          ". Type scale or keep to transfer " +
          current.raw +
          "/" +
          current.max,
      );
      if (!policy) return;
      try {
        const converted = changeMaximum(current, m.max, policy);
        m.raw = converted.raw;
        m.lock = converted.lock;
      } catch (e) {
        return inform(e.message);
      }
    }
    C({ ...c, ...old });
  }
  const [includeDates, setDates] = useState(false);
  useEffect(() => {
    let active = true;
    personalOffering(d, selected)
      .then((update) => {
        if (!active || !update) return;
        C((current) =>
          current.name === selected.name &&
          current.code === selected.code &&
          current.selection === selected.selection &&
          current.kind === selected.kind
            ? {
                ...current,
                ...update,
                faculty: current.faculty || update.faculty,
              }
            : current,
        );
        setDates(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selected]);
  const match = syllabusFor(c);
  const dates = offeringDates(c, d.events);
  const changes = courseChanges(selected, c);
  if (includeDates)
    for (const e of dates)
      changes.push({
        field: "Calendar · " + e.title,
        before: "—",
        after: e.start,
      });
  function jump(target) {
    const el = document.getElementById(target);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "start" });
  }
  async function discard(destination = "Courses") {
    if (
      !changes.length ||
      (await ask(
        "discard",
        "Discard unsaved changes?",
        "Discard draft",
        "Changes to this course will be lost. Your saved course stays unchanged.",
        { cancel: "Keep editing" },
      ))
    )
      go(destination);
  }
  async function commit() {
    if (!changes.length) return;
    if (
      !valid ||
      !c.name.trim() ||
      !c.code.trim() ||
      !(c.cr > 0) ||
      !(c.cap > 0) ||
      ![c.difficulty, c.confidence].every((n) => n >= 1 && n <= 5) ||
      (c.passTotal !== "" &&
        c.passTotal != null &&
        !(c.passTotal >= 0 && c.passTotal <= c.cap)) ||
      c.cuts.some(
        (x, i) =>
          !Number.isFinite(x) || x < 0 || x > 100 || (i && x > c.cuts[i - 1]),
      ) ||
      d.courses.some(
        (x) =>
          !x.deleted &&
          x.id !== c.id &&
          x.code.toLowerCase() === c.code.trim().toLowerCase(),
      )
    )
      return inform(
        "Check names, unique code, credits, workload 1–5, score steps, weights, maxima and descending cutoffs.",
      );
    if (
      c.grading === "Relative" &&
      ((c.rank && c.classSize && c.rank > c.classSize) || c.uncertainty < 0)
    )
      return inform("Check relative statistics.");
    if (
      c.mode === "Repeat" &&
      c.replacePrior &&
      (!c.previousCode ||
        !(c.previousTerm > 0 && c.previousTerm < d.semester) ||
        !(c.previousCredits > 0) ||
        !Number.isFinite(c.previousPoints) ||
        c.previousPoints < 0 ||
        c.previousPoints > c.previousCredits * Math.max(...d.map) ||
        d.courses.some(
          (x) =>
            !x.deleted &&
            x.id !== c.id &&
            x.mode === "Repeat" &&
            x.replacePrior &&
            c.previousCode === x.previousCode &&
            c.previousTerm === x.previousTerm,
        ))
    )
      return inform(
        "Provide a unique earlier attempt, including its credits and weighted points.",
      );
    const next = {
      ...c,
      name: c.name.trim(),
      code: c.code.trim(),
      short:
        c.offeringId === offeringId && match && c.name === match[1].title
          ? "ESD"
          : c.name === selected.name
            ? c.short
            : c.name,
    };
    if (
      selected.name &&
      JSON.stringify(revision(selected)) !== JSON.stringify(revision(next))
    )
      next.versions = [
        ...(c.versions || []),
        { id: id(), at: Date.now(), plan: revision(selected) },
      ];
    const draft = {
      ...d,
      events: includeDates ? [...d.events, ...dates] : d.events,
      courses: d.courses.some((x) => x.id === c.id)
        ? d.courses.map((x) => (x.id === c.id ? next : x))
        : [...d.courses, next],
    };
    const base = transcript(draft);
    if (base.prior < 0 || base.points < 0)
      return inform("Repeat credits or points exceed the prior transcript.");
    if (
      await ask("revision", "Review changes", "Save revision", "", {
        course: next,
        rows: changes,
        cancel: "Keep editing",
        commit: () => save(reconcile(draft, today()), "Course · " + c.code),
      })
    )
      go("Courses");
  }
  return (
    <>
      <div className="course-heading">
        <B className="flat" run={() => discard()}>
          ← Back to courses
        </B>
        <h1>{c.name.trim() || "New course"}</h1>
        <div>
          {[
            c.code,
            c.cr + " " + (c.cr === 1 ? "credit" : "credits"),
            category(c),
            "Sem " + String(d.semester).padStart(2, "0"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <div className="course-grid">
        <div className="course-outline">
          <p>
            Attendance · {register.attended}/{register.total} conducted ·{" "}
            {register.pct === null ? "Unknown" : register.pct.toFixed(1) + "%"}
          </p>
          <div className="row ice-jumps">
            <B run={() => jump("course-syllabus")}>
              <BookOpen size={16} />
              Syllabus
            </B>
            <B run={() => jump("study-tracker")}>
              <ListChecks size={16} />
              Study tracker
            </B>
            <B run={() => jump("course-vault")}>
              <Paperclip size={16} />
              Document vault
            </B>
            <B run={() => jump("course-fields")}>Course details</B>
            <B run={() => jump("course-actions")}>Review</B>
          </div>
          <div id="course-syllabus" tabIndex={-1}>
            {match ? (
              <IceSyllabus
                course={c}
                onStage={(row, key, value) =>
                  C((current) => {
                    const next = row.record
                      ? current
                      : addMissing(current, [{ syllabusId: row.id }], id);
                    return {
                      ...next,
                      topics: next.topics.map((t) => {
                        if (
                          row.record
                            ? t.id !== row.record.id
                            : t.syllabusId !== row.id
                        )
                          return t;
                        const changed = { ...t };
                        setStage(changed, key, value);
                        return changed;
                      }),
                    };
                  })
                }
                onAdd={(rows) => C((current) => addMissing(current, rows, id))}
              >
                <p>
                  Possible conflict · The scheduled exam falls within the 14–16
                  April compensation window. Check your own assessment schedule.
                </p>
                <label>
                  Exam registration
                  <select
                    value={c.nptelRegistration || "Unknown"}
                    onChange={(e) => {
                      c.nptelRegistration =
                        e.target.value === "Unknown" ? "" : e.target.value;
                      refresh();
                    }}
                  >
                    <option>Unknown</option>
                    <option>Registered</option>
                    <option>Not registered</option>
                  </select>
                </label>
                {dates.length > 0 ? (
                  <label className="ice-dates">
                    <input
                      type="checkbox"
                      checked={includeDates}
                      onChange={(e) => setDates(e.target.checked)}
                    />
                    Include {dates.length} missing calendar dates in revision
                  </label>
                ) : (
                  <p>All offering dates are on your calendar.</p>
                )}
                {includeDates && dates.length > 0 && (
                  <ul>
                    {dates.map((e) => (
                      <li key={e.id}>
                        {e.start} · {e.title}
                      </li>
                    ))}
                  </ul>
                )}
              </IceSyllabus>
            ) : (
              <>
                <h2>Syllabus</h2>
                <p>
                  No confirmed outline for this course. Add topics manually or
                  extract a document for review.
                </p>
                <B run={() => discard("Inbox")}>Import through Inbox</B>
              </>
            )}
          </div>
        </div>
        <Coverage course={c} />
        <div className="course-rest">
          <StudyTracker {...{ c, refresh }} />
          <h2 id="course-fields" tabIndex={-1}>
            Course details
          </h2>
          {c.versions?.length > 0 && (
            <details>
              <summary>Previous course plans · {c.versions.length}</summary>
              {[...c.versions].reverse().map((v) => (
                <article key={v.id}>
                  <b>
                    {new Date(v.at).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </b>{" "}
                  · {v.plan.marks.length} assessments{" "}
                  <B run={() => restorePlan(v)}>Restore plan as draft</B>
                </article>
              ))}
            </details>
          )}
          <p>
            {
              d.sessions.filter((s) => s.cid === c.id && s.status === "Present")
                .length
            }{" "}
            sessions marked present ·{" "}
            {d.sessions.filter((s) => s.cid === c.id && !s.status).length}{" "}
            pending
          </p>
          <div className="row">
            {f("code", "Code")}
            {f("name", "Subject")}
            {f("cr", "Credits")}
            {f("kind", "Format", ["Theory", "Lab", "NPTEL"])}
            {f("mode", "GPA treatment", [
              "Credited",
              "Pass only",
              "Excluded",
              "Repeat",
            ])}
            {f("faculty", "Professor")}
            {f("room", "Room")}
            {f("goal", "Base / custom goal", grades)}
            {f("stretch", "Stretch", grades)}
            {f("posted", "Posted grade", ["", ...grades])}
            {f("difficulty", "Difficulty 1–5")}
            {f("confidence", "Confidence 1–5")}
          </div>
          {c.mode === "Repeat" && (
            <article>
              <p>
                Only deduct an attempt if its points and credits are still
                included in prior totals.
              </p>
              <div className="row">
                {f("replacePrior", "Deduct earlier attempt", null, "checkbox")}
                {f(
                  "wasEarned",
                  "Degree credit previously earned",
                  null,
                  "checkbox",
                )}
                {c.replacePrior && (
                  <>
                    {f("previousCode", "Earlier code")}
                    {f("previousTerm", "Earlier semester", null, "number")}
                    {f(
                      "previousCredits",
                      "Earlier GPA credits",
                      null,
                      "number",
                    )}
                    {f(
                      "previousPoints",
                      "Earlier weighted points",
                      null,
                      "number",
                    )}
                  </>
                )}
              </div>
            </article>
          )}
          <div className="row">
            {f("substitute", "Substitute for degree requirement (course code)")}
            {c.substitute &&
              f("alreadyMet", "Previously satisfied", null, "checkbox")}
          </div>
          {c.kind === "NPTEL" && (
            <article>
              <p>
                Certification uses the counted assignment average, raw exam
                minimum and total pass minimum independently. All thresholds are
                unverified and editable. Check the posting term in Settings.
              </p>
              {a.some((m) => m.group === "weekly") && (
                <div className="row">
                  <label>
                    Count best weekly scores
                    <input
                      type="number"
                      value={a.find((m) => m.group === "weekly").best}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (
                          n > 0 &&
                          n <= a.filter((m) => m.group === "weekly").length
                        ) {
                          const total =
                            a.find((m) => m.group === "weekly").best *
                            a.find((m) => m.group === "weekly").weight;
                          for (const m of a.filter(
                            (m) => m.group === "weekly",
                          )) {
                            m.best = n;
                            m.weight = total / n;
                          }
                          refresh();
                        }
                      }}
                    />
                  </label>
                  <F
                    o={a.find((m) => m.group === "weekly")}
                    k="averageMin"
                    type="number"
                    l="Counted assignment minimum %"
                    change={refresh}
                  />
                  {a
                    .filter((m) => m.name === "Exam")
                    .map((m) => (
                      <F
                        key={m.id}
                        o={m}
                        k="min"
                        type="number"
                        l={"Exam minimum / " + m.max}
                        change={refresh}
                      />
                    ))}
                </div>
              )}
              <p>
                Suggested first, backup second. Selection is for planning only.
              </p>
              {f("selection", "Candidate", [
                "",
                "Education for Sustainable Development",
                "Understanding Incubation and Entrepreneurship",
                "Healthcare Entrepreneurship",
                "Introduction to Cognitive Psychology",
                "The Joy of Computing using Python",
                "Introduction to Internet of Things",
              ])}
            </article>
          )}
          {f("notes", "Notes and pass conditions", null, "area")}
          <h2>Assessments</h2>
          <p>
            Unverified examples · confirm against your syllabus. Blank scores
            are pending. Group weights apply per counted score. Optional work
            can be explicitly omitted while unscored, redistributing its regular
            weight. Bonus work adds marks outside the 100%. Scenario locks
            affect alternatives only.
          </p>
          {!a.length && (
            <B
              run={() => {
                c.marks = examples(c.kind);
                refresh();
              }}
            >
              Load {c.kind} example
            </B>
          )}
          {a.map((m, i) => (
            <article key={m.id}>
              <div className="row">
                <b>
                  {m.name}&emsp;{m.weight}%
                </b>
                <F
                  o={m}
                  k="raw"
                  l={"Score / " + m.max}
                  type="number"
                  change={refresh}
                />
                <F o={m} k="date" type="date" l="Due" change={refresh} />
                <F
                  o={m}
                  k="time"
                  type="time"
                  l="Paper time (IST)"
                  change={refresh}
                />
                <F
                  o={m}
                  k="lock"
                  l="Hypothetical lock"
                  type="number"
                  change={refresh}
                />
              </div>
              <details>
                <summary>Change weight, maximum or rules</summary>
                <div className="row">
                  {[
                    "name",
                    "weight",
                    "min",
                    "step",
                    "group",
                    "best",
                    "hours",
                    "bonus",
                    "optional",
                  ].map((k) => (
                    <F
                      key={k}
                      o={m}
                      k={k}
                      type={
                        ["bonus", "optional"].includes(k)
                          ? "checkbox"
                          : ["name", "group"].includes(k)
                            ? "text"
                            : "number"
                      }
                      change={refresh}
                    />
                  ))}
                  {m.optional && !m.group && (
                    <F
                      o={m}
                      k="omitted"
                      type="checkbox"
                      l="Opt out and redistribute weight"
                      change={refresh}
                    />
                  )}
                  {m.group && a.find((x) => x.group === m.group) === m && (
                    <F
                      o={m}
                      k="averageMin"
                      type="number"
                      l="Minimum counted average %"
                      change={refresh}
                    />
                  )}
                  <B run={() => maximum(m)}>Maximum {m.max}</B>
                  <B
                    run={() => {
                      a.push({ ...m, id: id(), raw: "", lock: "" });
                      refresh();
                    }}
                  >
                    Duplicate
                  </B>
                  {i > 0 && (
                    <B
                      run={() => {
                        a.splice(i, 1);
                        a.splice(i - 1, 0, m);
                        refresh();
                      }}
                    >
                      Move up
                    </B>
                  )}
                  <B
                    run={async () => {
                      if (
                        await ask(
                          "delete",
                          "Remove assessment?",
                          "Remove assessment",
                          "Remove " +
                            m.name +
                            " and its score from this draft?",
                        )
                      ) {
                        a.splice(i, 1);
                        refresh();
                      }
                    }}
                  >
                    Remove
                  </B>
                </div>
              </details>
            </article>
          ))}
          <B
            run={() => {
              a.push(mark());
              refresh();
            }}
          >
            Add assessment
          </B>
          <div className="row">
            {f("passTotal", "Total pass minimum", null, "number")}
            {f("grading", "Grading", ["Absolute", "Custom", "Relative"])}
          </div>
          {c.grading === "Relative" && (
            <article>
              <p>
                Uncertain estimate · choose an explicit model. Boundary = mean +
                z × SD. Historical mode uses six comma-separated prior cutoffs,
                S through E. Rank and class size are contextual only.
              </p>
              <div className="row">
                {f("model", "Model", ["", "Z score", "Historical"])}
                {[
                  "mean",
                  "sd",
                  "rank",
                  "maximum",
                  "classSize",
                  "uncertainty",
                ].map((k) => f(k, k, null, "number"))}
                {f("historical", "Historical cutoffs")}
                {grades.map((g, i) => (
                  <F
                    key={g}
                    o={(c.z ??= [2, 1, 0, -1, -2, -3, -4])}
                    k={i}
                    l={g + " z"}
                    type="number"
                    change={refresh}
                  />
                ))}
              </div>
              {r.valid && r.coverage > 0 && c.uncertainty > 0
                ? "Conservative / expected / optimistic ± " +
                  c.uncertainty +
                  " marks · " +
                  r.range.join(" / ")
                : "Provide model, mean, SD, marks and uncertainty for a range."}
            </article>
          )}
          <details>
            <summary>Grade boundaries · editable assumptions</summary>
            <div className="row">
              {f("cap", "Cap")}
              {grades.map((g, i) => (
                <F
                  key={g}
                  o={c.cuts}
                  k={i}
                  l={g}
                  type="number"
                  change={refresh}
                />
              ))}
            </div>
          </details>
          {!valid ? (
            <p role="alert">
              Check names, score steps, optional omissions, ranges and group
              sizes. Counted weights must total 100%.
            </p>
          ) : (
            <article>
              <h2>Projection · {r.grade}</h2>
              <b>
                {r.bank.toFixed(2)} secured · {r.coverage.toFixed(2)}% graded ·{" "}
                {(100 - r.coverage).toFixed(2)}% remaining · Best {r.best}
              </b>
              {r.failures.length > 0 && (
                <p role="alert">{r.failures.join(" · ")}</p>
              )}
              {!r.valid && (
                <p>Unknown · set an explicit valid grading model.</p>
              )}
              {witnesses && (
                <p>
                  {witnesses.reason} · attainable{" "}
                  {grades.filter((g) => witnesses.found[g]).join(", ") ||
                    "unknown"}
                </p>
              )}
              {a.length > 0 && r.valid && (
                <>
                  <p>
                    One possible allocation at a common pace, rounded up to
                    scoring steps. Average assumes linear weights. Locks apply
                    to alternatives.
                  </p>
                  {grades.slice(0, -1).map((g, i) => {
                    const x = required(a, r.cuts[i], c.cap, c.passTotal),
                      scenario = {
                        ...d,
                        courses: [...d.courses.filter((j) => j.id !== c.id), c],
                      },
                      t = totals(scenario, (j) =>
                        j.id === c.id ? g : forecast(d, j).grade,
                      );
                    return (
                      <p key={g}>
                        <b>
                          {g} ≥ {r.cuts[i]} · SG {t.sg} / CG {t.cg}
                        </b>
                        &emsp;
                        {x
                          ? x.length
                            ? x
                                .map(
                                  (m) =>
                                    m.name +
                                    " " +
                                    Number((+m.v).toFixed(4)) +
                                    "/" +
                                    m.max,
                                )
                                .join(", ")
                            : "Secured"
                          : "Impossible"}{" "}
                        {x?.length > 0 &&
                          a.some((m) => m.group || m.bonus || m.optional) &&
                          " · " +
                            (
                              (x.reduce((s, m) => s + m.v / m.max, 0) * 100) /
                              x.length
                            ).toFixed(1) +
                            "% mean of proposed raw percentages"}
                        {x?.length > 0 &&
                          !a.some((m) => m.group || m.bonus || m.optional) &&
                          r.coverage < 100 &&
                          " · " +
                            Math.max(
                              0,
                              ((r.cuts[i] - r.bank) * 100) / (100 - r.coverage),
                            ).toFixed(1) +
                            "% avg"}
                      </p>
                    );
                  })}
                </>
              )}
            </article>
          )}
          {Extras && <Extras {...{ c, refresh, d }} />}
          <div id="course-actions" tabIndex={-1} className="row">
            <B className="primary" run={commit} disabled={!changes.length}>
              Review and save
            </B>
            {!changes.length && (
              <span className="ld-empty">No changes to save</span>
            )}
            <B run={() => discard()}>Discard draft</B>
            {selected.name && (
              <B
                run={async () => {
                  if (
                    await ask(
                      "archive",
                      "Archive course?",
                      "Archive course",
                      c.code +
                        " · " +
                        c.name +
                        " will move to the archive." +
                        (changes.length
                          ? " Unsaved edits will be discarded."
                          : ""),
                      {
                        commit: () =>
                          save(
                            reconcile(
                              {
                                ...d,
                                courses: d.courses.map((x) =>
                                  x.id === c.id
                                    ? { ...x, deleted: Date.now() }
                                    : x,
                                ),
                              },
                              today(),
                            ),
                            "Archive course",
                          ),
                      },
                    )
                  )
                    go("Courses");
                }}
              >
                Archive
              </B>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
