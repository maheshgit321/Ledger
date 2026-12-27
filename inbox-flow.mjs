import {respond} from "./dialog-test-helper.mjs"
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  await p.clock.setFixedTime(new Date("2027-01-04T03:00:00Z"));
  p.setDefaultTimeout(30000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e.message);
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const go = async (name) => {
    await p.locator("#nav-key").waitFor();
    if ((await p.locator("#nav-key").getAttribute("aria-expanded")) !== "true")
      await click("Navigation");
    await p
      .locator("#sections")
      .getByRole("button", { name: new RegExp("^" + name) })
      .click();
  };
  const state = () =>
    p.evaluate(async () => {
      const db = await new Promise((ok, fail) => {
        const open = indexedDB.open("Ledger");
        open.onsuccess = () => ok(open.result);
        open.onerror = fail;
      });
      try {
        return await new Promise((ok, fail) => {
          const req = db
            .transaction("records")
            .objectStore("records")
            .get("current");
          req.onsuccess = () => ok(req.result.data);
          req.onerror = fail;
        });
      } finally {
        db.close();
      }
    });
  const seed = {
    version: 1,
    name: "Sample",
    school: "Institute",
    dept: "EX",
    semester: 4,
    prior: 65,
    points: 489,
    start: "2027-01-04",
    classworkEndInclusive: "2027-04-21",
    events: [],
    subjects: [
      ["EX1", "Systems", 4, "Systems", "A", "A"],
      ["EX2", "Other courses", 22, "=SUM(1)", "A", "A"],
    ],
  };
  await p.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "synthetic.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(seed)),
    });
  await click("Systems");
  await click("Load Theory example");
  await p.getByLabel("Score /").first().fill("0");
  await click("Review and save");
  await respond(p,"revision");
  await p.getByText("Edit course plan", { exact: true }).first().waitFor();
  await go("Inbox");
  const propose = async (text) => {
    await p.getByLabel("Command", { exact: true }).fill(text);
    await click("Review proposals");
    await p.getByText("1 unverified proposals").waitFor();
  };
  const approve = async () => {
    await click("Approve");
    await respond(p,"import");
    await p.getByText("0 unverified proposals").waitFor();
  };
  await propose("Systems CA1 40%");
  await p.getByLabel(/Name=weight/).fill("!CA1=40=60, Viva=60=20");
  await p.getByLabel("If maximum changes").selectOption("scale");
  await click("Save draft");
  await p.waitForFunction(
    () => document.querySelector('input[value^="!CA1="]') !== null,
  );
  await p.waitForTimeout(650);
  await p.reload();
  await go("Inbox");
  await p
    .getByText(/Archive CA2/)
    .first()
    .waitFor();
  await approve();
  const course = (await state()).courses[0];
  assert.equal(course.marks[0].raw, 0);
  assert.equal(course.marks[1].name, "Viva");
  assert.equal(course.versions.at(-1).plan.marks[1].name, "CA2");
  console.log(
    "Restored replacement draft, zero retained and prior plan archived",
  );
  await propose("Essay due 2027-01-05");
  await approve();
  const task = (await state()).tasks[0];
  await propose("Essay extended from 2027-01-05 to 2027-01-08");
  await p.getByText(/Same title found/).waitFor();
  assert(
    await p.getByRole("button", { name: "Approve", exact: true }).isDisabled(),
  );
  await p.getByLabel("Revision of").selectOption(task.id);
  await approve();
  assert.equal((await state()).tasks[0].date, "2027-01-08");
  await click("Undo");
  await p.getByText("1 unverified proposals").waitFor();
  assert.deepEqual((await state()).tasks, [task]);
  assert.deepEqual(errors, []);
  console.log("Revised deadline approval guard, update and undo passed");
} finally {
  await browser.close();
}
