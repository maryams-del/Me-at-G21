/**
 * bake^m: the default menu and the reader that turns a pasted WhatsApp order into order lines.
 * Shared by the browser (live preview) and the server. Money is integer minor units.
 */

export type MenuItem = { id: string; product: string; variant: string | null; priceMinor: number | null; matchWords: string | null; active?: boolean };
export type ParsedLine = { itemId: string | null; label: string; qty: number; unitMinor: number; source: string; sure: boolean };
export type ParsedOrder = { lines: ParsedLine[]; customer: string | null; statedTotalMinor: number | null; unmatched: string[] };

/** Starter menu (prices left blank for the owner to fill in). Match words: groups split by ",", alternatives by "/". */
export const STARTER_MENU: { product: string; variant: string; matchWords: string }[] = (() => {
  const honey = "honeycomb/honey comb/khaliat/khaliat nahal/nahal/honeycomb bread";
  const flavours: [string, string][] = [
    ["Classic", "classic/plain/original/no filling/without filling"],
    ["Cream cheese", "cream cheese/creamcheese/cheese filling"],
    ["Nutella", "nutella/chocolate"],
    ["Half & half", "half and half/half half/half n half/mix/mixed/both"],
  ];
  const sizes: [string, string][] = [
    ["Mini loaf (10 pcs)", "mini/loaf/10 piece/10pc/10 pc"],
    ["Round (20 pcs)", "round/20 piece/20pc/20 pc"],
    ["Feast deal (2 rounds)", "feast/deal/2 rounds/two rounds"],
  ];
  const out: { product: string; variant: string; matchWords: string }[] = [];
  for (const [f, fw] of flavours) for (const [s, sw] of sizes) out.push({ product: "Honeycomb bread", variant: `${f} · ${s}`, matchWords: `${honey}, ${fw}, ${sw}` });
  for (const n of [10, 20, 40]) out.push({ product: "Gulab jamun", variant: `${n} pcs`, matchWords: `gulab/jamun/gulab jamun, ${n} piece/${n}pc/${n} pc/${n} jamun/${n}` });
  out.push({ product: "Garlic bread", variant: "With cheese", matchWords: "garlic/garlic bread/pull apart, with cheese/cheesy/cheese" });
  out.push({ product: "Garlic bread", variant: "Without cheese", matchWords: "garlic/garlic bread/pull apart, without cheese/no cheese/plain/classic" });
  return out;
})();

export const itemLabel = (i: Pick<MenuItem, "product" | "variant">) => (i.variant ? `${i.product} · ${i.variant}` : i.product);

/** Lowercase, "&" → "and", "pieces/pcs" → "piece/pc", dashes and bullets → spaces. */
export function norm(s: string): string {
  return ` ${s.toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[\u2022*\u00b7_\u2013\u2014\-:|()[\]]/g, " ")
    .replace(/(?<!\d)[,.](?!\d)|[,.](?=\s|$)|[!?;"'\u2019\u201c\u201d~]/g, " ")
    .replace(/(\d)\s*(pieces|piece|pcs|pc|pz)\b/g, "$1 piece")
    .replace(/\bpieces\b/g, "piece").replace(/\bpcs\b/g, "pc")
    .replace(/\s+/g, " ").trim()} `;
}

/** Is `alt` in the text as whole words? "without cheese" / "no cheese" don't count as "cheese". */
const has = (text: string, alt: string) => {
  const a = norm(alt).trim();
  if (!a) return false;
  const negated = /^(without|no|non)\b/.test(a);
  for (let i = text.indexOf(` ${a} `); i >= 0; i = text.indexOf(` ${a} `, i + 1)) {
    if (negated || !/\b(without|no|non)$/.test(text.slice(0, i).trimEnd())) return true;
  }
  return false;
};

/** Match-word groups for an item: given ones, or derived from its product and variant names. */
export function groupsOf(i: MenuItem): string[][] {
  const src = i.matchWords?.trim() || [i.product, ...(i.variant ? i.variant.split("·") : [])].join(",");
  return src.split(",").map((g) => g.split("/").map((x) => x.trim()).filter(Boolean)).filter((g) => g.length);
}

const MONEY_RE = /(\d+(?:[.,]\d{1,2})?)\s*(?:sar|sr|riyals?|rs|ر\.?س)\b|(?:sar|sr)\s*(\d+(?:[.,]\d{1,2})?)/i;
const toMinor = (s: string) => Math.round(parseFloat(s.replace(",", ".")) * 100);

const WORD_NUMS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, single: 1, double: 2 };

/**
 * Quantity on a line: "2x", "x2", "×2", "qty: 2", "2 boxes", "two", or a number at the start that isn't a size or price.
 * `explicit` is true for x / qty forms (a bare leading number might be a size, like "20 gulab jamun").
 */
