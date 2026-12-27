import { ask, inform } from "./dialogs";
import React, { useState } from "react";
import { B, F } from "./ui";
import { Extract } from "./extract";
import { id, today } from "./model";
import {
  reconcile,
  scheduleDiff,
  days,
  validDate,
  add,
  day,
  covers,
} from "./schedule";

export async function calendarSave(
  d,
  events,
  from,
  save,
  action = "Change calendar",
) {
  try {
    if (!validDate(from) || from < today())
      throw Error("Choose today or later for the class changes.");
    const next = reconcile({ ...d, events }, from);
    const diff = scheduleDiff(d.sessions, next.sessions);
    return await ask(
      action === "Remove event" ? "delete" : "import",
      "Review calendar changes",
      action.startsWith("Add ") ? "Add event" : action,
      [
        action + "?",
        "Class changes from " + from,
        ...(diff.length ? diff : ["No class changes"]),
      ].join("\n"),
      { commit: () => save(next, "Calendar revision") },
    );
  } catch (e) {
    inform(e.message);
    return false;
  }
}
const kinds = [
  "holiday",
  "festival",
  "Substitution",
  "assessment",
  "compensation",
  "labFinal",
  "theoryFinal",
  "Personal",
  "Exam",
  "Deadline",
  "project",
  "faculty",
  "supplementary",
  "term",
  "admin",
  "meeting",
];
function eventShape(line) {
  const dates = line.match(/\b\d{4}-\d\d-\d\d\b/g) || [];
  const kind =
    kinds.find((k) => line.toLowerCase().includes(k.toLowerCase())) || "admin";
  return {
    title: line
      .replace(/\b\d{4}-\d\d-\d\d\b/g, "")
      .replace(/^\s*(to|[–-])+\s*/i, "")
      .trim(),
    source: line,
    id: id(),
    start: dates[0] || "",
    endInclusive: dates[1] || dates[0] || "",
    kind,
  };
}
function valid(e) {
  return (
    e.title?.trim() &&
    validDate(e.start) &&
    validDate(e.endInclusive) &&
    e.endInclusive >= e.start &&
    (e.kind !== "Substitution" || days.includes(e.weekday))
  );
}
function EventInputs({ e, refresh }) {
  return (
    <div className="row">
      <F o={e} k="title" l="Event" change={refresh} />
      <F o={e} k="start" l="From" type="date" change={refresh} />
      <F o={e} k="endInclusive" l="Through" type="date" change={refresh} />
      <F
        o={e}
        k="kind"
        l="Category"
        options={[...new Set([...kinds, e.kind])]}
        change={() => {
          if (e.kind !== "Substitution") e.weekday = "";
          refresh();
        }}
      />
      {e.kind === "Substitution" && (
        <F
          o={e}
          k="weekday"
          l="Follow timetable for"
          options={["", ...days]}
          change={refresh}
        />
      )}
    </div>
  );
}
function Import({ d, save, from }) {
  const [source, S] = useState(""),
    [draft, D] = useState([]);
  async function submit() {
    const updates = [...d.events];
    for (const x of draft) {
      if (!valid(x))
        return inform(
          "Resolve missing titles, dates or substitute weekdays before approving.",
        );
      const existing = updates.find(
        (e) =>
          e.title.toLowerCase() === x.title.toLowerCase() && e.kind === x.kind,
      );
      if (
        existing &&
        existing.start === x.start &&
        existing.endInclusive === x.endInclusive &&
        existing.weekday === x.weekday
      )
        continue;
      const choice = existing
        ? await ask(
            "warning",
            "Conflicting event",
            "Replace event",
            "Replace " +
              existing.title +
              " (" +
              existing.start +
              ") with " +
              x.start +
              "?",
            { alternative: "Keep both" },
          )
        : "both";
      if (!choice) return;
      if (choice === true)
        updates[updates.indexOf(existing)] = {
          ...existing,
          ...x,
          id: existing.id,
        };
      else updates.push(x);
    }
    if (await calendarSave(d, updates, from, save, "Save reviewed events")) {
      D([]);
      S("");
    }
  }
  return (
    <article>
      <h3>Review academic dates</h3>
      <Extract onText={S} />
      <textarea
        aria-label="Calendar text"
        placeholder="YYYY-MM-DD to YYYY-MM-DD event"
        value={source}
        onChange={(e) => S(e.target.value)}
      />
      <B
        disabled={!source.trim()}
        run={() =>
          D(
            source
              .split("\n")
              .filter((x) => x.trim())
              .map(eventShape),
          )
        }
      >
        Review event dates
      </B>
      {draft.map((e) => (
        <article key={e.id}>
          <b>Unverified · {e.source}</b>
          <EventInputs e={e} refresh={() => D([...draft])} />
          <B run={() => D(draft.filter((x) => x !== e))}>Discard entry</B>
        </article>
      ))}
      {draft.length > 0 && <B run={submit}>Approve reviewed entries</B>}
    </article>
  );
}
export function EventEditor({ d, save }) {
  const [e, E] = useState(null),
    [from, A] = useState(today()),
    [importing, I] = useState(false);
  async function commit(remove) {
    if (!remove && !valid(e))
      return inform("Check event name, dates and substitute timetable.");
    const events = remove
      ? d.events.filter((x) => x.id !== e.id)
      : d.events.map((x) => (x.id === e.id ? e : x));
    if (
      await calendarSave(
        d,
        events,
        from,
        save,
        remove ? "Remove event" : "Revise event",
      )
    )
      E(null);
  }
  return (
    <details>
      <summary>
        Review or edit calendar source · {d.events.length} entries
      </summary>
      <p>
        {d.source} · Institute working day numbers do not determine attendance.
        Assessment windows require timetable review.
      </p>
      <div className="row">
        <label>
          Reconcile classes from
          <input
            type="date"
            min={today()}
            value={from}
            onChange={(x) => A(x.target.value)}
          />
        </label>
        <label>
          Calendar entry
          <select
            aria-label="Calendar entry"
            value={e?.id || ""}
            onChange={(x) =>
              E(structuredClone(d.events.find((r) => r.id === x.target.value)))
            }
          >
            <option value="">Choose event</option>
            {d.events.map((x) => (
              <option key={x.id} value={x.id}>
                {x.start} {x.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {e && (
        <>
          <EventInputs e={e} refresh={() => E({ ...e })} />
          <B run={() => commit(false)}>Review changes</B>{" "}
          <B run={() => commit(true)}>Remove event</B>
        </>
      )}
      <div className="row">
        <B aria-expanded={importing} run={() => I(!importing)}>
          Import calendar
        </B>
      </div>
      {importing && <Import {...{ d, save, from }} />}
    </details>
  );
}
export function DateGrid({
  start,
  end,
  date,
  events,
  sessions,
  tasks,
  pick,
  view,
}) {
  const cells = [];
  for (let x = start; x <= end; x = add(x, 1)) cells.push(x);
  const offset = days.indexOf(day(start));
  return (
    <section className={"dates " + view} aria-label={view + " calendar"}>
      {days.map((x) => (
        <span className="small" key={x}>
          {x}
        </span>
      ))}
      {cells.map((x, i) => {
        const e = events.filter((r) => covers(r, x)),
          s = sessions.filter(
            (r) => r.date === x && !["Cancelled", "Moved"].includes(r.status),
          ),
          t = tasks.filter((r) => r.date === x);
        const labels = [
          ...e.map((r) => r.title),
          ...s.map((r) => r.start + " " + r.code),
          ...t.map((r) => r.title),
        ];
        return (
          <B
            key={x}
            style={i ? {} : { gridColumnStart: 1 + offset }}
            aria-label={x + " · " + (labels.join(", ") || "No entries")}
            aria-pressed={x === date}
            aria-current={x === today() ? "date" : undefined}
            run={() => pick(x)}
          >
            <b>{Number(x.slice(-2))}</b>
            <span className="entries">
              {labels.slice(0, view === "Month" ? 2 : 8).map((a, k) => (
                <span key={k}>{a}</span>
              ))}
              {labels.length > (view === "Month" ? 2 : 8) && (
                <span>+{labels.length - (view === "Month" ? 2 : 8)} more</span>
              )}
            </span>
            <span className="compact-count">{labels.length || "–"}</span>
          </B>
        );
      })}
    </section>
  );
}
