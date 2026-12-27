import { scheduler } from "./job-service.mjs";

import { DatabaseSync } from "node:sqlite";
import { sendNotification, setVapidDetails } from "web-push";

const {
  PUSH_SECRET,
  VAPID_PUBLIC,
  VAPID_PRIVATE,
  VAPID_CONTACT,
  LEDGER_ORIGIN,
} = process.env;
if (!PUSH_SECRET || PUSH_SECRET.length < 24 || !LEDGER_ORIGIN)
  throw Error("Configure credentials and exact Ledger origin");
setVapidDetails(VAPID_CONTACT, VAPID_PUBLIC, VAPID_PRIVATE);
const db = new DatabaseSync(process.env.JOB_DB || "../private-jobs.sqlite");
const { server, tick } = scheduler(
  db,
  PUSH_SECRET,
  LEDGER_ORIGIN,
  sendNotification,
);
server.listen(4181, "127.0.0.1");
async function poll() {
  try {
    await tick();
  } catch {
    console.error("Scheduled delivery check failed. Retrying in 30 seconds.");
  }
  setTimeout(poll, 30000);
}
poll();
