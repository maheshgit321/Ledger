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
      .getByRole("button", { name, exact: true })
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
  await p.evaluate(() => navigator.serviceWorker.ready);
  const paper = await browser.newPage();
  await paper.setContent(
    '<h1>Systems assignment due 2027-01-10</h1><p style="break-before:page">Second page</p>',
  );
  const pdf = {
    name: "paper.pdf",
    mimeType: "application/pdf",
    buffer: await paper.pdf(),
  };
  await paper.close();
  await go("Inbox");
  const read = async (file, keyword) => {
    await p.getByLabel("Choose source").setInputFiles(file);
    await click("Extract locally");
    await p.waitForFunction(
      (k) =>
        document
          .querySelector("textarea[aria-label=Command]")
          .value.includes(k),
      keyword,
    );
  };
  await read(pdf, "Second page");
  const E = (await import("exceljs")).default,
    w = new E.Workbook();
  w.addWorksheet("Scores").addRows([
    ["Roll", "Name", "Score"],
    ["A", "Example Name", 15],
    ["B", "Other Name", 21],
  ]);
  await read(
    {
      name: "scores.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: await w.xlsx.writeBuffer(),
    },
    "Example Name\t15",
  );
  console.log("Two-page PDF and XLSX extraction passed");
  await go("Settings");
  const download = p.waitForEvent("download");
  await click("Excel");
  const x = new E.Workbook();
  await x.xlsx.readFile(await (await download).path());
  assert.equal(x.worksheets.length, 3);
  assert.equal(x.worksheets[0].getCell("B3").value, "'=SUM(1)");
  assert((await p.pdf({ format: "A4" })).length > 5000);
  console.log("XLSX formula guard and print passed");
  await go("Overview");
  await click("Systems");
  await click("Load Theory example");
  await p.getByLabel("Due", { exact: true }).first().fill("2027-01-05");
  await p.getByLabel("Paper time (IST)").first().fill("08:30");
  await click("Add topic");
  await p.getByLabel("Attach document").setInputFiles(pdf);
  await p.getByText("paper.pdf", { exact: true }).first().waitFor();
  await click("Review and save");
  await respond(p,"revision");
  await p.waitForFunction(
    () => !document.querySelector('[aria-label="Attach document"]'),
  );
  assert.equal(
    (await state()).courses[0].files[0].url.split(",")[1],
    pdf.buffer.toString("base64"),
  );
  await p.context().setOffline(true);
  await p.reload();
  await go("Today");
  await p.getByText(/Exam mode/).click();
  await p.getByText(/1440 minutes until start/).waitFor();
  await click("Mark revised");
  await p.waitForTimeout(500);
  assert.equal((await state()).courses[0].topics[0].count, 1);
  await go("Overview");
  await click("Systems");
  await p.getByText("Preview", { exact: true }).last().click();
  await p.getByText("Page 1 of 2").waitFor();
  await click("Next page");
  await p.getByText("Page 2 of 2").waitFor();
  assert.deepEqual(errors, []);
  console.log("Offline paper, exam countdown, revision and vault passed");
} finally {
  await browser.close();
}
