export const sum = <T>(a: T[], f: (x: T) => number) =>
  a.reduce((n, x) => n + f(x), 0);
export function need(goal: number, credits: number, prior = 0, strict = false) {
  if (![goal, credits, prior].every(Number.isFinite)) return NaN;
  function decimal(v: number) {
    const [mantissa, exponent = "0"] = String(v).split("e");
    const scale = (mantissa.split(".")[1]?.length ?? 0) - Number(exponent);
    return [
      BigInt(mantissa.replace(".", "")) * 10n ** BigInt(Math.max(0, -scale)),
      10n ** BigInt(Math.max(0, scale)),
    ];
  }
  const [a, b] = decimal(goal),
    [c, d] = decimal(credits),
    [p, q] = decimal(prior);
  const n = a * c * q - p * b * d,
    den = b * d * q;
  const floor = n / den - (n < 0n && n % den !== 0n ? 1n : 0n);
  return Number(floor + (strict || n % den !== 0n ? 1n : 0n));
}
export function gpa(points: number, credits: number, p = 0, c = 0) {
  return (points + p) / (credits + c);
}
export type Mark = {
  id: string;
  name: string;
  raw: number | "";
  max: number;
  weight: number;
  min: number;
  step: number;
  group: string;
  best: number;
  bonus: boolean;
  lock: number | "";
  optional?: boolean;
  omitted?: boolean;
  averageMin?: number | "";
};
const close = (a: number, b: number) =>
  Math.abs(a - b) <=
  Number.EPSILON * 32 * Math.max(1, Math.abs(a), Math.abs(b));
const meets = (a: number, b: number) => a >= b || close(a, b);
const omitted = (m: Mark) => !!m.optional && !!m.omitted;
function upward(n: number) {
  return close(Math.round(n), n) ? Math.round(n) : Math.ceil(n);
}
function downward(n: number) {
  return close(Math.round(n), n) ? Math.round(n) : Math.floor(n);
}
const rawAt = (m: Mark, i: number) =>
  Math.min(m.max, +(m.step * i).toPrecision(15));
const lastIndex = (m: Mark) => downward(m.max / m.step);
const onStep = (m: Mark, n: number) =>
  close(n / m.step, Math.round(n / m.step));
