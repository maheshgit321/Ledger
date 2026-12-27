import { chromium } from "playwright";
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--no-sandbox"],
});
const p = await b.newPage();
p.on("requestfailed", (r) => console.log(r.url(), r.failure()));
p.on("response", (r) => console.log(r.url(), r.fromServiceWorker()));
await p.goto(process.env.LEDGER_URL||"http://localhost:4173/");
await p.evaluate(() => navigator.serviceWorker.ready);
await p.waitForTimeout(1000);
console.log(
  await p.evaluate(async () => [
    !!navigator.serviceWorker.controller,
    await caches.keys(),
    (await (await caches.open((await caches.keys())[0])).keys()).map(
      (r) => r.url,
    ),
  ]),
);
await p.context().setOffline(true);
await p.reload();
await p.waitForTimeout(1000);
console.log(await p.locator("body").innerText());
await b.close();
