import { chromium } from "playwright";
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--no-sandbox"],
});
for (let width of [390, 1024]) {
  const p = await b.newPage({ viewport: { width, height: 950 } });
  await p.setContent(
    (await import("node:fs")).readFileSync(process.argv[2], "utf8"),
  );
  await p.evaluate(() => document.fonts.ready);
  console.log(await p.locator(".layout").boundingBox());
  await p.screenshot({ path: "/tmp/ref" + width + ".png" });
}
await b.close();
