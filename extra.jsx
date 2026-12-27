import { ask, inform, input } from "./dialogs";
import React, { useState } from "react";
import { B, F } from "./ui";
import { forecast, today, totals, grades } from "./model";
import { required } from "./engine";
import { clock } from "./schedule";
import { redistribute, toMinutes } from "./optimize";
import {
  goal,
  counted,
  closeSemester,
  correctGrade,
  earnedCredits,
} from "./model";
export function Exam({ d, open, save }) {
  const pending = d.courses
    .filter((c) => !c.deleted)
    .flatMap((c) =>
      c.marks.filter((m) => m.raw === "" && m.date).map((m) => ({ m, c })),
    )
    .sort((x, y) => x.m.date.localeCompare(y.m.date));
  const missed = redistribute(d, { date: today(), time: clock() });
  return (
    <details>
      <summary>Exam mode · {pending.length} dated assessments</summary>
      {!pending.length && (
        <p>
          Set individual paper dates in the course editor. Institute windows
          alone do not schedule a paper.
        </p>
      )}
      {pending.map(({ c, m }) => {
        let r = forecast(d, c),
          needed = required(
            c.marks,
            r.cuts[grades.indexOf(goal(d, c))],
            c.cap,
            c.passTotal,
          )?.find((x) => x.id === m.id);
        return (
          <article key={m.id}>
            <b>
              {m.date} ·{" "}
              {Math.round(
                (Date.parse(m.date) - Date.parse(today())) / 86400000,
              )}{" "}
              days · {c.code}
            </b>
            <h3>{m.name}</h3>
            {m.time && (
              <p>
                {m.time} IST ·{" "}
                {Math.max(
                  0,
                  Math.floor(
                    (Date.parse(m.date + "T" + m.time + ":00+05:30") -
                      Date.now()) /
                      60000,
                  ),
                )}{" "}
                minutes until start
              </p>
            )}
            <p>
              Target {goal(d, c)} ·{" "}
              {needed ? needed.v + " / " + m.max : "Check feasibility"} ·{" "}
              {c.topics.filter((x) => x.status !== "Done").length} topics to
              revise
            </p>
            <p>
              Reserved before this paper ·{" "}
              {d.tasks
                .filter(
                  (t) =>
                    t.study &&
                    t.cid === c.id &&
                    !t.done &&
                    t.date >= today() &&
                    (t.date < m.date ||
                      (t.date === m.date && m.time && t.start < m.time)),
                )
                .reduce(
                  (minutes, t) =>
                    minutes +
                    Math.max(
                      0,
                      Math.min(
                        toMinutes(t.end),
                        t.date === m.date ? toMinutes(m.time) : 1440,
                      ) -
                        Math.max(
                          toMinutes(t.start),
                          t.date === today() ? toMinutes(clock()) : 0,
                        ),
                    ),
                  0,
                )}{" "}
              minutes
            </p>
            {c.topics
              .filter((t) => t.status !== "Done")
              .map((t) => (
                <p key={t.id}>
                  {t.unit} · {t.topic} · {t.status} · confidence {t.confidence}
                  /5 · {t.count || 0} revisions · {t.notes} {t.questions}
                  <B
                    run={() => {
                      const next = structuredClone(d);
                      const topic = next.courses
                        .find((j) => j.id === c.id)
                        .topics.find((j) => j.id === t.id);
                      topic.count = (topic.count || 0) + 1;
                      topic.revision = today();
                      topic.revised = true;
                      save(next, "Exam revision");
                    }}
                  >
                    Mark revised
                  </B>
                </p>
              ))}
            {c.files
              ?.filter((f) =>
                ["Formula sheet", "Question paper"].includes(f.kind),
              )
              .map((x) => (
                <p key={x.id}>
                  <a href={x.url} download={x.name}>
                    {x.name}
                  </a>
                </p>
              ))}
            <B run={() => open(c)}>Review marks and syllabus</B>
          </article>
        );
      })}
      {missed.moves.length > 0 && (
        <B
          run={() => {
            ask(
              "save",
              "Review study blocks",
              "Redistribute",
              missed.moves
                .map((t) => t.title + " · " + t.date + " " + t.start)
                .join("\n"),
              {
                commit: () =>
                  save({ ...d, tasks: missed.tasks }, "Redistribute study"),
              },
            );
          }}
        >
          Redistribute {missed.moves.length} unlocked missed blocks
        </B>
      )}
    </details>
  );
}
export function Archive({ d, save }) {
  const [o, O] = useState({ start: "", end: "" });
  const t = totals(d, (c) => c.posted);
  return (
    <details>
      <summary>Archive semester and start next term</summary>
      <p>
        Post every GPA grade before closing the term. Pass-only courses count
        toward the degree only if posted with a passing result. Repeats and
        substitutions share degree requirements. Deferred NPTEL work follows the
        selected posting semester.
      </p>
      <p>
        <b>
          {earnedCredits(d)} new degree credits · {t.cr} GPA credits · SG {t.sg}{" "}
          / CG {t.cg}
        </b>
      </p>
      <div className="row">
        {Object.keys(o).map((k) => (
          <F
            key={k}
            k={k}
            o={o}
            l={"Next term " + k}
            type="date"
            change={() => O({ ...o })}
          />
        ))}
        <B
          run={() => {
            try {
              const next = closeSemester(d, o);
              ask(
                "archive",
                "Close semester?",
                "Close semester",
                "Close semester " +
                  d.semester +
                  " with " +
                  t.pts +
                  " GPA points and " +
                  earnedCredits(d) +
                  " new degree credits?",
                { commit: () => save(next, "Archive semester") },
              );
            } catch (e) {
              inform(e.message);
            }
          }}
        >
          Close semester
        </B>
      </div>
      {d.terms?.map((term) => (
        <article key={term.rev}>
          <h3>Semester {term.semester}</h3>
          {term.courses
            .filter((c) => !c.deleted)
            .map((c) => (
              <p key={c.id}>
                {c.code} · {c.posted || "Unposted"}{" "}
                {counted(term).includes(c) && c.posted && (
                  <B
                    run={async () => {
                      const next = await input(
                        "Correct posted grade",
                        "Correct posted grade to " + grades.join(", "),
                        c.posted,
                      );
                      if (!next || next === c.posted) return;
                      try {
                        const corrected = correctGrade(d, term.rev, c.id, next);
                        ask(
                          "save",
                          "Review grade correction",
                          "Save correction",
                          c.code +
                            " " +
                            c.posted +
                            " → " +
                            next +
                            " · cumulative point change " +
                            (corrected.points - d.points) +
                            "?",
                          {
                            commit: () =>
                              save(corrected, "Revaluation · " + c.code),
                          },
                        );
                      } catch (e) {
                        inform(e.message);
                      }
                    }}
                  >
                    Revalue
                  </B>
                )}
              </p>
            ))}
        </article>
      ))}
    </details>
  );
}
