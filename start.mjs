// Serve only the bundled app. No imports, backups or reference files are reachable.
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL("./dist/", import.meta.url));
const files = new Map();
for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const path = join(f.parentPath, f.name);
  files.set("/" + relative(dir, path).replaceAll("\\", "/"), path);
}
const mime = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".html": "text/html",
  ".css": "text/css",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain",
  ".gz": "application/gzip",
};
const port = Number(process.env.LEDGER_PORT || 4173);
createServer((req, res) => {
  const url = req.url.split("?")[0];
  const path = files.get(url === "/" ? "/index.html" : url);
  if (!path || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": mime[extname(path)] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache",
  });
  res.end(req.method === "HEAD" ? undefined : readFileSync(path));
}).listen(port, "localhost", () =>
  console.log("Ledger · http://localhost:" + port),
);
