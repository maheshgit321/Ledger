import { ask, inform } from "./dialogs";
import React, { useState } from "react";
import { B, F } from "./ui";
import { Extract } from "./extract";
import { today } from "./model";
import {
  days,
  parse,
  interval,
  validDate,
  revise,
  overlap,
  scheduleDiff,
  templatesAt,
} from "./schedule";
import { inspectAttachment } from "./validate";
export function Timetable({ d, save }) {
  const first =
    d.effective?.from > today()
      ? d.effective.from
      : d.start > today()
        ? d.start
        : today();
  const [rows, R] = useState(() => structuredClone(templatesAt(d, first))),
    [source, S] = useState([]),
    [text, T] = useState(""),
    [o, O] = useState({
      from: first,
      anchor: d.effective?.anchor || d.start,
      batch: d.effective?.batch || "",
    });
  const codes = d.courses.filter((c) => !c.deleted).map((c) => c.code);
  const refresh = () => R([...rows]);
  const matches = rows.filter(
    (s) => !o.batch || !s.batch || s.batch === o.batch,
  );
  const chosen = matches.filter((s) => s.type !== "Break");
  const missing = (s) =>
    s.type !== "Break" &&
    (!codes.includes(s.code) ||
      !days.includes(s.weekday) ||
      !interval(s) ||
      !["Every", "A", "B"].includes(s.cycle) ||
      !Number.isInteger(s.units) ||
      s.units < 1);
  const clashes = (s) =>
    chosen.some(
      (x) =>
        s !== x &&
        s.weekday === x.weekday &&
        s.start < x.end &&
        x.start < s.end &&
        (x.cycle === s.cycle || s.cycle === "Every" || x.cycle === "Every"),
    );
  let next,
    error = "",
    diff = [];
  try {
    if (
      o.from < today() ||
      o.from < d.start ||
      o.from > d.classworkEndInclusive ||
      !validDate(o.from)
    )
      throw Error(
        "Set term dates in Settings. Choose today or later within the term.",
      );
    if (!validDate(o.anchor)) throw Error("Choose the first day of an A week.");
    if (rows.some((s) => s.batch) && !o.batch)
      throw Error("Specify the batch you attend.");
    if (rows.some((s) => s.batch) && !rows.some((s) => s.batch === o.batch))
      throw Error("The batch does not match any rows.");
    if (chosen.some(missing))
      throw Error("Resolve the highlighted slots or remove them.");
    if (chosen.some(clashes))
      throw Error("Duplicate or overlapping slots. Check batches and times.");
    const slots = chosen.map((s) => ({
      ...s,
      cid: d.courses.find((c) => c.code === s.code && !c.deleted).id,
      anchor: o.anchor,
    }));
    next = revise(d, slots, o.from, { anchor: o.anchor, batch: o.batch });
    for (const s of next.sessions)
      if (
        s.date >= o.from &&
        next.sessions.some((x) => overlap(s, x) && (!s.manual || !x.manual))
      )
        throw Error("Class overlap on " + s.date + " at " + s.start);
    diff = scheduleDiff(d.sessions, next.sessions);
  } catch (e) {
    error = e.message;
  }
  function commit() {
    if (!next || error) return;
    const sources = [...(d.sources || [])];
    for (const f of source) {
      try {
        inspectAttachment(f.url);
      } catch {
        return inform(
          "Unsupported source type. Use an image, PDF, text or XLSX file.",
        );
      }
      if (!sources.some((x) => x.url === f.url)) sources.push(f);
    }
    const courseAliases = { ...d.courseAliases };
    for (const s of chosen)
      if (s.alias && s.alias !== s.code && !codes.includes(s.alias))
        courseAliases[s.alias] = s.code;
    ask(
      "import",
      "Review weekly schedule",
      "Approve schedule",
      "Approve " +
        chosen.length +
        " weekly slots from " +
        o.from +
        "? Verify every code, time, cycle, batch and period count. " +
        diff.length +
        " session changes.",
      { commit: () => save({ ...next, sources, courseAliases }, "Timetable") },
    );
  }
  return (
    <details>
      <summary>Import or revise weekly timetable</summary>
      <div className="columns">
        <article>
          <Extract onText={T} onSource={S} />
          <textarea
            aria-label="Timetable text"
            value={text}
            onChange={(e) => T(e.target.value)}
            placeholder="Mon 09:00-11:00 CODE Room"
          />
          <B
            disabled={!text.trim()}
            run={() =>
              R(
                parse(
                  text,
                  d.courses.filter((c) => !c.deleted),
                  d.courseAliases,
                ),
              )
            }
          >
            Parse for review
          </B>
          <p>
            One interval per line. Add room=, lecturer=, batch=, section=,
            cycle=A or B and units= as needed. Breaks are skipped. Verify every
            extracted cell and choose the course for each alias.
          </p>
          {(d.sources || []).map((f, i) => (
            <p key={i}>
              <a href={f.url} download={f.name}>
                {f.name}
              </a>
            </p>
          ))}
          {d.templateVersions?.length > 0 && (
            <details>
              <summary>Approved versions</summary>
              {d.templateVersions.map((v) => (
                <p key={v.id}>
                  <b>{v.from}</b> · {v.slots.length} slots{" "}
                  <B
                    run={() => {
                      R(structuredClone(v.slots));
                      O({
                        ...o,
                        anchor: v.anchor || d.start,
                        batch: v.batch || "",
                      });
                    }}
                  >
                    Copy to draft
                  </B>
                </p>
              ))}
            </details>
          )}
        </article>
        <article>
          <h3>Weekly schedule</h3>
          <div className="row">
            {["from", "anchor", "batch"].map((k, i) => (
              <F
                key={k}
                o={o}
                k={k}
                l={["Effective date", "A week begins", "Your batch"][i]}
                type={k === "batch" ? "text" : "date"}
                change={() => O({ ...o })}
              />
            ))}
          </div>
          {rows.map((s, i) => (
            <article
              key={i}
              className={
                "slotRow " + (missing(s) || clashes(s) ? "slot-error" : "")
              }
            >
              <b>{s.source || "Approved slot"}</b>
              {s.type !== "Break" && !codes.includes(s.code) && (
                <p>Unresolved · {s.code || "Check the source line"}</p>
              )}
              {s.alias && s.alias !== s.code && (
                <p>
                  Check alias · {s.alias} → {s.code}
                </p>
              )}
              {clashes(s) && <p>Overlap · check weekly slot</p>}
              {!matches.includes(s) && <p>Excluded batch</p>}
              <div className="row">
                {[
                  "type",
                  "weekday",
                  "start",
                  "end",
                  "code",
                  "room",
                  "lecturer",
                  "section",
                  "batch",
                  "units",
                  "cycle",
                ].map((k) => (
                  <F
                    key={k}
                    o={s}
                    k={k}
                    l={k === "units" ? "Periods" : k}
                    type={
                      ["start", "end"].includes(k)
                        ? "time"
                        : k === "units"
                          ? "number"
                          : "text"
                    }
                    options={
                      k === "weekday"
                        ? ["", ...days]
                        : k === "code"
                          ? ["", ...codes]
                          : k === "cycle"
                            ? ["Every", "A", "B"]
                            : k === "type"
                              ? ["Class", "Break"]
                              : null
                    }
                    change={() => {
                      if (k === "code") {
                        delete s.cid;
                        delete s.slotId;
                      }
                      refresh();
                    }}
                  />
                ))}
                <B run={() => R(rows.filter((x) => x !== s))}>Remove</B>
              </div>
            </article>
          ))}
          <B run={() => R([...rows, { ...parse("Manual")[0], type: "Class" }])}>
            Add slot
          </B>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            <>
              <details>
                <summary>
                  {next.sessions.length} classes · affected dates
                </summary>
                {diff.length
                  ? diff.map((x, i) => <p key={i}>{x}</p>)
                  : "No class changes."}
              </details>
              <B className="primary" run={commit}>
                Approve schedule
              </B>
            </>
          )}
        </article>
      </div>
    </details>
  );
}
