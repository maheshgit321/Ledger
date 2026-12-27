import { useId } from "react";
type Point = { date: string; sg: string; cg: string };
export function Trajectory({ points, max }: { points: Point[]; max: number }) {
  const id = useId();
  const data = points.slice(-20);
  if (data.filter((x) => Number.isFinite(+x.sg)).length < 2)
    return <p>Two known forecasts are needed to plot changes.</p>;
  const x = (i: number) => 26 + (542 * i) / (data.length - 1);
  const y = (n: number) => 137 - (120 * n) / Math.max(1, max);
  return (
    <figure style={{ margin: "1rem 0", maxWidth: "710px" }}>
      <svg
        data-chart=""
        key={JSON.stringify(data)}
        viewBox="0 0 600 168"
        width="100%"
        role="img"
        aria-labelledby={id}
      >
        <title id={id}>
          Recorded forecasts in revision order. Values for each revision follow
          the plot.
        </title>
        {[0, max / 2, max].map((n) => (
          <g key={n}>
            <path d={"M26 " + y(n) + "h542"} stroke="var(--line)" />
            <text x="1" y={y(n) + 4} fill="currentColor" fontSize="12">
              {n}
            </text>
          </g>
        ))}
        {(["sg", "cg"] as const).map((key) => (
          <g key={key} fill={key === "sg" ? "var(--ink)" : "var(--navy)"}>
            {data.map((p, i) =>
              Number.isFinite(+p[key]) ? (
                <g key={i}>
                  {i > 0 && Number.isFinite(+data[i - 1][key]) && (
                    <line
                      x1={x(i - 1)}
                      y1={y(+data[i - 1][key])}
                      x2={x(i)}
                      y2={y(+p[key])}
                      strokeWidth="2"
                      stroke={key === "sg" ? "var(--ink)" : "var(--navy)"}
                      strokeDasharray={key === "cg" ? "6 4" : undefined}
                    />
                  )}
                  <circle cx={x(i)} cy={y(+p[key])} r={key === "cg" ? 2 : 3}>
                    <title>
                      {p.date} {key.toUpperCase()} {p[key]}
                    </title>
                  </circle>
                </g>
              ) : null,
            )}
          </g>
        ))}
        <text x="26" y="159" fill="currentColor">
          {data[0].date}
        </text>
        <text x="568" y="159" textAnchor="end" fill="currentColor">
          {data.at(-1)?.date}
        </text>
      </svg>
      <figcaption>
        Forecast SGPA · solid / CGPA · dashed. Each point is one saved revision.
        Unknowns leave a gap.
      </figcaption>
    </figure>
  );
}
