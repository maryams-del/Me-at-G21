import { z } from "zod";
import { and, eq, isNull, inArray, sql } from "drizzle-orm";
import { bakeMenuItems, bakePurchases, bakePurchaseFiles, bakeOrders, bakeWebOrders, users } from "@/db/schema";
import { defineOp, zDate, zAmount, zCurrency, zId, zText, zOptText } from "./registry";
import { audit, UserError, type Ctx } from "../audit";
import { toMinor, formatMoney, decimalsFor } from "@/lib/money";
import { dmy, localToInstant } from "@/lib/time";
import { encDelivery, normalizeLocation } from "../bakem-delivery";
import { coordsFromText } from "@/lib/bakem-route";
import { sitePrices } from "@/lib/bakem-site-prices";
import { MESSAGE_KEYS, DEFAULT_MESSAGES } from "@/lib/bakem-web";
import { env } from "@/lib/env";
import { STARTER_MENU, itemLabel } from "@/lib/bakem";
import { PRICE_LIST, COST_KEYS } from "@/lib/bakem-costs";

/* ───────────── Menu ───────────── */

const menuInput = z.object({
  product: zText(120),
  variant: zOptText(120),
  price: zAmount.optional().nullable(),
  matchWords: zOptText(600),
  active: z.boolean().default(true),
});

export const bakeMenuSeed = defineOp({
  name: "bakem.menu.seed", module: "bakem", label: "Start the bake^m menu", aiAllowed: false,
  schema: z.object({}),
  summarize: () => "Add the starter menu",
  async run(ctx) {
    const existing = await ctx.tx.select({ id: bakeMenuItems.id }).from(bakeMenuItems).where(and(eq(bakeMenuItems.ownerId, ctx.ownerId), isNull(bakeMenuItems.deletedAt)));
    if (existing.length) throw new UserError("Your menu already has items");
    const [u] = await ctx.tx.select({ settings: users.settings, cur: users.defaultCurrency }).from(users).where(eq(users.id, ctx.ownerId));
    const cur = (u.settings.bakemCurrency as string | undefined) ?? u.cur;
    await ctx.tx.insert(bakeMenuItems).values(STARTER_MENU.map((m, k) => ({ ownerId: ctx.ownerId, product: m.product, variant: m.variant, matchWords: m.matchWords, priceMinor: toMinor(String(m.price), cur), sort: k })));
    await audit(ctx, "bakem", "created", "bake_menu", null, `Added the starter menu (${STARTER_MENU.length} items)`);
    return { id: null, message: `Menu added — ${STARTER_MENU.length} items with your prices` };
  },
});

export const bakeMenuCreate = defineOp({
  name: "bakem.menu.create", module: "bakem", label: "Add a menu item", aiAllowed: false,
  schema: menuInput.extend({ currency: zCurrency }),
  summarize: (i) => `Add ${i.product}${i.variant ? ` · ${i.variant}` : ""} to the menu`,
  async run(ctx, i) {
    const [r] = await ctx.tx.insert(bakeMenuItems).values({
      ownerId: ctx.ownerId, product: i.product, variant: i.variant, priceMinor: i.price ? toMinor(i.price, i.currency) : null,
      matchWords: i.matchWords, active: i.active, sort: 1000,
    }).returning({ id: bakeMenuItems.id });
    await audit(ctx, "bakem", "created", "bake_menu_item", r.id, `Added ${itemLabel(i)} to the menu`);
    return { id: r.id, message: "Added to the menu" };
  },
});

export const bakeMenuUpdate = defineOp({
  name: "bakem.menu.update", module: "bakem", label: "Edit a menu item", aiAllowed: false,
  schema: menuInput.extend({ id: zId, currency: zCurrency }),
  summarize: (i) => `Update ${i.product}`,
  async run(ctx, i) {
    const res = await ctx.tx.update(bakeMenuItems).set({
      product: i.product, variant: i.variant, priceMinor: i.price ? toMinor(i.price, i.currency) : null,
      matchWords: i.matchWords, active: i.active, updatedAt: ctx.now,
    }).where(and(eq(bakeMenuItems.id, i.id), eq(bakeMenuItems.ownerId, ctx.ownerId), isNull(bakeMenuItems.deletedAt))).returning({ id: bakeMenuItems.id });
    if (!res.length) throw new UserError("Menu item not found");
    await audit(ctx, "bakem", "edited", "bake_menu_item", i.id, `Edited ${itemLabel(i)}`);
    return { id: i.id, message: "Saved" };
  },
});

