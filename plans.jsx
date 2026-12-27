import { ask, inform } from "./dialogs";
import React, { useState, useEffect } from "react";
import { B, F } from "./ui";
import {
  forecast,
  totals,
  counted,
  gp,
  grades,
  goal,
  today,
  id,
  fmt,
  transcript,
} from "./model";
import { solve, study, redistribute } from "./optimize";
import { clock } from "./schedule";
import { db } from "./store";
import { changeLog, report, dueReports } from "./report";
import { Trajectory } from "./Trajectory";
export function WeeklyReports({ d }) {
  const [error, E] = useState("");
  useEffect(() => {
    if (!d?.uid) return;
    async function run() {
      try {
        const records = await db.records
          .where("key")
          .startsWith("week/" + d.uid + "/")
          .toArray();
        const history = await db.history.toArray();
        const reports = dueReports(d, history, today(), records);
        if (reports.length) await db.records.bulkPut(reports);
        E("");
      } catch {
        E("Weekly report not saved. Check local storage.");
      }
    }
    run();
    const timer = setInterval(run, 3600000);
    return () => clearInterval(timer);
  }, [d?.uid, d?.rev]);
  return error ? <p role="status">{error}</p> : null;
}
function Changes({ rows }) {
  return rows.map((x, i) => (
    <p key={i}>
      {x.code} {x.from} → {x.to} · {x.reason} ·{" "}
      {Number.isFinite(x.delta)
        ? x.delta + " points / " + fmt(x.sgDelta) + " SGPA at current load"
        : "No numeric baseline"}
    </p>
  ));
}
function Report({ item }) {
  return (
    <article>
      <b>
        {item.start} – {item.end} · {item.classes} classes · SG {item.sg} / CG{" "}
        {item.cg}
      </b>
      <p>
        Last saved {item.asOf || item.end} · {item.attendance.attended}/
        {item.attendance.total} attended · {item.attendance.pending} pending ·
        cumulative change{" "}
        {item.attendanceDelta === null
          ? "unknown"
          : item.attendanceDelta + " percentage points"}{" "}
        · {item.done}/{item.topics} topics complete
      </p>
      <Changes rows={item.changes} />
      {item.upcoming.map((t, i) => (
        <p key={i}>
          Upcoming · {t.date} {t.title}
        </p>
      ))}
    </article>
  );
}
export function Plans({ d, page, save, open }) {
  const base = transcript(d),
    a = counted(d),
    live = totals(d, (c) => forecast(d, c).grade);
  const [o, O] = useState(() => ({
      metric: "CGPA",
      goal: 8,
      strict: true,
      style: "Minimum",
      margin: 2,
      name: "",
      rules: Object.fromEntries(
        a.map((c) => [
          c.id,
          { lock: "", floor: "E", ceiling: "S", cost: 1, g: goal(d, c) },
        ]),
      ),
      hours: 5,
      minutes: 45,
      date: today(),
    })),
    [history, H] = useState([]),
    [reports, V] = useState([]);
  useEffect(() => {
    if (page !== "Analytics") return;
    const refresh = () =>
      db.records
        .where("key")
        .startsWith("week/" + d.uid + "/")
        .reverse()
        .toArray()
        .then(V);
    db.history
      .toArray()
      .then((list) => H(list.filter((x) => x.data?.uid === d.uid)));
    refresh();
    const timer = setTimeout(refresh, 500);
    return () => clearTimeout(timer);
  }, [d.rev, page, d.uid]);
  for (const c of a)
    o.rules[c.id] ??= {
      lock: "",
      floor: "E",
      ceiling: "S",
      cost: 1,
      g: goal(d, c),
    };
  const refresh = () => O({ ...o }),
    f = (k, l, options, obj = o, type) => (
      <F key={k} o={obj} {...{ k, l, options, type }} change={refresh} />
    );
  if (page === "Analytics") {
    const left = Math.max(0, d.degree - (d.earned ?? d.prior)),
      observed = history.slice(-20).map((h, i, all) => ({
        ...h,
        ...totals(h.data, (c) => forecast(h.data, c).grade),
        changes: changeLog(all[i - 1]?.data, h.data),
      }));
    const current = report(
      d,
      today(),
      history.findLast(
        (h) => Date.parse(today()) - Date.parse(h.date) >= 7 * 86400000,
      )?.data,
    );
    return (
      <>
        <h2>Academic trajectory</h2>
        <article>
          <b>
            {d.earned ?? d.prior} / {d.degree} degree credits · {d.prior} GPA
            credits · {left} remaining
          </b>
          <p>Regular term loads · {d.loads || "Not set"}</p>
          <progress
            max={d.degree}
            value={d.earned ?? d.prior}
            aria-label="Degree completion"
          />
          <p>
            Current GPA load {live.cr} · NPTEL posts in semester {d.post} ·
            Substitution {d.substitution || "not recorded"}
          </p>
          {[
            ...new Set(
              [8, 8.5, 9, d.target, d.placement, d.internship].filter(Boolean),
            ),
          ].map((n) => (
            <p key={n}>
              Goal {n}&emsp;
              <b>
                {left ? fmt((n * (d.prior + left) - d.points) / left) : "—"}
              </b>{" "}
              required average
            </p>
          ))}
          <p>
            Maximum graduation CGPA{" "}
            {fmt((d.points + left * Math.max(...d.map)) / (d.prior + left))}
          </p>
        </article>
        {d.courses
          .filter((c) => !c.deleted && (c.substitute || c.mode === "Repeat"))
          .map((c) => (
            <p key={c.id}>
              {c.code} ·{" "}
              {c.substitute
                ? "Substitutes " +
                  c.substitute +
                  (c.alreadyMet ? " (already met)" : "")
                : ""}{" "}
              {c.mode === "Repeat"
                ? c.replacePrior
                  ? "replaces " +
                    c.previousCode +
                    " (" +
                    c.previousCredits +
                    " credits, " +
                    c.previousPoints +
                    " points)"
                  : "manual repeat adjustment"
                : ""}
            </p>
          ))}
        <h2>Last seven days</h2>
        <Report item={current} />
        <B run={() => print()}>Print / PDF</B>
        <h2>Sunday reports</h2>
        <p>
          Saved from dated observations each Sunday, with catch-up when Ledger
          reopens. Weeks with no record are omitted.
        </p>
        {reports.map((r) => (
          <Report key={r.key} item={r} />
        ))}
        <h2>Recorded forecasts</h2>
        <Trajectory points={observed} max={Math.max(...d.map)} />
        {observed.reverse().map((h) => (
          <article key={h.seq}>
            <b>
              {h.date} · {h.label}
            </b>
            &emsp;SG {h.sg} / CG {h.cg}
            <Changes rows={h.changes} />
          </article>
        ))}
      </>
    );
  }
  const result = solve(d, o),
    sim = totals(d, (c) => o.rules[c.id].g),
    now = { date: today(), time: clock() },
    blocks = study(d, o.date || today(), o.hours, o.minutes, now),
    moved = redistribute(d, now);
  return (
    <>
      <div className="metrics">
        <div>
          Scenario SGPA<strong>{sim.sg}</strong>
        </div>
        <div>
          Scenario CGPA<strong>{sim.cg}</strong>
        </div>
      </div>
      <p>
        What-if grades are hypothetical. The solver checks feasibility
        independently.
      </p>
      <h2>Find a reachable plan</h2>
      <div className="row">
        {f("metric", "Metric", ["CGPA", "SGPA"])}
        {f("goal", "Target")}
        {f("strict", "Strictly above", null, o, "checkbox")}
        {f("style", "Strategy", ["Minimum", "Balanced", "Buffered", "Custom"])}
        {o.style === "Buffered" && f("margin", "Extra points")}
      </div>
      <article>
        Minimum {result.target} points · Best{" "}
        {Number.isFinite(result.best)
          ? result.best +
            " pts / " +
            fmt(result.best / live.cr) +
            " SG / " +
            fmt((result.best + base.points) / (live.cr + base.prior)) +
            " CG"
          : "No valid combination"}
        <p>
          Minimum favours the fewest points. Balanced squares each improvement
          over forecast. Other strategies minimise improvement × preference
          cost. Floors and ceilings bound possible grades. Unassessed subjects
          assume A for effort.
        </p>
        {result.diagnostics.map((x, i) => (
          <p role="alert" key={i}>
            {x}
          </p>
        ))}
        {result.plan ? (
          <B
            run={() => {
              a.forEach((c) => (o.rules[c.id].g = result.plan[c.id]));
              refresh();
            }}
          >
            Use {result.pick} points · cost {result.cost}
          </B>
        ) : (
          <b>No verified plan under these limits</b>
        )}
      </article>
      {a.map((c) => {
        let r = o.rules[c.id],
          x = forecast(d, c),
          outcomes = result.courses[c.id],
          g = result.plan?.[c.id],
          allocation = outcomes.found[g],
          delta = g && x.grade !== "?" ? gp(d, g) - gp(d, x.grade) : null;
        return (
          <article key={c.id}>
            <B className="flat" run={() => open(c)}>
              {c.name} ↗
            </B>
            &emsp;
            <b>
              {c.cr} cr · {x.grade} forecast · {x.best} best
            </b>
            <p>
              {x.grade === "?"
                ? "No estimate"
                : (gp(d, x.grade) - gp(d, goal(d, c))) * c.cr +
                  " points vs plan"}{" "}
              · Suggested {result.plan?.[c.id] || "—"}
            </p>
            <p>
              {outcomes.reason} ·{" "}
              {Object.keys(outcomes.found).join(" / ") || "No verified grades"}
            </p>
            {delta !== null && (
              <p>
                {delta > 0 ? "Compensation" : "Change"} · {delta * c.cr}{" "}
                weighted points · {fmt((delta * c.cr) / live.cr)} SGPA ·{" "}
                {fmt((delta * c.cr) / (base.prior + live.cr))} CGPA · effort{" "}
                {r.cost *
                  Math.max(0, delta) ** (o.style === "Balanced" ? 2 : 1)}
              </p>
            )}
            {allocation?.length > 0 && (
              <p>
                One verified allocation for {g} ·{" "}
                {allocation
                  .map((m) => m.name + " " + m.v + "/" + m.max)
                  .join(", ")}
              </p>
            )}
            <div className="row">
              {f("g", "What if", grades, r)}
              <input
                aria-label={c.code + " hypothetical grade"}
                type="range"
                min="0"
                max="6"
                value={6 - grades.indexOf(r.g)}
                onChange={(e) => {
                  r.g = grades[6 - e.target.value];
                  refresh();
                }}
              />
              {f("lock", "Lock", ["", ...grades], r)}
              {f("floor", "Floor", grades, r)}
              {f("ceiling", "Ceiling", grades, r)}
              {f("cost", "Effort cost", null, r)}
            </div>
          </article>
        );
      })}
      <div className="row">
        {f("name", "Scenario name")}
        <B
          run={() => {
            if (o.name)
              save(
                {
                  ...d,
                  scenarios: [
                    ...d.scenarios,
                    {
                      id: id(),
                      name: o.name,
                      rules: structuredClone(o.rules),
                      ...sim,
                    },
                  ],
                },
                "Scenario",
              );
            else inform("Enter a name");
          }}
        >
          Save scenario
        </B>
      </div>
      {d.scenarios.map((s) => (
        <article key={s.id}>
          {s.name} · SG {s.sg} / CG {s.cg}{" "}
          <B
            run={() => {
              for (const c of a)
                if (s.rules[c.id]) o.rules[c.id] = { ...s.rules[c.id] };
              refresh();
            }}
          >
            Compare
          </B>
        </article>
      ))}
      <h2>Study planner</h2>
      <p>
        Seven days · 08:00–21:00. Priority increases with credits, grade gap,
        difficulty, remaining work and nearer deadlines. Confidence reduces it.
      </p>
      <div className="row">
        {f("date", "From", null, o, "date")}
        {f("hours", "Available hours")}
        {f("minutes", "Block minutes")}
      </div>
      <p>
        Required pace, remaining marks and confidence refine each priority.
        Committed blocks are protected. Only missed, unlocked blocks can be
        redistributed.
      </p>
      {d.tasks
        .filter((t) => t.study && !t.done)
        .map((t) => (
          <article key={t.id}>
            <b>
              {t.date} {t.start}–{t.end}
            </b>{" "}
            {t.title}
            <B
              run={() =>
                save(
                  {
                    ...d,
                    tasks: d.tasks.map((x) =>
                      x.id === t.id ? { ...x, locked: !x.locked } : x,
                    ),
                  },
                  "Study lock",
                )
              }
            >
              {t.locked ? "Unlock" : "Lock"}
            </B>
          </article>
        ))}
      {moved.moves.length > 0 && (
        <B
          run={() => {
            ask(
              "save",
              "Review study blocks",
              "Redistribute",
              moved.moves
                .map(
                  (m) =>
                    m.title + " · " + m.from + " → " + m.date + " " + m.start,
                )
                .join("\n"),
              {
                commit: () =>
                  save({ ...d, tasks: moved.tasks }, "Redistribute study"),
              },
            );
          }}
        >
          Redistribute {moved.moves.length} missed blocks
        </B>
      )}
      {blocks.map((x) => (
        <p key={x.date + x.start}>
          <b>
            {x.date} {x.start}–{x.end}
          </b>{" "}
          {x.title} · {x.reason}
        </p>
      ))}
      {blocks.length > 0 && (
        <B
          run={() =>
            save(
              {
                ...d,
                tasks: [...d.tasks, ...blocks.map((b) => ({ ...b, id: id() }))],
              },
              "Study plan",
            )
          }
        >
          Schedule study blocks
        </B>
      )}
    </>
  );
}
