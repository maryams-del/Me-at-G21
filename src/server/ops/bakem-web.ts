import { z } from "zod";
import { and, eq, isNull, sql } from "drizzle-orm";
import { bakeWebOrders, bakePayments, bakeOrders, bakeMenuItems, bakePayers, users } from "@/db/schema";
import { nameScore } from "@/lib/bakem-web";
import { defineOp, zAmount, zId } from "./registry";
import { audit, UserError, type Ctx } from "../audit";
import { toMinor, formatMoney } from "@/lib/money";
import { todayLocal } from "@/lib/time";

async function loadWeb(ctx: Ctx, id: string) {
  const [w] = await ctx.tx.select().from(bakeWebOrders).where(and(eq(bakeWebOrders.id, id), eq(bakeWebOrders.ownerId, ctx.ownerId), isNull(bakeWebOrders.deletedAt))).for("update");
  if (!w) throw new UserError("Website order not found");
  return w;
}

/** Approve a website order: it becomes a bake^m order (so it counts as revenue). Items G21 doesn't have yet are added to the menu. */
export const bakeWebApprove = defineOp({
  name: "bakem.web.approve", module: "bakem", label: "Approve a website order", aiAllowed: false,
  schema: z.object({ id: zId, amount: zAmount.optional().nullable() }),
  summarize: () => "Approve a website order",
  async run(ctx, i) {
    const w = await loadWeb(ctx, i.id);
    if (w.status !== "pending") throw new UserError(w.status === "approved" ? "Already approved" : "This order was rejected");
    let added = 0;
    const lines = [];
    for (const l of w.lines) {
      const variantMatch = l.variant === null ? isNull(bakeMenuItems.variant) : sql`lower(${bakeMenuItems.variant}) = lower(${l.variant})`;
      const [found] = await ctx.tx.select({ id: bakeMenuItems.id }).from(bakeMenuItems)
        .where(and(eq(bakeMenuItems.ownerId, ctx.ownerId), isNull(bakeMenuItems.deletedAt), sql`lower(${bakeMenuItems.product}) = lower(${l.product})`, variantMatch))
        .orderBy(sql`${bakeMenuItems.active} desc`).limit(1);
      let itemId = found?.id;
      if (!itemId) {
        const [m] = await ctx.tx.insert(bakeMenuItems).values({ ownerId: ctx.ownerId, product: l.product, variant: l.variant, priceMinor: l.unitMinor || null, active: true, sort: 1000 }).returning({ id: bakeMenuItems.id });
        itemId = m.id; added++;
      }
      lines.push({ itemId, label: l.label, qty: l.qty, unitMinor: l.unitMinor });
    }
    const amountMinor = i.amount ? toMinor(i.amount, w.currency) : w.totalMinor;
    const [tz] = await ctx.tx.select({ tz: users.timezone }).from(users).where(eq(users.id, ctx.ownerId));
    const notes = [w.payment === "paid" ? "Paid by STC Pay" : w.payment === "cod" ? "Pays on delivery" : null].filter(Boolean).join(" · ") || null;
    const [o] = await ctx.tx.insert(bakeOrders).values({ ownerId: ctx.ownerId, onDate: todayLocal(tz?.tz ?? ctx.tz), customer: w.customer, lines, amountMinor, currency: w.currency, rawMessage: "From the website", notes, houseEnc: w.houseEnc, phoneEnc: w.phoneEnc, locationEnc: w.locationEnc, dueAt: w.dueAt, payment: w.payment, pickup: w.pickup }).returning({ id: bakeOrders.id });
    await ctx.tx.update(bakeWebOrders).set({ status: "approved", orderId: o.id, totalMinor: amountMinor, priceTbc: false, updatedAt: ctx.now }).where(eq(bakeWebOrders.id, w.id));
    const msg = `Approved — ${formatMoney(amountMinor, w.currency)} from ${w.customer} added to revenue${added ? ` · ${added} new menu item${added === 1 ? "" : "s"}` : ""}`;
    await audit(ctx, "bakem", "created", "bake_order", o.id, msg);
    return { id: o.id, message: msg };
  },
});

export const bakeWebReject = defineOp({
  name: "bakem.web.reject", module: "bakem", label: "Reject a website order", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Reject a website order",
  async run(ctx, i) {
    const w = await loadWeb(ctx, i.id);
    if (w.status !== "pending") throw new UserError("Only waiting orders can be rejected");
    await ctx.tx.update(bakeWebOrders).set({ status: "rejected", updatedAt: ctx.now }).where(eq(bakeWebOrders.id, w.id));
    await audit(ctx, "bakem", "deleted", "bake_web_order", w.id, `Rejected a website order from ${w.customer}`);
    return { id: w.id, message: "Order rejected" };
  },
});

