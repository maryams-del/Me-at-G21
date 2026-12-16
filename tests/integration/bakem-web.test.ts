import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, makeOwner } from "../support/db";
import { runOp } from "@/server/ops";
import { bakemState } from "@/server/queries";
import { createWebOrder, webOrdersState, ingestSms, popular, smsKey, smsKeyOk } from "@/server/bakem-web";
import { getDb } from "@/db";
import { bakeMenuItems, bakeWebOrders } from "@/db/schema";
import { eq } from "drizzle-orm";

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
    expect(st.payments[0].candidates[0]).toMatchObject({ customer: "Sara", reasons: ["name", "amount"] });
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
    expect((await getDb().select().from(bakeWebOrders).where(eq(bakeWebOrders.id, w.id)))[0]).toMatchObject({ status: "approved", payment: "paid" });
    // two orders from the same person both arrive; deleting the approved one's bake^m order clears it from the list
    const w2 = await createWebOrder({ name: "Sara", house: "12B", geo: [21.6, 39.3], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.2.3.4");
    const w3 = await createWebOrder({ name: "Sara", house: "12B", geo: [21.6, 39.3], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.2.3.4");
    expect((await webOrdersState(o.id)).orders.filter((x) => x.status === "pending").map((x) => x.id).sort()).toEqual([w2.id, w3.id].sort());
    const appr = await ok("bakem.web.approve", { id: w2.id });
    await ok("bakem.order.delete", { id: appr.id });
    st = await webOrdersState(o.id);
    expect(st.orders.map((x) => x.id)).not.toContain(w2.id);
    // Huda's husband pays from his account; once confirmed, his next payment points at Huda's order at that address
    const h1 = await createWebOrder({ name: "Huda", geo: [21.40, 39.10], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 49, sel: { cheese: "cheese" } }] }, "9.9.9.9");
    const p1 = await ingestSms(o.id, "Incoming Internal transfer\nAmount:49SR\nFrom:K MALIK\nAcc:1");
    expect(p1.candidates.find((c) => c.orderId === h1.id)?.reasons).toEqual(["amount"]);
    await ok("bakem.web.payment", { id: h1.id, payment: "paid", paymentId: p1.payment.id });
    const h2 = await createWebOrder({ name: "Huda", geo: [21.4001, 39.1001], cart: [{ id: "garlic", name: "Garlic bread", qty: 2, unit: 35, sel: {} }] }, "9.9.9.9");
    const elsewhere = await createWebOrder({ name: "Huda", geo: [24.7, 46.7], cart: [{ id: "garlic", name: "Garlic bread", qty: 2, unit: 35, sel: {} }] }, "9.9.9.9");
    const p2 = await ingestSms(o.id, "Incoming Internal transfer\nAmount:70SR\nFrom:K MALIK\nAcc:1");
    expect(p2.candidates[0]).toMatchObject({ orderId: h2.id, reasons: ["payer", "amount"] });
    expect(p2.candidates.find((c) => c.orderId === elsewhere.id)?.reasons).toEqual(["amount"]);
    await ok("bakem.payment.ignore", { id: p2.payment.id });
    for (const x of [h1, h2, elsewhere]) await getDb().delete(bakeWebOrders).where(eq(bakeWebOrders.id, x.id));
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

import { deliveriesState, deliveryAction } from "@/server/bakem-delivery";
import { users } from "@/db/schema";
describe("bake^m driver list", () => {
  beforeEach(resetDb);
  it("approved delivery orders appear for the driver in order; pickups don't; done and cash work", async () => {
    const o = await makeOwner();
    const driver = await makeOwner("hisham@example.com");
    await getDb().update(users).set({ settings: { invitedEmails: ["hisham@example.com"] } }).where(eq(users.id, o.id));
    const ok = async (n: string, i: unknown) => { const r = await runOp(o.id, "Asia/Riyadh", n, i); if (!r.ok) throw new Error(r.error); return r; };
    await ok("bakem.driver.set", { email: "hisham@example.com" });
    await ok("bakem.kitchen.set", { location: "24.80, 46.70" });
    const [d] = await getDb().select().from(users).where(eq(users.id, driver.id));
    expect(d.settings.spacesPins).toEqual(["/deliveries"]);
    const far = await createWebOrder({ name: "Far", house: "9", geo: [24.87, 46.70], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.1.1.1");
    const near = await createWebOrder({ name: "Near", house: "2", geo: [24.805, 46.70], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.1.1.1");
    const pick = await createWebOrder({ name: "Pick", pickup: true, house: "5", geo: [24.81, 46.7], cart: [{ id: "garlic", name: "Garlic bread", qty: 1, unit: 35, sel: {} }] }, "1.1.1.1");
    for (const w of [far, near, pick]) await ok("bakem.web.approve", { id: w.id });
    // a hand-entered order with a pasted link
    await ok("bakem.order.create", { onDate: new Date().toISOString().slice(0, 10), currency: "SAR", customer: "Mid", lines: [{ label: "x", qty: 1, unitPrice: "10" }], house: "7", location: "https://www.google.com/maps/@24.83,46.70,16z" });
    const [owner] = await getDb().select().from(users).where(eq(users.id, o.id));
    const st = await deliveriesState(owner, null);
    expect(st.list.map((c) => c.house)).toEqual(["2", "7", "9"]);
    expect(st.list[0]).toMatchObject({ payment: "unpaid", routable: true });
    await deliveryAction(o.id, st.list[0].id, "cash");
    await deliveryAction(o.id, st.list[0].id, "done");
    const st2 = await deliveriesState(owner, null);
    expect(st2.list.map((c) => c.house)).toEqual(["7", "9"]);
    expect(st2.deliveredToday).toBe(1);
    expect(st2.ordersEver).toBe(4);
    expect((await getDb().select().from(bakeWebOrders).where(eq(bakeWebOrders.id, near.id)))[0].payment).toBe("paid");
  });
});

import { orderQueue } from "@/server/bakem-delivery";
describe("bake^m Orders tab", () => {
  beforeEach(resetDb);
  it("lists due orders by window, same window together; ready, picked up and delivered move them to history", async () => {
    const o = await makeOwner();
    const ok = async (n: string, i: unknown) => { const r = await runOp(o.id, "Asia/Riyadh", n, i); if (!r.ok) throw new Error(r.error); return r; };
    const g = (name: string, due: string, pickup = false) => createWebOrder({ name, house: "1", geo: [24.8, 46.7], due, pickup, cart: [{ id: "garlic", name: "Garlic bread", qty: 2, unit: 35, sel: {} }] }, "2.2.2.2");
    const a = await g("A", "Tomorrow, between 8 and 8:30 pm"), b = await g("B", "Tomorrow, between 8 and 8:30 pm", true), c = await g("C", "Tomorrow, between 6 and 6:30 pm");
    const ids: Record<string, string> = {};
    for (const [k, w] of Object.entries({ A: a, B: b, C: c })) ids[k] = (await ok("bakem.web.approve", { id: w.id })).id!;
    let q = await orderQueue(o);
    expect(q.groups.map((x) => x.cards.map((y) => y.customer))).toEqual([["C"], ["A", "B"]]);
    expect(q.groups[0].when).toBe("Tomorrow · 6:00–6:30 pm");
    expect(q.groups[1].cards[0]).toMatchObject({ house: "1", pickup: false, amountMinor: 7000, lines: [{ qty: 2 }] });
    await ok("bakem.order.ready", { id: ids.B, ready: true });
    await ok("bakem.order.complete", { id: ids.B, done: true });
    await deliveryAction(o.id, ids.C, "done");
    await ok("bakem.order.payment", { id: ids.A, payment: "paid" });
    q = await orderQueue(o);
    expect(q.groups.flatMap((x) => x.cards.map((y) => [y.customer, y.payment]))).toEqual([["A", "paid"]]);
    expect((await getDb().select().from(bakeWebOrders).where(eq(bakeWebOrders.id, a.id)))[0].payment).toBe("paid");
  });
});

import { templatesOf, acceptMessage as acceptMsg } from "@/lib/bakem-web";
describe("bake^m customer messages", () => {
  beforeEach(resetDb);
  it("saved wording replaces the default and can go back", async () => {
    const o = await makeOwner();
    const r = await runOp(o.id, "Asia/Riyadh", "bakem.message.set", { key: "accept_unpaid", text: "Please send {nothing} by STC Pay 😊" });
    expect(r.ok).toBe(true);
    let [u] = await getDb().select().from(users).where(eq(users.id, o.id));
    const t = templatesOf(u.settings);
    expect(acceptMsg({ customer: "Sara", lines: [], totalMinor: 100, currency: "SAR", payment: "unpaid" }, t)).toContain("Please send {nothing} by STC Pay 😊");
    await runOp(o.id, "Asia/Riyadh", "bakem.message.set", { key: "accept_unpaid", text: null });
    [u] = await getDb().select().from(users).where(eq(users.id, o.id));
    expect(templatesOf(u.settings).accept_unpaid).toMatch(/^You can pay by STC Pay/);
  });
});

describe("deliveries for later days", () => {
  beforeEach(resetDb);
  it("shows an approved order for tomorrow under Coming up, then in the list on the day", async () => {
    const o = await makeOwner();
    const { users } = await import("@/db/schema");
    const [u] = await getDb().select().from(users).where(eq(users.id, o.id));
    const owner = { id: o.id, email: u.email, settings: u.settings as Record<string, unknown>, timezone: "Asia/Riyadh" };
    const ok = async (n: string, i: unknown) => { const r = await runOp(o.id, "Asia/Riyadh", n, i); if (!r.ok) throw new Error(r.error); return r; };
    const cart = [{ id: "platter", name: "Pilot", qty: 1, unit: 35, sel: {} }];
    const a = await createWebOrder({ name: "Sara", house: "12B", geo: [24.8, 46.7], due: "Tomorrow, between 5 and 5:30 pm", cart }, "1.2.3.4");
    expect((await deliveriesState(owner, null)).upcoming).toHaveLength(0); // not approved yet
    await ok("bakem.web.approve", { id: a.id });
    const p = await createWebOrder({ name: "Omar", due: "Tomorrow, between 5 and 5:30 pm", pickup: true, cart }, "1.2.3.4");
    await ok("bakem.web.approve", { id: p.id });
    const st = await deliveriesState(owner, null);
    expect(st.list).toHaveLength(0);
    expect(st.upcoming).toHaveLength(1); // the pickup never goes to the driver
    expect(st.upcoming[0]).toMatchObject({ day: "Tomorrow", house: "12B", payment: "unpaid", amountMinor: 3500 });
    const next = await deliveriesState(owner, null, new Date(Date.now() + 86400_000));
    expect(next.list).toHaveLength(1);
    expect(next.upcoming).toHaveLength(0);
  });
});

describe("declining or deleting an approved order", () => {
  beforeEach(resetDb);
  it("takes it out of Orders, revenue and the driver's list", async () => {
    const o = await makeOwner();
    const [u] = await getDb().select().from(users).where(eq(users.id, o.id));
    const owner = { id: o.id, email: u.email, settings: u.settings as Record<string, unknown>, timezone: "Asia/Riyadh" };
    const ok = async (n: string, i: unknown) => { const r = await runOp(o.id, "Asia/Riyadh", n, i); if (!r.ok) throw new Error(r.error); return r; };
    const make = async (name: string) => {
      const w = await createWebOrder({ name, house: "1", geo: [24.8, 46.7], due: "Tomorrow, between 8 and 8:30 pm", cart: [{ id: "platter", name: "Pilot", qty: 1, unit: 35, sel: {} }] }, "3.3.3.3");
      return { web: w.id, order: (await ok("bakem.web.approve", { id: w.id })).id! };
    };
    const a = await make("A"), b = await make("B"), c = await make("C");
    expect((await bakemState(o)).earned).toBe(10500);
    await ok("bakem.order.decline", { id: a.order });
    await ok("bakem.order.delete", { id: b.order });
    expect((await bakemState(o)).earned).toBe(3500);
    expect((await orderQueue(o)).groups.flatMap((g) => g.cards.map((x) => x.customer))).toEqual(["C"]);
    expect((await deliveriesState(owner, null)).upcoming.map((x) => x.id)).toEqual([c.order]);
    expect((await getDb().select().from(bakeWebOrders).where(eq(bakeWebOrders.id, a.web)))[0].status).toBe("rejected");
    expect((await runOp(o.id, "Asia/Riyadh", "bakem.order.decline", { id: a.order })).ok).toBe(false);
    await deliveryAction(o.id, c.order, "done");
    expect((await runOp(o.id, "Asia/Riyadh", "bakem.order.decline", { id: c.order })).ok).toBe(false); // already delivered
  });
});

import { waNumber, waLink } from "@/lib/bakem-web";
describe("customer's WhatsApp number", () => {
  beforeEach(resetDb);
  it("understands how people type numbers", () => {
    for (const n of ["0501234567", "501234567", "+966 50 123 4567", "00966501234567", "966501234567", "+966 0501234567", "٠٥٠١٢٣٤٥٦٧"]) expect(waNumber(n)).toBe("966501234567");
    expect(waNumber("+92 300 1234567")).toBe("923001234567");
    for (const n of ["", null, "12345", "050123", "03001234567", "+966 11 123"]) expect(waNumber(n)).toBeNull();
    expect(waLink("966501234567", "hi there")).toBe("https://wa.me/966501234567?text=hi%20there");
    expect(waLink(null, "hi")).toBe("https://wa.me/?text=hi");
  });
  it("follows the order from the site into Orders, stored encrypted", async () => {
    const o = await makeOwner();
    const w = await createWebOrder({ name: "Sara", phone: "050 123 4567", pickup: true, due: "Tomorrow, between 8 and 8:30 pm", cart: [{ id: "platter", name: "Pilot", qty: 1, unit: 35, sel: {} }] }, "4.4.4.4");
    expect((await webOrdersState(o.id)).orders[0].phone).toBe("966501234567");
    expect((await getDb().select().from(bakeWebOrders))[0].phoneEnc).not.toContain("501234567");
    const r = await runOp(o.id, "Asia/Riyadh", "bakem.web.approve", { id: w.id });
    expect(r.ok).toBe(true);
    expect((await orderQueue(o)).groups[0].cards[0].phone).toBe("966501234567");
  });
});