/** Set several prices at once (the menu's price list). */
export const bakeMenuPrices = defineOp({
  name: "bakem.menu.prices", module: "bakem", label: "Save menu prices", aiAllowed: false,
  schema: z.object({ currency: zCurrency, prices: z.array(z.object({ id: zId, price: z.union([zAmount, z.literal("")]).nullable() })).max(200) }),
  summarize: (i) => `Save ${i.prices.length} prices`,
  async run(ctx, i) {
    for (const p of i.prices) {
      await ctx.tx.update(bakeMenuItems).set({ priceMinor: p.price ? toMinor(p.price, i.currency) : null, updatedAt: ctx.now })
        .where(and(eq(bakeMenuItems.id, p.id), eq(bakeMenuItems.ownerId, ctx.ownerId)));
    }
    await audit(ctx, "bakem", "edited", "bake_menu", null, "Updated menu prices");
    return { id: null, message: "Prices saved" };
  },
});

export const bakeMenuDelete = defineOp({
  name: "bakem.menu.delete", module: "bakem", label: "Remove a menu item", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Remove a menu item",
  async run(ctx, i) {
    const res = await ctx.tx.update(bakeMenuItems).set({ deletedAt: ctx.now })
      .where(and(eq(bakeMenuItems.id, i.id), eq(bakeMenuItems.ownerId, ctx.ownerId), isNull(bakeMenuItems.deletedAt))).returning({ product: bakeMenuItems.product, variant: bakeMenuItems.variant });
    if (!res.length) throw new UserError("Menu item not found");
    await audit(ctx, "bakem", "deleted", "bake_menu_item", i.id, `Removed ${itemLabel(res[0])} from the menu`);
    return { id: i.id, message: "Removed from the menu" };
  },
});

/* ───────────── Grocery runs ───────────── */

const purchaseInput = z.object({
  onDate: zDate,
  store: zOptText(120),
  total: zAmount,
  currency: zCurrency,
  items: z.array(z.object({ name: z.string().trim().max(120), cost: z.union([zAmount, z.literal("")]).optional().nullable() })).max(60).default([]),
  notes: zOptText(),
});
const cleanItems = (xs: z.infer<typeof purchaseInput>["items"]) => xs.filter((x) => x.name).map((x) => ({ name: x.name, cost: x.cost || null }));

export const bakePurchaseCreate = defineOp({
  name: "bakem.purchase.create", module: "bakem", label: "Log a grocery run", aiAllowed: true,
  schema: purchaseInput, draftable: ["total"],
  summarize: (i) => `Grocery run on ${dmy(i.onDate)}: ${i.total} ${i.currency}${i.store ? ` at ${i.store}` : ""}`,
  async run(ctx, i) {
    const [r] = await ctx.tx.insert(bakePurchases).values({
      ownerId: ctx.ownerId, onDate: i.onDate, store: i.store, totalMinor: toMinor(i.total, i.currency), currency: i.currency, items: cleanItems(i.items), notes: i.notes,
    }).returning({ id: bakePurchases.id });
    const msg = `Spent ${i.total} ${i.currency} on supplies${i.store ? ` at ${i.store}` : ""}`;
    await audit(ctx, "bakem", "created", "bake_purchase", r.id, msg);
    return { id: r.id, message: msg };
  },
});

