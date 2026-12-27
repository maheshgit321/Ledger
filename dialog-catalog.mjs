// Collect each call site's presentation options. Dynamic data and writes use fixtures.
// End-to-end record and persistence checks live in dialog-flow and the feature flows.
import { parse } from "espree";
import { createServer } from "vite";
import { chromium } from "playwright";
import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const cases = [];
for (const file of readdirSync(".").filter(
  (f) => f.endsWith(".jsx") && f !== "dialogs.jsx",
)) {
  const src = parse(readFileSync(file, "utf8"), {
    sourceType: "module",
    ecmaVersion: "latest",
    ecmaFeatures: { jsx: true },
    loc: true,
  });
  function visit(n) {
    if (
      n.type === "CallExpression" &&
      ["ask", "inform", "input"].includes(n.callee.name)
    ) {
      const call = n.callee.name;
      const [a, b, c, d, options] = n.arguments;
      const value = (node, fallback) =>
        node && node.type === "Literal" ? node.value : fallback;
      const config = { file, line: n.loc.start.line, call };
      if (call === "ask") {
        Object.assign(config, {
          kind: value(a, "import"),
          title: value(b, "Approve task?"),
          action: value(c, "Apply change"),
          message: value(d, "Review this synthetic change."),
        });
        for (const prop of options?.properties || [])
          config[prop.key.name] = value(prop.value, true);
      } else if (call === "input")
        Object.assign(config, {
          kind: "input",
          title: value(a, "Input"),
          message: value(b, "Enter a grade."),
          initial: value(c, ""),
        });
      else
        Object.assign(config, {
          kind: value(c, "error"),
          message: value(a, "Synthetic message"),
          title: value(b, "Check your entry"),
        });
      cases.push(config);
    }
    for (const v of Object.values(n))
      for (const child of Array.isArray(v) ? v : [v])
        if (child?.type) visit(child);
  }
  visit(src);
}
assert(cases.length >= 64);
const server = await createServer({
  server: { host: "localhost", port: 4323, strictPort: true },
  mode: "test",
  envDir: false,
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 320, height: 568 },
  });
  await page.goto("http://localhost:4323/");
  await page.getByText("Start blank").waitFor();
  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    const report = await page.evaluate(async (cases) => {
      const { ask, inform, input } = await import("/dialogs.jsx");
      const check = (condition, source) => {
        if (!condition) throw Error(JSON.stringify(source));
      };
      const logs = [];
      for (const item of cases) {
        const { file, line, kind, title, action, message, call } = item;
        let writes = 0;
        const options = {};
        for (const key of ["initial", "required", "cancel", "alternative"])
          if (key in item) options[key] = item[key];
        if (item.commit)
          options.commit = async () => {
            writes++;
            return true;
          };
        if (item.rows)
          Object.assign(options, {
            course: { code: "EX1", cr: 3, name: "Example" },
            rows: [{ field: "Credits", before: "4", after: "3" }],
          });
        for (const approve of [false, true]) {
          const result =
            call === "ask"
              ? ask(kind, title, action, message, options)
              : call === "input"
                ? input(title, message, options.initial)
                : inform(message, title, kind);
          await new Promise((r) => setTimeout(r, 0));
          const dialog = document.querySelector("dialog.ledger-dialog[open]");
          check(
            dialog?.dataset.kind === kind &&
              dialog.querySelector("h2").textContent === title,
            item,
          );
          const field = dialog.querySelector("input"),
            primary = dialog.querySelector(".ld-primary");
          check(
            dialog.scrollWidth <= dialog.clientWidth + 1 &&
              primary.getBoundingClientRect().bottom <= innerHeight,
            item,
          );
          if (item.required) check(primary.disabled, item);
          if (approve && field) {
            Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            ).set.call(field, item.required || "Example");
            field.dispatchEvent(new Event("input", { bubbles: true }));
            await Promise.resolve();
          }
          if (approve) {
            check(!primary.disabled, item);
            primary.click();
          } else dialog.querySelector(".ld-close").click();
          const answer = await result;
          check(approve ? !!answer : answer === null, item);
          check(writes === (approve && item.commit ? 1 : 0), item);
        }
        logs.push(file + "#" + line + " · " + kind + " · " + title);
      }
      return logs;
    }, cases);
    if (width === 320) console.log(report.join("\n"));
    console.log(
      width + "px",
      report.length,
      "call sites passed isolated presentation, cancel and accept with simulated effects",
    );
  }
} finally {
  await browser.close();
  await server.close();
}