export function validStep(m: Mark, n: number | "") {
  return (
    n === "" || (Number.isFinite(n) && n >= 0 && n <= m.max && onStep(m, n))
  );
}
export function validate(a: Mark[]) {
  if (
    new Set(a.map((m) => m.id)).size !== a.length ||
    a.some(
      (m) =>
        !m.id ||
        ![m.max, m.weight, m.min, m.step].every(Number.isFinite) ||
        !(
          m.max > 0 &&
          m.weight >= 0 &&
          m.min >= 0 &&
          m.min <= m.max &&
          m.step > 0 &&
          Number.isSafeInteger(lastIndex(m))
        ) ||
        (m.raw !== "" &&
          (!Number.isFinite(m.raw) || m.raw < 0 || m.raw > m.max)) ||
        !validStep(m, m.lock) ||
        (omitted(m) && (m.raw !== "" || m.lock !== "" || m.group)) ||
        (m.averageMin !== undefined &&
          m.averageMin !== "" &&
          (!m.group ||
            !Number.isFinite(m.averageMin) ||
            m.averageMin < 0 ||
            m.averageMin > 100)),
    )
  )
    return false;
  for (const m of a.filter((m) => m.group)) {
    const group = a.filter((x) => x.group === m.group);
    if (
      !Number.isInteger(m.best) ||
      m.best < 1 ||
      m.best > group.length ||
      group.some(
        (x) =>
          x.weight !== m.weight || x.best !== m.best || x.bonus !== m.bonus,
      )
    )
      return false;
  }
  const weight = sum(a, (m) =>
    m.bonus
      ? 0
      : m.group
        ? (m.weight * m.best) / a.filter((x) => x.group === m.group).length
        : m.weight,
  );
  return (
    Math.abs(weight - 100) < 1e-8 &&
    a.some((m) => !m.bonus && !omitted(m) && m.weight > 0)
  );
}
// Optional omissions redistribute only standard weights. Stored marks always win over scenario locks.
export function evaluate(a: Mark[], pace?: number, cap = 100, passTotal = 0) {
  const active = a.filter((m) => !omitted(m));
  const divisor = 100 - sum(a, (m) => (omitted(m) && !m.bonus ? m.weight : 0));
  const rows = active.map((m) => ({
    ...m,
    v:
      m.raw !== ""
        ? m.raw
        : pace === undefined
          ? ("" as const)
          : m.lock !== ""
            ? m.lock
            : rawAt(
                m,
                Math.min(
                  lastIndex(m),
                  Math.max(
                    upward(m.min / m.step),
                    upward((pace * m.max) / m.step),
                  ),
                ),
              ),
  }));
  const chosen = rows
    .filter((m) => m.v !== "")
    .sort((x, y) => +y.v / y.max - +x.v / x.max)
    .filter(
      (m, i, b) =>
        !m.group ||
        b.slice(0, i).filter((x) => x.group === m.group).length < m.best,
    );
  const weight = (m: Mark) => (m.bonus ? m.weight : (100 * m.weight) / divisor);
  const bank = Math.min(
    cap,
    sum(chosen, (m) => (weight(m) * +m.v) / m.max),
  );
  const pending = rows.some((m) => m.v === "");
  const failures = rows
    .filter((m) => m.v !== "" && !meets(+m.v, m.min))
    .map((m) => m.name + " minimum " + m.min);
  for (const group of new Set(
    rows.filter((m) => m.group && m.averageMin).map((m) => m.group),
  )) {
    const members = rows.filter((m) => m.group === group);
    const min = Math.max(...members.map((m) => Number(m.averageMin || 0)));
    const avg =
      sum(
        chosen.filter((m) => m.group === group),
        (m) => (100 * +m.v) / m.max,
      ) / members[0].best;
    if (!members.some((m) => m.v === "") && !meets(avg, min))
      failures.push(group + " average below " + min + "%");
  }
  if (!pending && !meets(bank, passTotal))
    failures.push("Total below " + passTotal);
  return {
    bank,
    coverage: sum(chosen, (m) => (m.bonus ? 0 : weight(m))),
    pass: !failures.length,
    failures,
    pending,
    rows,
  };
}
export function required(a: Mark[], target: number, cap = 100, passTotal = 0) {
  if (!Number.isFinite(target)) return null;
  let lo = 0,
    hi = 1;
  const ok = (p: number) => {
    const r = evaluate(a, p, cap, passTotal);
    return r.pass && meets(r.bank, target);
  };
  if (!ok(1)) return null;
  if (ok(0)) hi = 0;
  for (let i = 0; hi > lo && i < 56; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return evaluate(a, hi, cap, passTotal).rows.filter((m) => m.raw === "");
}
export const letters = ["S", "A", "B", "C", "D", "E", "F"];
export const gradeAt = (n: number, cuts: number[]) =>
  letters.find((_, i) => meets(n, cuts[i])) || "F";
type Allocation = { id: string; name: string; v: number; max: number }[];
type AssessmentResult = ReturnType<typeof evaluate>;
export function outcome(result: AssessmentResult, cuts: number[]) {
  return result.pass ? gradeAt(result.bank, cuts) : "F";
}
// All implemented pass rules and the best-N sum are monotone in each raw score.
// A box of discrete raw choices cannot attain a letter outside the outcomes at its corners.
// Try a common-pace witness first. Split only skipped bands and verify every witness.
export function gradeWitnesses(
  a: Mark[],
  cuts: number[],
  cap = 100,
  passTotal = 0,
) {
  const found: Record<string, Allocation> = {};
  const pending = a.filter((m) => m.raw === "" && !omitted(m));
  if (!validate(a) || !cuts.every(Number.isFinite))
    return { found, complete: false };
  const save = (result: AssessmentResult) => {
    const g = outcome(result, cuts);
    if (!found[g])
      found[g] = pending.map((m) => ({
        id: m.id,
        name: m.name,
        max: m.max,
        v: Number(result.rows.find((x) => x.id === m.id)?.v),
      }));
    return letters.indexOf(g);
  };
  for (const cut of cuts) {
    const allocation = required(a, cut, cap, passTotal);
    if (allocation)
      save(
        evaluate(
          a.map((m) => ({
            ...m,
            raw: allocation.find((x) => x.id === m.id)?.v ?? m.raw,
          })),
          undefined,
          cap,
          passTotal,
        ),
      );
  }
  const bound = (upper: boolean) =>
    pending.map((m) =>
      m.lock === "" ? (upper ? lastIndex(m) : 0) : Math.round(m.lock / m.step),
    );
  const check = (indices: number[]) => {
    let i = 0;
    return save(
      evaluate(
        a.map((m) =>
          m.raw === "" && !omitted(m)
            ? { ...m, raw: rawAt(m, indices[i++]) }
            : m,
        ),
        undefined,
        cap,
        passTotal,
      ),
    );
  };
  const stack: [[number[], number[]]] = [[bound(false), bound(true)]];
  let budget = 12000;
  while (stack.length) {
    if (--budget < 0) return { found, complete: false };
    const [lo, hi] = stack.pop()!;
    const lower = check(lo),
      upper = check(hi);
    if (!letters.slice(upper, lower + 1).some((g) => !found[g])) continue;
    let index = -1,
      span = -1;
    for (let i = 0; i < pending.length; i++) {
      const m = pending[i],
        range = (((hi[i] - lo[i]) * m.step) / m.max) * (m.weight || 1);
      if (hi[i] > lo[i] && range > span) {
        index = i;
        span = range;
      }
    }
    if (index < 0) continue;
    const mid = lo[index] + Math.floor((hi[index] - lo[index]) / 2);
    const splitHi = hi.slice(),
      splitLo = lo.slice();
    splitHi[index] = mid;
    splitLo[index] = mid + 1;
    stack.push([splitLo, hi], [lo, splitHi]);
  }
  return { found, complete: true };
}
export function changeMaximum<T extends Mark>(
  m: T,
  max: number,
  policy: "keep" | "scale",
) {
  if (
    !Number.isFinite(max) ||
    max <= 0 ||
    !(policy === "keep" || policy === "scale")
  )
    throw Error("Choose a valid maximum and score policy");
  const value = (v: number | "") =>
    v === "" ? "" : policy === "scale" ? (v * max) / m.max : v;
  const next = {
    ...m,
    max,
    raw: value(m.raw),
    lock: value(m.lock),
    min: Number(value(m.min)),
  };
  if (+next.raw > max || +next.lock > max || next.min > max)
    throw Error("The saved score, minimum or lock exceeds the new maximum.");
  return next;
}
