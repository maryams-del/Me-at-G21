/**
 * Prices as the bake^m menu site (maryamayub.com/bakem) shows them, read from the site's own code,
 * and named the way G21's menu names its items.
 */
import { siteItemToMenu } from "./bakem-web";

type Opt = { id: string; label: string; price?: number | null; add?: number | null };
type Group = { id: string; label: string; options: Opt[] };
type Product = { id: string; name: string; groups: Group[] };
export type SitePrice = { product: string; variant: string | null; price: number };

/** Pull the product list and honeycomb price table out of the site's script. */
export function readSiteScript(js: string): { products: Product[]; honey: Record<string, number[]> } {
  const pi = js.indexOf("const P=[{");
  if (pi < 0) throw new Error("Couldn't find the menu in the site's code");
  let depth = 0, end = -1;
  for (let i = pi + 8; i < js.length; i++) {
    const ch = js[i];
    if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
    else if (ch === '"') { i++; while (i < js.length && js[i] !== '"') { if (js[i] === "\\") i++; i++; } }
  }
  const products = JSON.parse(js.slice(pi + 8, end)) as Product[];
  const hm = js.match(/const HC=(\{[^}]*\})/);
  const honey = hm ? (JSON.parse(hm[1].replace(/([{,])\s*([a-z]+)\s*:/gi, '$1"$2":')) as Record<string, number[]>) : {};
  return { products, honey };
}

/** Every item and size the site sells, with its price (in SAR), as G21 menu items. */
export function sitePrices(js: string): SitePrice[] {
  const { products, honey } = readSiteScript(js);
  const out = new Map<string, SitePrice>();
  const put = (product: string, variant: string | null, price: number | null | undefined) => {
    if (price == null || !Number.isFinite(price)) return;
    const k = `${product}|${variant ?? ""}`.toLowerCase();
    if (!out.has(k)) out.set(k, { product, variant, price });
  };
  for (const p of products) {
    if (p.id === "honeycomb") {
      const sizes = ["small", "mini", "standard", "feast"];
      const fills: [string, string | undefined][] = [["classic", undefined], ["cheese", undefined], ["nutella", undefined], ["half", "cheese,nutella"], ["half", "classic,cheese"], ["half", "classic,nutella"]];
      sizes.forEach((size, i) => fills.forEach(([filling, halves]) => {
        const price = filling === "half" ? Math.ceil(halves!.split(",").reduce((t, h) => t + (honey[h]?.[i] ?? NaN), 0) / 2) : honey[filling]?.[i];
        const m = siteItemToMenu({ id: p.id, name: p.name, sel: { filling, size, ...(halves ? { halves } : {}) } });
        put(m.product, m.variant, price);
      }));
      continue;
    }
    const [first, ...rest] = p.groups;
    if (!first) continue;
    // Every combination of the first group with each other group's options (extras add to the price).
    let combos: { sel: Record<string, string>; price: number | null; labels: string[] }[] = first.options.map((o) => ({ sel: { [first.id]: o.id }, price: o.price ?? null, labels: [o.label] }));
    for (const g of rest) combos = combos.flatMap((c) => g.options.map((o) => ({ sel: { ...c.sel, [g.id]: o.id }, price: c.price === null ? null : c.price + (o.add ?? 0), labels: [...c.labels, o.label] })));
    for (const c of combos) {
      const opts = p.groups.map((g, k) => (g.options.length > 1 ? c.labels[k] : null)).filter(Boolean).join(" · ") || null;
      const m = siteItemToMenu({ id: p.id, name: p.name, opts, sel: c.sel });
      put(m.product, m.variant, c.price);
    }
  }
  return [...out.values()];
}
