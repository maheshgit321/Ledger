import { ask, inform } from "./dialogs";
import React, { useState } from "react";
import { B, F } from "./ui";
import { readFile } from "./extract";
import { inspectAttachment } from "./validate";
import { today } from "./model";
import {
  day,
  interval,
  clock,
  elapsed,
  overlap,
  move,
  revise,
  templatesAt,
  scheduleDiff,
} from "./schedule";
export function Evidence({ onFile }) {
  return (
    <label>
      OD evidence
      <input
        type="file"
        accept=".jpg,.jpeg,.png,.pdf"
        onChange={async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          try {
            if (
              f.size > 5e6 ||
              !["application/pdf", "image/png", "image/jpeg"].includes(f.type)
            )
              throw Error();
            const url = await readFile(f);
            inspectAttachment(url);
            onFile(url);
          } catch {
            inform("Choose a valid JPG, PNG or PDF under 5 MB.");
          }
        }}
      />
    </label>
  );
}
export function Session({ s, d, save }) {
  const [o, O] = useState(() => ({
      ...s,
      partial: s.partial ?? d.partialRate ?? 0.5,
      od: s.od || "Requested",
      scope: "Once",
    })),
    [edit, E] = useState(false);
  const done = elapsed(s, today(), clock()),
    change = () => O({ ...o });
  function patch(values, label) {
    return save(
      {
        ...d,
        sessions: d.sessions.map((x) =>
          x.id === s.id ? { ...x, ...values, manual: true } : x,
        ),
      },
      label,
    );
  }
  function set(status) {
    if (!done && ["Present", "Absent", "Medical", "Partial"].includes(status))
      return;
    if (
      status === "Partial" &&
      (!Number.isFinite(o.partial) || o.partial < 0 || o.partial > 1)
    )
      return inform("Enter a partial fraction from 0 to 1.");
    const commit = () =>
      patch(
        {
          status,
          od: status === "OD" ? o.od : "",
          partial: o.partial,
          change: status === "Cancelled" ? "Cancelled" : "",
          decision: ["Cancelled", ""].includes(status) ? "" : status,
        },
        "Attendance · " + (status || "Pending"),
      );
    if (s.status && s.status !== status)
      return ask(
        "attendance",
        "Change attendance?",
        "Update attendance",
        "Replace " + s.status + " with " + (status || "pending") + "?",
        { commit },
      );
    return commit();
  }
  const slots = templatesAt(d, s.date);
  const recurring = slots.find(
    (t) =>
      (s.slotId && s.slotId === t.slotId) ||
      (t.code === s.code && t.start === s.start && t.weekday === day(s.date)),
  );
  async function reschedule() {
    try {
      if (o.date && !interval(o)) throw Error("Check times.");
      if (o.scope === "This and following") {
        if (!o.date || o.date < s.date || !recurring || s.date < today())
          throw Error("Choose a future date for the recurring change.");
        const revision = slots.map((t) =>
          t !== recurring
            ? t
            : {
                ...t,
                weekday: day(o.date),
                start: o.start,
                end: o.end,
                room: o.room,
                startsOn: o.date,
              },
        );
        const next = revise(d, revision, s.date);
        if (
          next.sessions.some(
            (x) => x.date >= s.date && next.sessions.some((y) => overlap(x, y)),
          )
        )
          throw Error(
            "Recurring change overlaps another class. Choose a different time.",
          );
        const diff = scheduleDiff(d.sessions, next.sessions);
        if (!diff.length)
          throw Error(
            "No dates changed. Check holidays and the selected weekday.",
          );
        if (
          !(await ask(
            "attendance",
            "Review recurring move",
            "Move classes",
            "Change the weekly slot from " +
              s.date +
              " until the next timetable revision?\n" +
              diff.join("\n"),
            { commit: () => save(next, "Recurring timetable change") },
          ))
        )
          return;
      } else {
        const sessions = move(d.sessions, s, {
          date: o.date,
          start: o.start,
          end: o.end,
          room: o.room || "",
        });
        const commit = () => save({ ...d, sessions }, "Move");
        const conflicts = o.date
          ? sessions.filter((x) => overlap(sessions.at(-1), x))
          : [];
        if (
          !(await (conflicts.length
            ? ask(
                "warning",
                "Class overlap",
                "Keep both",
                "Overlaps " +
                  conflicts.map((x) => x.code + " " + x.start).join(", ") +
                  ". Keep both?",
                { commit },
              )
            : commit()))
        )
          return;
      }
      E(false);
    } catch (e) {
      inform(e.message);
    }
  }
  return (
    <article>
      <div className="sessionControls">
        <b>
          {s.date} · {s.start}–{s.end} · {s.code}
        </b>{" "}
        {s.room} {d.periods && " · " + (s.units || 1) + " periods"}{" "}
        {s.parent && " · Make-up"}
        <span className="decision" data-decision={s.status || "Pending"}>
          {s.status || "Pending"}
        </span>
        {s.status === "Moved" && " → " + (s.to || "Undecided")}
      </div>
      <div className="row">
        {s.status !== "Moved" && (
          <>
            {done &&
              ["Present", "Absent", "Medical", "Partial"].map((x) => (
                <B key={x} aria-pressed={s.status === x} run={() => set(x)}>
                  {x}
                </B>
              ))}
            {done && (
              <F
                o={o}
                k="partial"
                type="number"
                min="0"
                max="1"
                step="0.05"
                l="Partial fraction 0–1"
                change={change}
              />
            )}
            <B run={() => set("Cancelled")}>Cancelled</B>
            {s.status && <B run={() => set("")}>Pending</B>}
            <B run={() => set("OD")}>OD</B>
            {s.status === "OD" && (
              <>
                <b>{s.event}</b>
                <F
                  o={o}
                  k="od"
                  l="OD decision"
                  options={["Requested", "Approved", "Rejected"]}
                  change={() => {
                    change();
                    set("OD");
                  }}
                />
                <Evidence
                  onFile={(evidence) => patch({ evidence }, "OD evidence")}
                />
                {s.evidence && (
                  <a href={s.evidence} download="evidence">
                    Evidence
                  </a>
                )}
              </>
            )}
          </>
        )}
        <B
          run={() => {
            O({ ...o, ...s, date: s.status === "Moved" ? s.to || "" : s.date });
            E(!edit);
          }}
          aria-expanded={edit}
        >
          Reschedule
        </B>
      </div>
      {edit && (
        <div className="row">
          {["date", "start", "end", "room"].map((k) => (
            <F
              key={k}
              o={o}
              k={k}
              type={k === "date" ? "date" : k === "room" ? "text" : "time"}
              change={change}
            />
          ))}
          {recurring && !s.manual && !s.status && s.date >= today() && (
            <F
              o={o}
              k="scope"
              l="Change"
              options={["Once", "This and following"]}
              change={change}
            />
          )}
          <B run={reschedule}>
            {o.scope === "Once"
              ? "Move once · clear date if undecided"
              : "Review recurring move"}
          </B>
        </div>
      )}
    </article>
  );
}
