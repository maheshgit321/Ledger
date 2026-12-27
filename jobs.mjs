export const ist = (ms) => new Date(ms + 19800000).toISOString();
export function due(record, now) {
  const stamp = ist(now),
    date = stamp.slice(0, 10),
    time = stamp.slice(11, 16);
  const { quiet: q, wake: w } = record;
  if (
    record.snooze > now ||
    (q && w && (q > w ? time >= q || time < w : time >= q && time < w))
  )
    return [];
  return record.jobs.filter(
    (j) =>
      j.day === date &&
      j.time <= time &&
      !record.sent.includes(j.id) &&
      (!j.retry || j.retry <= now),
  );
}
export async function deliver(r, now, send) {
  for (const j of due(r, now)) {
    try {
      await send(r.subscription, JSON.stringify({ page: j.page, tag: j.id }));
      r.sent.push(j.id);
    } catch (e) {
      if ([404, 410].includes(e.statusCode)) return false;
      j.attempt = (j.attempt || 0) + 1;
      j.retry = now + Math.min(3600000, 30000 * 2 ** j.attempt);
    }
  }
  return true;
}
