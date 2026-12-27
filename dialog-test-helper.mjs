import assert from "node:assert/strict";
export async function respond(page, kind, answer = true) {
  const modal = page.locator("dialog.ledger-dialog[open]");
  await modal.waitFor();
  const instance = await modal.elementHandle();
  assert.equal(
    await modal.getAttribute("data-kind"),
    kind,
    await modal.innerText(),
  );
  if (typeof answer === "string") await modal.locator("input").fill(answer);
  await modal.locator(answer === false ? ".ld-cancel" : ".ld-primary").click();
  await instance.waitForElementState("hidden");
}
