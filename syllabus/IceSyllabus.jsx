import { StageControls } from "./Coverage.jsx";
import React from "react";
import { outline, syllabusFor, missingTopics } from "./curriculum";
export { lookup, missingTopics } from "./curriculum";
import "./ice-syllabus.css";

const date = (x) =>
  new Date(x + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export default function IceSyllabus({ course, onAdd, onStage, children }) {
  const hit = syllabusFor(course);
  if (!hit) return null;
  const [key, data] = hit,
    missing = missingTopics(course),
    groups = outline(course);
  const all = groups.flatMap((s) => s.rows);
  const done = (rows) => rows.filter((r) => r.record?.status === "Done").length;
  return (
    <section className="ice-outline" aria-label="Course syllabus">
      <div className="ice-meta">
        {data.source
          ? "NPTEL · " + key + " · " + course.cr + " credits"
          : key + " · NITT ICE · PDF pp. " + data.pdfPages.join("–")}
      </div>
      <h2>Syllabus</h2>

      {data.source && (
        <div>
          <p>
            {data.instructor} · {data.institute} · {date(data.start)} –{" "}
            {date(data.end)}
          </p>
          <p>
            Exam registration closes {date(data.examRegistrationDeadline)}. Exam
            scheduled for {date(data.examDate)}.
          </p>
          <a href={data.source} target="_blank" rel="noreferrer">
            January 2027 NPTEL course page
          </a>
          {children}
        </div>
      )}
      {data.prerequisite !== "--" && <p>Prerequisite · {data.prerequisite}</p>}
      {onAdd && (
        <div className="ice-actions">
          <span>
            {done(all)} / {all.length} completed
          </span>
          <button
            type="button"
            disabled={!missing.length}
            onClick={() => {
              const fresh = missingTopics(course);
              if (fresh.length) onAdd(fresh);
            }}
          >
            {missing.length
              ? "Add " + missing.length + " to study tracker"
              : "All topics added"}
          </button>
        </div>
      )}
      {data.note && <p>{data.note}</p>}
      <p>
        {data.source
          ? "12 weeks · NPTEL / IIT Kharagpur · Prof. Atasi Mohanty · Adapted study prompts · CC BY-NC-SA"
          : key.startsWith("ICLR")
            ? "Experiments in curriculum order."
            : "These study groups are guides. They do not define official units or assessment boundaries."}
      </p>
      {groups.map((s, i) => (
        <details id={"syllabus-unit-" + i} key={s.name}>
          <summary>
            {s.name}{" "}
            <span>
              {onAdd ? done(s.rows) + " / " : ""}
              {s.rows.length}
            </span>
          </summary>
          {s.text && <p>{s.text}</p>}
          <ol>
            {s.rows.map((r) => (
              <li key={r.id} id={"prep-" + r.id} tabIndex={-1}>
                {r.record?.topic || r.topic}{" "}
                {r.record?.status && <small>{r.record?.status}</small>}
                {onStage && (
                  <StageControls
                    topic={r.record?.topic || r.topic}
                    record={r.record}
                    change={(key, value) => onStage(r, key, value)}
                  />
                )}
              </li>
            ))}
          </ol>
        </details>
      ))}
      {[
        ["Learning objectives", data.objectives],
        ["Course outcomes", data.outcomes],
        ["References", data.references],
      ]
        .filter(([, lines]) => lines?.length)
        .map(([name, lines]) => (
          <details key={name}>
            <summary>{name}</summary>
            {lines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </details>
        ))}
    </section>
  );
}
