import { StageControls } from "./syllabus/Coverage.jsx";
import { setStage } from "./syllabus/progress";
import { outline } from "./syllabus/curriculum";
import { ask, inform } from "./dialogs";
import { Preview } from "./preview";
import { Push } from "./push";
import { Archive } from "./extra";
import { Sync } from "./sync";
import React, { useState, useEffect } from "react";
import { B, F, gold, blue, mix } from "./ui";
import { grades, forecast, id, today } from "./model";
import { db, restore, expandHistory } from "./store";
import { Inbox } from "./inbox";
import { inspectAttachment } from "./validate";
import { readFile } from "./extract";
import { reconcile, scheduleDiff } from "./schedule";
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function excel(d) {
  const E = (await import("exceljs")).default,
    w = new E.Workbook();
  for (const [name, rows] of Object.entries({
    Courses: [
      ["Code", "Subject", "Credits", "Forecast", "Posted"],
      ...d.courses.map((c) => [
        c.code,
        c.name,
        c.cr,
        forecast(d, c).grade,
        c.posted,
      ]),
    ],
    Scores: [
      ["Course", "Assessment", "Raw", "Max", "Weight"],
      ...d.courses.flatMap((c) =>
        c.marks.map((m) => [c.code, m.name, m.raw, m.max, m.weight]),
      ),
    ],
    Attendance: [
      ["Date", "Time", "Code", "Status"],
      ...d.sessions.map((s) => [
        s.date,
        s.start,
        s.code,
        s.status || "Pending",
      ]),
    ],
  })) {
    const sheet = w.addWorksheet(name);
    for (const row of rows)
      sheet.addRow(
        row.map((v) =>
          typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" + v : v,
        ),
      );
    sheet.columns.forEach((c) => (c.width = 23));
    sheet.getRow(1).font = { bold: true };
  }
  download(new Blob([await w.xlsx.writeBuffer()]), "Ledger.xlsx");
}
export function StudyTracker({ c, refresh }) {
  const [editing, setEditing] = useState("");
  const topics = c.topics;
  const [typingUnit, hold] = useState(null);
  const group = (t) =>
    (typingUnit?.id === t.id ? typingUnit.original : t.unit) || "Unassigned";
  const units = [...new Set(topics.map(group))];
  const legacyLinks = new Map(
    outline(c).flatMap((section) =>
      section.rows
        .filter((r) => r.record && !r.record.syllabusId)
        .map((r) => [r.record.id, r.id]),
    ),
  );

  const complete = topics.filter((t) => t.status === "Done").length;
  return (
    <section className="ice-tracker" aria-label="Study tracker">
      <h2 id="study-tracker" tabIndex={-1}>
        Study tracker
      </h2>
      <p aria-live="polite">
        {complete} / {topics.length} completed · Review and save to keep
        changes.
      </p>
      {units.map((unit) => {
        const items = topics.filter((t) => group(t) === unit);
        return (
          <details
            className="ice-unit"
            key={unit}
            open={items.some((t) => t.id === editing)}
          >
            <summary>
              {unit}{" "}
              <span>
                {items.filter((t) => t.status === "Done").length} /{" "}
                {items.length}
              </span>
            </summary>
            {items.map((t) => (
              <div
                className="ice-topic"
                id={"prep-" + t.id}
                tabIndex={-1}
                key={t.id}
              >
                <div className="ice-progress">
                  <b>{t.topic || "New topic"}</b>
                  <select
                    value={t.status || "Pending"}
                    aria-label={"Status · " + (t.topic || "New topic")}
                    onChange={(e) => {
                      t.status = e.target.value;
                      t.selfStudied = t.status === "Done";
                      refresh();
                    }}
                  >
                    {["Pending", "Learning", "Done"].map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                  <B
                    run={() => {
                      t.revision = today();
                      t.revised = true;
                      t.count = (Number(t.count) || 0) + 1;
                      refresh();
                    }}
                  >
                    Log revision
                  </B>
                </div>
                <StageControls
                  record={t}
                  topic={t.topic || "New topic"}
                  change={(key, value) => {
                    setStage(t, key, value);
                    refresh();
                  }}
                />
                <details className="ice-fields" open={editing === t.id}>
                  <summary>
                    Notes and details · {t.count || 0}{" "}
                    {Number(t.count) === 1 ? "revision" : "revisions"}
                    {t.revision ? " · " + t.revision : ""}
                  </summary>
                  <div className="row">
                    {[
                      "topic",
                      "unit",
                      "confidence",
                      "revision",
                      "count",
                      "reminder",
                      "notes",
                      "questions",
                    ].map((k) => (
                      <F
                        key={k}
                        o={t}
                        {...(k === "unit"
                          ? {
                              onFocus: () =>
                                hold({ id: t.id, original: t.unit }),
                              onBlur: () => hold(null),
                            }
                          : {})}
                        k={k}
                        type={
                          ["reminder", "revision"].includes(k)
                            ? "date"
                            : ["confidence", "count"].includes(k)
                              ? "number"
                              : ["notes", "questions"].includes(k)
                                ? "area"
                                : "text"
                        }
                        change={() => {
                          if (k === "topic" && legacyLinks.has(t.id))
                            t.syllabusId = legacyLinks.get(t.id);
                          if (k === "unit") setEditing(t.id);
                          refresh();
                        }}
                      />
                    ))}
                  </div>
                  <div className="row">
                    {c.files?.map((f) => (
                      <label key={f.id}>
                        <input
                          type="checkbox"
                          checked={t.documents?.includes(f.id) || false}
                          onChange={(e) => {
                            t.documents = e.target.checked
                              ? [...(t.documents || []), f.id]
                              : t.documents.filter((x) => x !== f.id);
                            refresh();
                          }}
                        />{" "}
                        Link {f.name}
                      </label>
                    ))}
                    <B
                      run={async () => {
                        if (
                          await ask(
                            "delete",
                            "Remove topic?",
                            "Remove topic",
                            "Remove this topic from the draft syllabus?",
                          )
                        ) {
                          c.topics = topics.filter((x) => x.id !== t.id);
                          refresh();
                        }
                      }}
                    >
                      Remove
                    </B>
                  </div>
                </details>
              </div>
            ))}
          </details>
        );
      })}
      <B
        run={() => {
          const topic = {
            id: id(),
            status: "Pending",
            confidence: 3,
            count: 0,
          };
          c.topics.push(topic);
          setEditing(topic.id);
          refresh();
        }}
      >
        Add topic
      </B>
    </section>
  );
}
export function Extras({ c, refresh }) {
  const [query, Q] = useState("");
  return (
    <>
      <h2 tabIndex={-1} id="course-vault">
        Document vault
      </h2>
      <p>Local draft · save the course to keep attachments.</p>
      <div className="row">
        <input
          type="file"
          aria-label="Attach document"
          accept=".png,.jpg,.jpeg,.pdf,.txt"
          onChange={async (e) => {
            let f = e.target.files[0];
            if (!f) return;
            const bytes = new Uint8Array(await f.slice(0, 5).arrayBuffer()),
              magic = Array.from(bytes).join(",");
            if (
              f.size > 8e6 ||
              !{
                "image/png": magic.startsWith("137,80,78,71"),
                "image/jpeg": magic.startsWith("255,216,255"),
                "application/pdf": magic.startsWith("37,80,68,70"),
                "text/plain": !bytes.includes(0),
              }[f.type]
            )
              return inform("Use an image, PDF or text under 8 MB");
            const url = await readFile(f);
            try {
              inspectAttachment(url);
            } catch {
              return inform("File contents do not match the selected type.");
            }
            (c.files ??= []).push({
              name: f.name,
              id: id(),
              url,
              kind: /lab/i.test(f.name)
                ? "Lab manual"
                : /exam|paper/i.test(f.name)
                  ? "Question paper"
                  : /formula/i.test(f.name)
                    ? "Formula sheet"
                    : "Notes",
            });
            refresh();
          }}
        />
        <input
          aria-label="Search files"
          placeholder="Search files"
          value={query}
          onChange={(e) => Q(e.target.value)}
        />
      </div>
      {c.files
        ?.filter((x) =>
          (x.name + x.kind).toLowerCase().includes(query.toLowerCase()),
        )
        .map((x) => (
          <article key={x.id}>
            <div className="row">
              <a href={x.url} download={x.name}>
                {x.name}
              </a>
              <F
                o={x}
                k="kind"
                options={[
                  "Slides",
                  "Notes",
                  "Question paper",
                  "Formula sheet",
                  "Results",
                  "Announcement",
                  "Lab manual",
                ]}
                change={refresh}
              />
              <B
                run={async () => {
                  if (
                    !(await ask(
                      "delete",
                      "Remove attachment?",
                      "Remove file",
                      "Remove " +
                        x.name +
                        " and its topic links from this draft?",
                    ))
                  )
                    return;
                  c.files = c.files.filter((y) => x !== y);
                  for (const t of c.topics)
                    if (t.documents)
                      t.documents = t.documents.filter((id) => id !== x.id);
                  refresh();
                }}
              >
                Remove
              </B>
            </div>
            <Preview file={x} />
          </article>
        ))}
    </>
  );
}
function Settings({ d, save }) {
  const [o, O] = useState(() => structuredClone(d)),
    [history, H] = useState([]);
  useEffect(() => {
    db.history
      .reverse()
      .toArray()
      .then((xs) => H(xs.filter((x) => x.data.uid === d.uid)))
      .catch((e) => inform(e.message));
    O(structuredClone(d));
  }, [d.rev]);
  const refresh = () => O({ ...o }),
    field = (k, l = k, type, options) => (
      <F key={k} o={o} {...{ k, l, type, options }} change={refresh} />
    );
  const num = (k, l) => field(k, l, "number"),
    check = (k, l) => field(k, l, "checkbox");
  return (
    <>
      <h2>Academic record</h2>
      <article>
        Editable inputs · prior points are estimates until transcript
        verification. Record repeat deductions in the course plan only once.
        <div className="row">
          {["name", "initials", "school", "dept", "semester"].map((k) =>
            field(k),
          )}
          {field("start", "Term starts", "date")}
          {field("classworkEndInclusive", "Classwork ends", "date")}
          {num("prior", "Prior credits")}
          {num("points", "Prior points")}
          {num("reported", "Reported CGPA")}
          {num("last", "Previous SGPA")}
          {num("degree", "Degree credits")}
          {field("loads", "Regular loads")}
          {num("post", "NPTEL posting term")}
          {field("substitution", "Replaced elective / term")}
          {num("target", "Graduation goal")}
          {num("placement", "Placement cutoff")}
          {num("internship", "Internship cutoff")}
        </div>
        <h3>Grade points</h3>
        <div className="row">
          {grades.map((g, i) => (
            <F key={g} k={i} type="number" o={o.map} l={g} change={refresh} />
          ))}
          {check("assume", "Assume A if untouched")}
        </div>
      </article>
      <h2>Attendance and reminders</h2>
      <article>
        Example rules · notifications run while Ledger is open. Times use
        Asia/Kolkata.
        <div className="row">
          {num("threshold", "Policy %")}
          {num("buffer", "Personal %")}
          {check("periods", "Count period units")}
          {field("odPolicy", "Approved OD", "text", [
            "Present",
            "Exclude",
            "Absent",
          ])}
          {field("medical", "Medical", "text", [
            "Exclude",
            "Present",
            "Absent",
          ])}
          {field("morning", "Briefing", "time")}
          {field("evening", "Check-in", "time")}
          {field("quiet", "Quiet from", "time")}
          {field("wake", "Quiet until", "time")}
          {check("after", "After last class")}
          {check("mute", "Mute reminders")}
          {check("notify", "Desktop reminders")}
          <B
            run={async () =>
              inform(
                "Permission · " +
                  ("Notification" in window
                    ? await Notification.requestPermission()
                    : "unsupported"),
                "Notification permission",
                "info",
              )
            }
          >
            Request permission
          </B>
        </div>
      </article>
      <h2>Paper and ink</h2>
      <div className="row">
        {field("paper", "Paper", "text", ["Grid", "Dots", "Blank"])}
        {num("density", "Grid px")}
        {check("dark", "Dark mode")}
        {check("reduceMotion", "Reduce motion")}
        {check("compact", "Compact")}
        {field("ink", "Ink", "color")}
        {field("ratio", "Yellow / blue", "range")}
        <B
          style={{
            background: mix(gold, blue, (o.ratio ?? 50) / 100),
            color: "#122e4b",
          }}
          run={() => {
            o.ink = mix(
              mix(gold, blue, (o.ratio ?? 50) / 100),
              "#122e4b",
              0.28,
            );
            refresh();
          }}
        >
          Mix with navy
        </B>
      </div>
      <B
        className="primary"
        run={() => {
          if (
            !o.start ||
            (o.classworkEndInclusive && o.start > o.classworkEndInclusive) ||
            ![o.threshold, o.buffer].every((x) => x > 0 && x <= 100) ||
            !o.name ||
            !(o.degree > 0 && o.prior >= 0 && o.points >= 0 && o.density > 0) ||
            o.map.some(
              (x, i) => !Number.isFinite(x) || x < 0 || (i && x > o.map[i - 1]),
            )
          )
            return inform("Check dates, grade mapping, thresholds and profile");
          try {
            if (
              ![o.prior, o.points, o.post, o.degree, o.semester].every(
                Number.isFinite,
              ) ||
              o.semester < 1 ||
              o.post < 1 ||
              o.points < 0 ||
              o.prior < 0 ||
              !o.name.trim()
            )
              throw Error("Enter valid transcript values");
            const next =
              o.start !== d.start ||
              o.classworkEndInclusive !== d.classworkEndInclusive
                ? reconcile(o, today())
                : o;
            const edits = scheduleDiff(d.sessions, next.sessions);
            const commit = () => save(next, "Settings");
            if (edits.length)
              ask(
                "save",
                "Reconcile affected classes?",
                "Save settings",
                edits.join("\n"),
                { commit },
              );
            else commit();
          } catch (e) {
            inform(e.message);
          }
        }}
      >
        Save settings
      </B>
      <Archive {...{ d, save }} />
      <Push d={d} />
      <Sync {...{ d, save }} />
      <h2>Private local storage</h2>
      <article>
        <div className="row">
          <B
            run={() =>
              download(
                new Blob([JSON.stringify(d)], { type: "application/json" }),
                "Ledger-" + today() + ".json",
              )
            }
          >
            Export JSON
          </B>
          <B run={() => excel(d).catch((e) => inform(e.message))}>Excel</B>
          <B run={() => print()}>Print / PDF</B>
          <label>
            Restore backup
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  let f = e.target.files[0];
                  if (f.size > 8e7) throw Error("File too large");
                  const x = restore(JSON.parse(await f.text()));
                  await ask(
                    "restore",
                    "Restore backup?",
                    "Restore backup",
                    "Replace this workspace with the selected backup? Export current changes first.",
                    { commit: () => save(x, "Restore") },
                  );
                } catch (e) {
                  inform(e.message);
                }
              }}
            />
          </label>
          <B
            run={async () => {
              if (
                await ask(
                  "delete",
                  "Delete workspace?",
                  "Delete workspace",
                  "Type DELETE to remove local records and history.",
                  {
                    initial: "",
                    required: "DELETE",
                    loading: "Deleting…",
                    commit: () => db.delete(),
                  },
                )
              )
                location.reload();
            }}
          >
            Delete workspace
          </B>
        </div>
      </article>
      <details>
        <summary>Version history · {history.length}</summary>
        {history.map((h) => (
          <p key={h.seq}>
            {h.date} {h.label}{" "}
            <B
              run={async () => {
                await ask(
                  "restore",
                  "Restore revision?",
                  "Restore revision",
                  "Replace the current record with revision " + h.seq + "?",
                  {
                    commit: async () =>
                      save(await expandHistory(h), "Rollback"),
                  },
                );
              }}
            >
              Restore #{h.seq}
            </B>
          </p>
        ))}
      </details>
    </>
  );
}
export function Tools(props) {
  return props.page === "Settings" ? (
    <Settings {...props} />
  ) : (
    <Inbox {...props} />
  );
}
