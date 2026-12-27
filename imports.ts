export function privateScore(
  text: string,
  roll: string,
  column: number,
  maximum: number,
) {
  const table = text
    .split(/\r?\n/)
    .filter((x) => x.trim())
    .map((x) =>
      /[,;\t]/.test(x)
        ? x.split(/[,;\t]/).map((v) => v.trim().replace(/^"|"$/g, ""))
        : x.trim().split(/\s+/),
    );
  if (
    !roll.trim() ||
    !Number.isInteger(column) ||
    column < 2 ||
    !Number.isFinite(maximum) ||
    maximum <= 0
  )
    throw Error("Enter your roll, one-based score column and maximum.");
  const rows = table.filter((row) => row[0] === roll.trim());
  const numeric = (v: string) => /^\d+(?:\.\d+)?$/.test(v) && +v <= maximum;
  if (rows.length !== 1 || !numeric(rows[0][column - 1]))
    throw Error(
      "Expected one exact match in column 1 with a valid score. Check roll, rows and maximum.",
    );
  const raw = +rows[0][column - 1];
  const data = /^(roll|id|registration)/i.test(table[0][0])
    ? table.slice(1)
    : table;
  const values = data.map((row) => +row[column - 1]);
  if (
    data.length < 3 ||
    data.some(
      (row) => row.length !== rows[0].length || !numeric(row[column - 1]),
    ) ||
    new Set(data.map((row) => row[0])).size !== values.length
  )
    return { raw, max: maximum };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(
    values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
  );
  return {
    raw,
    max: maximum,
    statistics: {
      classSize: values.length,
      mean,
      sd,
      maximum: Math.max(...values),
      rank: 1 + values.filter((n) => n > raw).length,
    },
  };
}
export function noticeDates(text: string, source: string) {
  const days = [...text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map((x) => x[0]);
  if (!days.length) {
    const dates = [
      ...text.matchAll(
        /\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+(\d{4})\b/gi,
      ),
    ];
    for (const [, d, m, y] of dates)
      days.push(
        y +
          "-" +
          String(
            1 +
              [
                "jan",
                "feb",
                "mar",
                "apr",
                "may",
                "jun",
                "jul",
                "aug",
                "sep",
                "oct",
                "nov",
                "dec",
              ].indexOf(m.toLowerCase()),
          ).padStart(2, "0") +
          "-" +
          d.padStart(2, "0"),
      );
  }
  if (!days.length && source && /\btomorrow\b/i.test(text))
    days.push(
      new Date(Date.parse(source) + 86400000).toISOString().slice(0, 10),
    );
  return { date: days[0] || "", until: days[1] || "" };
}
export function times(text: string) {
  return [
    ...text.matchAll(/\b(\d{1,2})(?::(\d\d)\s*(am|pm)?|\s*(am|pm))\b/gi),
  ].map(([, hour, min, a, b]) => {
    const pm = a || b;
    if (+hour > 23 || (pm && (+hour > 12 || +hour < 1)) || +(min || 0) > 59)
      return "";
    return (
      String(pm ? (+hour % 12) + (/pm/i.test(pm) ? 12 : 0) : +hour).padStart(
        2,
        "0",
      ) +
      ":" +
      (min || "00")
    );
  });
}
export const looksLikeRoster = (text: string) =>
  /^\s*["']?(roll|registration|student[ _-]?(id|name)|name[,;\t]|id[,;\t])/im.test(
    text,
  ) ||
  text
    .split("\n")
    .filter((l) => /^[^,;\t]+[,;\t].*\d/.test(l) && !l.includes("%")).length >
    1 ||
  text
    .split("\n")
    .filter((l) => /^\s*\S+\s+(?:[a-z]+\s+)*\d+(?:\.\d+)?\s*$/i.test(l))
    .length > 1 ||
  text
    .split("\n")
    .filter((l) => /^\s*[a-z]*\d{3,}[a-z\d]*[,;\s]+.*?\d/i.test(l)).length > 1;
