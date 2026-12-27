import React, { useState, useRef, useEffect } from "react";
export function Preview({ file }) {
  const [open, O] = useState(false),
    [page, P] = useState(1),
    [total, T] = useState(0),
    [message, M] = useState("");
  const canvas = useRef(null),
    pdf = file.url.startsWith("data:application/pdf"),
    image = file.url.startsWith("data:image");
  useEffect(() => {
    if (!open || image) return;
    let stopped = false,
      task;
    async function render() {
      M("Reading locally…");
      const data = Uint8Array.from(atob(file.url.split(",")[1]), (c) =>
        c.charCodeAt(0),
      );
      if (!pdf) return M(new TextDecoder().decode(data));
      const lib = await import("pdfjs-dist");
      if (stopped) return;
      lib.GlobalWorkerOptions.workerSrc = "/local/pdf.worker.min.mjs";
      task = lib.getDocument({ data, isEvalSupported: false });
      const doc = await task.promise;
      if (stopped) return;
      T(doc.numPages);
      const sheet = await doc.getPage(page);
      if (stopped) return;
      const { width, height } = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({
        scale: Math.min(2, 1600 / width, 2400 / height),
      });
      await sheet.render({ canvas: canvas.current, viewport }).promise;
      if (!stopped) M("Page " + page + " of " + doc.numPages);
    }
    render().catch(() => {
      if (!stopped) M("Preview unavailable. Download the file to view it.");
    });
    return () => {
      stopped = true;
      task?.destroy();
    };
  }, [open, page, file.url, image, pdf]);
  return (
    <details onToggle={(e) => O(e.currentTarget.open)}>
      <summary>Preview</summary>
      {open &&
        (image ? (
          <img src={file.url} alt={file.name} />
        ) : (
          <>
            {pdf && (
              <>
                <canvas
                  key={page}
                  ref={canvas}
                  aria-label={file.name}
                  style={{ width: "100%" }}
                />
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => P(page - 1)}
                >
                  Previous page
                </button>
                <button
                  type="button"
                  disabled={page >= total}
                  onClick={() => P(page + 1)}
                >
                  Next page
                </button>
              </>
            )}
            <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {message}
            </div>
          </>
        ))}
    </details>
  );
}
