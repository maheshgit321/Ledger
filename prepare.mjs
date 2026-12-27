import { copyFileSync as copy, mkdirSync } from "node:fs";
mkdirSync("public/local", { recursive: true });
for (const f of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "pdfjs-dist/build/pdf.worker.min.mjs",
])
  copy("node_modules/" + f, "public/local/" + f.split("/").at(-1));
