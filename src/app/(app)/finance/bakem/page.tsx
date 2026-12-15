import { pageOwner, bakemState, bakemCurrency } from "@/server/queries";
import { CURRENCIES, decimalsFor } from "@/lib/money";
import { SpaceHeader } from "@/components/SpaceHeader";
import { PageAddProvider, PageAddButton, PageAddPanel } from "@/components/PageAdd";
import { Empty } from "@/components/ui";
import { OpForm, OpButton, ItemRow, type FieldDef } from "@/components/OpForm";
import { formatMoney, fromMinor } from "@/lib/money";
import { todayLocal } from "@/lib/time";
import { fmtDate } from "@/lib/format";
import { itemLabel } from "@/lib/bakem";
import { OrderForm, PurchaseForm, PriceList, BakemTabs, CurrencyPicker } from "./BakemForms";
import { RecipeCards, CostPricesForm } from "./BakemCosts";
import { WebOrders, SmsSetup, DeliverySetup } from "./WebOrders";
import { invitedAccounts, driverEmailOf, kitchenOf, decDelivery } from "@/server/bakem-delivery";
import { instantToLocal } from "@/lib/time";
import { webOrdersState, smsKey } from "@/server/bakem-web";
import { env } from "@/lib/env";
import { resolvePrices, itemCost, recipeCost, ACTIVE_RECIPES, INGREDIENTS, PRICE_LIST, NUTELLA_PER_PIECE_G, EXTRA_CHICKEN_G, EXTRA_SAUCE } from "@/lib/bakem-costs";

const SUPPLIES = ["Flour", "Yeast", "Milk", "Butter", "Eggs", "Sugar", "Honey", "Cream cheese", "Nutella", "Nido milk powder", "Ghee", "Cardamom", "Garlic", "Mozzarella", "Boxes", "Baking paper"];

const menuFields: FieldDef[] = [
  { name: "product", label: "Product", required: true, placeholder: "Honeycomb bread" },
  { name: "variant", label: "Flavour / size", nullable: true, placeholder: "Nutella · Round (20 pcs)" },
  { name: "price", label: "Price", type: "amount", nullable: true },
  { name: "matchWords", label: "Words in order messages", type: "textarea", nullable: true, titleCase: false,
    help: "Groups split by commas, other ways of saying it by /. The first group is the product. e.g. honeycomb/khaliat, nutella, round/20 piece" },
  { name: "active", label: "On the menu", type: "checkbox" },
];

