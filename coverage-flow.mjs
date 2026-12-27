import { chromium } from "playwright";
import { seed } from "./fixture.mjs";
import { respond } from "./dialog-test-helper.mjs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const errors = [];
p.on("dialog", (d) => {
  errors.push(d.message());
  d.dismiss();
});
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(40000);
const button = (name) => p.getByRole("button", { name, exact: true }).first(),
  click = (name) => button(name).click();
const modal = p.locator("dialog.ledger-dialog[open]");
const data = () =>
  p.evaluate(async () => {
    const read = (req) =>
      new Promise((res, rej) => {
        req.onsuccess = () => res(req.result);
        req.onerror = rej;
      });
    const db = await read(indexedDB.open("Ledger"));
    try {
      return (
        await read(
          db.transaction("records").objectStore("records").get("current"),
        )
      ).data;
    } finally {
      db.close();
    }
  });
const go = async (name) => {
  if (!(await p.locator("nav").isVisible())) await click("Navigation");
  await p
    .locator("nav")
    .getByRole("button", { name: new RegExp("^" + name) })
    .click();
};
import catalog from "./syllabus/ice-s4.json" with { type: "json" };
const outline = p.locator(".ice-outline");
const open = async (i) => {
  await p
    .getByRole("button", { name: "Edit course plan", exact: true })
    .nth(i)
    .click();
  await p.locator(".cov-panel").waitFor();
};
const shot = async (name) => {
  await p.waitForTimeout(500);
  await p.screenshot({ path: "evidence/coverage/" + name + ".png" });
};
const file = (obj) => ({
  name: "sample.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(obj)),
});
const restore = async (obj) => {
  await p.getByLabel("Restore backup").setInputFiles(file(obj));
  await respond(p, "restore");
};
const value = async (n) => {
  await p
    .locator(".cov-total strong")
    .getByText(n + "%", { exact: true })
    .waitFor();
  await p.waitForTimeout(450);
  assert.equal(await p.locator(".cov-total strong").innerText(), n + "%");
};
try {
  await p.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  const record = structuredClone(seed);
  record.subjects[0][0] = "ICPC18";
  record.subjects[6][0] = "ICLR13";
  await p.locator("input[type=file]").first().setInputFiles(file(record));
  await button("Control Systems I").waitFor();
  await go("Courses");
  await open(0);
  await value(0);
  assert.equal(await p.locator(".cov-unit").count(), 5);
  await p.locator(".cov-label").first().click();
  const first = outline.locator("li").first();
  await first.getByLabel("Covered in class").check();
  await first.getByLabel("Revised").check();
  await value(0);
  await first.getByLabel("Self-studied").check();
  await value(6);
  await p.locator(".cov-unit button[aria-label]").first().focus();
  await p.getByRole("tooltip").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".cov-insight summary").first().click();
  await p.locator(".cov-insight button").first().click();
  assert(await outline.locator("li:focus").count());
  await click("Review and save");
  await modal.waitFor();
  await respond(p, "revision");
  const saved = await data();
  assert.equal(saved.courses[0].topics.length, 1);
  for (const k of ["selfStudied", "coveredInClass", "revised"])
    assert.equal(saved.courses[0].topics[0][k], true);
  await p.reload();
  await p.locator("#nav-key").waitFor();
  await go("Courses");
  await open(0);
  await value(6);
  await click("Discard draft");
  await open(1);
  await p.getByText(/No topics yet/).waitFor();
  await click("Discard draft");
  await open(6);
  await value(0);
  assert.equal(await p.locator(".cov-unit .cov-track button").count(), 12);
  await click("Discard draft");
  console.log(
    "PASS keyboard, independent stages, draft, save/reload, empty, lab",
  );
  await go("Settings");
  const backup = await data();
  const c = backup.courses[0];
  c.topics = catalog.ICPC18.sections.flatMap((g, i) =>
    g.topics.map((topic, j) => ({
      id: "old-" + i + "-" + j,
      unit: g.name,
      topic,
      status: i < 2 || j === 0 ? "Done" : "Pending",
      count: 2,
      notes: "Old notes",
      coveredInClass: i < 3,
      revised: i === 0,
    })),
  );
  Object.assign(backup.courses[8], {
    offeringId: "noc27-hs52",
    name: catalog["noc27-hs52"].title,
  });
  await restore(backup);
  await go("Courses");
  await open(0);
  await value(
    Math.round(
      (100 * c.topics.filter((t) => t.status === "Done").length) /
        c.topics.length,
    ),
  );
  await p.locator(".cov-label").first().click();
  await p.evaluate(() => window.scrollTo(0, 0));
  await shot("desktop");
  assert(await first.getByLabel("Self-studied").isChecked());
  assert.equal(
    await p
      .locator(".cov-panel")
      .evaluate((el) => getComputedStyle(el).position),
    "sticky",
  );
  await click("Navigation");
  await shot("wide");
  await p.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [768, 390, 320]) {
    await p.setViewportSize({ width, height: 860 });
    await p.waitForTimeout(350);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.locator(".cov-toggle").click();
    assert(!(await p.locator(".cov-total").isVisible()));
    await p.locator(".cov-toggle").click();
    await p.locator(".cov-toggle").evaluate((el) => el.scrollIntoView());
    if (width === 390) await shot("mobile");
  }
  await p.setViewportSize({ width: 1440, height: 960 });
  for (const el of await outline.getByLabel("Self-studied").all())
    await el.evaluate((e) => {
      if (!e.checked) e.click();
    });
  await value(100);
  assert.equal(await p.locator(".cov-unit[data-complete=true]").count(), 5);
  await click("Discard draft");
  await respond(p, "discard");
  await open(8);
  await p.getByText(/Week-wise progress/).waitFor();
  assert.equal(await p.locator(".cov-unit").count(), 12);
  assert.deepEqual(errors, []);
  console.log(
    "PASS pre-update records, partial, full, responsive, sidebar, reduced motion, 12 NPTEL weeks",
  );
  await click("Discard draft");
  await go("Settings");
  const state = await data();
  state.dark = true;
  state.courses[1].name = "Advanced industrial automation and instrumentation "
    .repeat(4)
    .trim();
  await restore(state);
  await go("Courses");
  await open(1);
  await click("Add topic");
  const custom = p.locator(".ice-topic").first();
  await custom
    .getByLabel("topic", { exact: true })
    .fill("Project measurements");
  await custom.getByLabel("Self-studied").check();
  await custom
    .getByLabel("unit", { exact: true })
    .fill("AdvancedInstrumentation".repeat(6));
  await custom.getByLabel("unit", { exact: true }).press("Tab");
  await value(100);
  await custom
    .getByLabel("topic", { exact: true })
    .fill("Renamed measurements");
  await p.setViewportSize({ width: 320, height: 820 });
  await p.waitForTimeout(350);
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.locator(".cov-toggle").evaluate((el) => el.scrollIntoView());
  assert(
    await p
      .locator(".cov-unit i")
      .first()
      .evaluate(
        (el) =>
          el.getBoundingClientRect().width >= el.parentElement.clientWidth - 1,
      ),
  );
  await shot("dark-long");
  await click("Review and save");
  await respond(p, "revision");
  const updated = (await data()).courses[1].topics[0];
  assert.equal(updated.topic, "Renamed measurements");
  assert.equal(updated.selfStudied, true);
  await p.setViewportSize({ width: 1440, height: 960 });
  await go("Settings");
  const download = p.waitForEvent("download");
  await click("Export JSON");
  const path = await (await download).path();
  await p.getByLabel("Restore backup").setInputFiles(path);
  await respond(p, "restore");
  assert.deepEqual((await data()).courses[1].topics[0], updated);
  await go("Courses");
  await open(1);
  await p.locator(".cov-label").first().click();
  await custom.locator("summary").first().click();
  await custom.getByRole("button", { name: "Remove", exact: true }).click();
  await respond(p, "delete");
  await p.getByText(/No topics yet/).waitFor();
  await click("Discard draft");
  await respond(p, "discard");
  assert.deepEqual((await data()).courses[1].topics[0], updated);
  assert.deepEqual(errors, []);
  console.log(
    "PASS manual create, rename, long names at 320px in dark mode, export, restore, delete and discard",
  );
} catch (e) {
  console.log(errors);
  await shot("diagnostic");
  throw e;
} finally {
  await browser.close();
}
