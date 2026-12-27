import { ask } from "./dialogs";
import { readGrid } from "./grid";
import React, { useState } from "react";
import { F, B } from "./ui";
export function readFile(f) {
  return new Promise((resolve, reject) => {
    let r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(f);
  });
}
export function Extract({ onText, onSource, privateMode }) {
  const [opt, O] = useState({
      rotate: 0,
      contrast: 100,
      left: 0,
      top: 0,
      width: 100,
      height: 100,
    }),
    [files, L] = useState([]),
    [url, U] = useState(),
    [msg, M] = useState("");
  async function extract() {
    let w;
    try {
      M("Reading locally…");
      const lines = [];
      async function scan(image) {
        if (!w) {
          let t = await import("tesseract.js");
          w = await t.createWorker("eng", 1, {
            workerPath: "/local/worker.min.js",
            corePath: "/local/tesseract-core-lstm.wasm.js",
            langPath: location.origin + "/local",
            workerBlobURL: false,
          });
          await w.setParameters({ tessedit_pageseg_mode: "6" });
        }
        const c = document.createElement("canvas"),
          ctx = c.getContext("2d"),
          x = image.width / 100,
          y = image.height / 100;
        const a = x * opt.width,
          b = y * opt.height,
          r = (opt.rotate * Math.PI) / 180;
        c.width = Math.abs(a * Math.cos(r)) + Math.abs(b * Math.sin(r));
        c.height = Math.abs(b * Math.cos(r)) + Math.abs(a * Math.sin(r));
        if (!c.width || !c.height || c.width * c.height > 24000000)
          throw Error("Adjust crop or resolution");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.translate(c.width / 2, c.height / 2);
        ctx.rotate(r);
        ctx.filter = "contrast(" + opt.contrast + "%)";
        ctx.drawImage(
          image,
          x * opt.left,
          y * opt.top,
          a,
          b,
          -a / 2,
          -b / 2,
          a,
          b,
        );
        if (onSource) {
          let grid = await readGrid(c, w);
          if (grid) {
            lines.push(grid);
            M("Detected ruled cells · verify spans and times");
            return;
          }
        }
        const { data } = await w.recognize(c);
        lines.push(data.text);
        M("OCR confidence " + data.confidence + "% · verify every line");
      }
      for (const f of files) {
        if (f.size > 15000000) throw Error("15 MB limit per file");
        if (f.type === "application/pdf") {
          let pdf = await import("pdfjs-dist");
          pdf.GlobalWorkerOptions.workerSrc = "/local/pdf.worker.min.mjs";
          let doc = await pdf.getDocument({
            data: await f.arrayBuffer(),
            isEvalSupported: false,
          }).promise;
          for (let n = 1; n <= doc.numPages; n++) {
            let p = await doc.getPage(n),
              text = (await p.getTextContent()).items
                .map((x) => x.str + (x.hasEOL ? "\n" : " "))
                .join("");
            if (text.trim()) lines.push(text);
            else {
              const c = document.createElement("canvas"),
                viewport = p.getViewport({ scale: 2 });
              c.width = viewport.width;
              c.height = viewport.height;
              await p.render({ canvas: c, viewport }).promise;
              await scan(c);
            }
          }
        } else if (/image\/(jpeg|png|webp)$/.test(f.type))
          await scan(await createImageBitmap(f));
        else if (/\.xlsx$/i.test(f.name)) {
          let E = (await import("exceljs")).default,
            b = new E.Workbook();
          await b.xlsx.load(await f.arrayBuffer());
          b.eachSheet((s) =>
            s.eachRow((row) =>
              lines.push(
                Array.from(
                  { length: row.cellCount },
                  (_, i) => row.getCell(i + 1).text,
                ).join("\t"),
              ),
            ),
          );
        } else if (/\.(csv|txt)$/i.test(f.name)) lines.push(await f.text());
        else throw Error("Unsupported file");
      }
      onText(
        lines.join("\n"),
        files.map((f) => f.type || "local file").join(", "),
      );
      if (!w) M("Extracted locally · check every line");
      if (onSource)
        onSource(
          await Promise.all(
            files.map(async (f) => ({ name: f.name, url: await readFile(f) })),
          ),
        );
    } catch (e) {
      M(e.message + " · enter manually below");
    } finally {
      await w?.terminate();
    }
  }
  return (
    <>
      <input
        aria-label="Choose source"
        type="file"
        multiple
        accept=".png,.jpg,.jpeg,.webp,.pdf,.xlsx,.csv,.txt"
        onChange={(e) => {
          const a = [...e.target.files];
          L(a);
          U(
            a.length && a[0].type.startsWith("image/")
              ? URL.createObjectURL(a[0])
              : null,
          );
        }}
      />
      {url && (
        <>
          <img src={url} alt="Original source" />
          <div className="row">
            {Object.keys(opt).map((k) => (
              <F
                key={k}
                o={opt}
                k={k}
                type="number"
                change={() => O({ ...opt })}
              />
            ))}
          </div>
          <p>Rotation in degrees · crop and contrast in %</p>
        </>
      )}
      <B disabled={!files.length} run={extract}>
        Extract locally
      </B>
      {import.meta.env.VITE_VISION_URL &&
        !privateMode &&
        files.length === 1 &&
        url && (
          <B
            run={async () => {
              if (
                !(await ask(
                  "warning",
                  "Send image for extraction?",
                  "Send image",
                  "Send this image to " +
                    import.meta.env.VITE_VISION_URL +
                    " for extraction? Do not send class records.",
                ))
              )
                return;
              try {
                if (files[0].size > 15000000) throw Error();
                const response = await fetch(import.meta.env.VITE_VISION_URL, {
                  method: "POST",
                  body: files[0],
                  credentials: "omit",
                  redirect: "error",
                });
                const data = await response.json();
                if (
                  !response.ok ||
                  typeof data.text !== "string" ||
                  data.text.length > 100000
                )
                  throw Error();
                onText(data.text, "Consented vision");
                onSource?.([
                  { name: files[0].name, url: await readFile(files[0]) },
                ]);
                M("Unverified · check every row");
              } catch {
                M("Service unavailable · use local extraction or manual entry");
              }
            }}
          >
            Use configured vision service
          </B>
        )}
      <p role="status">{msg}</p>
    </>
  );
}
