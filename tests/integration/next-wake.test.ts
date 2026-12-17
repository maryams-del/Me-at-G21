import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { jobRuns, reminders } from "@/db/schema";
import { computeNextWake, HOUSEKEEPING_MS } from "@/server/next-wake";
import { makeOwner, resetDb } from "../support/db";

const now = new Date("2026-12-17T20:00:00Z");
const inMin = (m: number) => new Date(now.getTime() + m * 60_000);
let ownerId: string;
const add = (status: string, fireAt: Date, snoozedUntil: Date | null = null) =>
  getDb().insert(reminders).values({ ownerId, sourceType: "task", sourceId: randomUUID(), dedupeKey: randomUUID(), title: "x", publicBody: "x", status, fireAt, snoozedUntil });

describe("next wake time", () => {
  beforeEach(async () => { await resetDb(); ownerId = (await makeOwner()).id; });

  it("runs straight away when upkeep has never run", async () => {
    expect(await computeNextWake(now)).toEqual(now);
  });

  it("sleeps until upkeep when no reminder is pending", async () => {
    await getDb().insert(jobRuns).values({ job: "housekeeping", startedAt: now });
    await add("sent", inMin(-5)); await add("cancelled", inMin(5)); await add("dismissed", inMin(5));
    expect((await computeNextWake(now)).getTime()).toBe(now.getTime() + HOUSEKEEPING_MS);
  });

  it("wakes for the earliest scheduled or snoozed reminder, to the minute", async () => {
    await getDb().insert(jobRuns).values({ job: "housekeeping", startedAt: now });
    await add("scheduled", inMin(90));
    expect(await computeNextWake(now)).toEqual(inMin(90));
    await add("snoozed", inMin(-60), inMin(30)); // its original time has passed; the snooze counts
    expect(await computeNextWake(now)).toEqual(inMin(30));
  });

  it("retries failed upkeep within the hour", async () => {
    await getDb().insert(jobRuns).values({ job: "housekeeping", startedAt: now });
    await getDb().update(jobRuns).set({ error: "boom" }).where(eq(jobRuns.job, "housekeeping"));
    expect(await computeNextWake(now)).toEqual(inMin(60));
  });
});