export const bakePurchaseUpdate = defineOp({
  name: "bakem.purchase.update", module: "bakem", label: "Edit a grocery run", aiAllowed: false,
  schema: purchaseInput.extend({ id: zId }),
  summarize: (i) => `Update grocery run on ${dmy(i.onDate)}`,
  async run(ctx, i) {
    const res = await ctx.tx.update(bakePurchases).set({
      onDate: i.onDate, store: i.store, totalMinor: toMinor(i.total, i.currency), currency: i.currency, items: cleanItems(i.items), notes: i.notes, updatedAt: ctx.now,
    }).where(and(eq(bakePurchases.id, i.id), eq(bakePurchases.ownerId, ctx.ownerId), isNull(bakePurchases.deletedAt))).returning({ id: bakePurchases.id });
    if (!res.length) throw new UserError("Not found");
    await audit(ctx, "bakem", "edited", "bake_purchase", i.id, `Edited grocery run on ${dmy(i.onDate)}`);
    return { id: i.id, message: "Saved" };
  },
});

export const bakePurchaseDelete = defineOp({
  name: "bakem.purchase.delete", module: "bakem", label: "Delete a grocery run", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Delete a grocery run",
  async run(ctx, i) {
    const res = await ctx.tx.update(bakePurchases).set({ deletedAt: ctx.now })
      .where(and(eq(bakePurchases.id, i.id), eq(bakePurchases.ownerId, ctx.ownerId), isNull(bakePurchases.deletedAt))).returning({ total: bakePurchases.totalMinor, currency: bakePurchases.currency });
    if (!res.length) throw new UserError("Not found");
    await audit(ctx, "bakem", "deleted", "bake_purchase", i.id, `Deleted a grocery run (${formatMoney(res[0].total, res[0].currency)})`);
    return { id: i.id, message: "Deleted" };
  },
});

export const bakeReceiptDelete = defineOp({
  name: "bakem.receipt.delete", module: "bakem", label: "Remove a receipt", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Remove a receipt",
  async run(ctx, i) {
    const res = await ctx.tx.update(bakePurchaseFiles).set({ deletedAt: ctx.now })
      .where(and(eq(bakePurchaseFiles.id, i.id), eq(bakePurchaseFiles.ownerId, ctx.ownerId), isNull(bakePurchaseFiles.deletedAt))).returning({ name: bakePurchaseFiles.filename });
    if (!res.length) throw new UserError("Not found");
    await audit(ctx, "bakem", "deleted", "bake_purchase_file", i.id, `Removed receipt ${res[0].name}`);
    return { id: i.id, message: "Receipt removed" };
  },
});

/* ───────────── Orders ───────────── */

const orderInput = z.object({
  onDate: zDate,
  customer: zOptText(120),
  currency: zCurrency,
  lines: z.array(z.object({
    itemId: zId.nullable().optional(),
    label: z.string().trim().min(1).max(200),
    qty: z.number().int().min(1).max(999),
    unitPrice: z.union([zAmount, z.literal("")]),
  })).min(1, "Add at least one item").max(60),
  /** What she was paid. Empty = the lines' total. */
  amount: zAmount.optional().nullable(),
  rawMessage: zOptText(5000),
  notes: zOptText(),
  /* Delivery, for the driver's list (all optional). */
  house: zOptText(60),
  location: zOptText(600),
  deliverOn: zDate.optional().nullable(),
  deliverAt: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable().or(z.literal("")),
  paid: z.boolean().optional(),
  pickup: z.boolean().optional(),
});

