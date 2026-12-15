import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, makeOwner } from "../support/db";
import { runOp } from "@/server/ops";
import { bakemState } from "@/server/queries";
import { createWebOrder, webOrdersState, ingestSms, popular, smsKey, smsKeyOk } from "@/server/bakem-web";
import { getDb } from "@/db";
import { bakeMenuItems } from "@/db/schema";

describe("bake^m website orders", () => {
  beforeEach(resetDb);
  it("waits for approval, then counts as revenue and adds missing menu items", async () => {
    const o = await makeOwner();
    const ok = async (n: string, i: unknown) => { const r = await runOp(o.id, "Asia/Riyadh", n, i); if (!r.ok) throw new Error(r.error); return r; };
    await ok("bakem.menu.seed", {});
    const before = (await getDb().select().from(bakeMenuItems)).length;
    const w = await createWebOrder({ name: "Sara", house: "12B", geo: [21.5, 39.2], due: "Today at 5 pm", cart: [
      { id: "honeycomb", name: "Honeycomb bread", qty: 1, unit: 58, sel: { filling: "nutella", size: "standard" } },
      { id: "cinnamon", name: "Cinnamon rolls", qty: 2, unit: 28, sel: { shape: "box2" }, gift: true },
    ] }, "1.2.3.4");
    expect(w.totalMinor).toBe(11400);
    let st = await webOrdersState(o.id);
    expect(st.orders[0]).toMatchObject({ status: "pending", house: "12B", location: "https://maps.google.com/?q=21.500000,39.200000" });
    expect((await bakemState(o)).earned).toBe(0);
    expect((await popular(o.id))[0]).toEqual({ product: "Cinnamon rolls", qty: 2 });

    const pay = await ingestSms(o.id, "You have received SAR 114.00 from SARA K");
    expect(pay.guess).toEqual({ orderId: w.id, by: "name" });
    st = await webOrdersState(o.id);
    expect(st.payments[0].guess?.customer).toBe("Sara");
    await ok("bakem.web.payment", { id: w.id, payment: "paid", paymentId: pay.payment.id });
    expect((await webOrdersState(o.id)).payments).toHaveLength(0);

    await ok("bakem.web.approve", { id: w.id });
    expect((await bakemState(o)).earned).toBe(11400);
    const after = await getDb().select().from(bakeMenuItems);
    expect(after.length).toBe(before + 1);
    expect(after.some((m) => m.product === "Cinnamon rolls" && m.variant === "Classic rolls" && m.priceMinor === 2800)).toBe(true);
    const again = await runOp(o.id, "Asia/Riyadh", "bakem.web.approve", { id: w.id });
    expect(again.ok).toBe(false);
    st = await webOrdersState(o.id);
    expect(st.orders[0]).toMatchObject({ status: "approved", payment: "paid" });
    // two orders from the same person both arrive; deleting the approved one's bake^m order clears it from the list
    const w2 = await createWebOrder({ name: "Sara", house: "12B", geo: [21.6, 39.3], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.2.3.4");
    const w3 = await createWebOrder({ name: "Sara", house: "12B", geo: [21.6, 39.3], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.2.3.4");
    expect((await webOrdersState(o.id)).orders.filter((x) => x.status === "pending").map((x) => x.id).sort()).toEqual([w2.id, w3.id].sort());
    const appr = await ok("bakem.web.approve", { id: w2.id });
    await ok("bakem.order.delete", { id: appr.id });
    st = await webOrdersState(o.id);
    expect(st.orders.map((x) => x.id)).not.toContain(w2.id);
    await ok("bakem.web.hide", { id: w.id });
    expect((await webOrdersState(o.id)).orders.map((x) => x.id)).toEqual([w3.id]);
  });

  it("price-to-be-confirmed orders take a final total; rejected ones never count; other owners can't touch them", async () => {
    const o = await makeOwner();
    const w = await createWebOrder({ name: "Huda", cart: [{ id: "walnut", name: "Walnut cake", qty: 1, unit: null, sel: { size: "cup" } }] }, "5.6.7.8");
    expect(w.priceTbc).toBe(true);
    const other = await makeOwner("other@example.com");
    expect((await runOp(other.id, "Asia/Riyadh", "bakem.web.approve", { id: w.id })).ok).toBe(false);
    expect((await runOp(o.id, "Asia/Riyadh", "bakem.web.approve", { id: w.id, amount: "40" })).ok).toBe(true);
    expect((await bakemState(o)).earned).toBe(4000);
    const w2 = await createWebOrder({ name: "X", cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "5.6.7.8");
    expect((await runOp(o.id, "Asia/Riyadh", "bakem.web.reject", { id: w2.id })).ok).toBe(true);
    expect((await bakemState(o)).earned).toBe(4000);
    expect(smsKeyOk(o, smsKey(o))).toBe(true);
    expect(smsKeyOk(o, "nope")).toBe(false);
  });
});
