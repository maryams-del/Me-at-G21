/**
 * bake^m website orders, STC Pay text messages and the driver message.
 * Pure functions only (no database), so they are easy to test.
 */
import { HONEY_FLAVOURS, HONEY_SIZES } from "./bakem-costs";
import { formatMoney } from "./money";

/** One cart line exactly as the menu site keeps it. */
export type SiteCartItem = { id: string; name: string; opts?: string | null; qty: number; unit: number | null; sel?: Record<string, string>; gift?: boolean };

const HONEY_SIZE_BY_ID: Record<string, number> = { small: 0, mini: 1, standard: 2, feast: 3 };
const flavourName = (key: string) => HONEY_FLAVOURS.find((f) => f.key === key)!.name;

/**
 * The bake^m menu item (product + variant, as named in G21) for a cart line from the site.
 * Items the site sells that G21 doesn't know yet keep the site's own names; they are added to the menu on approval.
 */
export function siteItemToMenu(c: Pick<SiteCartItem, "id" | "name" | "opts" | "sel">): { product: string; variant: string | null } {
  const sel = c.sel ?? {};
  switch (c.id) {
    case "honeycomb": {
      const f = sel.filling ?? "classic";
      let key = f === "cheese" ? "cc" : f === "nutella" ? "nutella" : "classic";
      if (f === "half") {
        const h = (sel.halves ?? "cheese,nutella").split(",").sort().join(",");
        key = h === "cheese,classic" ? "hpcc" : h === "classic,nutella" ? "hpnut" : "hh";
      }
      const size = HONEY_SIZES[HONEY_SIZE_BY_ID[sel.size ?? "small"] ?? 0];
      return { product: "Honeycomb bread", variant: `${flavourName(key)} · ${size.name}` };
    }
    case "garlic": return { product: "Garlic bread", variant: sel.cheese === "cheese" ? "With cheese" : "Without cheese" };
    case "chicken": return { product: "Chicken bread", variant: sel.chicken === "extra" ? "Standard loaf, extra chicken" : "Standard loaf" };
    case "walnut": return { product: "Walnut cake", variant: sel.size === "bundt" ? "Bundt cake" : sel.size === "cup" ? "Walnut cupcakes" : "Loaf" };
    case "cinnamon": return { product: "Cinnamon rolls", variant: sel.shape === "crois2" ? "Croissant-shaped" : "Classic rolls" };
    case "chickenbun": return { product: "Chicken cheese buns", variant: "1 bun" };
    case "lasagne": return { product: "Chicken lasagne", variant: sel.size === "whole" ? "Whole dish" : "Small tray" };
    default: return { product: c.name.slice(0, 120), variant: c.opts ? c.opts.slice(0, 120) : null };
  }
}

/** Extra wishes that don't change the menu item (spicy, the halves chosen) go on the label. */
export function siteLineLabel(c: Pick<SiteCartItem, "id" | "name" | "opts" | "sel" | "gift">): string {
  const m = siteItemToMenu(c);
  const extra: string[] = [];
  if (c.id === "chicken" && c.sel?.spice === "spicy") extra.push("spicy");
  if (c.gift) extra.push("gift packed");
  return `${m.product}${m.variant ? ` · ${m.variant}` : ""}${extra.length ? ` (${extra.join(", ")})` : ""}`;
}

/* ───────────── STC Pay text messages ───────────── */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const westernDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/٫/g, ".").replace(/٬/g, ",");
const CUR = String.raw`(?:SAR|SR|S\.R|ر\.?\s?س|ريال)`;
const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;

