import "server-only";
import { and, count, desc, eq, gte, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { getDb } from "@/db";
import { bakeOrders, bakeWebOrders, users } from "@/db/schema";
import { env } from "@/lib/env";
import { encryptField, decryptField } from "@/lib/crypto";
import { planRoute, coordsFromText, windowLabel, type LatLng } from "@/lib/bakem-route";
import { mapsLink } from "@/lib/bakem-web";
import { siteOwner } from "./bakem-web";

/* Same encryption as website orders, so details copy across on approval unchanged. */
const AAD = "bakem-web";
export const encDelivery = (s: string | null | undefined) => (s ? encryptField(s, env.dataKey, AAD) : null);
export const decDelivery = (s: string | null) => { if (!s) return null; try { return decryptField(s, env.dataKey, AAD); } catch { return null; } };

type U = { id: string; email: string; settings: Record<string, unknown> };
export const driverEmailOf = (settings: Record<string, unknown>) => (typeof settings.bakemDriverEmail === "string" ? settings.bakemDriverEmail : null);
export function kitchenOf(settings: Record<string, unknown>): LatLng | null {
  const k = settings.bakemKitchen;
  return Array.isArray(k) && k.length === 2 && k.every((x) => typeof x === "number") ? [k[0], k[1]] : null;
}

/** Whose deliveries this person may see: the bakery owner (themselves) or the driver the owner chose. */
export async function deliveryOwnerFor(u: U): Promise<(U & { timezone: string }) | null> {
  const o = await siteOwner();
  if (!o) return null;
  if (o.id === u.id) return o;
  return driverEmailOf(o.settings)?.toLowerCase() === u.email.trim().toLowerCase() ? o : null;
}

/** Turn whatever was pasted (a map link, "lat, lng", a short maps.app.goo.gl link) into a link with coordinates when possible. */
export async function normalizeLocation(text: string | null | undefined): Promise<string | null> {
  const t = text?.trim();
  if (!t) return null;
  const c = coordsFromText(t);
  if (c) return mapsLink(c[0], c[1]);
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(t)) {
    let url = t;
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(4000) });
        const next = r.headers.get("location");
        if (!next) break;
        const cc = coordsFromText(next);
        if (cc) return mapsLink(cc[0], cc[1]);
        url = new URL(next, url).toString();
      } catch { break; }
    }
  }
  return /^https?:\/\//i.test(t) ? t.slice(0, 500) : null;
}

export type DeliveryCard = {
  id: string; house: string | null; location: string | null; routable: boolean; window: string | null; late: boolean;
  payment: string; cash: boolean; amountMinor: number; currency: string; ready: boolean;
};

/** An approved delivery for a later day: shown so the driver can plan, but not part of today's route. */
export type UpcomingCard = { id: string; day: string; house: string | null; location: string | null; window: string | null; payment: string; amountMinor: number; currency: string };

/** Approved deliveries after today, soonest first. */
export async function upcomingDeliveries(o: { id: string; timezone: string }, now = new Date()): Promise<UpcomingCard[]> {
  const tz = o.timezone || "Asia/Riyadh";
  const local = DateTime.fromJSDate(now).setZone(tz);
  const rows = await getDb().select().from(bakeOrders).where(and(eq(bakeOrders.ownerId, o.id), isNull(bakeOrders.deletedAt), isNull(bakeOrders.deliveredAt), eq(bakeOrders.pickup, false),
    or(gte(bakeOrders.dueAt, local.plus({ days: 1 }).startOf("day").toJSDate()), and(isNull(bakeOrders.dueAt), sql`${bakeOrders.onDate} > ${local.toISODate()!}`))));
  return rows.map((r) => ({ r, d: r.dueAt ? DateTime.fromJSDate(r.dueAt).setZone(tz) : DateTime.fromISO(String(r.onDate), { zone: tz }).endOf("day") }))
    .sort((a, b) => a.d.toMillis() - b.d.toMillis())
    .map(({ r, d }) => ({
      id: r.id, day: d.hasSame(local.plus({ days: 1 }), "day") ? "Tomorrow" : d.toFormat("ccc d LLL"),
      house: decDelivery(r.houseEnc), location: decDelivery(r.locationEnc), window: r.dueAt ? windowLabel(r.dueAt, tz) : null,
      payment: r.payment, amountMinor: r.amountMinor, currency: r.currency,
    }));
}

