import { ask } from "./dialogs";
import React, { useState } from "react";
import { Extract } from "./extract";
import { B, F } from "./ui";
import { today, grades } from "./model";
import { review, proposals } from "./proposals";
import { days } from "./schedule";
function Proposal({ d, save, proposal, go }) {
  const [r, R] = useState(() => structuredClone(proposal));
  const courses = d.courses.filter((c) => !c.deleted),
    c = courses.find((x) => x.id === r.cid);
  const choice = (key, label, rows) => (
    <label>
      {label}
      <select
        value={r[key]}
        onChange={(e) =>
          R({
            ...r,
            [key]: e.target.value,
            ...(key === "cid" ? { mid: "" } : {}),
          })
        }
      >
        <option value="">Choose…</option>
        {rows.map(([id, title]) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
  const f = (k, l, type = "text", options) => (
    <F key={k} {...{ k, l, type, options }} o={r} change={() => R({ ...r })} />
  );
  let preview, error;
  try {
    preview = review(d, r);
  } catch (e) {
    error = e.message;
  }
  function remove(reason) {
    save({ ...d, proposals: d.proposals.filter((x) => x.id !== r.id) }, reason);
  }
  const items = r.kind === "Event" ? d.events : d.tasks;
  return (
    <article>
      <b>
        {r.source.method} · {r.source.message} · {r.source.match}
      </b>
      <p>{r.source.snippet}</p>
      <div className="row">
        {f("kind", "Action", "text", [
          "Task",
          "Event",
          "Note",
          "Score",
          "Weights",
          "Present except",
          "Move",
          "Extra",
          "Venue",
          "Scenario",
        ])}
        {f("title", "Proposed text")}
        {[
          "Note",
          "Score",
          "Weights",
          "Present except",
          "Extra",
          "Scenario",
        ].includes(r.kind) &&
          choice(
            "cid",
            "Course",
            courses.map((j) => [j.id, j.code + " · " + j.name]),
          )}
        {r.kind === "Score" && (
          <>
            {choice(
              "mid",
              "Assessment",
              (c?.marks || []).map((m) => [
                m.id,
                m.name + " · /" + m.max + " · " + m.id.slice(0, 5),
              ]),
            )}
            {f("raw", "My score", "number")}
            {f("max", "Maximum", "number")}
            {r.statistics && (
              <>
                <p>
                  n {r.statistics.classSize} · mean{" "}
                  {r.statistics.mean.toFixed(2)} · population SD{" "}
                  {r.statistics.sd.toFixed(2)} · rank {r.statistics.rank} ·
                  maximum {r.statistics.maximum}
                </p>
                {f("applyStats", "Use as relative grading inputs", "checkbox")}
              </>
            )}
          </>
        )}
        {r.kind === "Weights" &&
          f(
            "plan",
            "Name=weight=maximum, comma separated. Prefix with ! for a full replacement",
          )}
        {["Score", "Weights"].includes(r.kind) &&
          f("policy", "If maximum changes", "text", ["", "scale", "keep"])}
        {r.kind === "Scenario" &&
          f("grade", "Hypothetical grade", "text", grades)}
        {["Move", "Venue"].includes(r.kind) &&
          choice(
            "session",
            "Original class",
            d.sessions
              .filter((s) => !s.status)
              .map((s) => [
                s.id,
                s.date + " " + s.start + " " + s.code + " " + (s.room || ""),
              ]),
          )}
        {["Move", "Extra", "Venue"].includes(r.kind) && f("room", "Room")}
        {["Move", "Extra", "Task", "Event"].includes(r.kind) && (
          <>
            {f("date", "Date", "date")}
            {f("start", "Start", "time")}
            {f("end", "End", "time")}
          </>
        )}
        {r.kind === "Event" && (
          <>
            {f("until", "Through", "date")}
            {f("eventKind", "Category", "text", [
              "Exam",
              "holiday",
              "festival",
              "assessment",
              "Personal",
              "Substitution",
            ])}
            {r.eventKind === "Substitution" &&
              f("weekday", "Use timetable for", "text", ["", ...days])}
          </>
        )}
        {["Task", "Event"].includes(r.kind) &&
          choice("replace", "Revision of", [
            ["new", "Keep both"],
            ...items.map((t) => [t.id, (t.date || t.start) + " " + t.title]),
          ])}
      </div>
      <p role="status">{error || "Proposed changes"}</p>
      {preview && (
        <ul>
          {preview.summary.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      )}
      <div className="row">
        <B
          className="primary"
          disabled={!preview}
          run={() => {
            ask(
              "import",
              "Approve " + r.kind.toLowerCase() + "?",
              "Approve change",
              preview.summary.join("\n"),
              { commit: () => save(preview.next, "Inbox · " + r.kind) },
            );
          }}
        >
          Approve
        </B>
        <B
          run={() =>
            save(
              {
                ...d,
                proposals: d.proposals.map((x) => (x.id === r.id ? r : x)),
              },
              "Proposal edit",
            )
          }
        >
          Save draft
        </B>
        <B run={() => remove("Rejected proposal")}>Reject</B>
        <B run={() => remove("Dismissed proposal")}>Dismiss</B>
        {r.kind === "Scenario" && (
          <B run={() => go("Simulator")}>Open Simulator</B>
        )}
      </div>
    </article>
  );
}
export function Inbox({ d, save, go }) {
  const [text, T] = useState(""),
    [origin, S] = useState("Pasted text"),
    [msg, M] = useState(""),
    [o, O] = useState({ date: today(), roll: "", column: 2, maximum: 100 });
  const rows = d.proposals || [];
  async function parse() {
    try {
      const drafts = proposals(d, text, o, origin);
      if (o.roll) T("");

      const fresh = drafts
        .filter((r, i) => drafts.findIndex((x) => x.title === r.title) === i)
        .filter(
          (r) =>
            !rows.some(
              (x) =>
                x.title === r.title &&
                x.source.message === r.source.message &&
                x.raw === r.raw,
            ),
        );
      if (!fresh.length) throw Error("Already waiting for review.");
      const commit = () =>
        save({ ...d, proposals: [...fresh, ...rows] }, "Inbox review");
      if (
        await (drafts.length > 1
          ? ask(
              "import",
              "Review notices",
              "Save for review",
              "Save these notices for review? Cancel if they include a class list or peer details.",
              { commit },
            )
          : commit())
      ) {
        T("");
        O({ ...o, roll: "" });
        M("Saved for review. Check the match and dates.");
      }
    } catch (e) {
      M(e.message);
    }
  }
  return (
    <>
      <div className="row">
        {[
          "Overview",
          "Today",
          "Calendar",
          "Courses",
          "Attendance",
          "Simulator",
          "Analytics",
          "Settings",
        ].map((p) => (
          <B key={p} run={() => go(p)}>
            {p}
          </B>
        ))}
      </div>
      <h2>Commands and announcements</h2>
      <div className="columns">
        <article>
          <Extract
            privateMode={!!o.roll}
            onText={(x, method) => {
              T(x);
              S(method || "Local file");
            }}
          />
          <p>
            For a class list enter your roll first. Use roll numbers in column 1
            and specify the score column. Only your result and aggregate values
            enter review.
          </p>
        </article>
        <article>
          <div className="row">
            {[
              ["date", "Message date", "date"],
              ["roll", "Private roll number", "password"],
              ...(o.roll
                ? [
                    ["column", "Score column", "number"],
                    ["maximum", "Maximum", "number"],
                  ]
                : []),
            ].map(([k, l, type]) => (
              <F
                key={k}
                o={o}
                {...{ k, l, type }}
                autoComplete="off"
                change={() => O({ ...o })}
              />
            ))}
          </div>
          <textarea
            aria-label="Command"
            autoFocus
            placeholder="One notice per line. Use YYYY-MM-DD for dates."
            value={text}
            onChange={(e) => {
              T(e.target.value);
              S("Pasted text");
            }}
          />
          <B className="primary" run={parse}>
            Review proposals
          </B>
          <p role="status">{msg}</p>
        </article>
      </div>
      <h2>{rows.length} unverified proposals</h2>
      {rows.map((proposal) => (
        <Proposal
          key={proposal.id + "-" + d.rev}
          {...{ d, save, go, proposal }}
        />
      ))}
      <details>
        <summary>Accepted changes · {d.imports?.length || 0}</summary>
        {d.imports?.map((x) => (
          <p key={x.id}>
            {x.source.message} · {x.kind} · {x.summary.join(" · ")}
          </p>
        ))}
      </details>
    </>
  );
}