/** Paid / pays on delivery / not yet. With a payment id, that STC Pay transfer is linked to this order. */
export const bakeWebPayment = defineOp({
  name: "bakem.web.payment", module: "bakem", label: "Set payment for a website order", aiAllowed: false,
  schema: z.object({ id: zId, payment: z.enum(["paid", "cod", "unpaid"]), paymentId: zId.optional().nullable() }),
  summarize: (i) => `Mark order ${i.payment}`,
  async run(ctx, i) {
    const w = await loadWeb(ctx, i.id);
    await ctx.tx.update(bakeWebOrders).set({ payment: i.payment, paidAt: i.payment === "paid" ? ctx.now : null, updatedAt: ctx.now }).where(eq(bakeWebOrders.id, w.id));
    if (w.orderId) await ctx.tx.update(bakeOrders).set({ payment: i.payment, ...(i.payment === "paid" ? {} : { cashAt: null }), updatedAt: ctx.now }).where(and(eq(bakeOrders.id, w.orderId), eq(bakeOrders.ownerId, ctx.ownerId)));
    if (i.paymentId) {
      const res = await ctx.tx.update(bakePayments).set({ status: "matched", webOrderId: w.id, updatedAt: ctx.now })
        .where(and(eq(bakePayments.id, i.paymentId), eq(bakePayments.ownerId, ctx.ownerId))).returning({ id: bakePayments.id });
      if (!res.length) throw new UserError("Payment not found");
      // Paid from an account with another name (a husband's, say): remember it for this customer and place.
      const [pay] = await ctx.tx.select({ sender: bakePayments.sender }).from(bakePayments).where(eq(bakePayments.id, i.paymentId));
      if (pay?.sender && nameScore(pay.sender, w.customer) < 0.5) {
        const known = await ctx.tx.select({ id: bakePayers.id, payer: bakePayers.payer, customer: bakePayers.customer }).from(bakePayers).where(eq(bakePayers.ownerId, ctx.ownerId));
        const same = known.find((k) => nameScore(k.payer, pay.sender!) >= 0.5 && nameScore(k.customer, w.customer) >= 0.5);
        if (same) await ctx.tx.update(bakePayers).set({ locationEnc: w.locationEnc ?? undefined, updatedAt: ctx.now }).where(eq(bakePayers.id, same.id));
        else await ctx.tx.insert(bakePayers).values({ ownerId: ctx.ownerId, payer: pay.sender, customer: w.customer, locationEnc: w.locationEnc });
      }
    }
    const msg = i.payment === "paid" ? `${w.customer} marked paid` : i.payment === "cod" ? `${w.customer} pays on delivery` : `${w.customer} marked not paid`;
    await audit(ctx, "bakem", "edited", "bake_web_order", w.id, msg);
    return { id: w.id, message: msg };
  },
});

export const bakePaymentIgnore = defineOp({
  name: "bakem.payment.ignore", module: "bakem", label: "Dismiss a payment", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Dismiss a payment",
  async run(ctx, i) {
    const res = await ctx.tx.update(bakePayments).set({ status: "ignored", updatedAt: ctx.now })
      .where(and(eq(bakePayments.id, i.id), eq(bakePayments.ownerId, ctx.ownerId))).returning({ id: bakePayments.id });
    if (!res.length) throw new UserError("Payment not found");
    return { id: i.id, message: "Dismissed" };
  },
});

/** New key for the STC Pay Shortcut; the old one stops working. */
export const bakeSmsRotate = defineOp({
  name: "bakem.sms.rotate", module: "bakem", label: "New STC Pay Shortcut key", aiAllowed: false,
  schema: z.object({}),
  summarize: () => "Make a new Shortcut key",
  async run(ctx) {
    const [u] = await ctx.tx.select({ settings: users.settings }).from(users).where(eq(users.id, ctx.ownerId));
    const n = Number(u.settings.bakemSmsNonce ?? 1) + 1;
    await ctx.tx.update(users).set({ settings: { ...u.settings, bakemSmsNonce: n } }).where(eq(users.id, ctx.ownerId));
    return { id: null, message: "New key made — paste it into the Shortcut" };
  },
});

/** Take a website order off the list (approved ones keep their bake^m order and revenue). */
export const bakeWebHide = defineOp({
  name: "bakem.web.hide", module: "bakem", label: "Remove a website order from the list", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Remove a website order from the list",
  async run(ctx, i) {
    const w = await loadWeb(ctx, i.id);
    await ctx.tx.update(bakeWebOrders).set({ deletedAt: ctx.now, updatedAt: ctx.now }).where(eq(bakeWebOrders.id, w.id));
    return { id: w.id, message: w.status === "approved" ? "Removed from the list — the order stays in revenue" : "Removed" };
  },
});
