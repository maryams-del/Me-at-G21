import "server-only";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { getDb } from "@/db";
import { jobRuns, reminders } from "@/db/schema";

/**
 * When does the reminder timer next need the database?
 *
 * The timer calls us every minute. Neon only sleeps after 5 quiet minutes, so a query on every call
 * keeps it awake all month and uses up the free compute allowance. Instead the next due time is kept
 * in the Next.js/Vercel data cache (outside the database), and calls before that time stop there.
 * Any successful change made through the API clears it, as does each real run, so the next call looks again.
 * If the cached value is lost, the next call simply works it out again.
 */
export const HOUSEKEEPING_MS = 6 * 3600_000;
const RETRY_MS = 3600_000;
const TAG = "next-wake";

/** Earliest of: next scheduled reminder, next snoozed reminder, next upkeep run. Queries the database. */
export async function computeNextWake(now = new Date()): Promise<Date> {
  const db = getDb();
  const [r] = await db.select({
    at: sql<string | null>`min(case when ${reminders.status} = 'snoozed' then coalesce(${reminders.snoozedUntil}, ${reminders.fireAt}) else ${reminders.fireAt} end)`,
  }).from(reminders).where(inArray(reminders.status, ["scheduled", "snoozed"]));
  const [hk] = await db.select().from(jobRuns).where(eq(jobRuns.job, "housekeeping")).orderBy(desc(jobRuns.startedAt)).limit(1);
  const upkeep = hk ? hk.startedAt.getTime() + (hk.error ? RETRY_MS : HOUSEKEEPING_MS) : now.getTime();
  const reminder = r?.at ? new Date(r.at).getTime() : Infinity;
  return new Date(Math.min(upkeep, reminder));
}

const cached = unstable_cache(async () => (await computeNextWake()).toISOString(), ["next-wake-v1"], { tags: [TAG], revalidate: false });

export async function nextWake(): Promise<Date> {
  return new Date(await cached());
}

/** Forget the stored time. Call after the change is committed, never inside a transaction. */
export function clearNextWake() {
  try { revalidateTag(TAG, { expire: 0 }); }
  catch (e) { console.error("[cron] couldn't clear the next wake time:", (e as Error).message); }
}
