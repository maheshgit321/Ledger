import { chromium } from "playwright";
import { seed } from "./fixture.mjs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const p = await browser.newPage({ reducedMotion: "no-preference" });
  await p.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "example.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(seed)),
    });
  await p.locator(".route progress").waitFor();
  await p.waitForTimeout(1200);
  for (const reduce of [false, true]) {
    await p.emulateMedia({
      reducedMotion: reduce ? "reduce" : "no-preference",
    });
    await p.waitForTimeout(300);
    const result = await p.evaluate(async () => {
      const route = document.querySelector(".route"),
        bar = route.querySelector("progress");
      const nodes = ["chart", "notice", "decision"].map((key) => {
        const el = document.createElement("span");
        el.dataset[key] = "test";
        route.appendChild(el);
        return el;
      });
      const changes = Array(4).fill(false),
        targets = [bar, ...nodes];
      const observer = new MutationObserver((records) => {
        for (const record of records)
          changes[targets.indexOf(record.target)] = true;
      });
      for (const target of targets)
        observer.observe(target, {
          attributes: true,
          attributeFilter: ["style"],
        });
      nodes[2].dataset.decision = "Present";
      const before = bar.value;
      bar.value = 50;
      await new Promise((resolve) => setTimeout(resolve, 1100));
      observer.disconnect();
      const settled = targets.every(
        (n) => !n.style.opacity && !n.style.transform && !n.style.clipPath,
      );
      bar.value = before;
      nodes.forEach((n) => n.remove());
      return { changes, settled };
    });
    console.log(reduce ? "Reduced" : "Standard", result);
    assert(result.settled);
    assert(result.changes.every((x) => x === !reduce));
  }
} finally {
  await browser.close();
}
