import { PRICE_LIST } from "@/lib/bakem-costs";
import { describe, it, expect } from "vitest";
import { summarize, investedForPayout, nextDecember } from "@/lib/shares";
import { parseOrder, STARTER_MENU } from "@/lib/bakem";

const truck = { totalCostMinor: 3_000_000, monthlyRentMinor: 120_000, targetMonthlyMinor: 100_000, payoutsStart: "2027-01-01", plannedMonthlyMinor: 150_000 };

describe("shares", () => {
  it("10,000 of a 30,000 truck earning 1,200 → 400 a month; 1,000 a month needs 25,000", () => {
    expect(investedForPayout(truck, 100_000)).toBe(2_500_000);
    const s = summarize(truck, [{ onDate: "2026-12-02", amountMinor: 1_000_000 }], "2026-12-02");
    expect(s.monthlyNowMinor).toBe(40_000);
    expect(s.thisMonthPayoutMinor).toBe(0); // rent starts in January
    expect(s.ownedPct).toBeCloseTo(33.3);
    expect(s.toGoMinor).toBe(1_500_000);
  });
  it("forecasts to next December with planned top-ups, stopping at the goal", () => {
    expect(nextDecember("2026-12-02")).toBe("2027-12");
    expect(nextDecember("2027-03-10")).toBe("2027-12");
    const s = summarize(truck, [{ onDate: "2026-12-02", amountMinor: 1_000_000 }], "2026-12-02");
    const jan = s.months.find((m) => m.month === "2027-01")!;
    expect(jan.investedMinor).toBe(1_150_000);
    expect(jan.payoutMinor).toBe(46_000);
    expect(s.targetReachedMonth).toBe("2027-10");
    expect(s.byHorizon.investedMinor).toBe(2_500_000);
    expect(s.byHorizon.monthlyMinor).toBe(100_000);
    expect(s.byHorizon.payoutsMinor).toBe(930_000);
  });
  it("money counts from the month it goes in", () => {
    const s = summarize({ ...truck, plannedMonthlyMinor: null }, [{ onDate: "2027-01-01", amountMinor: 1_000_000 }, { onDate: "2027-02-28", amountMinor: 500_000 }], "2027-03-05");
    expect(s.months.find((m) => m.month === "2027-01")!.payoutMinor).toBe(40_000);
    expect(s.months.find((m) => m.month === "2027-02")!.payoutMinor).toBe(60_000);
  });
});

describe("bake^m order reader", () => {
  const menu = PRICE_LIST.map((m, i) => ({ id: String(i), ...m, priceMinor: 1000 }));
  const labels = (msg: string) => parseOrder(msg, menu).lines.map((l) => `${l.qty} ${l.label}`);
  it("reads a list order with name and total", () => {
    const r = parseOrder("Name: Sara\n- 2x Honeycomb bread – Cream cheese, Round (20 pcs)\n- Gulab jamun 40 pieces x1\n- Garlic bread without cheese\nTotal: 245 SAR", menu);
    expect(r.customer).toBe("Sara");
    expect(r.statedTotalMinor).toBe(24_500);
    expect(r.lines.map((l) => `${l.qty} ${l.label}`)).toEqual([
      "2 Honeycomb bread · Cream cheese · Round (20 pcs)", "1 Gulab jamun · 40 pcs", "1 Garlic bread · Without cheese",
    ]);
  });
  it("reads a chatty one-line order and headings", () => {
    expect(labels("can I get one half & half round and 2 classic mini loaves of khaliat nahal, plus 20 gulab jamun")).toEqual([
      "1 Honeycomb bread · Half & half · Round (20 pcs)", "2 Honeycomb bread · Classic · Mini loaf (10 pcs)", "1 Gulab jamun · 20 pcs",
    ]);
    expect(labels("Honeycomb bread:\n• Feast deal – Nutella × 1\n• Round – Classic × 2\nGarlic bread (with cheese) x 3")).toEqual([
      "1 Honeycomb bread · Nutella · Feast deal (2 rounds)", "2 Honeycomb bread · Classic · Round (20 pcs)", "3 Garlic bread · With cheese",
    ]);
  });
});