/** Today's deliveries still to do, in the order to drive them, plus counts. `from` = where the driver is now, if his phone shared it. */
export async function deliveriesState(o: U & { timezone: string }, from: LatLng | null, now = new Date()) {
  const db = getDb();
  const tz = o.timezone || "Asia/Riyadh";
  const endOfToday = DateTime.fromJSDate(now).setZone(tz).endOf("day").toJSDate();
  const today = DateTime.fromJSDate(now).setZone(tz).toISODate()!;
  const rows = await db.select().from(bakeOrders).where(and(eq(bakeOrders.ownerId, o.id), isNull(bakeOrders.deletedAt), isNull(bakeOrders.deliveredAt), eq(bakeOrders.pickup, false),
    or(lt(bakeOrders.dueAt, endOfToday), and(isNull(bakeOrders.dueAt), sql`${bakeOrders.onDate} <= ${today}`))));
  const cards = rows.map((r) => {
    const location = decDelivery(r.locationEnc);
    return { r, location, at: coordsFromText(location) };
  });
  // Start: the driver's phone, else the last place he delivered to today, else the kitchen.
  let start = from;
  if (!start) {
    const [last] = await db.select({ loc: bakeOrders.locationEnc }).from(bakeOrders)
      .where(and(eq(bakeOrders.ownerId, o.id), isNotNull(bakeOrders.deliveredAt), gte(bakeOrders.deliveredAt, DateTime.fromJSDate(now).setZone(tz).startOf("day").toJSDate()), isNotNull(bakeOrders.locationEnc)))
      .orderBy(desc(bakeOrders.deliveredAt)).limit(1);
    start = coordsFromText(decDelivery(last?.loc ?? null)) ?? kitchenOf(o.settings);
  }
  const order = start ? planRoute(start, now, cards.map((c) => ({ id: c.r.id, at: c.at, dueAt: c.r.dueAt }))) :
    cards.slice().sort((a, b) => (a.r.dueAt?.getTime() ?? Infinity) - (b.r.dueAt?.getTime() ?? Infinity)).map((c) => c.r.id);
  const byId = new Map(cards.map((c) => [c.r.id, c]));
  const list: DeliveryCard[] = order.map((id) => {
    const { r, location, at } = byId.get(id)!;
    return {
      id, house: decDelivery(r.houseEnc), location, routable: !!at,
      window: r.dueAt ? windowLabel(r.dueAt, tz) : null, late: !!r.dueAt && now.getTime() > r.dueAt.getTime() + 30 * 60000,
      payment: r.payment, cash: !!r.cashAt, amountMinor: r.amountMinor, currency: r.currency, ready: !!r.readyAt,
    };
  });
  const [{ n: deliveredToday }] = await db.select({ n: count() }).from(bakeOrders)
    .where(and(eq(bakeOrders.ownerId, o.id), isNull(bakeOrders.deletedAt), gte(bakeOrders.deliveredAt, DateTime.fromJSDate(now).setZone(tz).startOf("day").toJSDate())));
  const [{ n: ordersEver }] = await db.select({ n: count() }).from(bakeOrders).where(and(eq(bakeOrders.ownerId, o.id), isNull(bakeOrders.deletedAt)));
  return { list, upcoming: await upcomingDeliveries(o, now), deliveredToday, ordersEver, hasStart: !!start };
}

