import { ask, inform } from "./dialogs";
import React, { useState, useEffect } from "react";
import { B, F, mix, colors } from "./ui";
import { id, today } from "./model";
import {
  day,
  add,
  days,
  covers,
  overlap,
  active,
  elapsed,
  clock,
  interval,
  bulkDecision,
} from "./schedule";
import { EventEditor, DateGrid, calendarSave } from "./events";
import { Exam } from "./extra";
import { Timetable } from "./timetable";
import { Register } from "./register";
export { riskCount } from "./register";
import { Session } from "./session";
import "./calendar.css";
export function Daily({ d, page, save, go, open }) {
  const cal = page === "Calendar",
    [o, O] = useState({
      date: cal && today() < d.start ? d.start : today(),
      context: false,
      units: 1,
      view: cal ? "Month" : "Day",
      title: "",
      endInclusive: "",
      kind: "Task",
      weekday: "",
      code: "",
      start: "",
      end: "",
    }),
    refresh = () => O({ ...o }),
    f = (k, type, options) => (
      <F key={k} k={k} o={o} type={type} options={options} change={refresh} />
    );
  const [, tick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(iv);
  }, []);
  if (page === "Attendance")
    return (
      <section className="dailyForm">
        <Register {...{ d, save }} />
      </section>
    );
  const date = o.date || today(),
    start =
      o.view === "Month"
        ? date.slice(0, 7) + "-01"
        : o.view === "Week"
          ? add(date, -days.indexOf(day(date)))
          : date,
    end =
      o.view === "Day"
        ? date
        : o.view === "Week"
          ? add(start, 6)
          : add(
              new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7), 1))
                .toISOString()
                .slice(0, 10),
              -1,
            );
  const eligible = d.sessions.filter(
    (s) => s.date === date && !s.status && elapsed(s, today(), clock()),
  );
  function bulk(status) {
    ask(
      "attendance",
      "Confirm attendance",
      "Mark " + status,
      status + " for " + eligible.length + " finished classes?",
      {
        commit: () =>
          save(
            {
              ...d,
              sessions: bulkDecision(
                d.sessions,
                date,
                today(),
                clock(),
                status,
              ),
            },
            "Check-in · " + status,
          ),
      },
    );
  }
  const next = d.sessions
    .filter((s) => !s.status && !elapsed(s, today(), clock()))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0];
  const deadlines = d.courses
    .filter((c) => !c.deleted)
    .flatMap((c) =>
      c.marks
        .filter((m) => m.date && m.raw === "")
        .map((m) => ({ id: m.id, title: c.code + " " + m.name, date: m.date })),
    );
  const eventsVisible = d.events.filter(
    (e) =>
      o.context ||
      !/(faculty|supplementary|project)/i.test(e.kind + " " + e.title),
  );
  function navigate(n) {
    const dest =
      o.view === "Week"
        ? add(date, 7 * n)
        : o.view === "Month"
          ? n > 0
            ? add(end, 1)
            : add(start, -1)
          : add(date, n);
    O({ ...o, date: dest });
  }
  return (
    <section className="dailyForm">
      {cal ? (
        <>
          <Timetable {...{ d, save }} />
          <EventEditor {...{ d, save }} />
        </>
      ) : (
        <>
          <p>
            Next ·{" "}
            {next
              ? [next.date, next.start, next.code, next.room].join(" ")
              : "No class scheduled"}
          </p>
          <B run={() => go("Calendar")}>Weekly timetable</B>{" "}
          <B run={() => go("Courses")}>Enter marks</B>
        </>
      )}
      <Exam {...{ d, save, open }} />
      <div className="row">
        {f("date", "date")}
        {cal && f("view", "text", ["Day", "Week", "Month"])}
        <B run={() => navigate(-1)}>Previous {o.view.toLowerCase()}</B>
        <B run={() => navigate(1)}>Next {o.view.toLowerCase()}</B>
        <B run={() => O({ ...o, date: today() })}>Jump to today</B>
        <F
          o={o}
          k="context"
          l="Show contextual events"
          type="checkbox"
          change={refresh}
        />
      </div>
      {cal && o.view !== "Day" && (
        <DateGrid
          start={start}
          end={end}
          date={date}
          events={eventsVisible}
          sessions={d.sessions}
          tasks={[...d.tasks, ...deadlines]}
          view={o.view}
          pick={(x) => O({ ...o, date: x })}
        />
      )}
      <details>
        <summary>Add task, event, extra class or substitution</summary>
        <div className="row">
          {f("kind", "text", [
            "Task",
            "Personal",
            "Exam",
            "holiday",
            "festival",
            "Substitution",
            "Extra class",
          ])}
          {o.kind === "Extra class" ? (
            <>
              <F o={o} k="title" l="Room" change={refresh} />
              {f("units", "number")}
            </>
          ) : (
            f("title")
          )}
          {!["Task", "Extra class"].includes(o.kind) &&
            f("endInclusive", "date")}
          {f("start", "time")}
          {f("end", "time")}
          {o.kind === "Substitution" && f("weekday", "text", ["", ...days])}
          {o.kind === "Extra class" &&
            f("code", "text", ["", ...d.courses.map((c) => c.code)])}
          <B
            run={async () => {
              if (o.kind === "Extra class") {
                const c = d.courses.find((x) => x.code === o.code);
                if (
                  !c ||
                  c.deleted ||
                  !interval(o) ||
                  !(Number.isInteger(o.units) && o.units >= 1)
                )
                  return inform("Choose course and valid times");

                const extra = {
                  id: id(),
                  cid: c.id,
                  date,
                  start: o.start,
                  end: o.end,
                  room: o.title,
                  code: c.code,
                  manual: true,
                  units: o.units,
                  extra: true,
                  status: "",
                };
                const commit = () =>
                  save(
                    { ...d, sessions: [...d.sessions, extra] },
                    "Extra class",
                  );
                if (
                  !(await (d.sessions.some((x) => overlap({ ...o, date }, x))
                    ? ask(
                        "warning",
                        "Class overlap",
                        "Keep both",
                        "This overlaps an existing class. Keep both?",
                        { commit },
                      )
                    : commit()))
                )
                  return;
              } else if (!o.title || (o.endInclusive && o.endInclusive < date))
                return inform("Check title and dates");
              else if (o.kind === "Task")
                save(
                  {
                    ...d,
                    tasks: [
                      ...d.tasks,
                      {
                        id: id(),
                        date,
                        title: o.title,
                        start: o.start,
                        end: o.end,
                      },
                    ],
                  },
                  "Task",
                );
              else {
                if (o.kind === "Substitution" && !o.weekday)
                  return inform("Choose the timetable weekday.");
                const entry = {
                  id: id(),
                  start: date,
                  endInclusive: o.endInclusive || date,
                  kind: o.kind,
                  title: o.title,
                  weekday: o.kind === "Substitution" ? o.weekday : "",
                  time: o.start,
                  until: o.end,
                };
                if (
                  !(await calendarSave(
                    d,
                    [...d.events, entry],
                    today(),
                    save,
                    "Add " + entry.title,
                  ))
                )
                  return;
              }
              O({ ...o, title: "" });
            }}
          >
            Add on {date}
          </B>
        </div>
      </details>
      {!cal && (
        <>
          <h2>Daily check-in</h2>
          {eligible.length ? (
            <div className="row">
              <B run={() => bulk("Present")}>Attended all</B>
              <B run={() => bulk("Cancelled")}>All cancelled</B>
              <B run={() => save({ ...d, snooze: Date.now() + 3600000 })}>
                Remind later
              </B>
              Mark individually below
            </div>
          ) : (
            <p>No unanswered finished classes on this date.</p>
          )}
          {[
            ...new Set(
              d.sessions
                .filter((s) => !s.status && s.date < today())
                .map((s) => s.date),
            ),
          ].map((x) => (
            <B key={x} run={() => O({ ...o, date: x })}>
              Review {x}
            </B>
          ))}
        </>
      )}
      {[date].map((x) => {
        const events = eventsVisible.filter((e) => covers(e, x)),
          slots = d.sessions
            .filter((s) => s.date === x)
            .sort((a, b) => a.start.localeCompare(b.start)),
          tasks = [...d.tasks, ...deadlines].filter(
            (t) => t.date === x || (!cal && t.date < x && !t.done),
          );
        return (
          <article key={x}>
            <b>
              {day(x)}&emsp;{x}&emsp;
              {d.cumulativeWorkingDayByDate?.[x] &&
                "Institute day " + d.cumulativeWorkingDayByDate[x]}
            </b>
            {!events.length && !slots.length && !tasks.length && (
              <p>No classes, work or events scheduled for this date.</p>
            )}
            {events.map((e) => (
              <p key={e.id}>
                <mark
                  style={{
                    background:
                      events.length > 1
                        ? mix(colors["--yellow"], colors["--blue"], 0.5)
                        : colors["--yellow"],
                  }}
                >
                  {e.kind}
                </mark>{" "}
                {e.title} {e.time} {e.asteriskOnSource && "* Verify source"}{" "}
                {[
                  "assessment",
                  "compensation",
                  "labFinal",
                  "theoryFinal",
                ].includes(e.kind) &&
                  " · Review timetable, paper dates pending"}{" "}
                {e.start === x &&
                  Math.round((Date.parse(x) - Date.parse(today())) / 86400000) +
                    " days"}
              </p>
            ))}
            {tasks.map((t) => (
              <p key={t.id}>
                {d.tasks.includes(t) && (
                  <input
                    type="checkbox"
                    aria-label={t.title}
                    checked={!!t.done}
                    onChange={() => {
                      save(
                        {
                          ...d,
                          tasks: d.tasks.map((x) =>
                            x.id === t.id ? { ...x, done: !t.done } : x,
                          ),
                        },
                        "Task completion",
                      );
                    }}
                  />
                )}{" "}
                {t.date} {t.start} {t.title}
              </p>
            ))}
            {slots.map((s, i) => (
              <React.Fragment key={s.id}>
                {i > 0 &&
                  active(s) &&
                  active(slots[i - 1]) &&
                  slots[i - 1].end < s.start && (
                    <small>
                      Free {slots[i - 1].end} – {s.start}
                    </small>
                  )}
                <div className="interval">
                  <span>
                    {s.start}–{s.end}
                  </span>
                  <Session
                    key={s.status + "-" + s.od + "-" + s.date + "-" + s.start}
                    {...{ s, d, save }}
                  />
                </div>
              </React.Fragment>
            ))}
          </article>
        );
      })}
      {d.sessions.some((s) => s.status === "Moved" && !s.to) && (
        <h2>Pending reschedules</h2>
      )}
      {d.sessions
        .filter((s) => s.status === "Moved" && !s.to)
        .map((s) => (
          <Session key={s.id} {...{ s, d, save }} />
        ))}
    </section>
  );
}