async function orderValues(ctx: Ctx, i: z.infer<typeof orderInput>) {
  const ids = [...new Set(i.lines.map((l) => l.itemId).filter((x): x is string => !!x))];
  if (ids.length) {
    const own = await ctx.tx.select({ id: bakeMenuItems.id }).from(bakeMenuItems).where(and(eq(bakeMenuItems.ownerId, ctx.ownerId), inArray(bakeMenuItems.id, ids)));
    if (own.length !== ids.length) throw new UserError("One of the items isn't on your menu");
  }
  const lines = i.lines.map((l) => ({ itemId: l.itemId ?? null, label: l.label, qty: l.qty, unitMinor: l.unitPrice ? toMinor(l.unitPrice, i.currency) : 0 }));
  const sum = lines.reduce((a, l) => a + l.qty * l.unitMinor, 0);
  const location = await normalizeLocation(i.location);
  if (i.location?.trim() && !location) throw new UserError("Paste a map link (from Google Maps or WhatsApp's location)", "location");
  const delivery = {
    pickup: !!i.pickup,
    houseEnc: i.pickup ? null : encDelivery(i.house), locationEnc: i.pickup ? null : encDelivery(location),
    dueAt: i.deliverAt ? localToInstant(i.deliverOn ?? i.onDate, i.deliverAt, ctx.tz) : null,
    ...(i.paid === undefined ? {} : { payment: i.paid ? "paid" : "unpaid" }),
  };
  return { onDate: i.onDate, customer: i.customer, currency: i.currency, lines, amountMinor: i.amount ? toMinor(i.amount, i.currency) : sum, rawMessage: i.rawMessage, notes: i.notes, ...delivery };
}

export const bakeOrderCreate = defineOp({
  name: "bakem.order.create", module: "bakem", label: "Log an order", aiAllowed: true,
  schema: orderInput,
  summarize: (i) => `Order on ${dmy(i.onDate)}${i.customer ? ` for ${i.customer}` : ""}: ${i.lines.map((l) => `${l.qty} × ${l.label}`).join(", ")}`,
  async run(ctx, i) {
    const v = await orderValues(ctx, i);
    const [r] = await ctx.tx.insert(bakeOrders).values({ ownerId: ctx.ownerId, ...v }).returning({ id: bakeOrders.id });
    const msg = `Order saved — ${formatMoney(v.amountMinor, v.currency)}${i.customer ? ` from ${i.customer}` : ""}`;
    await audit(ctx, "bakem", "created", "bake_order", r.id, msg);
    return { id: r.id, message: msg };
  },
});

export const bakeOrderUpdate = defineOp({
  name: "bakem.order.update", module: "bakem", label: "Edit an order", aiAllowed: false,
  schema: orderInput.extend({ id: zId }),
  summarize: (i) => `Update order on ${dmy(i.onDate)}`,
  async run(ctx, i) {
    const v = await orderValues(ctx, i);
    const res = await ctx.tx.update(bakeOrders).set({ ...v, updatedAt: ctx.now })
      .where(and(eq(bakeOrders.id, i.id), eq(bakeOrders.ownerId, ctx.ownerId), isNull(bakeOrders.deletedAt))).returning({ id: bakeOrders.id });
    if (!res.length) throw new UserError("Order not found");
    await audit(ctx, "bakem", "edited", "bake_order", i.id, `Edited order on ${dmy(i.onDate)}`);
    return { id: i.id, message: "Order saved" };
  },
});

export const bakeOrderDelete = defineOp({
  name: "bakem.order.delete", module: "bakem", label: "Delete an order", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Delete an order",
  async run(ctx, i) {
    const res = await ctx.tx.update(bakeOrders).set({ deletedAt: ctx.now })
      .where(and(eq(bakeOrders.id, i.id), eq(bakeOrders.ownerId, ctx.ownerId), isNull(bakeOrders.deletedAt))).returning({ amount: bakeOrders.amountMinor, currency: bakeOrders.currency });
    if (!res.length) throw new UserError("Order not found");
    // A website order it came from leaves the "Website orders" list with it.
    await ctx.tx.update(bakeWebOrders).set({ deletedAt: ctx.now, updatedAt: ctx.now }).where(and(eq(bakeWebOrders.orderId, i.id), eq(bakeWebOrders.ownerId, ctx.ownerId)));
    await audit(ctx, "bakem", "deleted", "bake_order", i.id, `Deleted an order (${formatMoney(res[0].amount, res[0].currency)})`);
    return { id: i.id, message: "Order deleted" };
  },
});