/** The driver's buttons: done (delivered), cash collected, or undo either. Payment changes are mirrored onto the website order. */
export async function deliveryAction(ownerId: string, id: string, action: "done" | "undone" | "cash" | "nocash") {
  const db = getDb();
  const now = new Date();
  const set = action === "done" ? { deliveredAt: now } : action === "undone" ? { deliveredAt: null }
    : action === "cash" ? { cashAt: now, payment: "paid" } : { cashAt: null, payment: "cod" };
  const res = await db.update(bakeOrders).set({ ...set, updatedAt: now })
    .where(and(eq(bakeOrders.id, id), eq(bakeOrders.ownerId, ownerId), isNull(bakeOrders.deletedAt))).returning({ id: bakeOrders.id });
  if (!res.length) return false;
  if (action === "cash" || action === "nocash")
    await db.update(bakeWebOrders).set({ payment: action === "cash" ? "paid" : "cod", paidAt: action === "cash" ? now : null, updatedAt: now })
      .where(and(eq(bakeWebOrders.orderId, id), eq(bakeWebOrders.ownerId, ownerId)));
  return true;
}

/** Accounts the owner invited, to choose the driver from. */
export async function invitedAccounts(settings: Record<string, unknown>) {
  const emails = Array.isArray(settings.invitedEmails) ? (settings.invitedEmails as string[]) : [];
  if (!emails.length) return [];
  const rows = await getDb().select({ email: users.email }).from(users).where(sql`lower(${users.email}) in (${sql.join(emails.map((e) => sql`${e.toLowerCase()}`), sql`, `)})`);
  return rows.map((r) => r.email.toLowerCase());
}

export type QueueCard = {
  id: string; customer: string | null; phone: string | null; house: string | null; pickup: boolean; dueAt: string | null; when: string | null;
  lines: { label: string; qty: number }[]; amountMinor: number; currency: string; payment: string; ready: boolean; cash: boolean;
};

/** Orders still to make and hand over: from yesterday on, not yet delivered or picked up, soonest first. */
export async function orderQueue(o: { id: string; timezone: string }, now = new Date()) {
  const tz = o.timezone || "Asia/Riyadh";
  const local = DateTime.fromJSDate(now).setZone(tz);
  const today = local.toISODate()!;
  const since = local.startOf("day").minus({ days: 1 }).toJSDate();
  const rows = await getDb().select().from(bakeOrders).where(and(eq(bakeOrders.ownerId, o.id), isNull(bakeOrders.deletedAt), isNull(bakeOrders.deliveredAt),
    or(gte(bakeOrders.dueAt, since), and(isNull(bakeOrders.dueAt), sql`${bakeOrders.onDate} >= ${today}`))));
  const dayName = (d: DateTime) => {
    const diff = Math.round(d.startOf("day").diff(local.startOf("day"), "days").days);
    return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : d.toFormat("ccc d LLL");
  };
  const cards: QueueCard[] = rows.map((r) => ({
    id: r.id, customer: r.customer, phone: decDelivery(r.phoneEnc), house: decDelivery(r.houseEnc), pickup: r.pickup,
    dueAt: r.dueAt?.toISOString() ?? null, when: r.dueAt ? `${dayName(DateTime.fromJSDate(r.dueAt).setZone(tz))} · ${windowLabel(r.dueAt, tz)}` : null,
    lines: r.lines.map((l) => ({ label: l.label, qty: l.qty })), amountMinor: r.amountMinor, currency: r.currency,
    payment: r.payment, ready: !!r.readyAt, cash: !!r.cashAt,
  }));
  cards.sort((a, b) => (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity));
  // Same window → one row of cards.
  const groups: { key: string; when: string | null; cards: QueueCard[] }[] = [];
  for (const c of cards) {
    const key = c.dueAt ?? "none";
    const g = groups.find((x) => x.key === key);
    if (g) g.cards.push(c); else groups.push({ key, when: c.when, cards: [c] });
  }
  return { groups, ids: new Set(cards.map((c) => c.id)) };
}
