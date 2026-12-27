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
const codes = Object.keys(catalog),
  outline = p.locator(".ice-outline");
const open = async (i) => {
  await p
    .getByRole("button", { name: "Edit course plan", exact: true })
    .nth(i)
    .click();
  await button("Syllabus").press("Enter");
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
try {
  await p.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles(
      file({
        ...seed,
        subjects: codes.map((k, i) => [
          i === 8 ? "NPTEL" : i === 3 ? "icpc 19–a" : k,
          k,
          [3, 3, 4, 2, 3, 3, 2, 2, 4][i],
          i === 8 ? "NPTEL elective" : catalog[k].title,
          "A",
          "A",
        ]),
      }),
    );
  await button("Navigation").waitFor({ state: "attached" });
  await go("Courses");
  await open(8);
  await button("Import through Inbox").waitFor();
  assert.equal(await outline.count(), 0);
  await click("Discard draft");
  for (const [i, k] of codes.entries()) {
    if (i === 8) {
      await go("Settings");
      const backup = await data();
      Object.assign(backup.courses[8], {
        offeringId: k,
        selection: catalog[k].title,
        name: catalog[k].title,
        short: "ESD",
      });
      await restore(backup);
      await go("Courses");
    }
    await open(i);
    await outline.waitFor();
    const n = catalog[k].sections.flatMap((s) => s.topics).length;
    assert((await outline.innerText()).includes(k));
    assert.equal(await outline.locator("ol li").count(), n);
    await outline.locator("summary").first().press("Enter");
    if (i === 8) {
      await p.getByLabel(/Include 4 missing/).check();
      assert.equal(await outline.locator("select").inputValue(), "Unknown");
      assert.equal(catalog[k].sections.length, 12);
    }
    const add = outline.getByRole("button", {
      name: /Add .* to study tracker/,
    });
    if (!i) {
      await shot("outline");
      await add.click();
      await click("Discard draft");
      await respond(p, "discard");
      await open(i);
    }
    await add.evaluate((b) => {
      b.click();
      b.click();
    });
    await button("All topics added").waitFor();
    assert.equal(await p.locator(".ice-topic").count(), n);
    if (!i) {
      await click("Study tracker");
      await p.locator(".ice-unit > summary").first().press("Enter");
      await p.locator(".ice-topic").first().getByLabel("Self-studied").check();
      await click("Log revision");
      await p.locator(".ice-fields summary").first().click();
      await p.locator(".ice-fields textarea").first().fill("Preserved notes");
      await p.setViewportSize({ width: 320, height: 780 });
      await click("Study tracker");
      await shot("tracker-mobile");
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= 320),
      );
      await p.setViewportSize({ width: 1440, height: 960 });
    }
    await click("Review and save");
    await modal.waitFor();
    assert((await modal.innerText()).includes("Study tracker"));
    await respond(p, "revision");
    await outline.waitFor({ state: "detached" });
    const saved = (await data()).courses[i];
    assert.equal(saved.topics.length, n);
    assert.equal(new Set(saved.topics.map((t) => t.syllabusId)).size, n);
    console.log(k, n, "saved");
    if (!i) {
      await click("Undo");
      await p.waitForTimeout(650);
      assert.equal((await data()).courses[0].topics?.length || 0, 0);
      await click("Redo");
      await p.waitForTimeout(650);
      assert.deepEqual((await data()).courses[0], saved);
    }
  }
  const actual = await data();
  assert.equal(actual.events.length, 4);
  assert.equal(
    actual.courses.reduce((a, c) => a + c.cr, 0),
    26,
  );
  await go("Settings");
  const download = p.waitForEvent("download");
  await click("Export JSON");
  const path = await (await download).path();
  await p.getByLabel("Restore backup").setInputFiles(path);
  await respond(p, "restore");
  assert.deepEqual((await data()).courses, actual.courses);
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.context().setOffline(true);
  await p.reload();
  await p.locator("#nav-key").waitFor();
  await go("Courses");
  await open(0);
  await button("All topics added").waitFor();
  const t = (await data()).courses[0].topics[0];
  assert.equal(t.notes, "Preserved notes");
  assert.equal(t.status, "Done");
  assert.equal(t.count, 1);
  await click("Discard draft");
  await open(8);
  await p.getByText("All offering dates are on your calendar.").waitFor();
  assert(await button("Review and save").isDisabled());
  assert.deepEqual(errors, []);
  console.log(
    "PASS discard, undo/redo, backup, offline, tracking and calendar",
  );
} catch (e) {
  console.log(errors, (await p.locator("body").innerText()).slice(0, 400));
  throw e;
} finally {
  await browser.close();
}
