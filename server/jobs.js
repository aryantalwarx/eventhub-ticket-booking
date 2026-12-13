import cron from "node-cron";
import { query } from "./config.js";
import { transition } from "./services.js";
export async function release(notify) {
  const due = await query(
    "SELECT id FROM bookings WHERE status='held' AND expires<=UTC_TIMESTAMP(3) ORDER BY expires LIMIT 200",
  );
  for (const { id } of due) notify(await transition(id, "expire"));
}
export function schedule(notify) {
  return cron.schedule(
    "*/5 * * * * *",
    () => release(notify).catch(console.error),
    { noOverlap: true },
  );
}
