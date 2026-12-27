import React, { useRef, useState, useContext } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Readout, Grade, Reduced } from "./navigation";
import { transcript } from "./model";
gsap.registerPlugin(useGSAP);
import { grades, gp, goal, forecast, counted, totals, today } from "./model";
import { sum } from "./engine";
import * as spectral from "spectral.js";
export const B = ({ run, children, ...props }) => (
  <button type="button" onClick={run} {...props}>
    {children}
  </button>
);
export function F({ o, k, l = k, type, options, change, ...props }) {
  const v = o[k] ?? "";
  type = type || (typeof v === "number" ? "number" : "text");
  const args = {
    value: v,
    onChange: (e) => {
      let n = e.target.value;
      if (type === "number" && n !== "") n = Number(n);
      if (type === "checkbox") n = e.target.checked;
      o[k] = n;
      change?.(n);
    },
    ...props,
  };
  return (
    <label>
      {l}
      {options ? (
        <select {...args}>
          {options.map((x) => (
            <option key={x} value={x}>
              {x || "—"}
            </option>
          ))}
        </select>
      ) : type === "area" ? (
        <textarea {...args} />
      ) : (
        <input
          type={type}
          {...args}
          checked={type === "checkbox" ? !!v : undefined}
        />
      )}
    </label>
  );
}
const cache = new Map();
export function mix(a, b, w) {
  let key = [a, b, w].join();
  if (!cache.has(key))
    cache.set(
      key,
      spectral
        .mix([new spectral.Color(a), w], [new spectral.Color(b), 1 - w])
        .toString({ format: "hex" }),
    );
  return cache.get(key);
}
export const gold = "#f8cf2b",
  blue = "#478ccf",
  page = "#fffef3",
  colors = {
    "--blue": mix(blue, page, 0.19),
    "--yellow": mix(gold, page, 0.66),
    "--mint": mix(mix(gold, blue, 0.52), page, 0.48),
  };
