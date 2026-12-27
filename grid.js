// Detect table boundaries on ruled scans. Preserve spans instead of duplicating wide lab cells.
export function boundaries(rgba, width, height) {
  function find(size, ratio) {
    const edges = [];
    let last = -10;
    for (let i = 0; i < size; i++)
      if (ratio(i) > 0.55) {
        if (i - last > 4) edges.push(i);
        last = i;
      }
    return edges;
  }
  function ink(x, y) {
    const k = (y * width + x) * 4;
    return rgba[k] + rgba[k + 1] + rgba[k + 2] < 390;
  }
  function vertical(x, y0, y1) {
    let n = 0;
    for (let j = y0; j < y1; j++) if (ink(x, j)) n++;
    return n / (y1 - y0);
  }
  const ys = find(height, (y) => {
    let n = 0;
    for (let x = 0; x < width; x++) if (ink(x, y)) n++;
    return n / width;
  });
  if (ys.length < 3 || ys.length > 18) return [];
  const xs = find(width, (x) =>
    Math.max(vertical(x, ys[0], ys.at(-1)), vertical(x, ys[0], ys[1])),
  );
  if (xs.length < 3 || xs.length > 17) return [];
  return ys.slice(1).map((bottom, r) => {
    const top = ys[r],
      row = [];
    let col = 0;
    for (let i = 1; i < xs.length; i++)
      if (i === xs.length - 1 || vertical(xs[i], top, bottom) > 0.55) {
        const w = xs[i] - xs[col] - 10,
          h = bottom - top - 10;
        if (w < 14 || h < 14) return [];
        row.push({
          col,
          span: i - col,
          left: xs[col] + 5,
          top: top + 5,
          width: w,
          height: h,
        });
        col = i;
      }
    return row;
  });
}
// Score the strongest horizontal rules on a small working copy. Reject
// weak peaks and let the user rotate manually rather than skewing dense text.
export function skew(rgba, width, height) {
  const dots = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (rgba[i] + rgba[i + 1] + rgba[i + 2] < 520) dots.push(x, y);
    }
  if (dots.length < width * 3 || dots.length > width * height) return 0;
  const bins = new Uint32Array(2 * width + height + 1);
  function score(a) {
    bins.fill(0);
    const slope = Math.tan((a * Math.PI) / 180);
    for (let i = 0; i < dots.length; i += 2)
      bins[width + dots[i + 1] - Math.round(dots[i] * slope)]++;
    let sum = 0;
    for (const n of bins) if (n > width * 0.32) sum += n * n;
    return sum;
  }
  const initial = score(0);
  let best = initial,
    angle = 0;
  for (let a = -12; a <= 12; a += 0.25) {
    const s = score(a);
    if (s > best) {
      best = s;
      angle = a;
    }
  }
  return best > Math.max(initial * 1.25, width * width * 0.65) ? angle : 0;
}
function flattened(src) {
  const preview = document.createElement("canvas");
  const scale = Math.min(1, 680 / Math.max(src.width, src.height));
  preview.width = Math.max(1, Math.round(scale * src.width));
  preview.height = Math.max(1, Math.round(scale * src.height));
  const ctx = preview.getContext("2d");
  ctx.drawImage(src, 0, 0, preview.width, preview.height);
  const angle = skew(
    ctx.getImageData(0, 0, preview.width, preview.height).data,
    preview.width,
    preview.height,
  );
  if (!angle) return src;
  const a = (angle * Math.PI) / 180;
  preview.width = Math.ceil(
    src.width * Math.cos(a) + src.height * Math.abs(Math.sin(a)),
  );
  preview.height = Math.ceil(
    src.height * Math.cos(a) + src.width * Math.abs(Math.sin(a)),
  );
  if (preview.width * preview.height > 24000000) return src;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, preview.width, preview.height);
  ctx.translate(preview.width / 2, preview.height / 2);
  ctx.rotate(-a);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return preview;
}
export async function readGrid(src, worker) {
  const canvas = flattened(src);
  const { width, height } = canvas;
  const rows = boundaries(
    canvas.getContext("2d").getImageData(0, 0, width, height).data,
    width,
    height,
  );
  if (!rows.length || rows.some((row) => !row.length)) return "";
  const lines = [],
    times = [];
  for (const [ri, row] of rows.entries()) {
    let weekday = "";
    for (const { col, span, ...rectangle } of row) {
      const { data } = await worker.recognize(canvas, { rectangle });
      const cell = data.text.trim().replace(/\s+/g, " ");
      if (!ri) {
        times[col] = cell.match(/\d{1,2}[:.]\d{2}/g) || [];
        continue;
      }
      if (!col) {
        weekday = cell;
        continue;
      }
      if (!cell || /^(break|free|lunch)$/i.test(cell)) continue;
      lines.push(
        [
          weekday,
          times[col]?.[0] + "-" + times[col + span - 1]?.at(-1),
          cell,
          "units=" + span,
        ].join(" "),
      );
    }
  }
  return lines.join("\n");
}
