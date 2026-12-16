import "server-only";
import { z } from "zod";
import { createHash, createHmac } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { users, bakeWebOrders, bakePayments, bakeOrders, bakeMenuItems, bakePayers, type BakeWebLine } from "@/db/schema";
import { env } from "@/lib/env";
import { encryptField, decryptField, safeEqual } from "@/lib/crypto";
import { siteItemToMenu, siteLineLabel, parseStcSms, matchCandidates, mapsLink, waNumber, type MatchReason, type PayerLink } from "@/lib/bakem-web";
import { formatMoney } from "@/lib/money";
import { parseDue } from "@/lib/bakem-route";

/** The menu site is allowed to call these endpoints from the browser. */
export const SITE_ORIGINS = ["https://maryamayub.com", "https://www.maryamayub.com"];
export function corsHeaders(origin: string | null): Record<string, string> {
  const ok = !!origin && (SITE_ORIGINS.includes(origin) || (!env.isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)));
  return ok ? { "Access-Control-Allow-Origin": origin!, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" } : { Vary: "Origin" };
}

/** bake^m belongs to the site owner (OWNER_EMAIL). */
export async function siteOwner() {
  const [u] = await getDb().select().from(users).where(sql`lower(${users.email}) = ${env.ownerEmail}`);
  return u ?? null;
}

const AAD = "bakem-web";
const enc = (s: string | null | undefined) => (s ? encryptField(s, env.dataKey, AAD) : null);
const dec = (s: string | null) => { if (!s) return null; try { return decryptField(s, env.dataKey, AAD); } catch { return null; } };
export const ipHash = (ip: string) => createHash("sha256").update(`${env.pepper}:bakem:${ip}`).digest("hex").slice(0, 32);

/* ───────────── Orders from the website ───────────── */

export const webOrderInput = z.object({
  name: z.string().trim().min(1).max(80),
  house: z.string().trim().max(60).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  geo: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).optional().nullable(),
  due: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
  cart: z.array(z.object({
    id: z.string().max(40), name: z.string().max(120), opts: z.string().max(800).optional().nullable(),
    qty: z.number().int().min(1).max(50), unit: z.number().min(0).max(5000).nullable().optional(),
    sel: z.record(z.string().max(40), z.string().max(600)).optional(), gift: z.boolean().optional(),
  })).min(1).max(30),
  pickup: z.boolean().optional(),
  website: z.string().max(0).optional(), // honeypot: real customers never fill it
});

export async function createWebOrder(input: z.infer<typeof webOrderInput>, ip: string) {
  const o = await siteOwner();
  if (!o) throw new Error("bake^m isn't set up");
  const lines: BakeWebLine[] = input.cart.map((c) => {
    const m = siteItemToMenu(c);
    return { product: m.product, variant: m.variant, label: siteLineLabel(c), qty: c.qty, unitMinor: c.unit == null ? 0 : Math.round(c.unit * 100), gift: !!c.gift };
  });
  const priceTbc = input.cart.some((c) => c.unit == null);
  const totalMinor = lines.reduce((a, l) => a + l.qty * l.unitMinor, 0);
  const [r] = await getDb().insert(bakeWebOrders).values({
    ownerId: o.id, customer: input.name, phoneEnc: enc(waNumber(input.phone)), pickup: !!input.pickup, houseEnc: input.pickup ? null : enc(input.house), locationEnc: input.pickup ? null : enc(input.geo ? mapsLink(input.geo[0], input.geo[1]) : null),
    due: input.due ?? null, dueAt: parseDue(input.due, new Date(), o.timezone || "Asia/Riyadh"), lines, totalMinor, priceTbc, currency: "SAR", notes: input.notes || null, ipHash: ipHash(ip),
  }).returning({ id: bakeWebOrders.id });
  return { owner: o, id: r.id, totalMinor, priceTbc, lines };
}

/* ───────────── "Most loved" for the menu site ───────────── */

