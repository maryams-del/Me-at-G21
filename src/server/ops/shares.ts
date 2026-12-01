import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { investments, investmentContributions } from "@/db/schema";
import { defineOp, zDate, zAmount, zCurrency, zId, zText, zOptText } from "./registry";
import { audit, UserError, type Ctx } from "../audit";
import { toMinor, formatMoney } from "@/lib/money";
import { dmy, todayLocal } from "@/lib/time";

/* ───────────── Shares: part-ownership that earns a monthly rent ───────────── */

const zMonth = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, "Pick a month");
const firstOfMonth = (m: string) => `${m.slice(0, 7)}-01`;

const investmentInput = z.object({
  name: zText(120),
  currency: zCurrency,
  totalCost: zAmount,
  monthlyRent: zAmount,
  targetMonthly: zAmount.optional().nullable(),
  payoutsStart: zMonth,
  plannedMonthly: zAmount.optional().nullable(),
  notes: zOptText(),
});

function values(i: z.infer<typeof investmentInput>) {
  const cost = toMinor(i.totalCost, i.currency), rent = toMinor(i.monthlyRent, i.currency);
  if (cost <= 0) throw new UserError("Enter the total cost", "totalCost");
  const target = i.targetMonthly ? toMinor(i.targetMonthly, i.currency) : null;
  if (target !== null && target > rent) throw new UserError(`Your goal can't be more than the whole rent (${formatMoney(rent, i.currency)})`, "targetMonthly");
  return {
    name: i.name, currency: i.currency, totalCostMinor: cost, monthlyRentMinor: rent, targetMonthlyMinor: target || null,
    payoutsStart: firstOfMonth(i.payoutsStart), plannedMonthlyMinor: i.plannedMonthly ? toMinor(i.plannedMonthly, i.currency) || null : null, notes: i.notes,
  };
}

async function ownInvestment(ctx: Pick<Ctx, "tx" | "ownerId">, id: string) {
  const [inv] = await ctx.tx.select().from(investments).where(and(eq(investments.id, id), eq(investments.ownerId, ctx.ownerId), isNull(investments.deletedAt)));
  if (!inv) throw new UserError("Not found");
  return inv;
}

export const investmentCreate = defineOp({
  name: "investment.create", module: "shares", label: "Add shares", aiAllowed: true,
  // openingAmount: what's being put in right now (saved as the first top-up).
  schema: investmentInput.extend({ openingAmount: zAmount.optional().nullable(), openingDate: zDate.optional().nullable() }),
  summarize: (i) => `Add shares in ${i.name}: cost ${i.totalCost} ${i.currency}, rent ${i.monthlyRent} a month${i.openingAmount ? `, putting in ${i.openingAmount}` : ""}`,
  async run(ctx, i) {
    const [inv] = await ctx.tx.insert(investments).values({ ownerId: ctx.ownerId, ...values(i) }).returning({ id: investments.id });
    if (i.openingAmount && toMinor(i.openingAmount, i.currency) > 0) {
      await ctx.tx.insert(investmentContributions).values({ ownerId: ctx.ownerId, investmentId: inv.id, onDate: i.openingDate ?? todayLocal(ctx.tz, ctx.now), amountMinor: toMinor(i.openingAmount, i.currency) });
    }
    await audit(ctx, "shares", "created", "investment", inv.id, `Added shares in “${i.name}”`);
    return { id: inv.id, message: `“${i.name}” added` };
  },
});

export const investmentUpdate = defineOp({
  name: "investment.update", module: "shares", label: "Edit shares", aiAllowed: false,
  schema: investmentInput.extend({ id: zId }),
  summarize: (i) => `Update “${i.name}”`,
  async run(ctx, i) {
    await ownInvestment(ctx, i.id);
    await ctx.tx.update(investments).set({ ...values(i), updatedAt: ctx.now }).where(eq(investments.id, i.id));
    await audit(ctx, "shares", "edited", "investment", i.id, `Edited “${i.name}”`);
    return { id: i.id, message: "Saved" };
  },
});

export const investmentDelete = defineOp({
  name: "investment.delete", module: "shares", label: "Delete shares", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Delete shares",
  async run(ctx, i) {
    const inv = await ownInvestment(ctx, i.id);
    await ctx.tx.update(investments).set({ deletedAt: ctx.now }).where(eq(investments.id, i.id));
    await audit(ctx, "shares", "deleted", "investment", i.id, `Deleted “${inv.name}”`);
    return { id: i.id, message: "Deleted" };
  },
});

export const investmentTopUp = defineOp({
  name: "investment.topup", module: "shares", label: "Put money into shares", aiAllowed: true,
  schema: z.object({ investmentId: zId, amount: zAmount, onDate: zDate, notes: zOptText() }),
  draftable: ["amount"],
  summarize: (i) => `Put ${i.amount} into shares on ${dmy(i.onDate)}`,
  async run(ctx, i) {
    const inv = await ownInvestment(ctx, i.investmentId);
    const amt = toMinor(i.amount, inv.currency);
    if (amt <= 0) throw new UserError("Enter an amount", "amount");
    const [c] = await ctx.tx.insert(investmentContributions).values({ ownerId: ctx.ownerId, investmentId: inv.id, onDate: i.onDate, amountMinor: amt, notes: i.notes }).returning({ id: investmentContributions.id });
    const msg = `Put ${formatMoney(amt, inv.currency)} into ${inv.name}`;
    await audit(ctx, "shares", "topup", "investment_contribution", c.id, msg);
    return { id: c.id, message: msg };
  },
});

/** Correct a mistake: the top-up stays in the history, crossed out, and stops counting. */
export const investmentTopUpVoid = defineOp({
  name: "investment.topup.void", module: "shares", label: "Remove a top-up", aiAllowed: false,
  schema: z.object({ id: zId }),
  summarize: () => "Remove a top-up",
  async run(ctx, i) {
    const res = await ctx.tx.update(investmentContributions).set({ voidedAt: ctx.now })
      .where(and(eq(investmentContributions.id, i.id), eq(investmentContributions.ownerId, ctx.ownerId), isNull(investmentContributions.voidedAt)))
      .returning({ amount: investmentContributions.amountMinor });
    if (!res.length) throw new UserError("Not found");
    await audit(ctx, "shares", "voided", "investment_contribution", i.id, "Removed a top-up");
    return { id: i.id, message: "Top-up removed" };
  },
});
