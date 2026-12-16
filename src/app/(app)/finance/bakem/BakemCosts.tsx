"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, toast } from "@/components/api";
import { ACTIVE_RECIPES, ACTIVE_COST_KEYS, INGREDIENTS, PACKAGING, type CostPrices } from "@/lib/bakem-costs";

const fmtG = (n: number) => (n >= 100 ? Math.round(n).toLocaleString("en") : n >= 10 ? (Math.round(n * 2) / 2).toLocaleString("en") : (Math.round(n * 100) / 100).toLocaleString("en"));
const MULTS = [0.5, 1, 2, 3];
/** Kitchen-friendly grams: whole above 10 g, halves from 1–10 g, one decimal below 1 g. */
const kg = (n: number) => (n >= 10 ? String(Math.round(n)) : n >= 1 ? String(Math.round(n * 2) / 2) : String(Math.max(0.1, Math.round(n * 10) / 10)));

/** Recipes: original amounts and grams, with a batch multiplier (grams scale; originals are for one recipe). */
export function RecipeCards() {
  const [mult, setMult] = useState(1);
  const [tz, setTz] = useState(false);
  const g = (n: number) => `${fmtG(n * mult)}`;
  return (
    <div className="grid gap-5">
      <div className="flex items-center gap-x-5 gap-y-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="t-small text-ink-2">Batches</span>
          <div className="seg-tabs bk-mult" role="group" aria-label="How many batches">
            {MULTS.map((m) => <button key={m} type="button" aria-pressed={mult === m} aria-selected={mult === m} onClick={() => setMult(m)}>{m === 0.5 ? "½" : m}×</button>)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="t-small text-ink-2">Tangzhong</span>
          <div className="seg-tabs bk-mult" role="group" aria-label="Tangzhong method">
            {[false, true].map((on) => <button key={String(on)} type="button" aria-pressed={tz === on} aria-selected={tz === on} onClick={() => setTz(on)}>{on ? "On" : "Off"}</button>)}
          </div>
        </div>
      </div>
      {tz && (
        <section className="panel p-4 sm:p-5">
          <h3 className="t-h2">Tangzhong method</h3>
          <p className="t-small text-ink-2">For softer bread that stays soft longer. Use <b>5% of the recipe&apos;s flour</b>, cooked with <b>5 times its weight in milk</b> (1 : 5). The recipe&apos;s total flour and milk stay the same; you&apos;re only moving some into the paste.</p>
          <ol className="t-small grid gap-1.5 list-decimal pl-5 mt-3">
            <li>Whisk the flour and milk in a small pan until there are no lumps.</li>
            <li>Cook on <b>low heat, stirring all the time</b>, for 2–3 minutes, until it&apos;s thick like pudding and the spoon leaves lines. Take it off the heat straight away.</li>
            <li>Spread it on a plate and cover with cling film touching the surface so no skin forms. It cools to lukewarm in about 10 minutes.</li>
            <li>Add it to the bowl with the other wet ingredients, then mix the dough as usual.</li>
          </ol>
          <p className="t-meta mt-3">The dough feels stickier than usual. Don&apos;t add flour; hold back some of the water instead. Make the paste first and let it cool while you measure everything else.</p>
        </section>
      )}
      {ACTIVE_RECIPES.map((r) => (
        <details key={r.key} className="panel p-4 sm:p-5 bk-recipe-card">
          <summary className="bk-recipe-sum"><span className="min-w-0"><span className="t-h2 block">{r.name}</span>
            <span className="t-small text-ink-2 block">Makes {r.makes}{mult !== 1 ? ` · ${mult === 0.5 ? "half" : `${mult}×`} recipe shown in grams` : ""}</span></span><span className="bk-chev" aria-hidden>⌄</span></summary>
          {tz && r.tangzhong && (
            <div className="bk-tz mt-4">
              <p className="t-small font-semibold">Tangzhong paste</p>
              <p className="t-small"><b className="t-num">{g(r.tangzhong.flourG)} g flour</b> + <b className="t-num">{g(r.tangzhong.milkMl)} ml milk</b></p>
              <p className="t-meta">Rest of the dough: {g(r.tangzhong.restFlourG)} g flour + {g(r.tangzhong.restMilkMl)} ml milk</p>
            </div>
          )}
          {r.sections.map((s, k) => (
            <div key={k} className="mt-4">
              {s.title && <h4 className="t-h3 mb-1">{s.title}</h4>}
              <div className="bk-recipe" role="table" aria-label={`${r.name}${s.title ? ` · ${s.title}` : ""}`}>
                <div role="row" className="bk-recipe-row t-meta"><span role="columnheader">Ingredient</span><span role="columnheader">Recipe</span><span role="columnheader">Grams{mult !== 1 ? ` (${mult === 0.5 ? "½" : mult}×)` : ""}</span></div>
                {s.lines.map((l, i) => (
                  <div role="row" key={i} className="bk-recipe-row t-small">
                    <span role="cell">{l.ing ? INGREDIENTS[l.ing].name : l.label}{l.note && <span className="t-meta block">{l.note}</span>}</span>
                    <span role="cell">{l.original}</span>
                    <span role="cell" className="t-num">{mult === 1 || l.gramsN === undefined ? l.grams : `≈ ${fmtG(l.gramsN * mult)} g`}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {r.oneLoaf && (
            <details className="mt-4 bk-details" open>
              <summary className="t-h3">One loaf (⅓ of the recipe)</summary>
              {r.sections.map((s, k) => (
                <div key={k} className="mt-2">
                  {s.title && <p className="t-meta mb-1">{s.title}</p>}
                  <div className="bk-recipe bk-recipe-2" role="table" aria-label={`${r.name}: one loaf${s.title ? ` · ${s.title}` : ""}`}>
                    {s.lines.map((l, i) => (
                      <div role="row" key={i} className="bk-recipe-row t-small">
                        <span role="cell">{l.ing ? INGREDIENTS[l.ing].name : l.label}</span>
                        <span role="cell" className="t-num">{l.ing === "eggs" ? `⅓ egg (≈ ${kg((l.gramsN ?? 50) / r.oneLoaf!)} g)` : l.gramsN !== undefined ? `≈ ${kg(l.gramsN / r.oneLoaf!)} g` : l.grams}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <p className="t-meta mt-2">Easiest with the egg: beat 1 egg, use about 17 g in the dough and brush the rest on top. Divide the dough by weight so every loaf matches.</p>
            </details>
          )}
          {r.notes?.map((n) => <p key={n} className="t-meta mt-3">{n}</p>)}
          {r.extras?.map((x) => (
            <details key={x.title} className="mt-4 bk-details">
              <summary className="t-h3">{x.title}</summary>
              {x.intro && <p className="t-small text-ink-2 mt-2">{x.intro}</p>}
              {x.lines && (
                <div className="bk-recipe mt-2" role="table" aria-label={`${r.name}: ${x.title}`}>
                  {x.lines.map((l, i) => (
                    <div role="row" key={i} className="bk-recipe-row t-small">
                      <span role="cell">{l.ing ? INGREDIENTS[l.ing].name : l.label}{l.note && <span className="t-meta block">{l.note}</span>}</span>
                      <span role="cell">{l.original}</span>
                      <span role="cell" className="t-num">{mult === 1 || l.gramsN === undefined ? l.grams : `≈ ${fmtG(l.gramsN * mult)} g`}</span>
                    </div>
                  ))}
                </div>
              )}
              {x.steps && <ol className="t-small grid gap-1.5 list-decimal pl-5 mt-3">{x.steps.map((t) => <li key={t}>{t}</li>)}</ol>}
            </details>
          ))}
        </details>
      ))}
      <p className="t-meta">Grams for liquids and eggs are close estimates (1 cup = 240 ml, a large egg ≈ 50 g, milk ≈ 1.03 g/ml, oil ≈ 0.92 g/ml).</p>
    </div>
  );
}

/** Pack prices and packaging costs, saved per owner. Empty = the price from the sheet. */
export function CostPricesForm({ prices, currency }: { prices: CostPrices; currency: string }) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(Object.keys(prices).map((k) => [k, String(prices[k])])));
  const [busy, setBusy] = useState(false);
  const dirty = Object.keys(prices).some((k) => String(prices[k]) !== vals[k]);
  const save = async () => {
    setBusy(true);
    try {
      const out: Record<string, string | null> = {};
      for (const [k, v] of Object.entries(vals)) {
        const def = k in INGREDIENTS ? INGREDIENTS[k as keyof typeof INGREDIENTS].price : PACKAGING[k as keyof typeof PACKAGING].price;
        const clean = v.replace(/[^\d.]/g, "");
        out[k] = clean && Number(clean) !== def ? clean : null;
      }
      await api("/api/ops/bakem.costs.set", { prices: out });
      toast("Prices saved");
      router.refresh();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const row = (k: string, name: string, sub?: string) => (
    <li key={k} className="bk-price-row">
      <label htmlFor={`cp-${k}`} className="t-small min-w-0">{name}{sub && <span className="t-meta block">{sub}</span>}</label>
      <input id={`cp-${k}`} className="input text-right" inputMode="decimal" aria-label={`${name} price (${currency})`} value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value.replace(/[^\d.]/g, "") })} />
    </li>
  );
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div><h4 className="t-h3 mb-1">Ingredients (pack price)</h4><ul className="list">{Object.entries(INGREDIENTS).filter(([k]) => ACTIVE_COST_KEYS.has(k)).map(([k, v]) => row(k, v.name, v.pack))}</ul></div>
      <div><h4 className="t-h3 mb-1">Packaging (each)</h4><ul className="list">{Object.entries(PACKAGING).filter(([k]) => ACTIVE_COST_KEYS.has(k)).map(([k, v]) => row(k, v.name))}</ul></div>
      {dirty && <div className="flex justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save prices"}</button></div>}
    </form>
  );
}