/** Units sold per product over the last `days` days (approved orders, plus website orders still waiting). */
export async function popular(ownerId: string, days = 7) {
  const since = new Date(Date.now() - days * 86_400_000);
  const db = getDb();
  const orders = await db.select({ lines: bakeOrders.lines }).from(bakeOrders)
    .where(and(eq(bakeOrders.ownerId, ownerId), isNull(bakeOrders.deletedAt), gte(bakeOrders.createdAt, since)));
  const ids = [...new Set(orders.flatMap((x) => x.lines.map((l) => l.itemId).filter((v): v is string => !!v)))];
  const menu = ids.length ? await db.select({ id: bakeMenuItems.id, product: bakeMenuItems.product }).from(bakeMenuItems).where(inArray(bakeMenuItems.id, ids)) : [];
  const prod = new Map(menu.map((m) => [m.id, m.product]));
  const pending = await db.select({ lines: bakeWebOrders.lines }).from(bakeWebOrders)
    .where(and(eq(bakeWebOrders.ownerId, ownerId), eq(bakeWebOrders.status, "pending"), isNull(bakeWebOrders.deletedAt), gte(bakeWebOrders.createdAt, since)));
  const tally = new Map<string, number>();
  const add = (p: string | undefined, q: number) => { if (p) tally.set(p, (tally.get(p) ?? 0) + q); };
  for (const x of orders) for (const l of x.lines) add(l.itemId ? prod.get(l.itemId) : l.label.split(" · ")[0], l.qty);
  for (const x of pending) for (const l of x.lines) add(l.product, l.qty);
  return [...tally.entries()].map(([product, qty]) => ({ product, qty })).sort((a, b) => b.qty - a.qty);
}

/* ───────────── STC Pay text messages (iPhone Shortcut) ───────────── */

/** The key the owner's Shortcut sends. Rotating bumps the nonce in settings, so the old key stops working. */
export function smsKey(o: { id: string; settings: Record<string, unknown> }) {
  const nonce = String(o.settings.bakemSmsNonce ?? "1");
  return createHmac("sha256", Buffer.from(env.pepper, "base64")).update(`bakem-sms:${o.id}:${nonce}`).digest("base64url").slice(0, 32);
}
export const smsKeyOk = (o: { id: string; settings: Record<string, unknown> }, given: string) => !!given && safeEqual(given, smsKey(o));

export async function ingestSms(ownerId: string, text: string) {
  const db = getDb();
  const p = parseStcSms(text);
  const [r] = await db.insert(bakePayments).values({ ownerId, amountMinor: p.amountMinor, sender: p.sender, textEnc: enc(text.slice(0, 2000)), currency: "SAR" }).returning();
  const open = await openOrders(ownerId);
  const cands = matchCandidates({ sender: r.sender, amountMinor: r.amountMinor, at: r.createdAt }, open, await loadPayers(ownerId))
    .map((c) => ({ ...c, customer: open.find((x) => x.id === c.orderId)?.customer ?? "" }));
  return { payment: r, guess: cands[0] ? { orderId: cands[0].orderId, by: cands[0].reasons[0] } : null, candidates: cands };
}

async function loadPayers(ownerId: string): Promise<PayerLink[]> {
  const rows = await getDb().select().from(bakePayers).where(eq(bakePayers.ownerId, ownerId));
  return rows.map((r) => ({ payer: r.payer, customer: r.customer, location: dec(r.locationEnc) }));
}

async function openOrders(ownerId: string) {
  const rows = await getDb().select({ id: bakeWebOrders.id, customer: bakeWebOrders.customer, totalMinor: bakeWebOrders.totalMinor, payment: bakeWebOrders.payment, createdAt: bakeWebOrders.createdAt, locationEnc: bakeWebOrders.locationEnc })
    .from(bakeWebOrders).where(and(eq(bakeWebOrders.ownerId, ownerId), isNull(bakeWebOrders.deletedAt), or(eq(bakeWebOrders.status, "pending"), and(eq(bakeWebOrders.status, "approved"), orderStillThere)),
      gte(bakeWebOrders.createdAt, new Date(Date.now() - 14 * 86_400_000))));
  return rows.map(({ locationEnc, ...r }) => ({ ...r, location: dec(locationEnc) }));
}

