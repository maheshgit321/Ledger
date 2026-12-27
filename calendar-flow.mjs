import {respond} from "./dialog-test-helper.mjs"
import { chromium } from "playwright";
import { seed } from "./fixture.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 890 },
  reducedMotion: "reduce",
});
const errors = [];
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => errors.push(e.message));
await page.clock.setFixedTime(new Date("2027-01-04T13:00:00Z"));
const byButton = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => byButton(name).click();
const route = async (name) => {
  await page.locator("#nav-key").waitFor();
  if (!(await page.locator("nav").isVisible())) await click("Navigation");
  await page
    .locator("nav")
    .getByRole("button", { name: new RegExp("^" + name) })
    .click();
  await page.getByRole("heading", { name, exact: true }).waitFor();
};
const text = (x) => page.getByText(x, { exact: true });
const expectVisible = async (x) => text(x).first().waitFor();
const screenshot = async (name) => {
  assert(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  );
  await page.screenshot({
    path: "evidence/calendar/" + name + ".png",
    fullPage: true,
  });
};
mkdirSync("evidence/calendar", { recursive: true });
try {
  await page.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(seed)),
    });
  await route("Calendar");
  const month = page.getByRole("region", { name: "Month calendar" });
  await month.waitFor();
  assert.equal(await page.locator(".dates.Month > button").count(), 31);
  const timetable = page
    .locator("details")
    .filter({
      has: page.getByText("Import or revise weekly timetable", { exact: true }),
    })
    .first();
  await text("Import or revise weekly timetable").click();
  await page
    .getByLabel("Timetable text")
    .fill(
      "Mon 09:00-11:00 EX106 room=Lab units=2\nTue 11:00-12:00 EX101 R2\nWed 14:00-15:00 UNKNOWN",
    );
  await click("Parse for review");
  await expectVisible("Unresolved · UNKNOWN");
  assert(!(await byButton("Approve schedule").isVisible()));
  await byButton("Remove").last().click();
  await click("Approve schedule");
  await respond(page,"import");
  await page.locator(".decision").first().waitFor();
  await click("Approve schedule");
  await respond(page,"import");
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".decision").count(), 1);
  console.log("Review required and reimport idempotent");
  await timetable.locator("summary").first().click();
  await page
    .locator("label")
    .filter({ hasText: /^view/ })
    .locator("select")
    .first()
    .selectOption("Week");
  await page.getByRole("region", { name: "Week calendar" }).waitFor();
  await screenshot("week");
  await page
    .locator("label")
    .filter({ hasText: /^view/ })
    .locator("select")
    .first()
    .selectOption("Day");
  await click("Present");
  await expectVisible("Present");
  await page.locator(".decision").filter({ hasText: "Present" }).waitFor();
  await click("Next day");
  await click("Reschedule");
  await page.locator(".interval input[type=date]").fill("2027-01-06");
  if (process.env.LEDGER_RECURRING_TEST === "1") {
    await page
      .locator(".interval select").filter({hasText:"This and following"})
      .selectOption("This and following");
    await click("Review recurring move");
    await respond(page,"attendance");
    await page.locator(".decision").waitFor({ state: "detached" });
    await click("Next day");
    await expectVisible("Pending");
    for (let i = 0; i < 6; i++) await click("Next day");
    await page.getByText(/No classes, work or events/).waitFor();
    await click("Next day");
    await expectVisible("Pending");
    assert.equal(await page.locator(".decision").count(), 1);
    console.log("Recurring change moved this and next week exactly once");
    await page.reload();
    await route("Calendar");
    assert.equal(
      await page.locator(".decision").first().textContent(),
      "Present",
    );
    assert.deepEqual(errors, []);
    console.log("Earlier attendance preserved on reload");
  } else {
    await byButton("Move once · clear date if undecided").click();
    await page.locator(".decision").filter({ hasText: "Moved" }).waitFor();
    await click("Reschedule");
    await page.locator(".interval input[type=date]").fill("2027-01-07");
    await byButton("Move once · clear date if undecided").click();
    await page.waitForTimeout(300);
    await click("Next day");
    await page.getByText(/No classes, work or events/).waitFor();
    await click("Next day");
    await expectVisible("Pending");
    await click("Cancelled");
    await page.locator(".decision").filter({ hasText: "Cancelled" }).waitFor();
    await click("Undo");
    await page.locator(".decision").filter({ hasText: "Pending" }).waitFor();
    console.log("Repeated original move, cancellation and undo passed");
    await route("Attendance");
    await page.getByLabel("through", { exact: true }).fill("2027-01-07");
    await page
      .getByLabel("OD evidence")
      .first()
      .setInputFiles({
        name: "proof.pdf",
        mimeType: "application/pdf",
        buffer: await page.pdf(),
      });
    await expectVisible("Evidence ready");
    await click("Request OD locally (1)");
    await respond(page,"attendance");
    await page.getByLabel("OD decision").waitFor();
    await page.getByLabel("OD decision").selectOption("Approved");
    await page.waitForTimeout(400);
    await page.getByLabel("OD decision").selectOption("Rejected");
    await page.waitForTimeout(400);
    await page.reload();
    await route("Attendance");
    assert.equal(await page.getByLabel("OD decision").inputValue(), "Rejected");
    assert(
      (
        await page.locator("a[download=evidence]").first().getAttribute("href")
      ).startsWith("data:application/pdf"),
    );
    await page.setViewportSize({ width: 320, height: 800 });
    await screenshot("attendance-phone");
    await route("Calendar");
    await page.getByRole("region", { name: "Month calendar" }).waitFor();
    await screenshot("month-phone");
    assert.equal(
      await page.locator(".decision").first().textContent(),
      "Present",
    );
    console.log("OD reversal persisted, 320px grids and history passed");
    assert.deepEqual(errors, []);
  }
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(0, 800));
  throw e;
} finally {
  await browser.close();
}
