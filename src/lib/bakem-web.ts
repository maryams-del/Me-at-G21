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
    case "custom": return { product: "Party platter", variant: "Your own" };
    default: return { product: c.name.slice(0, 120), variant: c.opts ? c.opts.slice(0, 120) : null };
  }
}

/** Extra wishes that don't change the menu item (spicy, the halves chosen) go on the label. */
export function siteLineLabel(c: Pick<SiteCartItem, "id" | "name" | "opts" | "sel" | "gift">): string {
  const m = siteItemToMenu(c);
  const extra: string[] = [];
  if (c.id === "chicken" && c.sel?.spice === "spicy") extra.push("spicy");
  if (c.gift) extra.push("gift packed");
  // A party platter the customer built: what's on it (and their note) is the line itself.
  if (c.id === "custom") return `Party platter${c.gift ? " (gift packed)" : ""}: ${c.opts || "your own"}`;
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

export type MatchableOrder = { id: string; customer: string; totalMinor: number; payment: string; createdAt: Date; location?: string | null };
/** Someone who paid for another person's order before (e.g. a husband's account), remembered when the owner confirmed it. */
export type PayerLink = { payer: string; customer: string; location: string | null };
export type MatchReason = "payer" | "name" | "amount";
export type Candidate = { orderId: string; reasons: MatchReason[] };
export type PaymentGuess = { orderId: string; by: MatchReason };

/** Latitude/longitude from a map link like https://maps.google.com/?q=21.5,39.2 */
export function coordsOf(url: string | null | undefined): [number, number] | null {
  const m = url?.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
export function metersBetween(a: [number, number], b: [number, number]) {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Same delivery place: within 300 m. If either side has no pin, the name alone decides. */
const samePlace = (a: string | null | undefined, b: string | null | undefined) => {
  const A = coordsOf(a), B = coordsOf(b);
  return !A || !B || metersBetween(A, B) <= 300;
};

const SCORE: Record<MatchReason, number> = { payer: 3, name: 2, amount: 1.5 };

/**
 * Every open order a payment could be for, with what matches:
 *  - "payer": this account paid for this customer (same name and delivery place) before;
 *  - "name": the sender's name matches the customer's;
 *  - "amount": the amount is exactly the order total.
 * Best first. Only orders not yet marked paid.
 */
export function matchCandidates(p: { sender: string | null; amountMinor: number | null; at: Date }, orders: MatchableOrder[], payers: PayerLink[] = []): Candidate[] {
  const open = orders.filter((o) => o.payment !== "paid" && o.createdAt.getTime() <= p.at.getTime() + 60 * 60_000);
  const links = p.sender ? payers.filter((l) => nameScore(p.sender!, l.payer) >= 0.5) : [];
  const out: (Candidate & { score: number; t: number })[] = [];
  for (const o of open) {
    const reasons: MatchReason[] = [];
    if (links.some((l) => nameScore(o.customer, l.customer) >= 0.5 && samePlace(o.location, l.location))) reasons.push("payer");
    if (p.sender && nameScore(p.sender, o.customer) >= 0.5) reasons.push("name");
    if (p.amountMinor !== null && o.totalMinor === p.amountMinor) reasons.push("amount");
    if (reasons.length) out.push({ orderId: o.id, reasons, score: reasons.reduce((a, r) => a + SCORE[r], 0), t: o.createdAt.getTime() });
  }
  return out.sort((a, b) => b.score - a.score || b.t - a.t).map(({ orderId, reasons }) => ({ orderId, reasons }));
}

/** The single best guess (used for the phone notification). */
export function suggestOrder(p: { sender: string | null; amountMinor: number | null; at: Date }, orders: MatchableOrder[], payers: PayerLink[] = []): PaymentGuess | null {
  const c = matchCandidates(p, orders, payers)[0];
  return c ? { orderId: c.orderId, by: c.reasons[0] } : null;
}

/* ───────────── Messages to the customer ───────────── */

export const STC_NUMBER = "0506969025";
const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

/** "Today, 8 pm" → "today at 8 pm"; "Thu 18 Dec, 8 pm" → "on Thu 18 Dec at 8 pm". */
export function whenText(due: string): string {
  const [day, time] = due.split(/,\s*/);
  const d = /^(today|tomorrow|tonight)$/i.test(day) ? day.toLowerCase() : `on ${day}`;
  if (time && /^between\s/i.test(time)) return `${d} ${time}`;
  const w = time?.match(/^(\S+?)\s*[–-]\s*(.+)$/);
  if (w) return `${d} between ${w[1]} and ${w[2]}`;
  return time ? `${d} at ${time}` : d;
}

/* Editable on the bake^m page (Details → Messages). {placeholders} are filled in per order. */
export const MESSAGE_KEYS = ["dm", "accept", "accept_unpaid", "accept_paid", "accept_delivery", "accept_pickup", "decline", "decline_refund"] as const;
export type MessageKey = (typeof MESSAGE_KEYS)[number];
export type MessageTemplates = Record<MessageKey, string>;
export const DEFAULT_MESSAGES: MessageTemplates = {
  dm: `Salam, thank you for wanting to place an order with us! 🤎
We're trying to streamline our process, so we would appreciate it if you could place the order through our website:
maryamayub.com/bakem
You can pick exactly what you want, delivery or pickup, what time and it comes straight to me! I'll confirm it here on WhatsApp as soon as I get it.

If you have a query that's not on the site, please feel free to ask here before you place the order!`,
  accept: `Hi {name}! 🍯
Your bakeᵐ order is confirmed:

{items}
Total: {total}

{payment}
{time}

Thank you for ordering with us 🤎`,
  accept_unpaid: `You can pay by STC Pay to ${STC_NUMBER}`,
  accept_paid: "We've received your payment – thank you!",
  accept_delivery: "Your order will be delivered {when} promptly!",
  accept_pickup: "Your order will be ready for pickup {when}!",
  decline: `Hi {name}, thank you so much for your order 🤎

Unfortunately we can't take it this time – we're really sorry.
{refund}
We'd love to bake for you another time!
– bakeᵐ`,
  decline_refund: "We'll refund your {total} right away.",
};
export const MESSAGE_INFO: Record<MessageKey, { label: string; help: string }> = {
  dm: { label: "Reply for orders sent by message", help: "Copy this to anyone who orders in your DMs." },
  accept: { label: "Order approved", help: "{name} first name · {items} the list · {total} · {payment} and {time} are the lines below" },
  accept_unpaid: { label: "↳ {payment} if not paid yet", help: "" },
  accept_paid: { label: "↳ {payment} if already paid", help: "" },
  accept_delivery: { label: "↳ {time} for a delivery", help: "{when} e.g. today between 8 and 8:30 pm" },
  accept_pickup: { label: "↳ {time} for a pickup", help: "{when} e.g. today between 8 and 8:30 pm" },
  decline: { label: "Order declined", help: "{name} first name · {refund} the line below (only if they'd paid)" },
  decline_refund: { label: "↳ {refund} if they'd already paid", help: "{total}" },
};
export function templatesOf(settings: Record<string, unknown> | null | undefined): MessageTemplates {
  const saved = (settings?.bakemMessages ?? {}) as Partial<Record<MessageKey, unknown>>;
  const out = { ...DEFAULT_MESSAGES };
  for (const k of MESSAGE_KEYS) if (typeof saved[k] === "string" && (saved[k] as string).trim()) out[k] = saved[k] as string;
  return out;
}

/** Fill {placeholders}. A line that was only placeholders and came out empty is dropped. */
export function fill(template: string, vals: Record<string, string>): string {
  const lines = template.split("\n").flatMap((line) => {
    const onlyHoles = /^\s*(\{[a-z]+\}\s*)+$/.test(line);
    const out = line.replace(/\{([a-z]+)\}/g, (m, k: string) => (k in vals ? vals[k] : m));
    return onlyHoles && !out.trim() ? [] : [out];
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function acceptMessage(o: { customer: string; lines: { label: string; qty: number }[]; totalMinor: number; currency: string; payment: string; due?: string | null; pickup?: boolean }, t: MessageTemplates = DEFAULT_MESSAGES): string {
  const when = o.due ? whenText(o.due) : "";
  return fill(t.accept, {
    name: firstName(o.customer),
    items: o.lines.map((l) => `• ${l.qty} × ${l.label}`).join("\n"),
    total: formatMoney(o.totalMinor, o.currency),
    payment: fill(o.payment === "paid" ? t.accept_paid : t.accept_unpaid, {}),
    time: when ? fill(o.pickup ? t.accept_pickup : t.accept_delivery, { when }) : "",
  });
}

export function declineMessage(o: { customer: string; totalMinor: number; currency: string; payment: string }, t: MessageTemplates = DEFAULT_MESSAGES): string {
  const total = formatMoney(o.totalMinor, o.currency);
  return fill(t.decline, { name: firstName(o.customer), total, refund: o.payment === "paid" ? fill(t.decline_refund, { total }) : "" });
}

/** A phone number as wa.me wants it (digits with country code). Local Saudi numbers (05…) get 966; others need their country code. Null if it can't be one. */
export function waNumber(raw: string | null | undefined): string | null {
  const t = (raw ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).trim();
  let d = t.replace(/\D/g, "");
  const intl = t.startsWith("+") || d.startsWith("00");
  if (d.startsWith("00")) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = `966${d.slice(1)}`;
  else if (!intl && /^5\d{8}$/.test(d)) d = `966${d}`;
  d = d.replace(/^9660(?=5\d{8}$)/, "966");
  if (d.startsWith("966")) return /^9665\d{8}$/.test(d) ? d : null;
  return intl && /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

/** WhatsApp with the message ready: straight into the customer's chat when we have their number, otherwise she picks the chat. */
export const waLink = (phone: string | null | undefined, text: string) => `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`;

/* ───────────── Message for the driver's WhatsApp group ───────────── */

export function mapsLink(lat: number, lng: number) { return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`; }

export function driverMessage(o: { customer: string; house: string | null; location: string | null; totalMinor: number; currency: string; payment: string; priceTbc?: boolean }): string {
  const pay = o.payment === "paid" ? "✅ PAID – nothing to collect"
    : `💵 NEEDS TO PAY – collect ${formatMoney(o.totalMinor, o.currency)}${o.priceTbc ? " (+ items still to be priced)" : ""}`;
  return [`🚗 Delivery – ${o.customer}`, `House no.: ${o.house || "—"}`, `Location: ${o.location || "ask the customer"}`, pay].join("\n");
}