/** Approved orders whose bake^m order was deleted (or is gone) drop out of the list and out of payment matching. */
const orderStillThere = sql`exists (select 1 from bake_orders bo where bo.id = ${bakeWebOrders.orderId} and bo.deleted_at is null)`;

/* ───────────── What the bake^m page shows ───────────── */

export type WebOrderView = {
  id: string; status: string; payment: string; customer: string; phone: string | null; house: string | null; location: string | null; due: string | null;
  lines: BakeWebLine[]; totalMinor: number; priceTbc: boolean; currency: string; notes: string | null; createdAt: string; orderId: string | null; pickup: boolean;
};
export type PaymentView = { id: string; amountMinor: number | null; sender: string | null; currency: string; text: string | null; createdAt: string;
  candidates: { orderId: string; reasons: MatchReason[]; customer: string; totalMinor: number }[] };

/** Website orders waiting for approval, plus approved ones from the last 3 days (to mark paid and send to the driver), and new payments. */
export async function webOrdersState(ownerId: string) {
  const db = getDb();
  const rows = await db.select().from(bakeWebOrders).where(and(eq(bakeWebOrders.ownerId, ownerId), isNull(bakeWebOrders.deletedAt),
    eq(bakeWebOrders.status, "pending"))).orderBy(desc(bakeWebOrders.createdAt)).limit(60);
  const orders: WebOrderView[] = rows.map((r) => ({
    id: r.id, status: r.status, payment: r.payment, customer: r.customer, phone: dec(r.phoneEnc), house: dec(r.houseEnc), location: dec(r.locationEnc), due: r.due,
    lines: r.lines, totalMinor: r.totalMinor, priceTbc: r.priceTbc, currency: r.currency, notes: r.notes, createdAt: r.createdAt.toISOString(), orderId: r.orderId, pickup: r.pickup,
  }));
  const pays = await db.select().from(bakePayments).where(and(eq(bakePayments.ownerId, ownerId), eq(bakePayments.status, "new"))).orderBy(desc(bakePayments.createdAt)).limit(30);
  const open = await openOrders(ownerId);
  const payers = await loadPayers(ownerId);
  const byId = new Map(open.map((x) => [x.id, x]));
  const payments: PaymentView[] = pays.map((p) => ({
    id: p.id, amountMinor: p.amountMinor, sender: p.sender, currency: p.currency, text: dec(p.textEnc), createdAt: p.createdAt.toISOString(),
    candidates: matchCandidates({ sender: p.sender, amountMinor: p.amountMinor, at: p.createdAt }, open, payers)
      .map((c) => ({ ...c, customer: byId.get(c.orderId)!.customer, totalMinor: byId.get(c.orderId)!.totalMinor })),
  }));
  return { orders, payments };
}

/** Phone notification for a new website order: clearly an ORDER to confirm (payments get their own, below). */
export const webOrderPush = (id: string, customer: string, totalMinor: number, priceTbc: boolean, pickup: boolean, due: string | null) => ({
  title: "🛒 New order to confirm",
  body: `${customer} · ${formatMoney(totalMinor, "SAR")}${priceTbc ? " + TBC" : ""} · ${pickup ? "Pickup" : "Delivery"}${due ? ` · ${due}` : ""}`,
  url: "/finance/bakem?tab=orders", tag: `bakem-order-${id}`,
});

/** Phone notification for money received: clearly a PAYMENT, with the order it most likely pays for. */
export const paymentPush = (id: string, amount: string, sender: string | null, matches: { customer: string }[]) => ({
  title: `💰 Payment received · ${amount}`,
  body: `From ${sender ?? "STC Pay"} — ${matches.length === 1 ? `matches ${matches[0].customer}'s order, tap to mark paid` : matches.length > 1 ? `${matches.length} orders match, tap to choose` : "no matching order yet"}`,
  url: "/finance/bakem?tab=orders", tag: `bakem-pay-${id}`,
});
