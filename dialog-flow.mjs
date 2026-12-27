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
p.setDefaultTimeout(20000);
const button = (name) => p.getByRole("button", { name, exact: true }).first(),
  click = (name) => button(name).click();
const modal = p.locator("dialog.ledger-dialog[open]");
const dismiss = async () => {
  await p.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
};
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
const shot = (name) =>
  p.screenshot({ path: "evidence/dialogs/" + name + ".png" });
try {
  await p.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  await p.locator("input[type=file]").setInputFiles({
    name: "synthetic.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(seed)),
  });
  await click("Control Systems I");
  const original = await data();
  const review = button("Review and save");
  assert(await review.isDisabled());
  await p.getByText("No changes to save").waitFor();
  await p.getByLabel("Subject", { exact: true }).fill("Control Systems I  ");
  assert(await review.isDisabled());
  await p.getByLabel("Subject", { exact: true }).fill("Control Systems I");
  await click("Load Theory example");
  await p.getByLabel("Score /").first().fill("24");
  await review.click();
  await modal.waitFor();
  await p.waitForTimeout(650);
  await shot("after");
  assert.equal(await modal.locator("tbody tr").count(), 4);
  await dismiss();
  assert(await review.evaluate((e) => e === document.activeElement));
  await click("Discard draft");
  await respond(p, "discard", false);
  assert.equal(await p.getByLabel("Score /").first().inputValue(), "24");
  await click("Archive");
  await respond(p, "archive", false);
  assert.deepEqual(await data(), original);
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.writes = 0;
    IDBObjectStore.prototype.put = function (record, ...args) {
      if (
        this.name === "records" &&
        record.key === "current" &&
        ++window.writes === 1
      )
        throw Error("Simulated write failure");
      return put.call(this, record, ...args);
    };
  });
  await review.click();
  await modal.locator(".ld-primary").click();
  await modal.getByRole("alert").waitFor();
  assert.deepEqual(await data(), original);
  await modal.locator(".ld-primary").evaluate((b) => {
    b.click();
    b.click();
  });
  await modal.waitFor({ state: "hidden" });
  assert.equal(await p.evaluate(() => window.writes), 2);
  const saved = await data();
  assert.equal(saved.courses[0].marks[0].raw, 24);
  console.log(
    "No-op, draft cancellation, failed persistence, retry and duplicate guard passed",
  );
  await click("Edit course plan");
  assert(await review.isDisabled());
  await p.getByLabel("Score /").first().fill("20");
  await p.getByLabel("Credits", { exact: true }).first().fill("5");
  await p.getByLabel("Professor", { exact: true }).fill("Dr. Rao");
  await p.getByLabel("Room", { exact: true }).fill("A-207");
  await p
    .getByLabel("Notes and pass conditions")
    .fill("Review frequency response and phase margin.");
  await p.getByText(/Grade boundaries ·/).click();
  await p.getByLabel("S", { exact: true }).first().fill("92");
  await review.click();
  await modal.waitFor();
  await p.waitForTimeout(700);
  await modal.locator(".ld-warning").waitFor();
  assert.equal(await modal.locator("tbody tr").count(), 6);
  for (const width of [320, 390, 768, 1440, 1920]) {
    const height = width === 320 ? 520 : width < 500 ? 844 : 960;
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(200);
    assert(
      await modal.evaluate((el) => {
        const box = el.getBoundingClientRect(),
          actions = el.querySelector(".ld-actions").getBoundingClientRect(),
          body = el.querySelector(".ld-body");
        return (
          box.width <= innerWidth &&
          box.height <= innerHeight * 0.85 + 1 &&
          actions.bottom <= innerHeight &&
          body.scrollWidth <= body.clientWidth + 1 &&
          document.documentElement.style.overflow === "hidden"
        );
      }),
    );
    await shot("comparison-" + width);
  }
  for (let i = 0; i < 9; i++) {
    await p.keyboard.press("Tab");
    assert(await modal.evaluate((e) => e.contains(document.activeElement)));
  }
  await dismiss();
  assert.deepEqual(await data(), saved);
  await p.getByText("Change weight, maximum or rules").first().click();
  await p.getByRole("button", { name: "Remove", exact: true }).first().click();
  await respond(p, "delete", false);
  assert.equal(await p.getByLabel("Score /").first().inputValue(), "20");
  await click("Discard draft");
  await respond(p, "discard");
  await go("Settings");
  await p.getByLabel("Dark mode").check();
  await click("Save settings");
  await p.locator(".sheet.dark").waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await go("Courses");
  await click("Edit course plan");
  await p.getByLabel("Score /").first().fill("22");
  await review.click();
  await modal.waitFor();
  assert(
    await modal.evaluate(
      (el) => el.dataset.dark === "true" && !el.style.transform,
    ),
  );
  await shot("dark");
  await dismiss();
  await click("Discard draft");
  await respond(p, "discard");
  await go("Settings");
  await click("Delete workspace");
  assert(await modal.locator(".ld-primary").isDisabled());
  await modal.locator("input").fill("DELETE");
  assert(await modal.locator(".ld-primary").isEnabled());
  await dismiss();
  assert.deepEqual((await data()).courses, saved.courses);
  const backup = await data();
  const restore = async (obj) =>
    p
      .getByLabel("Restore backup")
      .setInputFiles({
        name: "example.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(obj)),
      });
  await restore({ version: -1 });
  await respond(p, "error");
  assert.deepEqual(await data(), backup);
  const changed = JSON.parse(JSON.stringify({ ...backup, name: "Restored sample" }));
  await restore(changed);
  await respond(p, "restore", false);
  assert.deepEqual(await data(), backup);
  await restore(changed);
  await respond(p, "restore");
  assert.equal((await data()).name, changed.name);
  assert.deepEqual((await data()).courses, changed.courses);
  await go("Courses");
  await click("Edit course plan");
  await click("Archive");
  await respond(p, "archive");
  assert((await data()).courses[0].deleted);
  await click("Restore");
  await p.getByText("Archived", { exact: true }).waitFor({ state: "hidden" });
  await p.waitForFunction(
    () => !document.querySelector(".route")?.innerText.includes("Archived"),
  );
  assert.deepEqual((await data()).courses[0].marks, saved.courses[0].marks);
  console.log(
    "Invalid backup, cancelled restore, accepted restore and archive round trip passed",
  );
  await go("Calendar");
  await p.getByText(/Review or edit calendar source/).click();
  await click("Import calendar");
  const addEvent = async (date) => {
    await p.getByLabel("Calendar text").fill(date + " Department meeting");
    await click("Review event dates");
    await click("Approve reviewed entries");
  };
  await addEvent("2027-02-08");
  await respond(p, "import");
  const old = await data();
  assert.equal(old.events.length, 1);
  await addEvent("2027-02-09");
  await respond(p, "warning", false);
  assert.deepEqual(await data(), old);
  await click("Approve reviewed entries");
  await modal.getByRole("button", { name: "Keep both" }).click();
  await respond(p, "import");
  assert.equal((await data()).events.length, 2);
  await p.getByLabel("Calendar entry").selectOption(old.events[0].id);
  await click("Remove event");
  await respond(p, "delete", false);
  assert.equal((await data()).events.length, 2);
  await click("Remove event");
  await respond(p, "delete");
  assert.equal((await data()).events.length, 1);
  console.log(
    "Conflicting calendar import, explicit keep-both, cancel and delete passed",
  );
  assert.deepEqual(errors, []);
  console.log(
    "5 widths, scrolling, keyboard, marks warning, dark mode, reduced motion and typed deletion cancellation passed",
  );
} catch (e) {
  await shot("debug");
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
