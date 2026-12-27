import { DialogHost, inform } from "./dialogs";
import { useSchedule } from "./push";
import { Reminders } from "./reminders";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Menu, Search, Undo2, Redo2 } from "lucide-react";
import { B, Overview, colors } from "./ui";
import { Courses, Editor } from "./courses";
import { init, today } from "./model";
import {
  Navigation,
  Reduced,
  Route,
  useMedia,
  destinations,
} from "./navigation";
import { useAutoSync } from "./sync";
import { db, persist, restore, dailyBackup } from "./store";
import { Daily, riskCount } from "./daily";
import { Plans, WeeklyReports } from "./plans";
import { Tools, Extras } from "./tools";
const linked = () =>
  Object.hasOwn(destinations, location.hash.slice(1))
    ? location.hash.slice(1)
    : "Overview";
function App() {
  const wide = useMedia("(min-width:1024px)"),
    systemReduced = useMedia("(prefers-reduced-motion: reduce)");
  const [hidden, hide] = useState(document.hidden),
    [desktop, expand] = useState(
      () => localStorage.getItem("Ledger.rail") === "open",
    ),
    [drawer, toggle] = useState(false),
    [problem, report] = useState(""),
    writing = React.useRef(false),
    pendingGoal = React.useRef(null);
  const menu = wide ? desktop : drawer;
  function M(on) {
    if (wide) {
      expand(on);
      localStorage.setItem("Ledger.rail", on ? "open" : "closed");
    } else toggle(on);
  }
  const [d, D] = useState(),
    [page, P] = useState(linked),
    [selected, S] = useState(),
    [status, T] = useState("Local"),
    [undo, U] = useState([]),
    [redo, R] = useState([]);
  const syncStatus = [useAutoSync(d, save), useSchedule(d)]
    .filter(Boolean)
    .join(" · ");
  const reduced = systemReduced || d?.reduceMotion || hidden;
  const close = () => {
    M(false);
    requestAnimationFrame(() =>
      document.getElementById("nav-key")?.focus({ preventScroll: true }),
    );
  };
  useEffect(() => {
    toggle(false);
  }, [wide]);
  useEffect(() => {
    function change() {
      hide(document.hidden);
    }
    const link = () => go(linked());
    document.addEventListener("visibilitychange", change);
    window.addEventListener("hashchange", link);
    return () => {
      document.removeEventListener("visibilitychange", change);
      window.removeEventListener("hashchange", link);
    };
  }, []);
  useEffect(
    () => {
      db.records
        .get("current")
        .then(async (x) => {
          D(x?.data || null);
          if (x) await dailyBackup();
        })
        .catch((e) => report(e.message));
      function key(e) {
        if (
          (e.ctrlKey || e.metaKey) &&
          e.key.toLowerCase() === "k" &&
          !e.target.closest("input,textarea,select,[contenteditable=true]") &&
          !e.isComposing
        ) {
          e.preventDefault();
          go("Inbox");
        }
        if (
          e.key === "Escape" &&
          matchMedia("(min-width:1024px)").matches &&
          document.getElementById("nav-key")?.getAttribute("aria-expanded") ===
            "true"
        ) {
          expand(false);
          localStorage.setItem("Ledger.rail", "closed");
          document.getElementById("nav-key").focus();
        }
      }
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    },
    [/* initialize once */],
  );
  function go(p) {
    S(null);
    P(p);
    toggle(false);
    scrollTo(0, 0);
    if (location.hash) history.replaceState(null, "", location.pathname);
    requestAnimationFrame(() =>
      document
        .querySelector(p === "Inbox" ? "[aria-label=Command]" : ".route")
        ?.focus({ preventScroll: true }),
    );
  }
  async function save(next = d, label = "Edit") {
    if (writing.current) {
      if (label === "Plan target") {
        pendingGoal.current = next.goal;
        return true;
      }
      report("A save is in progress. Retry this change once it finishes.");
      return false;
    }
    writing.current = true;
    report("");
    T("Saving…");
    const snapshot = structuredClone(next);
    try {
      const old = await db.records.get("current");
      let data = await persist({ ...snapshot, rev: d?.rev }, label);
      while (pendingGoal.current !== null) {
        const goal = pendingGoal.current;
        pendingGoal.current = null;
        if (data.goal !== goal)
          data = await persist({ ...data, goal }, "Plan target");
      }
      if (old && label !== "History") {
        U((u) => [...u.slice(-19), old.data]);
        R([]);
      }
      D(data);
      T("Local");
      return true;
    } catch (e) {
      T("Unsaved");
      report(e.message);
      const saved = await db.records.get("current").catch(() => null);
      if (saved) D(saved.data);
      return false;
    } finally {
      writing.current = false;
      pendingGoal.current = null;
    }
  }
  const start = (x) => save(x, "Setup");
  const error = problem && (
    <div role="alert" id="error">
      {problem} <B run={() => location.reload()}>Reload saved record</B>
    </div>
  );
  if (d === undefined)
    return <section className="sheet">{error || "Opening Ledger…"}</section>;
  if (!d)
    return (
      <section className="sheet">
        <DialogHost reduced={reduced} />
        <header>
          <div className="word">
            Ledger<span>.</span>
          </div>
          <span className="small">PRIVATE / LOCAL</span>
        </header>
        {error}
        <div className="empty">
          <h1>Academic notebook</h1>
          <p>
            Keep your record in this browser. Export a backup before clearing
            site data.
          </p>
          <article>
            <h2>Start your first term</h2>
            <div className="row">
              <B className="primary" run={() => start(init())}>
                Start blank
              </B>
              <label>
                Import private preset or backup
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    try {
                      let f = e.target.files[0];
                      if (f.size > 80e6) throw Error("File too large");
                      start(restore(JSON.parse(await f.text())));
                    } catch (e) {
                      inform(e.message);
                    }
                  }}
                />
              </label>
            </div>
          </article>
        </div>
      </section>
    );
  const open = (c) => {
      go("Courses");
      S(c);
    },
    shared = { d, save, go, open, page, selected, Extras, risk: riskCount(d) };
  return (
    <Reduced.Provider value={reduced}>
      <DialogHost reduced={reduced} dark={d.dark} />
      <div
        className="book"
        style={{ ...colors, "--rail": wide && desktop ? "240px" : "0px" }}
      >
        <Navigation
          {...{ wide, page, go, close, open: menu }}
          counts={{
            Today: d.sessions.filter((s) => !s.status && s.date <= today())
              .length,
            Inbox: d.proposals?.length,
            Attendance: shared.risk,
            Calendar: d.sessions.filter((s) => s.status === "Moved" && !s.to)
              .length,
          }}
        />
        <div className="available">
          <div
            className={
              "sheet " + (d.dark ? "dark " : "") + (d.compact ? "compact " : "")
            }
            style={{
              ...colors,
              "--ink": d.ink,
              backgroundSize: d.density + "px " + d.density + "px",
              backgroundImage:
                d.paper === "Blank"
                  ? "none"
                  : d.paper === "Dots"
                    ? "radial-gradient(#7597c15c 1px,transparent 1px)"
                    : undefined,
            }}
          >
            <header>
              <B
                className="flat home"
                id="nav-key"
                aria-controls="sections"
                aria-label="Navigation"
                aria-expanded={menu}
                run={() => M(!menu)}
              >
                <Menu size={17} />
                <div className="word">
                  Ledger<span>.</span>
                </div>
              </B>
              <div className="tag">ACADEMIC RECORD&emsp;/&emsp;{d.dept}</div>
              <B className="flat" aria-label="Commands" run={() => go("Inbox")}>
                <Search size={17} />
              </B>
              <B className="flat" run={() => go("Settings")}>
                <div className="profile">
                  <div className="person">{d.name.slice(0, 14)}</div>{" "}
                  <span>{d.initials?.slice(0, 3) || d.name.slice(0, 2)}</span>
                </div>
              </B>
            </header>
            {error}
            <WeeklyReports d={d} />
            <Route name={selected ? "Editor" : page}>
              {page !== "Overview" && !selected && (
                <div className="row">
                  <B run={() => go("Overview")}>Overview</B>
                  <h1>{page}</h1>
                </div>
              )}
              {page === "Overview" ? (
                <Overview {...shared} />
              ) : page === "Courses" ? (
                selected ? (
                  <Editor key={selected.id} {...shared} />
                ) : (
                  <Courses {...shared} />
                )
              ) : ["Calendar", "Today", "Attendance"].includes(page) ? (
                <Daily key={page} {...shared} />
              ) : ["Simulator", "Analytics"].includes(page) ? (
                <Plans key={page} {...shared} />
              ) : (
                <Tools key={page} {...shared} />
              )}
              <Reminders {...shared} />
            </Route>
            <footer>
              <span aria-live="polite">
                {status} · {syncStatus} · {d.rev?.slice(0, 6)}
              </span>
              <div className="row">
                <B
                  disabled={!undo.length}
                  aria-label="Undo"
                  run={async () => {
                    if (!(await save(undo.at(-1), "History"))) return;
                    R([...redo, d]);
                    U(undo.slice(0, -1));

                    go(page);
                  }}
                >
                  <Undo2 size={16} />
                </B>
                <B
                  disabled={!redo.length}
                  aria-label="Redo"
                  run={async () => {
                    if (!(await save(redo.at(-1), "History"))) return;
                    U([...undo, d]);
                    R(redo.slice(0, -1));

                    go(page);
                  }}
                >
                  <Redo2 size={16} />
                </B>
                <B run={() => go("Today")}>Today</B>
                <B run={() => go("Inbox")}>⌘ K</B>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </Reduced.Provider>
  );
}
createRoot(document.querySelector("main")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js");