/** Amount (in halalas) and sender name from an incoming-transfer text. Either may be null if the text doesn't say. */
export function parseStcSms(raw: string): { amountMinor: number | null; sender: string | null } {
  const text = westernDigits(raw).replace(/‏|‎/g, "");
  const tries = [
    new RegExp(String.raw`(?:amount|مبلغ|المبلغ)\s*[:：]?\s*${CUR}?\s*${NUM}`, "i"),
    new RegExp(String.raw`${CUR}\s*${NUM}`, "i"),
    new RegExp(String.raw`${NUM}\s*${CUR}`, "i"),
  ];
  let amountMinor: number | null = null;
  for (const re of tries) {
    const m = text.match(re);
    if (m) { const [w, f = ""] = m[1].replace(/,/g, "").split("."); amountMinor = Number(w) * 100 + Number((f + "00").slice(0, 2)); break; }
  }
  let sender: string | null = null;
  const sm = text.match(/(?:^|\s|\n)(?:from|sender|المرسل|من)\s*[:：]?\s*([^\n]+)/i);
  if (sm) {
    const name = sm[1]
      .split(/\s+(?:on|at|via|to|ref|reference|في|بتاريخ|الى|إلى|عبر)\s+|[(\[|،,;]| - /i)[0]
      .replace(/[*+]?\d[\d\s*xX+-]{3,}.*$/, "")
      .replace(/[.:،]+$/, "")
      .trim();
    if (/\p{L}{2,}/u.test(name)) sender = name.slice(0, 80);
  }
  return { amountMinor, sender };
}

/* ───────────── Matching money received to an order ───────────── */

const ARABIC_FOLD: [RegExp, string][] = [[/[إأآا]/g, "ا"], [/ى/g, "ي"], [/ة/g, "ه"], [/[ً-ْ]/g, ""]];
export function nameTokens(s: string): string[] {
  let t = s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  for (const [re, r] of ARABIC_FOLD) t = t.replace(re, r);
  return t.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !["al", "el", "bin", "bint", "abu", "mr", "mrs", "ms"].includes(w));
}

/** 0–1: how much two names agree. A first name that matches counts most; "Sara" ≈ "Sarah". */
export function nameScore(a: string, b: string): number {
  const A = nameTokens(a), B = nameTokens(b);
  if (!A.length || !B.length) return 0;
  const same = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
  const hits = A.filter((x) => B.some((y) => same(x, y))).length;
  return hits / Math.min(A.length, B.length);
}

export type MatchableOrder = { id: string; customer: string; totalMinor: number; payment: string; createdAt: Date };
export type PaymentGuess = { orderId: string; by: "name" | "amount" };

/** Which order a payment most likely pays for: a matching name first, otherwise the same amount. Only orders not yet paid. */
export function suggestOrder(p: { sender: string | null; amountMinor: number | null; at: Date }, orders: MatchableOrder[]): PaymentGuess | null {
  const open = orders.filter((o) => o.payment !== "paid" && o.createdAt.getTime() <= p.at.getTime() + 60 * 60_000);
  const recent = (a: MatchableOrder, b: MatchableOrder) => b.createdAt.getTime() - a.createdAt.getTime();
  if (p.sender) {
    const byName = open.map((o) => ({ o, s: nameScore(p.sender!, o.customer) })).filter((x) => x.s >= 0.5)
      .sort((x, y) => y.s - x.s || Number(y.o.totalMinor === p.amountMinor) - Number(x.o.totalMinor === p.amountMinor) || recent(x.o, y.o));
    if (byName.length) return { orderId: byName[0].o.id, by: "name" };
  }
  if (p.amountMinor !== null) {
    const byAmount = open.filter((o) => o.totalMinor === p.amountMinor).sort(recent);
    if (byAmount.length) return { orderId: byAmount[0].id, by: "amount" };
  }
  return null;
}

/* ───────────── Message for the driver's WhatsApp group ───────────── */

export function mapsLink(lat: number, lng: number) { return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`; }

export function driverMessage(o: { customer: string; house: string | null; location: string | null; due: string | null; lines: { label: string; qty: number }[]; totalMinor: number; currency: string; payment: string; priceTbc?: boolean }): string {
  const pay = o.payment === "paid" ? "✅ PAID – nothing to collect"
    : `💵 NEEDS TO PAY – collect ${formatMoney(o.totalMinor, o.currency)}${o.priceTbc ? " (+ items still to be priced)" : ""}`;
  return [
    `🚗 bakeᵐ delivery – ${o.customer}`,
    `House no.: ${o.house || "—"}`,
    `Location: ${o.location || "ask the customer"}`,
    o.due ? `Deliver by: ${o.due}` : null,
    `Items: ${o.lines.map((l) => `${l.qty} × ${l.label}`).join(", ")}`,
    pay,
  ].filter(Boolean).join("\n");
}
