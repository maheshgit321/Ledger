import { chromium } from "playwright";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seed } from "./fixture.mjs";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "ledger-zoom-"));
mkdirSync(join(dir, "Default"));
writeFileSync(
  join(dir, "Default", "Preferences"),
  JSON.stringify({
    partition: {
      default_zoom_level: { x: Math.log(2) / Math.log(1.2) },
      per_host_zoom_levels: {
        x: { localhost: { zoom_level: Math.log(2) / Math.log(1.2) } },
      },
    },
  }),
);
const ctx = await chromium.launchPersistentContext(dir, {
  viewport: null,
  executablePath: process.env.CHROME,
  args: ["--window-size=1920,1080"],
});
try {
  const p = ctx.pages()[0];
  await p.goto(process.env.LEDGER_URL || "http://localhost:4173/");
  console.log(
    await p.evaluate(() => [outerWidth, innerWidth, devicePixelRatio]),
  );
  assert(
    await p.evaluate(
      () =>
        Math.abs(devicePixelRatio - 2) < 0.01 &&
        Math.abs(2 * innerWidth - outerWidth) < 24,
    ),
  );
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "example.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(seed)),
    });
  await p.locator(".metrics").waitFor();
  await p.waitForTimeout(600);
  const nav = p.locator("#nav-key");
  await nav.focus();
  await p.keyboard.press("Enter");
  await p.locator("nav").waitFor();
  await p.keyboard.press("Escape");
  await p.waitForTimeout(600);
  assert(await nav.evaluate((e) => document.activeElement === e));
  assert(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  );
  console.log("Native Chromium 200% zoom, keyboard focus and overflow passed");
} finally {
  await ctx.close();
}
