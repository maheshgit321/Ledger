import React, {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { gsap } from "gsap";
import {
  Archive,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCheck,
  FileInput,
  History,
  Info,
  PenLine,
  Save,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import { colors } from "./ui";
import "./dialogs.css";

const icons = {
  save: Save,
  delete: Trash2,
  archive: Archive,
  discard: Undo2,
  restore: History,
  import: FileInput,
  attendance: ClipboardCheck,
  error: TriangleAlert,
  warning: TriangleAlert,
  input: PenLine,
  info: Info,
  revision: BookOpen,
};
const pending = [],
  listeners = new Set();
const snapshot = () => pending[0];
function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  for (const fn of listeners) fn();
}
let sequence = 0;
export function ask(kind, title, action, message, options = {}) {
  const source = document.activeElement;
  const existing = pending.find(
    (q) => q.source === source && q.title === title && q.message === message,
  );
  if (existing) return Promise.resolve(null);
  return new Promise((resolve) => {
    pending.push({
      id: ++sequence,
      kind,
      title,
      action,
      message,
      source,
      ...options,
      resolve,
    });
    notify();
  });
}
export const inform = (message, title = "Check your entry", kind = "error") =>
  ask(kind, title, kind === "info" ? "Done" : "Back to Ledger", message, {
    notice: true,
  });
export const input = (title, message, initial = "") =>
  ask("input", title, "Continue", message, { initial });
export function DialogHost({ reduced, dark }) {
  const q = useSyncExternalStore(subscribe, snapshot);
  return q
    ? createPortal(
        <NotebookDialog key={q.id} {...{ q, reduced, dark }} />,
        document.body,
      )
    : null;
}
function Comparison({ rows }) {
  return (
    <>
      <div className="ld-count">
        {rows.length} {rows.length === 1 ? "change" : "changes"}
      </div>
      {rows.some((r) => r.recorded) && (
        <div className="ld-warning">
          <TriangleAlert size={17} />
          Recorded marks are affected. Check the scores and rules before saving.
        </div>
      )}
      <table aria-label="Course changes">
        <thead>
          <tr>
            <th>Field</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ field, before, after }, i) => (
            <tr key={i}>
              <th scope="row">{field}</th>
              <td>{before}</td>
              <td>
                <ArrowRight aria-hidden="true" size={14} />
                <span className="ld-mark">{after}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
function NotebookDialog({ q, reduced, dark }) {
  const ref = useRef(),
    lock = useRef(false),
    animation = useRef(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [value, setValue] = useState(String(q.initial ?? ""));
  const Icon = icons[q.kind],
    destructive = ["delete", "discard"].includes(q.kind);
  const typing = q.initial !== undefined;
  useLayoutEffect(() => {
    const el = ref.current,
      root = document.documentElement,
      prior = root.style.overflow;
    root.style.overflow = "hidden";
    el.showModal();
    const field = el.querySelector("input");
    (
      field ||
      el.querySelector(".ld-cancel") ||
      el.querySelector(".ld-primary")
    ).focus({ preventScroll: true });
    field?.select();
    if (!reduced) {
      const tl = (animation.current = gsap.timeline());
      tl.fromTo(
        el,
        { opacity: 0, scale: 0.975, y: 10, "--shade": 0 },
        {
          opacity: 1,
          scale: 1,
          y: 0,
          "--shade": 0.38,
          duration: 0.22,
          ease: "power2.out",
        },
      );
      const rows = el.querySelectorAll("tbody tr");
      if (rows.length) {
        tl.fromTo(
          rows,
          { opacity: 0, y: 3 },
          {
            opacity: 1,
            y: 0,
            duration: 0.15,
            stagger: (i) => Math.min(i, 8) * 0.03,
          },
          0.08,
        );
        tl.fromTo(
          el.querySelectorAll(".ld-mark"),
          { "--stroke": 0 },
          {
            "--stroke": 1,
            duration: 0.22,
            stagger: (i) => Math.min(i, 8) * 0.03,
          },
          0.11,
        );
      }
    }
    return () => {
      animation.current?.kill();
      el.close();
      root.style.overflow = prior;
    };
  }, []);
  function finish(result) {
    const done = () => {
      ref.current?.close();
      pending.shift();
      notify();
      if (q.source?.isConnected && !q.source.disabled)
        q.source.focus({ preventScroll: true });
      else document.querySelector(".route")?.focus({ preventScroll: true });
      q.resolve(result);
    };
    animation.current?.progress(1).kill();
    if (reduced || document.hidden) done();
    else
      animation.current = gsap.to(ref.current, {
        opacity: 0,
        scale: 0.985,
        "--shade": 0,
        duration: 0.16,
        ease: "power2.in",
        onComplete: done,
      });
  }
  function cancel(result = null) {
    if (!lock.current) {
      lock.current = true;
      finish(result);
    }
  }
  async function accept(e) {
    e.preventDefault();
    if (lock.current || (q.required && q.required !== value)) return;
    lock.current = true;
    if (q.commit) {
      setBusy(true);
      setError("");
      try {
        const ok = await q.commit(value);
        if (ok === false)
          throw Error(
            document.getElementById("error")?.firstChild?.textContent ||
              "Could not save. Your changes are still here. Please try again.",
          );
      } catch (err) {
        setError(err.message || "Could not save. Please try again.");
        lock.current = false;
        setBusy(false);
        requestAnimationFrame(() =>
          ref.current?.querySelector(".ld-primary")?.focus(),
        );
        return;
      }
    }
    finish(typing ? value : true);
  }
  function keys(e) {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
    if (e.key !== "Tab") return;
    const items = [
      ...ref.current.querySelectorAll(
        "button:enabled,input:enabled,[tabindex='0']",
      ),
    ];
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const index = items.indexOf(document.activeElement);
    if (index < 0 || index === (e.shiftKey ? 0 : items.length - 1)) {
      e.preventDefault();
      items[e.shiftKey ? items.length - 1 : 0].focus();
    }
  }
  return (
    <dialog
      ref={ref}
      className="ledger-dialog"
      style={colors}
      data-dark={!!dark}
      data-kind={q.kind}
      data-danger={destructive}
      aria-labelledby="ld-title"
      aria-describedby={q.rows ? undefined : "ld-message"}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onKeyDown={keys}
    >
      <form onSubmit={accept} aria-busy={busy}>
        <div className="ld-head">
          <div className="ld-meta">
            <Icon size={16} aria-hidden="true" />
            {q.course ? (
              <>
                {q.course.code} <span> / </span> {q.course.cr}{" "}
                {q.course.cr === 1 ? "credit" : "credits"}
              </>
            ) : (
              "Ledger."
            )}
          </div>
          <button
            className="ld-close"
            type="button"
            aria-label="Close dialog"
            disabled={busy}
            onClick={() => cancel()}
          >
            <X size={19} />
          </button>
          <h2 id="ld-title">{q.title}</h2>
          {q.course && <div className="ld-sub">{q.course.name}</div>}
        </div>
        <div className="ld-body" tabIndex={0}>
          {q.rows ? (
            <Comparison rows={q.rows} />
          ) : (
            <div id="ld-message">{q.message}</div>
          )}
          {typing && (
            <input
              aria-label={q.title}
              value={value}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => setValue(e.target.value)}
            />
          )}
        </div>
        {error && (
          <div className="ld-error" role="alert">
            {error}
          </div>
        )}
        <div className="ld-actions">
          {!q.notice && (
            <button
              type="button"
              className="ld-cancel"
              disabled={busy}
              onClick={() => cancel()}
            >
              {q.cancel || "Cancel"}
            </button>
          )}
          {q.alternative && (
            <button
              type="button"
              disabled={busy}
              onClick={() => cancel("both")}
            >
              {q.alternative}
            </button>
          )}
          <button
            type="submit"
            className="ld-primary"
            disabled={busy || (!!q.required && value !== q.required)}
          >
            {busy ? (
              <span role="status">{q.loading || "Saving…"}</span>
            ) : (
              <>
                {q.kind === "revision" ? <Check size={16} /> : null}
                {q.action}
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}
