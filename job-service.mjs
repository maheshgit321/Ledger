import { createServer } from "node:http";
import { deliver } from "./jobs.mjs";
export function scheduler(db, PUSH_SECRET, LEDGER_ORIGIN, sendNotification) {
  db.exec("CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY,body TEXT)");
  const get = db.prepare("SELECT body FROM jobs WHERE id=?"),
    put = db.prepare("INSERT OR REPLACE INTO jobs VALUES (?,?)"),
    remove = db.prepare("DELETE FROM jobs WHERE id=?");
  const server = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", LEDGER_ORIGIN);
    res.setHeader("Access-Control-Allow-Headers", "authorization,content-type");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    if (req.method === "OPTIONS") return res.end();
    if (
      req.method !== "POST" ||
      req.headers.authorization !== "Bearer " + PUSH_SECRET
    )
      return res.writeHead(403).end();
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 100000) throw Error();
      }
      const r = JSON.parse(body);
      if (!/^[a-f0-9-]{36}$/.test(r.id)) throw Error();
      if (r.remove) remove.run(r.id);
      else {
        const u = new URL(r.subscription.endpoint);
        if (
          u.protocol !== "https:" ||
          ![
            "fcm.googleapis.com",
            "updates.push.services.mozilla.com",
            "web.push.apple.com",
          ].includes(u.hostname) ||
          u.port ||
          u.username ||
          u.password ||
          !Array.isArray(r.jobs)
        )
          throw Error();
        const old = JSON.parse(get.get(r.id)?.body || "{}");
        r.sent = (old.sent || []).filter((id) =>
          r.jobs.some((j) => j.id === id),
        );
        for (const j of r.jobs) {
          const prev = old.jobs?.find((x) => x.id === j.id);
          if (prev) {
            j.retry = prev.retry;
            j.attempt = prev.attempt;
          }
        }
        put.run(r.id, JSON.stringify(r));
      }
      res.end("OK");
    } catch {
      res.writeHead(400).end();
    }
  });
  async function tick(now = Date.now()) {
    for (const { id, body } of db.prepare("SELECT * FROM jobs").all()) {
      const r = JSON.parse(body),
        alive = await deliver(r, now, sendNotification);
      if (get.get(id)?.body === body) {
        if (alive) put.run(id, JSON.stringify(r));
        else remove.run(id);
      }
    }
  }
  return { server, tick };
}
