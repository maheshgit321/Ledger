// Keep time explicit in domain code. Live screens pass the current IST checkpoint.
// Pure aggregate callers can supply an already filtered snapshot.
type Unit = { units?: number };
type Slot = Unit & {
  id?: string;
  date?: string;
  start?: string;
  end?: string;
  status?: string;
  od?: string;
  partial?: number;
};
type Policy = {
  periods?: boolean;
  medical?: string;
  odPolicy?: string;
};
type Checkpoint = { date: string; time: string };
type Balance = { attended: number; total: number };
export const units = (s: Unit, d: Policy) =>
  d.periods && s.units && Number.isInteger(s.units) && s.units > 0
    ? s.units
    : 1;
function ended(s: Slot, asOf: Checkpoint) {
  return !!(
    s.date &&
    s.end &&
    (s.date < asOf.date || (s.date === asOf.date && s.end <= asOf.time))
  );
}
function effective(s: Slot, d: Policy, approve: boolean) {
  if (s.status === "Medical") return d.medical || "Exclude";
  if (s.status !== "OD") return s.status;
  if (s.od === "Rejected") return "Absent";
  if (s.od === "Approved" || (approve && s.od === "Requested"))
    return d.odPolicy || "Present";
  return "";
}
export function stats(
  rows: readonly Slot[],
  d: Policy,
  approve = false,
  asOf?: Checkpoint,
) {
  let total = 0,
    pending = 0,
    attended = 0;
  for (const s of rows) {
    const u = units(s, d);
    if (s.status === "Moved" || s.status === "Cancelled") continue;
    const result = effective(s, d, approve);
    if (!result) {
      pending += u;
      continue;
    }
    if (asOf && !ended(s, asOf)) continue;
    if (result === "Exclude") continue;
    if (
      result === "Partial" &&
      s.partial !== undefined &&
      (s.partial < 0 || s.partial > 1 || !Number.isFinite(s.partial))
    ) {
      pending += u;
      continue;
    }
    total += u;
    attended +=
      u *
      (result === "Partial"
        ? (s.partial ?? 0.5)
        : result === "Present"
          ? 1
          : 0);
  }
  return {
    total,
    attended,
    pending,
    pct: total ? (100 * attended) / total : null,
  };
}
export function path(
  { attended, total }: Balance,
  threshold: number,
  remaining: number | readonly Unit[],
  policy: Policy = {},
) {
  const n = typeof remaining === "number" ? remaining : remaining.length;
  const unitAt = (i: number) =>
    typeof remaining === "number" ? 1 : units(remaining[i], policy);
  let recover = 0,
    safe = 0,
    gain = 0,
    missed = 0;
  while (recover < n && 100 * (attended + gain) < threshold * (total + gain))
    gain += unitAt(recover++);
  while (
    safe < n &&
    100 * attended >= threshold * (total + missed + unitAt(safe))
  )
    missed += unitAt(safe++);
  return {
    recover:
      100 * (attended + gain) < threshold * (total + gain)
        ? "Impossible"
        : recover,
    safe,
  };
}
export function endForecast(
  rows: readonly Slot[],
  d: Policy,
  asOf: Checkpoint,
  threshold: number,
  miss: ReadonlySet<string> = new Set(),
  approve = false,
) {
  let { total, attended } = stats(rows, d, approve, asOf);
  let first = "";
  const sorted = [...rows].sort((a, b) =>
    ((a.date || "") + (a.start || "")).localeCompare(
      (b.date || "") + (b.start || ""),
    ),
  );
  for (const s of sorted) {
    if (ended(s, asOf) || s.status === "Moved" || s.status === "Cancelled")
      continue;
    // Requested OD is explicitly compared as denied vs approved, never penalised in actuals.
    const status =
      s.status === "OD" && s.od === "Requested" && !approve
        ? "Absent"
        : effective(s, d, approve);
    if (status === "Exclude") continue;
    const u = units(s, d);
    total += u;
    if (!status ? !miss.has(s.id || "") : status === "Present") attended += u;
    if (!first && 100 * attended < threshold * total)
      first = s.date + " " + s.start;
  }
  return {
    total,
    attended,
    first,
    pct: total ? (100 * attended) / total : null,
  };
}
export function selectedAt(
  s: Slot,
  r: { from: string; through: string; start?: string; end?: string },
) {
  if (!s.date || !s.start || !s.end || s.date < r.from || s.date > r.through)
    return false;
  return !(
    (s.date === r.from && s.end <= (r.start || "00:00")) ||
    (s.date === r.through && s.start >= (r.end || "24:00"))
  );
}
