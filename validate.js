const date = (x) =>
  typeof x === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const time=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
const grade=x=>["S","A","B","C","D","E","F"].includes(x);
const string=x=>typeof x==="string";
const finite=Number.isFinite;
function check(x) {
  if (!x)
    throw Error(
      "Invalid or unsupported Ledger data. Original workspace unchanged.",
    );
}
export function inspectAttachment(v){
 check(string(v)&&v.length<=21000000);
 const m=/^data:(image\/(?:png|jpeg|webp)|application\/pdf|text\/(?:plain|csv)|application\/vnd.openxmlformats-officedocument.spreadsheetml.sheet);base64,/.exec(v);
 check(m);
 const body=v.slice(m[0].length);
 check(body.length>0&&body.length%4===0&&!/[^A-Za-z0-9+/=]/.test(body)&&!body.slice(0,-2).includes("="));
 let head,tail;
 try{ head=atob(body.slice(0,128));tail=atob(body.slice(-128)); }catch{check(false)}
 const sig={
   "image/png":head.startsWith("\x89PNG\r\n\x1a\n")&&head.includes("IHDR"),
   "image/jpeg":head.startsWith("\xff\xd8\xff"),
   "image/webp":head.startsWith("RIFF")&&head.slice(8,12)==="WEBP",
   "application/pdf":head.startsWith("%PDF-"),
   "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":head.startsWith("PK\x03\x04"),
 };
 check(m[1].startsWith("text/")?!head.includes("\0")&&!tail.includes("\0"):sig[m[1]]);
}
function safe(node, depth = 0) {
  check(depth < 40);
  if(typeof node==="number")check(finite(node));
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) {
    check(!["__proto__", "prototype", "constructor","ledgerBlob"].includes(k));
    if (k === "url" || k === "evidence")inspectAttachment(v);
    safe(v, depth + 1);
  }
}
function identities(a){
 check(Array.isArray(a)&&a.every(r=>r&&string(r.id)&&r.id.length>0)&&new Set(a.map(r=>r.id)).size===a.length);
}
function slot(s){check(time(s.start)&&time(s.end)&&s.start<s.end&&(!("units"in s)||finite(s.units)&&s.units>0))}
export function inspect(x) {
  safe(x);
  check(
    x && x.version===1&&
      string(x.name) && string(x.school)&&string(x.dept)&&
      date(x.start) && (!x.classworkEndInclusive||date(x.classworkEndInclusive)&&x.classworkEndInclusive>=x.start) &&
      Array.isArray(x.events) &&
      x.events.every(
        (e) =>
          date(e.start) &&
          date(e.endInclusive) &&
          e.endInclusive >= e.start &&
          string(e.title),
      ),
  );
  identities(x.events);
  if (x.subjects!==undefined) {
    check(!x.courses&&!x.sessions&&Array.isArray(x.subjects)&&x.subjects.every(a=>Array.isArray(a)&&a.length===6&&string(a[0])&&string(a[1])&&string(a[3])&&finite(a[2])&&a[2]>0&&grade(a[4])&&grade(a[5])));
    return;
  }
  check(string(x.uid)&&x.uid&&string(x.ink)&&/^#[0-9a-f]{6}$/i.test(x.ink)&&Array.isArray(x.map)&&x.map.length===7&&x.map.every(finite));
  for (const name of ["tasks", "courses", "sessions", "scenarios"])identities(x[name]);
  check(Array.isArray(x.files)&&Array.isArray(x.slots));
  x.slots.forEach(slot);
  x.sessions.forEach(s=>{check(date(s.date));slot(s)});
  check(x.tasks.every(t=>date(t.date)&&string(t.title)));
  if(x.sources)check(Array.isArray(x.sources)&&x.sources.every(f=>string(f.url)&&string(f.name)));
  for(const c of x.courses){
   check(string(c.name)&&c.name&&string(c.code)&&c.code&&finite(c.cr)&&c.cr>0&&Array.isArray(c.cuts)&&c.cuts.length===7&&c.cuts.every(finite)&&grade(c.goal)&&grade(c.stretch)&&(!c.posted||grade(c.posted)));
   identities(c.marks);identities(c.topics);
   if(c.files){
     identities(c.files);
     check(c.files.every(f=>string(f.url)&&string(f.name)));
   }
   for(const m of c.marks){
    check(string(m.name)&&[m.max,m.weight,m.min,m.step].every(finite)&&[m.raw,m.lock].every(n=>n===""||finite(n))&&(!m.date||date(m.date))&&(!m.time||time(m.time)));
   }
  }
}
