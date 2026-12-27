import { ask, inform } from "./dialogs";
import React, { useState } from "react";
import { B, F } from "./ui";
import { today } from "./model";
import { Session, Evidence } from "./session";
import {
  selectedAt,
  path,
  stats,
  clock,
  elapsed,
  compare,
  endForecast,
} from "./schedule";
const pct = (x) => (x === null ? "Unknown" : x.toFixed(1) + "%");
export const list = (d, c) => d.sessions.filter((s) => s.cid === c.id);
const asOf = () => ({ date: today(), time: clock() });
export const riskCount = (d) =>
  d.courses.filter((c) => {
    const p = stats(list(d, c), d, false, asOf()).pct;
    return !c.deleted && p !== null && p < d.threshold;
  }).length;
export function Register({ d, save }) {
  const [range, A] = useState({
      from: today(),
      through: today(),
      start: "",
      end: "",
      event: "Pragyan ESI",
    }),
    [skip, S] = useState([]),
    [evidence, E] = useState("");
  const valid =
    range.from &&
    range.through &&
    (range.from < range.through ||
      (range.from === range.through &&
        (range.start || "00:00") < (range.end || "24:00")));
  const candidates = valid
    ? d.sessions
        .filter((s) => selectedAt(s, range) && (!s.status || s.status === "OD"))
        .sort(compare)
    : [];
  const chosen = candidates.filter((s) => !skip.includes(s.id));
  const pending = chosen.filter((s) => !s.status);
  const misses = new Set(pending.map((s) => s.id));
  const setRange = (patch) => {
    A({ ...range, ...patch });
    S([]);
    E("");
  };
  function bulk(action) {
    const selected =
      action === "Requested"
        ? pending
        : chosen.filter((s) => s.status === "OD");
    if (!selected.length) return;
    if (!range.event.trim()) return inform("Name the event.");
    ask(
      "attendance",
      "Review OD decisions",
      action === "Withdraw" ? "Withdraw OD" : "Record " + action,
      "Record " +
        action +
        " for these " +
        selected.length +
        " classes?\n" +
        selected.map((s) => [s.date, s.start, s.code].join(" ")).join("\n"),
      {
        commit: () =>
          save(
            {
              ...d,
              sessions: d.sessions.map((s) => {
                if (!selected.includes(s)) return s;
                const record = {
                  ...s,
                  manual: true,
                  status: action === "Withdraw" ? "" : "OD",
                  od: action === "Withdraw" ? "" : action,
                  event: s.event || range.event,
                };
                if (evidence && action !== "Withdraw")
                  record.evidence = evidence;
                return record;
              }),
            },
            "OD · " + action,
          ),
      },
    );
  }
  return (
    <>
      <p>
        Example thresholds · edit in Settings. Pending entries and future OD do
        not count toward conducted classes.
      </p>
      <h2>Absence simulator and OD</h2>
      <div className="row">
        <label>
          Use event dates
          <select
            value=""
            onChange={(ev) => {
              const e = d.events.find((x) => x.id === ev.target.value);
              if (e)
                setRange({
                  from: e.start,
                  through: e.endInclusive,
                  start: e.time || "",
                  end: e.until || "",
                  event: e.title,
                });
            }}
          >
            <option value="">Choose an event</option>
            {d.events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.start} {e.title}
              </option>
            ))}
          </select>
        </label>
        {Object.keys(range).map((k) => (
          <F
            key={k}
            k={k}
            o={range}
            type={
              k === "event"
                ? "text"
                : ["from", "through"].includes(k)
                  ? "date"
                  : "time"
            }
            change={() => {
              A({ ...range });
              S([]);
            }}
          />
        ))}
      </div>
      {!valid ? (
        <p role="alert">Check the dates and times of the absence.</p>
      ) : (
        <>
          <p>
            Start and end times apply to the first and last day. Select affected
            classes. OD requests stay local.
          </p>
          {candidates.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                checked={!skip.includes(s.id)}
                onChange={(e) =>
                  S(
                    e.target.checked
                      ? skip.filter((x) => x !== s.id)
                      : [...skip, s.id],
                  )
                }
              />
              {s.date} {s.start}–{s.end} · {s.code} {s.od}
            </label>
          ))}
          {!candidates.length ? (
            <p>No unmarked or OD classes overlap these dates.</p>
          ) : (
            <div className="row">
              <Evidence onFile={E} />
              {evidence && <b>Evidence ready</b>}
              <B disabled={!pending.length} run={() => bulk("Requested")}>
                Request OD locally ({pending.length})
              </B>
              {chosen.some((s) => s.status === "OD") &&
                ["Approved", "Rejected", "Withdraw"].map((x) => (
                  <B key={x} run={() => bulk(x)}>
                    {x} · selected OD
                  </B>
                ))}
            </div>
          )}
        </>
      )}
      <div className="row">
        <F
          o={{ partialRate: d.partialRate ?? 0.5 }}
          k="partialRate"
          l="Default partial fraction"
          type="number"
          min={0}
          max={1}
          step={0.05}
          change={(v) => {
            if (Number.isFinite(v) && v >= 0 && v <= 1)
              save({ ...d, partialRate: v }, "Partial credit default");
          }}
        />
      </div>
      {!d.courses.some((c) => !c.deleted) && (
        <p>
          Add a course and confirm a timetable to see attendance projections.
        </p>
      )}
      {d.courses
        .filter((c) => !c.deleted)
        .map((c) => {
          const rows = list(d, c),
            now = asOf(),
            r = stats(rows, d, false, now),
            future = rows
              .filter((s) => !s.status && !elapsed(s, now.date, now.time))
              .sort(compare);
          const allMissed = new Set(future.map((s) => s.id));
          const low = endForecast(rows, d, now, d.threshold, allMissed);
          const high = endForecast(rows, d, now, d.threshold, new Set(), true);
          const trip = endForecast(rows, d, now, d.threshold, misses);
          const approved = endForecast(rows, d, now, d.threshold, misses, true);
          return (
            <article key={c.id}>
              <h2>
                {c.name} · {pct(r.pct)}
              </h2>
              <b>
                {r.attended} / {r.total} conducted · {r.pending} pending{" "}
                {d.periods ? "periods" : "sessions"}
              </b>
              <p>
                End range {pct(low.pct)} – {pct(high.pct)} · Miss selected
                future classes and attend the rest. Pending OD denied →{" "}
                {pct(trip.pct)} · approved → {pct(approved.pct)}
              </p>
              {[d.threshold, d.buffer].map((t, i) => {
                const p = path(r, t, future, d),
                  breach = endForecast(rows, d, now, t, misses).first;
                return (
                  <p key={i}>
                    {t}% {i ? "personal" : "policy"} · Safe to miss next{" "}
                    {p.safe} classes · Consecutive classes for recovery{" "}
                    {p.recover}
                    {breach ? " · First projected breach " + breach : ""}
                  </p>
                );
              })}
              <small>
                Advice uses upcoming whole, unmarked classes in order.
                Unanswered past sessions stay outside the calculation.
              </small>
            </article>
          );
        })}
      <h2>OD records</h2>
      {!d.sessions.some((s) => s.status === "OD") && (
        <p>No OD requests recorded.</p>
      )}
      {d.sessions
        .filter((s) => s.status === "OD")
        .map((s) => (
          <Session key={s.id + s.od} {...{ s, d, save }} />
        ))}
    </>
  );
}
