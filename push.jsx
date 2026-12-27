import React, { useEffect, useState } from "react";
import { B } from "./ui";
import { add } from "./schedule";
import { today } from "./model";
const endpoint = import.meta.env.VITE_JOBS_URL,
  key = import.meta.env.VITE_VAPID_PUBLIC;
export function jobs(d) {
  const out = [];
  for (let i = 0; i < 30; i++) {
    const day = add(today(), i),
      slots = d.sessions.filter((s) => s.date === day && !s.status);
    const job = (time, page) => out.push({ day, time, page, id: day + page });
    if (slots.length) {
      job(d.morning, "Today");
      job(
        d.after
          ? slots
              .map((s) => s.end)
              .sort()
              .at(-1)
          : d.evening,
        "Attendance",
      );
    }
    if (
      d.events.some((e) => e.start === day) ||
      d.tasks.some((t) => !t.done && t.date === day) ||
      d.courses.some(
        (c) =>
          !c.deleted && c.marks.some((m) => m.date === day && m.raw === ""),
      )
    )
      job(d.morning, "Calendar");
  }
  return d.mute ? [] : out;
}
let queue = Promise.resolve();
function schedule(d, action, secret) {
  const name = "Ledger push " + d.uid;
  const next = queue.then(async () => {
    if (action === "auto" && sessionStorage.getItem(name) !== secret) return;
    if (!secret) throw Error("Enter the private job service token.");
    if (!navigator.serviceWorker.controller || !window.PushManager)
      throw Error("Open the installed production app and reload once.");
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && action === "auto")
      throw Error("Subscription expired. Refresh in Settings.");
    if (!sub && action !== "remove")
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
    const id = localStorage.getItem(name) || crypto.randomUUID();
    localStorage.setItem(name, id);
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + secret,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id,
        subscription: sub,
        jobs: jobs(d),
        quiet: d.quiet,
        wake: d.wake,
        snooze: d.snooze,
        remove: action === "remove",
      }),
    });
    if (!response.ok)
      throw Error("Schedule rejected. Verify service token and endpoint.");
    if (action === "remove") {
      await sub?.unsubscribe();
      sessionStorage.removeItem(name);
    } else sessionStorage.setItem(name, secret);
  });
  queue = next.catch(() => {});
  return next;
}
export function useSchedule(d) {
  const [warning, W] = useState("");
  useEffect(() => {
    if (!endpoint || !key || !d?.uid) return;
    const name = "Ledger push " + d.uid;
    let timer,
      stopped = false;
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const secret = sessionStorage.getItem(name);
        if (secret && navigator.onLine)
          schedule(d, "auto", secret)
            .then(() => {
              if (!stopped) W("");
            })
            .catch(() => {
              if (!stopped) W("Refresh scheduled reminders in Settings.");
            });
        else if (!stopped) W("");
      }, 1200);
    }
    refresh();
    window.addEventListener("online", refresh);
    navigator.serviceWorker?.addEventListener("message", refresh);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", refresh);
      navigator.serviceWorker?.removeEventListener("message", refresh);
    };
  }, [d]);
  return warning;
}
export function Push({ d }) {
  const [msg, M] = useState(""),
    [token, T] = useState("");
  const name = "Ledger push " + d.uid;
  async function run(action) {
    try {
      const secret = token || sessionStorage.getItem(name);
      await schedule(d, action, secret);
      T("");
      M(
        action === "remove"
          ? "Subscription removed"
          : "30-day schedule updated",
      );
    } catch (e) {
      M(e.message);
    }
  }
  return (
    <details>
      <summary>Scheduled Web Push</summary>
      {endpoint && key ? (
        <>
          <p>
            Sends subscription, reminder times and destination names to your
            private job service. Edits refresh the schedule during this session.
            Refresh manually after closing the tab or if the subscription
            expires.
          </p>
          <div className="row">
            <input
              type="password"
              aria-label="Job service token"
              value={token}
              onChange={(e) => T(e.target.value)}
            />
            <B run={() => run("refresh")}>Subscribe or refresh</B>
            <B run={() => run("remove")}>Unsubscribe</B>
          </div>
          <output>{msg}</output>
        </>
      ) : (
        "Optional service disabled. Open-app reminders remain available."
      )}
    </details>
  );
}