/** Decline an order after approving it: it leaves Orders, revenue and the driver's list, and the website order is marked rejected. */
export const bakeOrderDecline = defineOp({
  name: "bakem.order.decline", module: "bakem", label: "Decline an approved order", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Decline an approved order",
  async run(ctx, i) {
    const res = await ctx.tx.update(bakeOrders).set({ deletedAt: ctx.now, updatedAt: ctx.now })
      .where(and(eq(bakeOrders.id, i.id), eq(bakeOrders.ownerId, ctx.ownerId), isNull(bakeOrders.deletedAt), isNull(bakeOrders.deliveredAt))).returning({ customer: bakeOrders.customer });
    if (!res.length) throw new UserError("This order was already delivered or removed");
    await ctx.tx.update(bakeWebOrders).set({ status: "rejected", updatedAt: ctx.now }).where(and(eq(bakeWebOrders.orderId, i.id), eq(bakeWebOrders.ownerId, ctx.ownerId)));
    await audit(ctx, "bakem", "deleted", "bake_order", i.id, `Declined ${res[0].customer ?? "an order"}${res[0].customer ? "'s order" : ""} after approving it`);
    return { id: i.id, message: "Order declined" };
  },
});

/* ───────────── Currency (bake^m's own, separate from the account default) ───────────── */

export const bakeCurrencySet = defineOp({
  name: "bakem.currency.set", module: "bakem", label: "Change bake^m currency", aiAllowed: false,
  schema: z.object({ currency: zCurrency }),
  summarize: (i) => `Use ${i.currency} for bake^m`,
  async run(ctx, i) {
    const [u] = await ctx.tx.select({ settings: users.settings, cur: users.defaultCurrency }).from(users).where(eq(users.id, ctx.ownerId));
    const from = (u.settings.bakemCurrency as string | undefined) ?? u.cur;
    await ctx.tx.update(users).set({ settings: { ...u.settings, bakemCurrency: i.currency }, updatedAt: ctx.now }).where(eq(users.id, ctx.ownerId));
    // Existing entries keep the same numbers, just in the new currency (rescaled only if the decimals differ).
    const k = 10 ** (decimalsFor(i.currency) - decimalsFor(from));
    const sc = (n: number) => Math.round(n * k);
    for (const p of await ctx.tx.select().from(bakePurchases).where(eq(bakePurchases.ownerId, ctx.ownerId))) {
      await ctx.tx.update(bakePurchases).set({ currency: i.currency, totalMinor: sc(p.totalMinor) }).where(eq(bakePurchases.id, p.id));
    }
    for (const o of await ctx.tx.select().from(bakeOrders).where(eq(bakeOrders.ownerId, ctx.ownerId))) {
      await ctx.tx.update(bakeOrders).set({ currency: i.currency, amountMinor: sc(o.amountMinor), lines: o.lines.map((l) => ({ ...l, unitMinor: sc(l.unitMinor) })) }).where(eq(bakeOrders.id, o.id));
    }
    if (k !== 1) for (const m of await ctx.tx.select().from(bakeMenuItems).where(eq(bakeMenuItems.ownerId, ctx.ownerId))) {
      if (m.priceMinor !== null) await ctx.tx.update(bakeMenuItems).set({ priceMinor: sc(m.priceMinor) }).where(eq(bakeMenuItems.id, m.id));
    }
    await audit(ctx, "bakem", "edited", "bake_settings", null, `bake^m now uses ${i.currency}`);
    return { id: null, message: `bake^m now uses ${i.currency}` };
  },
});

