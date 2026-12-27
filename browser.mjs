import {respond} from "./dialog-test-helper.mjs"
import { chromium } from "playwright";
import { readFileSync as read } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ acceptDownloads: true }),
  p = await context.newPage();
p.setDefaultTimeout(60000);
// Keep IST reproducible while allowing GSAP to advance its animation clock.
await p.clock.install({time:new Date("2027-01-04T13:00:00Z")});
const errors = [];
p.on("requestfailed", (r) => console.log("failed", r.url(), r.failure()));
p.on("pageerror", (e) => {
  console.log(e.message);
  errors.push(e);
});
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 150));
});
const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click(),
  go = async (name) => {
    if(!await p.locator('nav').isVisible())await click("Navigation");
    await p.locator('nav').getByRole('button',{name:new RegExp('^'+name)}).click();
  };
const url = process.env.LEDGER_URL || "http://localhost:4173/";
await p.goto(url);
import {seed} from "./fixture.mjs";
const upload = async (data) =>
  p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
await upload(seed);
await p.locator(".metrics .sr").getByText("9.231").waitFor();
await p.evaluate(() => navigator.serviceWorker.ready);
await p.waitForTimeout(1300);
for (const width of [320, 390, 768, 1024, 1440]) {
  await p.setViewportSize({ width, height: 950 });
  await p.evaluate(() => document.fonts.ready);
  console.log(width, await p.locator(".layout").boundingBox());
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.screenshot({
    path: "docs/overview-" + width + ".png",
    fullPage: true,
  });
}
console.log(
  await p.evaluate(() =>
    Array.from(document.fonts, (f) => [f.family, f.status]),
  ),
);
await p.selectOption("#goal", "9.45+ SGPA");
await p.locator(".metrics .sr").getByText("9.462").waitFor();
await click("Control Systems I");
await click("Load Theory example");
for (const [i, v] of [24, 27, 9].entries())
  await p.getByLabel("Score /").nth(i).fill(String(v));
await p
  .getByText(/Final 74\/100/)
  .first()
  .waitFor();
await click("Review and save");
await respond(p,"revision");
await p
  .getByText(/Forecast A/)
  .first()
  .waitFor();
for (const name of [
  "Today",
  "Attendance",
  "Simulator",
  "Analytics",
  "Inbox",
  "Settings",
  "Calendar",
]) {
  await go(name);
  await p.getByRole("heading", { name, exact: true }).first().waitFor();
  console.log(name);
}
await p.getByText("Import or revise weekly timetable").click();
await p.getByLabel("Choose source").setInputFiles("docs/grid.png");
await click("Extract locally");
await p.waitForFunction(
  () => document.querySelector("textarea")?.value.length > 0,
  null,
  { timeout: 40000 },
);
console.log(await p.locator("textarea").inputValue());
await click("Parse for review");
await p
  .getByText(/Unresolved · UNKNOWN/)
  .first()
  .waitFor();
await p.getByRole("button", { name: "Remove", exact: true }).last().click();
await click("Approve schedule");
await respond(p,"import");
await p.getByText(/classes · affected dates/).waitFor();
await p.waitForTimeout(800);
await go("Today");
await click("Attended all");
await respond(p,"attendance");
await p.waitForTimeout(500);
await p.getByText(/No unanswered/).waitFor();
await click("Undo");
await p.getByRole("button", { name: "Attended all", exact: true }).waitFor();
await click("Redo");
await p.getByText(/No unanswered/).waitFor();
await go("Settings");
const file = p.waitForEvent("download");
await click("Export JSON");
const data = JSON.parse(read(await (await file).path()));
assert.equal(data.courses[0].marks[0].raw, 24);
assert(data.sessions.length > 0);
assert.equal(data.sessions[0].status, "Present");
assert(data.sessions.every((s) => s.end === "11:00" && s.code === "EX106"));

const other = await browser.newPage();
await other.goto(url);
await other.getByText("Start blank").waitFor();
await other.locator("input[type=file]").setInputFiles({
  name: "restore.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(data)),
});
await other.getByText("3 marks entered").waitFor();
await other.getByLabel('Navigation',{exact:true}).click()
await other.locator('nav').getByRole('button',{name:"Settings"}).click()
const restoredDownload=other.waitForEvent('download')
await other.getByRole('button',{name:'Export JSON'}).click()
const restored=JSON.parse(read(await (await restoredDownload).path()))
for(const x of [data,restored]){delete x.at;delete x.rev}
assert.deepStrictEqual(restored,data)
console.log("Full backup comparison passed including original timetable image")
await p.waitForFunction(() => !!navigator.serviceWorker.controller);
await context.setOffline(true);
await p.reload();
console.log(
  await p
    .locator("body")
    .innerText()
    .then((x) => x.slice(0, 120)),
);
await p.getByText("3 marks entered").waitFor();
assert.equal(errors.length, 0);
console.log("Offline and restore passed");
await browser.close();