function Drawing({ low, high, dept }) {
  const scope = useRef(null),
    timeline = useRef(),
    reduced = useContext(Reduced),
    [running, setRunning] = useState(false);
  useGSAP(
    () => {
      if (reduced || !(low + high) || sessionStorage.getItem("Ledger.drawn")) {
        setRunning(false);
        return;
      }
      const q = gsap.utils.selector(scope);
      const tl = gsap.timeline({
        onComplete: () => {
          sessionStorage.setItem("Ledger.drawn", "1");
          setRunning(false);
        },
      });
      timeline.current = tl;
      setRunning(true);
      const draw = (target, at, props) => {
        const nodes = q(target);
        if (nodes.length)
          tl.from(nodes, { duration: 0.32, ease: "power2.out", ...props }, at);
      };
      draw(".guides", 0, { opacity: 0 });
      draw(".blue", 0.12, { opacity: 0, y: low && high ? 64 : 40 });
      draw(".yellow", 0.34, {
        opacity: 0,
        y: low && high ? 52 : 40,
        duration: 0.46,
      });
      draw(".dimensionLines", 0.66, { opacity: 0 });
      draw(".pigment", 0.72, { fillOpacity: 0 });
      draw("text", 0.86, { opacity: 0 });
      return () => {
        timeline.current = null;
      };
    },
    { scope, dependencies: [low, high, reduced], revertOnUpdate: true },
  );
  const lift = 52,
    plateWidth = 112;
  return (
    <div className="drawing" ref={scope}>
      {running && (
        <B className="skip" run={() => timeline.current?.progress(1)}>
          Skip
        </B>
      )}
      <svg
        role="img"
        aria-label={
          [high && high + " NPTEL", low && low + " " + dept]
            .filter(Boolean)
            .join(" above ") +
          " · " +
          (low + high) +
          " credits"
        }
        viewBox="0 0 160 120"
      >
        <g stroke="#325795" fill="none" strokeWidth=".7">
          {!!low && !!high && (
            <path
              className="guides"
              strokeDasharray="3 3"
              d={`M8 27v${lift}M75 48v${lift}M${plateWidth + 8} 30v${lift}M52 9v${lift}`}
            />
          )}
          <g className="dimensionLines">
            <path d="M123 27H153M123 80H153M147 27V80" />
            <path
              fill="#325795"
              d="M145 33L147 27L149 33ZM145 74L147 80L149 74Z"
            />
          </g>
        </g>
        <rect x="136" y="45" width="24" height="16" fill="#f9faf5" />
        <text x="147" y="57" textAnchor="middle" fill="#123464" fontSize="13">
          {low + high}
        </text>
        {[
          [high ? lift : 26, low + " " + dept, "blue", low],
          [low ? 0 : 26, high + " NPTEL", "yellow", high],
        ]
          .filter((row) => row[3])
          .map(([y, label, color]) => (
            <g
              key={color}
              className={color}
              transform={"translate(0 " + y + ")"}
              stroke="#1a4786"
              strokeLinejoin="round"
            >
              <path fill="#f3f6fa" d="M8 27L75 48L120 30V36L75 54L8 33Z" />
              <path d="M75 48V54" />
              <path
                className="pigment"
                fill={"var(--" + color + ")"}
                fillOpacity=".8"
                d="M8 27L52 9L120 30L75 48Z"
              />
              <text
                stroke="none"
                fill="#123464"
                transform="translate(61 33) rotate(16)"
                textAnchor="middle"
                fontSize="12"
              >
                {label}
              </text>
            </g>
          ))}
      </svg>
    </div>
  );
}
export function Overview({ d, save, open, go, risk }) {
  const a = counted(d),
    plan = (c) => goal(d, c),
    t = totals(d, plan),
    live = totals(d, (c) => forecast(d, c).grade),
    high = sum(a, (c) => (c.kind === "NPTEL" ? c.cr : 0)),
    low = t.cr - high,
    num = String(d.semester).padStart(2, "0"),
    marks = a.flatMap((c) => c.marks).filter((m) => m.raw !== "").length;
  return (
    <>
      <div className="layout">
        <section className="left">
          <div className="small">
            {d.school.toUpperCase()}&emsp;/&emsp;
            {d.start &&
              new Date(d.start)
                .toLocaleString("en-GB", {
                  month: "short",
                  year: "numeric",
                  timeZone: "UTC",
                })
                .toUpperCase()}
          </div>
          <div className="title">Semester {num}</div>
          <div className="hero">
            <div>
              <div className="small">CURRENT CGPA</div>
              <div className="big">
                <Readout
                  value={
                    d.reported !== ""
                      ? d.reported
                      : d.prior
                        ? (d.points / d.prior).toFixed(2)
                        : "—"
                  }
                />
              </div>
              <div className="credits">{d.prior} credits</div>
            </div>
            <Drawing low={low} high={high} dept={d.dept} />
          </div>
          <div className="metrics" aria-live="polite">
            <div>
              Plan SGPA
              <strong>
                <Readout value={t.sg} />
              </strong>
            </div>
            <div>
              Est. CGPA
              <strong>
                <Readout value={t.cg} />
              </strong>
            </div>
          </div>
          <div className="choice">
            <label htmlFor="goal">Goal</label>
            <select
              id="goal"
              value={d.goal}
              onChange={(e) => {
                save({ ...d, goal: e.target.value }, "Plan target");
              }}
            >
              {["9.00 SGPA", "Above 8 CGPA", "9.45+ SGPA", "Custom"].map(
                (g) => (
                  <option key={g}>{g}</option>
                ),
              )}
            </select>
          </div>
          <div className="plan">
            {t.pts} / {t.cr * Math.max(...d.map)} pts ·{" "}
            {grades
              .map((g) => [g, a.filter((c) => plan(c) === g).length])
              .filter((x) => x[1])
              .map(([g, n]) => n + " " + g)
              .join(" + ")}
          </div>
          <div className="detail">
            <div>
              Semester {d.semester - 1} SGPA{" "}
              <b>{d.last === "" ? "—" : d.last}</b>
            </div>
            <div>
              {d.dept} credits <b>{low}</b>
            </div>
            <div>
              NPTEL credits <b>{high}</b>
            </div>
          </div>
        </section>
        <section className="right">
          <div className="dimension">
            <i />
            {t.cr} CREDITS
            <i />
          </div>
          <div className="sub">
            Course plan{" "}
            <span className="small">
              {String(a.length).padStart(2, "0")} COURSES
            </span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Subject</th>
                <th>Cr.</th>
                <th>Goal</th>
              </tr>
            </thead>
            <tbody>
              {a.map((c) => (
                <tr key={c.id} onClick={() => open(c)}>
                  <td>{c.code}</td>
                  <td>
                    <B className="flat">{c.short || c.name}</B>
                  </td>
                  <td>{c.cr}</td>
                  <td>
                    <Grade grade={plan(c)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!a.length && <B run={() => go("Courses")}>Add courses</B>}
          <div className="note">
            <span className="mark s">S</span> {gp(d, "S")} points{" "}
            <span className="mark">A</span> {gp(d, "A")} points{" "}
            <span className="last">{marks} marks entered</span>
          </div>
        </section>
      </div>
      <footer>
        <span>
          {d.dept}&emsp;/&emsp;SEM {num}
        </span>
        <span>
          Grade plan · Estimated from {transcript(d).points} prior points
        </span>
      </footer>
      <div className="columns">
        <article>
          <h2>Live forecast</h2>
          <b>
            SGPA {live.sg}&emsp;CGPA {live.cg}
          </b>
          <p>
            {t.cr
              ? (sum(a, (c) => forecast(d, c).coverage * c.cr) / t.cr).toFixed(
                  1,
                )
              : 0}
            % graded by credit ·{" "}
            {d.assume
              ? "A assumed for untouched courses"
              : "Untouched grades unknown"}
          </p>
          <progress
            max="100"
            aria-label="Graded share"
            value={
              t.cr ? sum(a, (c) => forecast(d, c).coverage * c.cr) / t.cr : 0
            }
          />
          <p>
            Prior points + {Number.isFinite(live.pts) ? live.pts : "?"} forecast
            points over {transcript(d).prior + t.cr} credits
          </p>
          <B run={() => go("Analytics")}>Academic trajectory</B>
        </article>
        <article>
          <h2>Up next</h2>
          {d.events
            .filter((e) => e.endInclusive >= today())
            .sort((x, y) => x.start.localeCompare(y.start))
            .slice(0, 3)
            .map((e) => (
              <p key={e.id}>
                <b>{e.start}</b> {e.title}
              </p>
            ))}
          <div className="row">
            <B run={() => go("Today")}>
              {d.tasks.filter((x) => !x.done).length} pending tasks
            </B>
            <B run={() => go("Attendance")}>{risk} at risk</B>
          </div>
        </article>
      </div>
    </>
  );
}
