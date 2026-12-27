import React, { useState, useRef, useLayoutEffect, useContext } from "react";
import { createPortal } from "react-dom";
import { gsap } from "gsap";
import { Reduced } from "../navigation";
import { stages, prepared, coverage } from "./progress";
import "./coverage.css";

export function StageControls({ topic, record, change }) {
  return (
    <div
      className="prep-checks"
      role="group"
      aria-label={"Preparation · " + topic}
    >
      {Object.entries(stages).map(([k, label]) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={prepared(record, k)}
            onChange={(e) => change(k, e.target.checked)}
          />
          {label}
        </label>
      ))}
    </div>
  );
}

function jump(item) {
  const id = item.anchor || (item.rows ? item.rows[0] : item)?.id;
  const el = document.getElementById(item.anchor || "prep-" + id);
  if (!el) return;
  for (let parent = el; parent; parent = parent.parentElement)
    if (parent.tagName === "DETAILS") parent.open = true;
  const target = el.tagName === "DETAILS" ? el.querySelector("summary") : el;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "center" });
}

function Percent({ value }) {
  const ref = useRef(null),
    prev = useRef(0),
    reduced = useContext(Reduced);
  useLayoutEffect(() => {
    const el = ref.current;
    if (reduced) {
      el.textContent = value + "%";
      prev.current = value;
      return;
    }
    const n = { v: prev.current };
    const tween = gsap.to(n, {
      v: value,
      duration: 0.34,
      ease: "power2.out",
      onUpdate: () => {
        prev.current = n.v;
        el.textContent = Math.round(n.v) + "%";
      },
    });
    return () => tween.kill();
  }, [value, reduced]);
  return (
    <span ref={ref} aria-label={value + "%"}>
      {value}%
    </span>
  );
}
function Fill({ value }) {
  const ref = useRef(null),
    reduced = useContext(Reduced);
  useLayoutEffect(() => {
    const el = ref.current;
    if (reduced) {
      gsap.set(el, { scaleX: value });
      return;
    }
    const tween = gsap.to(el, {
      scaleX: value,
      duration: 0.32,
      ease: "power2.out",
    });
    return () => tween.kill();
  }, [value, reduced]);
  return <i ref={ref} data-fill={value} />;
}
function Segments({ rows }) {
  const [tip, setTip] = useState(null);
  const focused = rows.find((r) => r.id === tip?.id);
  useLayoutEffect(() => {
    if (!tip) return;
    function hide() {
      setTip(null);
    }
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);
  return (
    <div
      className="cov-track"
      style={{ "--segments": Math.min(32, rows.length) || 1 }}
    >
      {rows.map((r) => {
        const show = (e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setTip({
            id: r.id,
            left: Math.max(
              8,
              Math.min(innerWidth - 280, box.x + box.width / 2 - 136),
            ),
            ...(box.y > innerHeight / 2
              ? { bottom: innerHeight - box.top + 4 }
              : { top: box.bottom + 4 }),
          });
        };
        const note = Object.entries(stages)
          .map(([k, s]) => s + " " + (prepared(r.record, k) ? "yes" : "no"))
          .join(" · ");
        const status = prepared(r.record, "selfStudied")
          ? "Completed"
          : r.record?.status || "Pending";
        return (
          <button
            key={r.id}
            type="button"
            aria-label={r.topic + " · " + status + " · " + note}
            onClick={() => {
              setTip(null);
              jump(r);
            }}
            onMouseEnter={show}
            onFocus={show}
            onBlur={() => setTip(null)}
            onMouseLeave={() => setTip(null)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setTip(null);
            }}
          >
            <span>
              <Fill value={prepared(r.record, "selfStudied") ? 1 : 0} />
            </span>
            {focused === r &&
              createPortal(
                <div
                  role="tooltip"
                  className="cov-tip"
                  style={{ left: tip.left, top: tip.top, bottom: tip.bottom }}
                >
                  {r.topic} · {status}
                  <div>{note}</div>
                </div>,
                document.body,
              )}
          </button>
        );
      })}
    </div>
  );
}

