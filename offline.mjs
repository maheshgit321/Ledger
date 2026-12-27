import { readdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const urls = [
  "/",
  ...readdirSync("dist", { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile())
    .map((x) =>
      (x.parentPath + "/" + x.name).replaceAll("\\", "/").replace(/^dist/, ""),
    )
    .filter((x) => x != "/sw.js"),
];
writeFileSync(
  "dist/sw.js",
  `const key='ledger-${randomUUID()}'
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(${JSON.stringify(urls)}))))
self.addEventListener('activate',e=>e.waitUntil(Promise.all([clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(x=>x.startsWith('ledger-')&&x!==key).map(x=>caches.delete(x))))])))
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(key).then(c=>c.match(e.request,{ignoreVary:true})).then(r=>r||fetch(e.request)))})
self.addEventListener('pushsubscriptionchange',e=>e.waitUntil(clients.matchAll({type:'window'}).then(all=>all.forEach(c=>c.postMessage('refresh schedule')))))
self.addEventListener('push',e=>{const x=e.data?.json()||{};const page=['Today','Attendance','Calendar'].includes(x.page)?x.page:'Today';e.waitUntil(self.registration.showNotification('Ledger',{body:'Open Ledger to review your day.',tag:x.tag,data:{page}}))})
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('/#'+(e.notification.data?.page||'Today')))})`,
);