export function quantityOf(seg: string): { n: number; explicit: boolean } | null {
  let s = seg.toLowerCase().replace(MONEY_RE, " ").replace(/(\d+)\s*(pieces|piece|pcs|pc|pz)\b/g, " ");
  s = s.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|single|double)\b/g, (w) => String(WORD_NUMS[w]));
  const ex = s.match(/(\d+)\s*(?:x\b|×)/) || s.match(/(?:^|[^a-z])[x×]\s*(\d+)/) || s.match(/\bqty\.?\s*:?\s*(\d+)/) || s.match(/\bquantity\s*:?\s*(\d+)/)
    || s.match(/(\d+)\s*(?:boxes|box|trays?|orders?|loaf|loaves|rounds?|packs?)\b/);
  const m = ex || s.match(/^\W*(?:(?:i(?:'d| would)? like|i want|can i (?:get|have)|please|plus|and|also|add)\s+)*(\d+)\b(?!\s*(?:\/|\.\d|:))/);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 && n < 100 ? { n, explicit: !!ex } : null;
}

type Scored = { item: MenuItem; score: number; ratio: number };

function scoreItems(text: string, menu: MenuItem[], product: string | null): Scored[] {
  const scored = menu.map((item) => {
    const groups = groupsOf(item);
    const productHit = groups[0].some((a) => has(text, a)) || (product !== null && product === item.product);
    let v = 0;
    for (const g of groups.slice(1)) if (g.some((a) => has(text, a))) v++;
    return { item, productHit, v, n: groups.length };
  });
  const withProduct = scored.filter((x) => x.productHit && (x.v > 0 || x.n === 1));
  if (withProduct.length) return withProduct.map((x) => ({ item: x.item, score: x.v + 1, ratio: (x.v + 1) / x.n }));
  // No product named: accept items whose every other group matched, if they all belong to one product ("half & half round").
  const full = scored.filter((x) => x.n > 1 && x.v === x.n - 1);
  if (full.length && new Set(full.map((x) => x.item.product)).size === 1) return full.map((x) => ({ item: x.item, score: x.v + 1, ratio: 1 }));
  return [];
}

const productsIn = (text: string, menu: MenuItem[]) =>
  [...new Set(menu.filter((m) => groupsOf(m)[0].some((a) => has(text, a))).map((m) => m.product))];

/** Split a line where a new item starts (a new quantity or product), not at every comma: "Cream cheese, Round" stays together. */
function chunks(line: string, menu: MenuItem[]): string[] {
  const parts = line.split(/\s*(?:,|;|\s\+\s|\bplus\b|\band\b(?=\s*(?:\d|one|two|three|four|five|a\b|an\b)))\s*/i).filter((x) => x.trim());
  const out: string[] = [];
  for (const p of parts) {
    const starts = quantityOf(p) !== null || productsIn(norm(p), menu).length > 0;
    if (out.length && !starts) out[out.length - 1] += ", " + p;
    else out.push(p);
  }
  return out;
}

/** Read a pasted order message into lines, using the owner's own menu (active items only). */
export function parseOrder(message: string, menuAll: MenuItem[]): ParsedOrder {
  const menu = menuAll.filter((m) => m.active !== false);
  const lines: ParsedLine[] = [];
  const unmatched: string[] = [];
  let customer: string | null = null;
  let statedTotal: number | null = null;
  let carry: string | null = null;

  const rawLines = message.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const raw of rawLines) {
    const lower = raw.toLowerCase();
    const nameM = raw.match(/^\W*(?:name|customer|client|from)\s*[:\-]\s*(.+)$/i);
    if (nameM) { customer = nameM[1].trim().slice(0, 120); continue; }
    if (/\b(sub\s*total|grand\s*total|total|amount due|to pay)\b/.test(lower)) {
      const mm = raw.match(MONEY_RE) || raw.match(/(\d+(?:[.,]\d{1,2})?)\s*$/);
      if (mm) statedTotal = toMinor(mm[1] ?? mm[2]);
      continue;
    }
    if (/^\W*(phone|number|mobile|address|location|pick\s*up|pickup|delivery|date|time|note|notes|payment)\b/i.test(raw)) continue;
    const lineProducts = productsIn(norm(raw), menu);
    for (const seg of chunks(raw, menu)) {
      const text = norm(seg);
      const named = productsIn(text, menu)[0] ?? null;
      const product = named ?? (lineProducts.length === 1 ? lineProducts[0] : carry);
      const cands = scoreItems(text, menu, product).sort((a, b) => b.score - a.score || b.ratio - a.ratio);
      if (named) carry = named;
      const best = cands[0];
      if (!best || (best.score === 1 && groupsOf(best.item).length > 1)) {
        // A heading like "Honeycomb bread:" sets the product for the lines under it; anything else with a number is flagged.
        if (!named && /[a-z]{3,}/i.test(seg) && (quantityOf(seg) !== null || MONEY_RE.test(seg))) unmatched.push(seg.trim());
        continue;
      }
      let q = quantityOf(seg);
      // "20 gulab jamun": a bare number that is one of the item's sizes is the size, not the quantity.
      if (q && !q.explicit && groupsOf(best.item).slice(1).some((g) => g.some((a) => a.trim() === String(q!.n) || norm(a).trim().startsWith(`${q!.n} `)))) q = null;
      const qty = q?.n ?? 1;
      const money = seg.match(MONEY_RE);
      const lineMoney = money ? toMinor(money[1] ?? money[2]) : null;
      const unit = best.item.priceMinor ?? (lineMoney !== null ? Math.round(lineMoney / qty) : 0);
      const tied = cands.filter((c) => c.score === best.score && c.ratio === best.ratio).length > 1;
      lines.push({ itemId: best.item.id, label: itemLabel(best.item), qty, unitMinor: unit, source: seg.trim(), sure: best.ratio === 1 && !tied });
    }
  }
  return { lines, customer, statedTotalMinor: statedTotal, unmatched };
}

export const linesTotal = (lines: { qty: number; unitMinor: number }[]) => lines.reduce((a, l) => a + l.qty * l.unitMinor, 0);