describe("bake^m costs (match the Cost per batch sheet)", async () => {
  const { resolvePrices, itemCost, recipeCost, RECIPES } = await import("@/lib/bakem-costs");
  const p = resolvePrices(null);
  it("honeycomb batch, per-item costs", () => {
    const r = recipeCost(RECIPES[0], p);
    expect(r.base + r.creamCheese).toBeCloseTo(19.5986, 3);
    expect(itemCost("Honeycomb bread", "Classic · Mini loaf (10 pcs)", p)!.cost).toBeCloseTo(8.6805, 3);
    expect(itemCost("Honeycomb bread", "Nutella · Round (20 pcs)", p)!.cost).toBeCloseTo(31.3461, 3);
    expect(itemCost("Honeycomb bread", "Half & half · Round (20 pcs)", p)!.cost).toBeCloseTo(26.4723, 3);
    expect(itemCost("Honeycomb bread", "Half plain & cream cheese · Round (20 pcs)", p)!.cost).toBeCloseTo(18.9798, 3);
    expect(itemCost("Honeycomb bread", "Classic · Small round (8 pcs)", p)!.cost).toBeCloseTo(7.2444, 3);
  });
  it("garlic bread and gulab jamun (with the 2½ cup sugar syrup)", () => {
    expect(itemCost("Garlic bread", "Without cheese", p)!.cost).toBeCloseTo(18.3828, 3);
    expect(itemCost("Garlic bread", "With cheese", p)!.cost).toBeCloseTo(26.8992, 3);
    expect(recipeCost(RECIPES[1], p).base).toBeCloseTo(31.145, 2);
  });
  it("owner's pack prices override the sheet", () => {
    const q = resolvePrices({ butter: 20, bogus: 1 });
    expect(q.butter).toBe(20);
    expect(itemCost("Garlic bread", "Without cheese", q)!.cost).toBeGreaterThan(itemCost("Garlic bread", "Without cheese", p)!.cost);
  });
  it("order reader: 'small round' beats 'round'", () => {
    const menu = PRICE_LIST.map((m, i) => ({ id: String(i), ...m, priceMinor: 100 }));
    expect(parseOrder("1 classic small round honeycomb", menu).lines[0].label).toBe("Honeycomb bread · Classic · Small round (8 pcs)");
    expect(parseOrder("2 honeycomb half plain & cream cheese mini", menu).lines[0].label).toBe("Honeycomb bread · Half plain & cream cheese · Mini loaf (10 pcs)");
  });
});

describe("chicken bread", async () => {
  const { resolvePrices, itemCost, recipeCost, RECIPES } = await import("@/lib/bakem-costs");
  const p = resolvePrices(null);
  it("costs about a third of a batch plus the box; extra chicken costs more", () => {
    const batch = recipeCost(RECIPES.find((r) => r.key === "chicken")!, p).base;
    const loaf = itemCost("Chicken bread", "Standard loaf", p)!.cost;
    expect(loaf).toBeCloseTo(batch / 3 + 2, 5);
    expect(loaf).toBeGreaterThan(13); expect(loaf).toBeLessThan(15.5); // FoodFusion braided-bread filling: 500 g mince a batch
    expect(itemCost("Chicken bread", "Standard loaf, extra chicken", p)!.cost - loaf).toBeCloseTo(0.08 * 28.95 + 0.6, 3);
  });
  it("reads the site's order line, including extra chicken", () => {
    const menu = PRICE_LIST.map((m, i) => ({ id: String(i), ...m, priceMinor: m.price * 100 }));
    expect(parseOrder("1 × Chicken bread – Standard loaf, Extra chicken – SAR 27", menu).lines.map((l) => l.label)).toEqual(["Chicken bread · Standard loaf, extra chicken"]);
    expect(parseOrder("2 chicken bread", menu).lines[0]).toMatchObject({ qty: 2, label: "Chicken bread · Standard loaf" });
  });
});

describe("gulab jamun is off the menu", async () => {
  const { STARTER_MENU: starter } = await import("@/lib/bakem");
  const { ACTIVE_RECIPES } = await import("@/lib/bakem-costs");
  it("not in the starter menu, Costs or Recipes", () => {
    expect(starter.some((m) => /jamun/i.test(m.product))).toBe(false);
    expect(ACTIVE_RECIPES.some((r) => r.key === "jamun")).toBe(false);
  });
});

describe("walnut cake", async () => {
  const { resolvePrices, itemCost } = await import("@/lib/bakem-costs");
  const p = resolvePrices(null);
  it("bundt = whole batch + box; loaf = 500 g of the ~925 g batch + box", () => {
    const bundt = itemCost("Walnut cake", "Bundt cake", p)!.cost, loaf = itemCost("Walnut cake", "Loaf", p)!.cost;
    expect(bundt).toBeCloseTo(28.9 + 4, 1);
    expect(loaf).toBeCloseTo(((bundt - 4) * 500) / 925 + 2, 5);
  });
  it("reads walnut cake orders (plain = loaf)", () => {
    const menu = PRICE_LIST.map((m, i) => ({ id: String(i), ...m, priceMinor: m.price * 100 }));
    expect(parseOrder("1 × Walnut cake – Bundt cake – SAR 70", menu).lines[0].label).toBe("Walnut cake · Bundt cake");
    expect(parseOrder("2 walnut cake", menu).lines[0]).toMatchObject({ qty: 2, label: "Walnut cake · Loaf" });
  });
});