/** Bring the menu in line with the price list: add sizes/flavours that are missing, fill prices that are empty. Never overwrites a price. */
export const bakeMenuSync = defineOp({
  name: "bakem.menu.sync", module: "bakem", label: "Add missing items from the price list", aiAllowed: false,
  schema: z.object({ currency: zCurrency }),
  summarize: () => "Add missing items and empty prices from the price list",
  async run(ctx, i) {
    const menu = await ctx.tx.select().from(bakeMenuItems).where(and(eq(bakeMenuItems.ownerId, ctx.ownerId), isNull(bakeMenuItems.deletedAt)));
    const key = (p: string, v: string | null) => `${p}|${v ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
    let added = 0, priced = 0;
    for (const [k, item] of PRICE_LIST.entries()) {
      if (item.retired) continue;
      const have = menu.find((m) => key(m.product, m.variant) === key(item.product, item.variant));
      if (!have) {
        await ctx.tx.insert(bakeMenuItems).values({ ownerId: ctx.ownerId, product: item.product, variant: item.variant, matchWords: item.matchWords, priceMinor: toMinor(String(item.price), i.currency), sort: k });
        added++;
      } else {
        const set: Partial<typeof bakeMenuItems.$inferInsert> = { sort: k };
        if (have.priceMinor === null) { set.priceMinor = toMinor(String(item.price), i.currency); priced++; }
        await ctx.tx.update(bakeMenuItems).set(set).where(eq(bakeMenuItems.id, have.id));
      }
    }
    await audit(ctx, "bakem", "edited", "bake_menu", null, `Price list: added ${added} items, filled ${priced} prices`);
    return { id: null, message: added || priced ? `Added ${added} item${added === 1 ? "" : "s"}, filled ${priced} price${priced === 1 ? "" : "s"}` : "Your menu already has everything" };
  },
});

/** Pack prices and packaging costs used for costing (per owner; empty = the default from the price sheet). */
export const bakeCostsSet = defineOp({
  name: "bakem.costs.set", module: "bakem", label: "Save ingredient prices", aiAllowed: false,
  schema: z.object({ prices: z.record(z.string(), z.union([zAmount, z.literal("")]).nullable()) }),
  summarize: () => "Save ingredient and packaging prices",
  async run(ctx, i) {
    const [u] = await ctx.tx.select({ settings: users.settings }).from(users).where(eq(users.id, ctx.ownerId));
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(i.prices)) {
      if (!COST_KEYS.includes(k)) throw new UserError("Unknown item");
      if (v) { const n = Number(v.replace(/,/g, "")); if (!Number.isFinite(n) || n < 0) throw new UserError("Enter a price", k); next[k] = n; }
    }
    await ctx.tx.update(users).set({ settings: { ...u.settings, bakemPackPrices: next }, updatedAt: ctx.now }).where(eq(users.id, ctx.ownerId));
    await audit(ctx, "bakem", "edited", "bake_costs", null, "Updated ingredient prices");
    return { id: null, message: "Prices saved" };
  },
});

/* ───────────── Deliveries: who drives, and where the kitchen is ───────────── */

async function siteOwnerSettings(ctx: Ctx) {
  const [u] = await ctx.tx.select({ email: users.email, settings: users.settings }).from(users).where(eq(users.id, ctx.ownerId));
  if (!u || u.email.trim().toLowerCase() !== env.ownerEmail) throw new UserError("Only the bakery owner can do this");
  return u.settings ?? {};
}

/** Choose the driver (one of the people you invited). His Spaces page gets Deliveries pinned first. */
export const bakeDriverSet = defineOp({
  name: "bakem.driver.set", module: "bakem", label: "Choose the delivery driver", aiAllowed: false,
  schema: z.object({ email: z.string().trim().toLowerCase().email().nullable() }),
  summarize: (i) => (i.email ? `Make ${i.email} the driver` : "No driver"),
  async run(ctx, i) {
    const settings = await siteOwnerSettings(ctx);
    if (i.email) {
      const invited = Array.isArray(settings.invitedEmails) ? (settings.invitedEmails as string[]).map((e) => e.toLowerCase()) : [];
      if (!invited.includes(i.email)) throw new UserError("Pick someone you've invited");
      const [d] = await ctx.tx.select({ id: users.id, settings: users.settings }).from(users).where(sql`lower(${users.email}) = ${i.email}`);
      if (!d) throw new UserError("They haven't made their account yet");
      const pins = Array.isArray(d.settings.spacesPins) ? (d.settings.spacesPins as string[]) : [];
      await ctx.tx.update(users).set({ settings: { ...d.settings, spacesPins: ["/deliveries", ...pins.filter((h) => h !== "/deliveries")].slice(0, 3) }, updatedAt: ctx.now }).where(eq(users.id, d.id));
    }
    await ctx.tx.update(users).set({ settings: { ...settings, bakemDriverEmail: i.email }, updatedAt: ctx.now }).where(eq(users.id, ctx.ownerId));
    await audit(ctx, "bakem", "edited", "bake_driver", null, i.email ? `Made ${i.email} the delivery driver` : "Removed the delivery driver");
    return { id: null, message: i.email ? "Driver saved — Deliveries is on their home screen" : "Driver removed" };
  },
});

/** Where deliveries start from: a map link, or the phone's location. */
export const bakeKitchenSet = defineOp({
  name: "bakem.kitchen.set", module: "bakem", label: "Set the kitchen location", aiAllowed: false,
  schema: z.object({ location: z.string().trim().min(1).max(600) }),
  summarize: () => "Set the kitchen location",
  async run(ctx, i) {
    const settings = await siteOwnerSettings(ctx);
    const c = coordsFromText(i.location) ?? coordsFromText(await normalizeLocation(i.location));
    if (!c) throw new UserError("Couldn't find a location in that. Paste a Google Maps link with a dropped pin, or use your current location.", "location");
    await ctx.tx.update(users).set({ settings: { ...settings, bakemKitchen: c }, updatedAt: ctx.now }).where(eq(users.id, ctx.ownerId));
    return { id: null, message: "Kitchen location saved" };
  },
});

/* ───────────── Today's orders: ready, picked up / delivered, paid ───────────── */

async function setOnOrder(ctx: Ctx, id: string, set: Partial<typeof bakeOrders.$inferInsert>) {
  const res = await ctx.tx.update(bakeOrders).set({ ...set, updatedAt: ctx.now })
    .where(and(eq(bakeOrders.id, id), eq(bakeOrders.ownerId, ctx.ownerId), isNull(bakeOrders.deletedAt))).returning({ customer: bakeOrders.customer, pickup: bakeOrders.pickup });
  if (!res.length) throw new UserError("Order not found");
  return res[0];
}

export const bakeOrderReady = defineOp({
  name: "bakem.order.ready", module: "bakem", label: "Mark an order ready", aiAllowed: false,
  schema: z.object({ id: zId, ready: z.boolean() }),
  summarize: (i) => (i.ready ? "Mark ready" : "Not ready"),
  async run(ctx, i) {
    const o = await setOnOrder(ctx, i.id, { readyAt: i.ready ? ctx.now : null });
    return { id: i.id, message: i.ready ? `${o.customer ?? "Order"} is ready${o.pickup ? " for pickup" : " for Hisham"}` : "Marked not ready" };
  },
});

/** Picked up (pickup) or delivered (by hand, if the driver didn't tick it): the order moves to History. */
export const bakeOrderComplete = defineOp({
  name: "bakem.order.complete", module: "bakem", label: "Complete an order", aiAllowed: false,
  schema: z.object({ id: zId, done: z.boolean() }),
  summarize: (i) => (i.done ? "Complete order" : "Reopen order"),
  async run(ctx, i) {
    const o = await setOnOrder(ctx, i.id, { deliveredAt: i.done ? ctx.now : null });
    await audit(ctx, "bakem", "edited", "bake_order", i.id, i.done ? `${o.pickup ? "Picked up" : "Delivered"}: ${o.customer ?? "order"}` : `Reopened ${o.customer ?? "an order"}`);
    return { id: i.id, message: i.done ? (o.pickup ? "Picked up — moved to History" : "Delivered — moved to History") : "Back in Orders" };
  },
});

/** Paid / not paid on an order (mirrored onto the website order it came from). */
export const bakeOrderPayment = defineOp({
  name: "bakem.order.payment", module: "bakem", label: "Set an order's payment", aiAllowed: false,
  schema: z.object({ id: zId, payment: z.enum(["paid", "cod", "unpaid"]) }),
  summarize: (i) => `Mark ${i.payment}`,
  async run(ctx, i) {
    const o = await setOnOrder(ctx, i.id, { payment: i.payment, ...(i.payment === "paid" ? {} : { cashAt: null }) });
    await ctx.tx.update(bakeWebOrders).set({ payment: i.payment, paidAt: i.payment === "paid" ? ctx.now : null, updatedAt: ctx.now })
      .where(and(eq(bakeWebOrders.orderId, i.id), eq(bakeWebOrders.ownerId, ctx.ownerId)));
    return { id: i.id, message: i.payment === "paid" ? `${o.customer ?? "Order"} marked paid` : `${o.customer ?? "Order"} needs to pay` };
  },
});

/** Read every price off the bake^m website and copy it onto the menu here (adding items the menu doesn't have). */
export const bakeMenuRefresh = defineOp({
  name: "bakem.menu.refresh", module: "bakem", label: "Refresh prices from the website", aiAllowed: false,
  schema: z.object({}),
  summarize: () => "Refresh prices from the website",
  async run(ctx) {
    let js: string;
    try {
      const r = await fetch(`https://maryamayub.com/bakem/v2/phone.js?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(String(r.status));
      js = await r.text();
    } catch { throw new UserError("Couldn't reach the bake^m website. Try again in a minute."); }
    let list;
    try { list = sitePrices(js); } catch { throw new UserError("Couldn't read the prices on the website"); }
    if (!list.length) throw new UserError("No prices found on the website");
    const [u] = await ctx.tx.select({ settings: users.settings, cur: users.defaultCurrency }).from(users).where(eq(users.id, ctx.ownerId));
    const cur = (u.settings.bakemCurrency as string | undefined) ?? u.cur;
    const menu = await ctx.tx.select().from(bakeMenuItems).where(and(eq(bakeMenuItems.ownerId, ctx.ownerId), isNull(bakeMenuItems.deletedAt)));
    const key = (p: string, v: string | null) => `${p}|${v ?? ""}`.toLowerCase();
    let changed = 0, added = 0;
    for (const x of list) {
      const minor = toMinor(String(x.price), cur);
      const m = menu.find((it) => key(it.product, it.variant) === key(x.product, x.variant));
      if (m) {
        if (m.priceMinor !== minor) { await ctx.tx.update(bakeMenuItems).set({ priceMinor: minor, updatedAt: ctx.now }).where(eq(bakeMenuItems.id, m.id)); changed++; }
      } else {
        await ctx.tx.insert(bakeMenuItems).values({ ownerId: ctx.ownerId, product: x.product, variant: x.variant, priceMinor: minor, active: true, sort: 1000 });
        added++;
      }
    }
    await audit(ctx, "bakem", "edited", "bake_menu", null, `Refreshed prices from the website: ${changed} changed, ${added} added`);
    return { id: null, message: changed || added ? `Prices refreshed — ${changed} changed${added ? `, ${added} new item${added === 1 ? "" : "s"} added` : ""}` : "Already matches the website" };
  },
});

/** Change one of the ready-made customer messages (empty = back to the default wording). */
export const bakeMessageSet = defineOp({
  name: "bakem.message.set", module: "bakem", label: "Change a customer message", aiAllowed: false,
  schema: z.object({ key: z.enum(MESSAGE_KEYS), text: z.string().max(3000).nullable() }),
  summarize: () => "Change a customer message",
  async run(ctx, i) {
    const [u] = await ctx.tx.select({ settings: users.settings }).from(users).where(eq(users.id, ctx.ownerId));
    const saved = { ...((u.settings.bakemMessages ?? {}) as Record<string, string>) };
    if (i.text && i.text.trim() && i.text.trim() !== DEFAULT_MESSAGES[i.key].trim()) saved[i.key] = i.text.replace(/\r\n/g, "\n").trim();
    else delete saved[i.key];
    await ctx.tx.update(users).set({ settings: { ...u.settings, bakemMessages: saved }, updatedAt: ctx.now }).where(eq(users.id, ctx.ownerId));
    return { id: null, message: saved[i.key] ? "Message saved" : "Back to the default wording" };
  },
});