export default async function BakemPage({ searchParams }: { searchParams: Promise<{ add?: string; tab?: string }> }) {
  const sp = await searchParams;
  const o = await pageOwner();
  const s = await bakemState(o);
  const cur = bakemCurrency(o);
  const today = todayLocal(o.timezone);
  const menu = s.menu.map((m) => ({ id: m.id, product: m.product, variant: m.variant, priceMinor: m.priceMinor, matchWords: m.matchWords, active: m.active }));
  const supplies = [...new Set([...SUPPLIES, ...s.purchases.flatMap((p) => p.items.map((x) => x.name))])];
  const profit = s.net >= 0;
  const costPrices = resolvePrices(o.settings.bakemPackPrices);
  const k2 = (p: string, v: string | null) => `${p}|${v ?? ""}`.toLowerCase();
  const missing = PRICE_LIST.filter((x) => !x.retired && !s.menu.some((m) => k2(m.product, m.variant) === k2(x.product, x.variant))).length
    + s.menu.filter((m) => m.active && m.priceMinor === null && PRICE_LIST.some((x) => !x.retired && k2(x.product, x.variant) === k2(m.product, m.variant))).length;
  const unit = 10 ** decimalsFor(cur);
  const money = (n: number) => formatMoney(Math.round(n * unit), cur);
  const isSiteOwner = o.email.trim().toLowerCase() === env.ownerEmail;
  const web = isSiteOwner ? await webOrdersState(o.id) : { orders: [], payments: [] };

  return (
    <>
      <PageAddProvider initialOpen={sp.add === "1" ? "order" : null}>
        <SpaceHeader href="/finance/bakem">
          <PageAddButton label="Add" choices={[{ key: "order", label: "New order" }, { key: "purchase", label: "Grocery run" }, { key: "menu", label: "Menu item" }]} />
        </SpaceHeader>
        <PageAddPanel id="order" title="New order">
          {menu.length ? <OrderForm menu={menu} currency={cur} today={today} /> : <NoMenu />}
        </PageAddPanel>
        <PageAddPanel id="purchase" title="Grocery run">
          <PurchaseForm currency={cur} today={today} suggestions={supplies} />
        </PageAddPanel>
        <PageAddPanel id="menu" title="Menu item">
          <OpForm op="bakem.menu.create" fields={menuFields} fixed={{ currency: cur }} initial={{ active: true }} submitLabel="Add to menu" />
        </PageAddPanel>
      </PageAddProvider>

      <div className="flex justify-end mt-1 mb-3"><CurrencyPicker value={cur} options={CURRENCIES} /></div>
      <div className="bk-summary mb-8">
        <div className={`tile ${profit ? "slate" : "rust"} min-h-0 bk-net`}>
          <p className="t-small">{s.net === 0 ? "Even so far" : profit ? "In profit" : "In deficit"}</p>
          <p className="t-num text-[2.1rem] md:text-[2.6rem] mt-2">{profit ? "" : "−"}{formatMoney(Math.abs(s.net), cur)}</p>
          <p className="t-meta mt-1">{s.orders.length} order{s.orders.length === 1 ? "" : "s"} · {s.purchases.length} grocery run{s.purchases.length === 1 ? "" : "s"}</p>
        </div>
        <div className="tile min-h-0"><p className="t-small text-ink-2">Earned</p><p className="t-num text-[1.45rem] md:text-[1.8rem] mt-2">{formatMoney(s.earned, cur)}</p></div>
        <div className="tile min-h-0"><p className="t-small text-ink-2">Spent on supplies</p><p className="t-num text-[1.45rem] md:text-[1.8rem] mt-2">{formatMoney(s.spent, cur)}</p></div>
      </div>

      <WebOrders orders={web.orders} payments={web.payments} />

      <BakemTabs start={sp.tab} tabs={[
        { key: "orders", label: "Orders", body: s.orders.length === 0 ? <Empty>No orders yet. Tap + and paste the WhatsApp message.</Empty> : (
          <ul className="list panel px-4">
            {s.orders.map((ord) => (
              <li key={ord.id} className="py-3">
                <ItemRow name="this order"
                  head={<><p className="font-semibold">{ord.customer || "Order"} <span className="t-meta font-normal">· {fmtDate(ord.onDate)}{ord.pickup ? " · pickup" : ord.deliveredAt ? " · delivered" : " · delivery"}{ord.payment === "paid" ? " · paid" : ""}</span></p>
                    <p className="t-small text-ink-2">{ord.lines.map((l) => `${l.qty} × ${shortLabel(l.label)}`).join(", ")}</p></>}
                  aside={<span className="t-num">{formatMoney(ord.amountMinor, ord.currency)}</span>}
                  edit={<OrderForm menu={menu} currency={ord.currency} today={today} initial={{ ...ord, house: decDelivery(ord.houseEnc), location: decDelivery(ord.locationEnc),
                    deliverOn: ord.dueAt ? instantToLocal(ord.dueAt, o.timezone).date : null, deliverAt: ord.dueAt ? instantToLocal(ord.dueAt, o.timezone).time : null,
                    paid: ord.payment === "paid", pickup: ord.pickup }} />} />
              </li>
            ))}
          </ul>
        ) },
        { key: "groceries", label: "Groceries", body: s.purchases.length === 0 ? <Empty>No grocery runs yet. Tap + to add what you bought — one total is enough, items and screenshots are optional.</Empty> : (
          <ul className="list panel px-4">
            {s.purchases.map((p) => {
              const files = s.filesByPurchase[p.id] ?? [];
              return (
                <li key={p.id} className="py-3">
                  <ItemRow name="this grocery run"
                    head={<><p className="font-semibold">{p.store || "Supplies"} <span className="t-meta font-normal">· {fmtDate(p.onDate)}</span></p>
                      {p.items.length > 0 && <p className="t-small text-ink-2">{p.items.map((x) => x.name).join(", ")}</p>}
                      {p.notes && <p className="t-meta">{p.notes}</p>}
                      {files.length > 0 && <p className="bk-receipts">{files.map((f, k) => <a key={f.id} href={`/api/bakem/receipt/${f.id}?view=1`} target="_blank" rel="noopener" className="chip">Receipt{files.length > 1 ? ` ${k + 1}` : ""}</a>)}</p>}</>}
                    aside={<span className="t-num">−{formatMoney(p.totalMinor, p.currency)}</span>}
                    edit={<PurchaseForm currency={p.currency} today={today} suggestions={supplies} initial={{ ...p, files }} />} />
                </li>
              );
            })}
          </ul>
        ) },
        { key: "sold", label: "Sold", body: s.sold.length === 0 ? <Empty>Once you log orders, you&apos;ll see how many of each item you&apos;ve sold here.</Empty> : (
          <div className="grid gap-5">
            <div className="bk-product-tiles">
              {s.byProduct.map(([p, n]) => <div key={p} className="tile min-h-0"><p className="t-small text-ink-2">{p}</p><p className="t-num text-[1.6rem] mt-2">{n}</p></div>)}
            </div>
            <ul className="list panel px-4">
              {s.sold.map((x) => (
                <li key={x.label} className="py-2.5 flex justify-between gap-3 t-small"><span className="min-w-0">{x.label}</span><span className="shrink-0"><b className="t-num">{x.qty}</b> <span className="text-ink-2">· {formatMoney(x.amountMinor, cur)}</span></span></li>
              ))}
            </ul>
          </div>
        ) },
        { key: "costs", label: "Costs", body: (
          <div className="grid gap-6">
            {missing > 0 && (
              <div className="panel p-4 flex items-center justify-between gap-3 flex-wrap">
                <p className="t-small">Your price list has {missing} size{missing === 1 ? "" : "s"} or price{missing === 1 ? "" : "s"} your menu doesn&apos;t yet (like the 8-piece small round).</p>
                <OpButton op="bakem.menu.sync" input={{ currency: cur }} label="Add them" className="btn btn-sm btn-primary" />
              </div>
            )}
            <section className="panel p-4 sm:p-5">
              <h3 className="t-h2 mb-1">Each item</h3>
              <p className="t-meta mb-3">Cost = ingredients + gas/electricity/water + packaging.</p>
              {[...new Set(s.menu.filter((m) => m.active).map((m) => m.product))].map((prod) => (
                <div key={prod} className="mt-4 first:mt-0">
                  <h4 className="t-h3 mb-1">{prod}</h4>
                  <div className="bk-cost" role="table" aria-label={`${prod}: price, cost and profit`}>
                    <div role="row" className="bk-cost-row t-meta"><span role="columnheader">Item</span><span role="columnheader">Price</span><span role="columnheader">Cost</span><span role="columnheader">Profit</span></div>
                    {s.menu.filter((m) => m.active && m.product === prod).map((m) => {
                      const c = itemCost(m.product, m.variant, costPrices);
                      const price = m.priceMinor !== null ? m.priceMinor / unit : null;
                      const pr = c && price !== null ? price - c.cost : null;
                      return (
                        <div role="row" key={m.id} className="bk-cost-row t-small">
                          <span role="cell" className="min-w-0">{m.variant ?? m.product}{c && <span className="t-meta block">{c.detail}</span>}</span>
                          <span role="cell" className="t-num">{price !== null ? money(price) : "—"}</span>
                          <span role="cell" className="t-num">{c ? money(c.cost) : "—"}</span>
                          <span role="cell" className={`t-num${pr !== null && pr < 0 ? " bk-loss" : ""}`}>{pr !== null ? <>{money(pr)}<span className="t-meta block">{Math.round((pr / price!) * 100)}%</span></> : "—"}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>

            <section className="grid gap-4">
              <h3 className="t-h2">One full recipe</h3>
              {ACTIVE_RECIPES.map((r) => {
                const rc = recipeCost(r, costPrices);
                const nutPiece = (costPrices.nutella / INGREDIENTS.nutella.size) * NUTELLA_PER_PIECE_G;
                return (
                  <div key={r.key} className="panel p-4 sm:p-5">
                    <div className="flex justify-between items-start gap-3">
                      <div className="min-w-0"><p className="font-semibold">{r.name}</p><p className="t-meta">Makes {r.makes}</p></div>
                      <div className="text-right shrink-0"><p className="t-num text-[1.5rem]">{money(rc.base)}</p>
                        {r.pieces > 1 && <p className="t-meta">{money(rc.base / r.pieces)} a {r.key === "chicken" ? "loaf" : "piece"}</p>}</div>
                    </div>
                    {r.key === "honeycomb" && <p className="t-small mt-2">+ {money(rc.creamCheese)} for cream cheese filling (8 triangles) · + {money(rc.nutella)} for Nutella ({NUTELLA_PER_PIECE_G} g a ball, {money(nutPiece)} each)</p>}
                    {r.key === "garlic" && <p className="t-small mt-2">+ {money(rc.cheesy)} for the cheesy version (mozzarella + parmesan)</p>}
                    {r.key === "chicken" && <p className="t-small mt-2">Extra chicken adds about {money((costPrices.chicken / INGREDIENTS.chicken.size) * EXTRA_CHICKEN_G + EXTRA_SAUCE)} a loaf ({EXTRA_CHICKEN_G} g more mince + a little sauce)</p>}
                    <details className="mt-3 bk-details">
                      <summary className="t-small">What it&apos;s made of</summary>
                      <ul className="list mt-2">
                        {rc.lines.filter((l) => l.ing).map((l, i) => (
                          <li key={i} className="py-1.5 flex justify-between gap-3 t-small"><span className="min-w-0">{INGREDIENTS[l.ing!].name} <span className="t-meta">· {l.original}{l.part ? " (optional)" : ""}</span></span><span className="t-num shrink-0">{money(l.cost)}</span></li>
                        ))}
                        <li className="py-1.5 flex justify-between gap-3 t-small"><span>Gas, electricity & water</span><span className="t-num">{money(r.utilities)}</span></li>
                      </ul>
                    </details>
                  </div>
                );
              })}
            </section>

            <details className="panel p-4 sm:p-5 bk-menu-edit">
              <summary className="t-h3">Ingredient & packaging prices</summary>
              <p className="t-meta mt-1 mb-3">From noon on 22 Nov 2026. Change any when prices move. Every cost above updates.</p>
              <CostPricesForm prices={costPrices} currency={cur} />
            </details>
          </div>
        ) },
        { key: "recipes", label: "Recipes", body: <RecipeCards /> },
        { key: "menu", label: "Menu", body: menu.length === 0 ? <NoMenu /> : (
          <div className="grid gap-6">
            <div className="panel p-4 sm:p-5"><PriceList menu={menu} currency={cur} /></div>
            <details className="panel p-4 sm:p-5 bk-menu-edit">
              <summary className="t-h3">Edit items</summary>
              <ul className="list mt-3">
                {s.menu.map((m) => (
                  <li key={m.id} className="py-2.5" style={{ opacity: m.active ? 1 : 0.55 }}>
                    <ItemRow name={itemLabel(m)}
                      head={<p className="t-small">{itemLabel(m)}</p>}
                      aside={<span className="t-small text-ink-2">{m.priceMinor ? formatMoney(m.priceMinor, cur) : "No price"}</span>}
                      edit={<OpForm op="bakem.menu.update" fields={menuFields} fixed={{ id: m.id, currency: cur }} compact submitLabel="Save"
                        initial={{ ...m, price: m.priceMinor ? fromMinor(m.priceMinor, cur) : "" }}
                        deleteAction={{ op: "bakem.menu.delete", input: { id: m.id }, confirm: `Remove ${itemLabel(m)} from the menu?`, note: "Past orders keep it." }} />} />
                  </li>
                ))}
              </ul>
            </details>
          </div>
        ) },
      ]} />
      {isSiteOwner && <DeliverySetup driver={driverEmailOf(o.settings)} accounts={await invitedAccounts(o.settings)} kitchenSet={!!kitchenOf(o.settings)} />}
      {isSiteOwner && <SmsSetup url={`${env.origin}/api/bakem/stc`} keyValue={smsKey(o)} />}
    </>
  );
}

/** "Honeycomb bread · Cream cheese · Round (20 pcs)" → "Honeycomb cream cheese · Round (20 pcs)"; "Chicken bread · Standard loaf" → "Chicken standard loaf". */
function shortLabel(label: string) {
  const [p, ...rest] = label.split(" · ");
  if (!rest.length) return label;
  const v = rest.join(" · ");
  return `${p.replace(/ bread$/i, "")} ${v.charAt(0).toLowerCase()}${v.slice(1)}`;
}

function NoMenu() {
  return (
    <Empty action={<OpButton op="bakem.menu.seed" input={{}} label="Add the bake^m menu" className="btn btn-primary" />}>
      Your menu is empty. Start with honeycomb bread, garlic bread and chicken bread at your price-list prices.
    </Empty>
  );
}
