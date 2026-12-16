import { describe, it, expect } from "vitest";
import { siteItemToMenu, siteLineLabel, parseStcSms, suggestOrder, nameScore, driverMessage, matchCandidates, acceptMessage, declineMessage } from "@/lib/bakem-web";
import { PRICE_LIST } from "@/lib/bakem-costs";

describe("bake^m website orders", () => {
  it("maps site cart lines to the G21 price list names", () => {
    const k = (m: { product: string; variant: string | null }) => `${m.product}|${m.variant}`;
    const known = new Set(PRICE_LIST.map((x) => `${x.product}|${x.variant}`));
    for (const sel of <Record<string, string>[]>[{ filling: "nutella", size: "standard" }, { filling: "half", size: "feast", halves: "nutella,cheese" }, { filling: "half", size: "small", halves: "classic,cheese" }, { filling: "classic", size: "mini" }])
      expect(known.has(k(siteItemToMenu({ id: "honeycomb", name: "Honeycomb bread", sel })))).toBe(true);
    expect(siteItemToMenu({ id: "honeycomb", name: "", sel: { filling: "half", size: "small", halves: "classic,nutella" } }).variant).toBe("Half plain & Nutella · Small round (8 pcs)");
    expect(known.has(k(siteItemToMenu({ id: "garlic", name: "", sel: { cheese: "cheese" } })))).toBe(true);
    expect(known.has(k(siteItemToMenu({ id: "chicken", name: "", sel: { chicken: "extra", spice: "spicy" } })))).toBe(true);
    expect(siteItemToMenu({ id: "cinnamon", name: "Cinnamon rolls", sel: { shape: "crois2" } })).toEqual({ product: "Cinnamon rolls", variant: "Croissant-shaped" });
    expect(siteItemToMenu({ id: "zzz", name: "Something new", opts: "Big" })).toEqual({ product: "Something new", variant: "Big" });
    expect(siteItemToMenu({ id: "custom", name: "Party platter", opts: "6 honeycomb buns · Note: gold" })).toEqual({ product: "Party platter", variant: "Your own" });
    expect(siteLineLabel({ id: "custom", name: "Party platter", opts: "6 honeycomb buns · 1 chicken bread · Note: gold theme" })).toBe("Party platter: 6 honeycomb buns · 1 chicken bread · Note: gold theme");
  });

  it("reads STC Pay texts in English and Arabic", () => {
    expect(parseStcSms("You have received SAR 45.00 from MARYAM AYUB on 16/12/2026")).toEqual({ amountMinor: 4500, sender: "MARYAM AYUB" });
    expect(parseStcSms("Incoming transfer\nAmount: 1,250.5 SAR\nFrom: Sara Al-Qahtani\nBalance: 300 SAR")).toEqual({ amountMinor: 125050, sender: "Sara Al-Qahtani" });
    const ar = parseStcSms("حوالة واردة\nالمبلغ: ٤٥٫٠٠ ر.س\nمن: نورة محمد\n0551234567");
    expect(ar).toEqual({ amountMinor: 4500, sender: "نورة محمد" });
    expect(parseStcSms("Incoming Internal transfer\nAmount:41SR\nFrom:S RIZVI\nAcc:765\nAt:14/12/26 21:45")).toEqual({ amountMinor: 4100, sender: "S RIZVI" });
    expect(parseStcSms("Received 32 SR from 0551234567").sender).toBeNull();
  });

  it("suggests the order by name first, then by amount", () => {
    const at = new Date("2026-12-16T10:00:00Z"), t = new Date("2026-12-16T09:00:00Z");
    const orders = [
      { id: "a", customer: "Sara", totalMinor: 4500, payment: "unpaid", createdAt: t },
      { id: "b", customer: "Huda Khan", totalMinor: 3200, payment: "unpaid", createdAt: t },
      { id: "c", customer: "Ali", totalMinor: 3200, payment: "paid", createdAt: t },
    ];
    expect(suggestOrder({ sender: "SARAH AHMED", amountMinor: 9999, at }, orders)).toEqual({ orderId: "a", by: "name" });
    expect(suggestOrder({ sender: "Omar", amountMinor: 3200, at }, orders)).toEqual({ orderId: "b", by: "amount" });
    expect(suggestOrder({ sender: "Omar", amountMinor: 1, at }, orders)).toBeNull();
    expect(nameScore("نورة محمد", "نوره")).toBe(1);
    expect(suggestOrder({ sender: "S RIZVI", amountMinor: 4100, at }, [...orders, { id: "r", customer: "Sana Rizvi", totalMinor: 4100, payment: "unpaid", createdAt: t }])).toEqual({ orderId: "r", by: "name" });
  });

  it("lists every matching order with what matches", () => {
    const t = new Date("2026-12-16T09:00:00Z"), at = new Date("2026-12-16T10:00:00Z");
    const orders = [
      { id: "a", customer: "Sana Rizvi", totalMinor: 4100, payment: "unpaid", createdAt: t },
      { id: "b", customer: "Mona", totalMinor: 4100, payment: "unpaid", createdAt: t },
      { id: "c", customer: "Sana R", totalMinor: 9000, payment: "unpaid", createdAt: t },
    ];
    expect(matchCandidates({ sender: "S RIZVI", amountMinor: 4100, at }, orders)).toEqual([
      { orderId: "a", reasons: ["name", "amount"] }, { orderId: "b", reasons: ["amount"] },
    ]);
  });

  it("writes the customer messages", () => {
    const o = { customer: "Sara Khan", lines: [{ label: "Garlic bread · With cheese", qty: 1 }], totalMinor: 4900, currency: "SAR", payment: "unpaid" };
    expect(acceptMessage(o)).toMatch(/^Hi Sara! 🍯\nYour bakeᵐ order is confirmed:/);
    expect(acceptMessage({ ...o, due: "Today, 8 pm" })).toContain("Your order will be delivered today at 8 pm promptly!");
    expect(acceptMessage({ ...o, due: "Today, between 8 and 8:30 pm" })).toContain("Your order will be delivered today between 8 and 8:30 pm promptly!");
    expect(acceptMessage({ ...o, due: "Today, 8–8:30 pm" })).toContain("Your order will be delivered today between 8 and 8:30 pm promptly!");
    expect(acceptMessage({ ...o, due: "Thu 18 Dec, 11–11:30 am", pickup: true })).toContain("ready for pickup on Thu 18 Dec between 11 and 11:30 am!");
    expect(acceptMessage({ ...o, due: "Thu 18 Dec, 11 am" })).toContain("delivered on Thu 18 Dec at 11 am promptly!");
    expect(acceptMessage(o)).toContain("STC Pay to 0506969025");
    expect(acceptMessage({ ...o, payment: "paid" })).toContain("received your payment");
    expect(declineMessage({ ...o, payment: "paid" })).toMatch(/refund/);
    expect(declineMessage(o)).not.toMatch(/refund/);
  });

  it("writes the driver message", () => {
    const m = driverMessage({ customer: "Sara", house: "12B", location: "https://maps.google.com/?q=1,2", totalMinor: 9800, currency: "SAR", payment: "cod" });
    expect(m).toContain("House no.: 12B");
    expect(m).toContain("https://maps.google.com/?q=1,2");
    expect(m).toMatch(/NEEDS TO PAY/);
    expect(m).not.toMatch(/Garlic/);
    expect(driverMessage({ customer: "S", house: null, location: null, totalMinor: 1, currency: "SAR", payment: "paid" })).toMatch(/PAID/);
  });
});
