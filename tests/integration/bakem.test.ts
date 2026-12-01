import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, makeOwner } from "../support/db";
import { runOp } from "@/server/ops";
import { bakemState, sharesState } from "@/server/queries";
import { getDb } from "@/db";
import { bakeMenuItems } from "@/db/schema";

describe("shares and bake^m", () => {
  beforeEach(resetDb);
  it("tracks profit/deficit across grocery runs and orders, and units sold", async () => {
    const o = await makeOwner();
    const op = async (n: string, i: unknown, who = o.id) => { const r = await runOp(who, "Asia/Riyadh", n, i); if (!r.ok) throw new Error(r.error); return r; };
    await op("bakem.menu.seed", {});
    const [item] = await getDb().select().from(bakeMenuItems).limit(1);
    await op("bakem.menu.prices", { currency: "SAR", prices: [{ id: item.id, price: "40" }] });
    await op("bakem.purchase.create", { onDate: "2026-12-01", total: "100", currency: "SAR", items: [{ name: "Flour", cost: "30" }] });
    await op("bakem.order.create", { onDate: "2026-12-02", currency: "SAR", lines: [{ itemId: item.id, label: "x", qty: 2, unitPrice: "40" }] });
    let s = await bakemState(o);
    expect([s.spent, s.earned, s.net]).toEqual([10_000, 8_000, -2_000]);
    await op("bakem.order.create", { onDate: "2026-12-03", currency: "SAR", lines: [{ itemId: item.id, label: "x", qty: 1, unitPrice: "40" }], amount: "45" });
    s = await bakemState(o);
    expect(s.net).toBe(2_500);
    expect(s.sold[0].qty).toBe(3);
    // another owner can't use this menu
    const other = await makeOwner("other@example.com");
    await expect(op("bakem.order.create", { onDate: "2026-12-03", currency: "SAR", lines: [{ itemId: item.id, label: "x", qty: 1, unitPrice: "1" }] }, other.id)).rejects.toThrow(/menu/);
  });
  it("shares: create with an opening amount, top up, remove a top-up", async () => {
    const o = await makeOwner();
    const r = await runOp(o.id, "Asia/Riyadh", "investment.create", { name: "Truck", currency: "SAR", totalCost: "30000", monthlyRent: "1200", targetMonthly: "1000", payoutsStart: "2027-01-01", openingAmount: "10000" });
    expect(r.ok).toBe(true);
    const id = (r as { id: string }).id;
    const t = await runOp(o.id, "Asia/Riyadh", "investment.topup", { investmentId: id, amount: "3000", onDate: "2026-12-10" });
    expect((await sharesState(o))[0].summary.investedMinor).toBe(1_300_000);
    await runOp(o.id, "Asia/Riyadh", "investment.topup.void", { id: (t as { id: string }).id });
    expect((await sharesState(o))[0].summary.monthlyNowMinor).toBe(40_000);
    const bad = await runOp(o.id, "Asia/Riyadh", "investment.create", { name: "X", currency: "SAR", totalCost: "100", monthlyRent: "10", targetMonthly: "20", payoutsStart: "2027-01" });
    expect(bad.ok).toBe(false);
  });
});
