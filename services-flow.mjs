import {respond} from "./dialog-test-helper.mjs"
import { createServer } from "vite";
import { chromium } from "playwright";
import { seed } from "./fixture.mjs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const handlers = {};
let payload, link, refresh;
vm.runInNewContext(readFileSync("dist/sw.js", "utf8"), {
  self: {
    addEventListener: (k, f) => (handlers[k] = f),
    registration: { showNotification: (name, x) => (payload = x) },
  },
  clients: {
    openWindow: (x) => (link = x),
    matchAll: async () => [{ postMessage: (x) => (refresh = x) }],
  },
});
const fire = async (k, e = {}) => {
  let work;
  handlers[k]({ ...e, waitUntil: (w) => (work = w) });
  await work;
};
await fire("push", {
  data: { json: () => ({ page: "Calendar", body: "Sensitive" }) },
});
assert(!payload.body.includes("Sensitive"));
await fire("notificationclick", { notification: { ...payload, close() {} } });
assert.equal(link, "/#Calendar");
await fire("pushsubscriptionchange");
assert.equal(refresh, "refresh schedule");
console.log("Worker privacy, click and subscription change passed");
const base = "https://mock.invalid";
Object.assign(process.env, {
  VITE_SUPABASE_URL: base,
  VITE_SUPABASE_KEY: "stub",
  VITE_JOBS_URL: base + "/schedule",
  VITE_VAPID_PUBLIC: "stub",
  VITE_VISION_URL: base + "/vision",
});
const server = await createServer({
  server: { host: "localhost", port: 4322, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  let consent = false,
    vision = 0,
    reads = 0,
    stored,
    fail = true;
  const jobs = [];
  p.on("pageerror", (e) => console.error(e.message));
  await p.addInitScript(() => {
    const sw = navigator.serviceWorker;
    let sub = null;
    Object.defineProperty(sw, "controller", { value: {} });
    Object.defineProperty(sw, "ready", {
      value: Promise.resolve({
        pushManager: {
          getSubscription: async () => sub,
          subscribe: async () =>
            (sub = {
              endpoint: "https://mock.invalid/queue",
              unsubscribe: async () => (sub = null),
            }),
        },
      }),
    });
  });
  await p.route("**/*", async (r) => {
    const q = r.request(),
      u = new URL(q.url());
    if (u.origin === "http://localhost:4322") return r.continue();
    if (u.origin !== base) return r.abort();
    const reply = (json, status = 200) =>
      r.fulfill({
        json,
        status,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    if (u.pathname === "/vision") {
      vision++;
      return reply({ text: "Test notice" }, vision === 1 ? 503 : 200);
    }
    if (u.pathname === "/schedule") {
      jobs.push(q.postDataJSON());
      return reply({});
    }
    if (u.pathname.startsWith("/auth/"))
      return reply({
        access_token: "stub",
        user: { id: "12345678-1234-1234-1234-123456789abc" },
      });
    if (u.pathname === "/rest/v1/ledger_workspaces") {
      if (q.method() === "GET") {
        reads++;
        if (fail) {
          fail = false;
          return reply({}, 503);
        }
        return reply(stored ? [stored] : []);
      }
      stored = q.postDataJSON();
      return reply([stored]);
    }
    return r.abort();
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const go = async (name) => {
    await p.locator("#nav-key").waitFor();
    if ((await p.locator("#nav-key").getAttribute("aria-expanded")) !== "true")
      await click("Navigation");
    await p
      .locator("nav")
      .getByRole("button", { name: new RegExp("^" + name) })
      .click();
  };
  await p.goto("http://localhost:4322");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "mock.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(seed)),
    });
  await go("Inbox");
  await p
    .getByLabel("Choose source")
    .setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: await p.screenshot(),
    });
  const scan = () => click("Use configured vision service");
  await scan();
  await respond(p,"warning",consent);
  assert.equal(vision, 0);
  consent = true;
  await scan();
  await respond(p,"warning",consent);
  await p
    .getByText(/Service unavailable/)
    .first()
    .waitFor();
  await scan();
  await respond(p,"warning",consent);
  await p.getByText(/Unverified · check/).waitFor();
  assert.equal(
    await p.getByLabel("Command", { exact: true }).inputValue(),
    "Test notice",
  );
  await p.getByLabel("Private roll number").fill("A");
  assert(!(await p.getByText("Use configured vision service").isVisible()));
  console.log(
    "Vision consent, failure fallback, response and private mode passed",
  );
  await go("Settings");
  await p.getByLabel("Email", { exact: true }).fill("sample@example.invalid");
  await p.getByLabel("Password", { exact: true }).fill("synthetic");
  await click("Sign in");
  await p.getByText("Enable automatic sync").waitFor();
  assert.equal(reads, 0);
  await click("Enable automatic sync");
  await respond(p,"warning");
  await p
    .getByText(/retry queued/)
    .first()
    .waitFor();
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p
    .getByText(/Automatic sync on/)
    .first()
    .waitFor();
  assert(stored?.revision);
  await click("Sign out");
  await p
    .getByText(/Signed out locally/)
    .first()
    .waitFor();
  const last = reads;
  console.log("Opt-in, network failure, reconnect and sign-out passed");
  await p.getByText("Scheduled Web Push").click();
  await p.getByLabel("Job service token").fill("stub");
  assert.equal(jobs.length, 0);
  await click("Subscribe or refresh");
  await p.getByText("30-day schedule updated").waitFor();
  await p.getByLabel("name", { exact: true }).fill("Edited");
  await click("Save settings");
  await go("Overview");
  await p.waitForTimeout(2800);
  assert(jobs.length >= 2);
  assert(!JSON.stringify(jobs).includes("Edited"));
  assert.equal(last, reads);
  await go("Settings");
  await p.getByText("Scheduled Web Push").click();
  await click("Unsubscribe");
  await p.getByText("Subscription removed").waitFor();
  assert(jobs.at(-1).remove);
  console.log(
    "Subscription, background route refresh, minimisation and removal passed",
  );
} finally {
  await browser.close();
  await server.close();
}