function Figures({ course }) {
  const { groups, rows, count, done, insights } = coverage(course);
  const root = useRef(null),
    reduced = useContext(Reduced);
  const total = rows.length;
  const percent = (n, d = total) => (
    <Percent value={Math.round((n * 100) / d)} />
  );
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      if (!reduced && total)
        gsap.from(".cov-unit", {
          opacity: 0,
          y: 4,
          duration: 0.25,
          stagger: { amount: 0.18 },
        });
    }, root);
    return () => ctx.revert();
  }, [reduced, !!total]);
  useLayoutEffect(() => {
    const tweens = [];
    for (const el of root.current.querySelectorAll(".cov-unit")) {
      if (
        !reduced &&
        el.dataset.was === "false" &&
        el.dataset.complete === "true"
      )
        tweens.push(
          gsap.fromTo(
            el,
            { backgroundColor: "#bdeec8" },
            { backgroundColor: "transparent", duration: 0.45 },
          ),
        );
      el.dataset.was = el.dataset.complete;
    }
    return () => {
      for (const t of tweens) t.progress(1).kill();
    };
  }, [
    reduced,
    JSON.stringify(groups.map((g) => [g.name, count(g.rows), g.rows.length])),
  ]);
  const week = groups.some((g) => /^Week \d+/i.test(g.name));
  return (
    <div ref={root} className="cov-figures">
      <h3>
        <span>FIG 01</span>Syllabus coverage
      </h3>
      {!total ? (
        <p>
          No topics yet. Add a named topic in the study tracker to start
          tracking coverage.
        </p>
      ) : (
        <>
          <div className="cov-total">
            <strong>{percent(done)}</strong>
            <div>
              <div>
                {done} / {total} self-studied
              </div>
              {total - done} remaining
            </div>
          </div>
          <Segments rows={rows} />
          <h3>
            <span>FIG 02</span>
            {week ? "Week-wise" : "Unit-wise"} progress
          </h3>
          {groups.map((g) => {
            const n = g.rows.length,
              completed = count(g.rows);
            return (
              <div
                className="cov-unit"
                key={g.anchor || g.name}
                data-complete={n > 0 && completed === n}
              >
                <button className="cov-label" onClick={() => jump(g)}>
                  <span>{g.name}</span>
                  <span>
                    {completed} / {n}
                  </span>
                  {n ? percent(completed, n) : <span>—</span>}
                </button>
                <Segments rows={g.rows} />
              </div>
            );
          })}
          <h3>
            <span>FIG 03</span>Preparation stages
          </h3>
          {Object.entries(stages).map(([key, label]) => (
            <div className="cov-stage" data-key={key} key={key}>
              <span>{label}</span>
              <div>
                <Fill value={count(rows, key) / total} />
              </div>
              {percent(count(rows, key))}
            </div>
          ))}
          {insights.length > 0 && (
            <>
              <h3>
                <span>FIG 04</span>Study insights
              </h3>
              {insights.map(({ title, items }) => (
                <details
                  key={title}
                  className="cov-insight"
                  data-pending={title.includes("awaiting revision")}
                >
                  <summary>
                    <span>{title}</span>{" "}
                    {title.includes(" · ") ? "" : items.length}
                  </summary>
                  {items.map((item) => (
                    <button
                      key={item.id || item.name}
                      onClick={() => jump(item)}
                    >
                      {item.topic || item.name} ↗
                    </button>
                  ))}
                </details>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
export default function Coverage({ course }) {
  const [folded, fold] = useState(false);
  return (
    <aside className="cov-panel" aria-label="Syllabus analytics">
      <button
        className="cov-toggle"
        aria-expanded={!folded}
        onClick={() => fold(!folded)}
      >
        Syllabus analytics <span>{folded ? "+" : "−"}</span>
      </button>
      <div className={folded ? "cov-folded" : ""}>
        <Figures course={course} />
      </div>
    </aside>
  );
}
