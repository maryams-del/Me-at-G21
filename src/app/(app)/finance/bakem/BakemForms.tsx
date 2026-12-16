"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, toast } from "@/components/api";
import { Dropdown } from "@/components/GlyphSelect";
import { useRevealClose } from "@/components/OpForm";
import { askConfirm } from "@/components/ConfirmDialog";
import { Icon } from "@/components/icons";
import { compressIfImage } from "@/app/(app)/admin/documents/DocClient";
import { parseOrder, itemLabel, type MenuItem } from "@/lib/bakem";
import { formatMoney, fromMinor, toMinor } from "@/lib/money";

type Line = { itemId: string | null; label: string; qty: string; unitPrice: string; sure?: boolean };
const OFF_MENU = "__other";

const cleanAmount = (v: string) => v.replace(/[^\d.,]/g, "").replace(/,/g, "");
const lineMinor = (l: Line, cur: string) => {
  const q = parseInt(l.qty, 10);
  try { return q > 0 && l.unitPrice ? q * toMinor(l.unitPrice, cur) : 0; } catch { return 0; }
};

function useSave() {
  const router = useRouter();
  const close = useRevealClose();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<{ message?: string } | void>, after?: () => void) => {
    setBusy(true); setError(null);
    try {
      const r = await fn();
      toast((r && r.message) || "Saved");
      after?.();
      close?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Couldn't save");
    } finally { setBusy(false); }
  };
  return { busy, error, run, router, close };
}

/* ───────────── Order: paste the WhatsApp message, check the lines, save ───────────── */

export function OrderForm({ menu, currency, today, initial }: {
  menu: MenuItem[]; currency: string; today: string;
  initial?: { id: string; onDate: string; customer: string | null; lines: { itemId: string | null; label: string; qty: number; unitMinor: number }[]; amountMinor: number; rawMessage: string | null; notes: string | null;
    house?: string | null; location?: string | null; deliverOn?: string | null; deliverAt?: string | null; paid?: boolean; pickup?: boolean };
}) {
  const { busy, error, run, close } = useSave();
  const [message, setMessage] = useState(initial?.rawMessage ?? "");
  const [pasteOpen, setPasteOpen] = useState(!initial);
  const [onDate, setOnDate] = useState(initial?.onDate ?? today);
  const [customer, setCustomer] = useState(initial?.customer ?? "");
  const [lines, setLines] = useState<Line[]>(initial ? initial.lines.map((l) => ({ itemId: l.itemId, label: l.label, qty: String(l.qty), unitPrice: l.unitMinor ? fromMinor(l.unitMinor, currency) : "", sure: true })) : []);
  const [stated, setStated] = useState<number | null>(null);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [read, setRead] = useState(!!initial);
  const sum = lines.reduce((a, l) => a + lineMinor(l, currency), 0);
  const initialDiffers = initial && initial.amountMinor !== initial.lines.reduce((a, l) => a + l.qty * l.unitMinor, 0);
  const [amount, setAmount] = useState(initialDiffers ? fromMinor(initial!.amountMinor, currency) : "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [pickup, setPickup] = useState(!!initial?.pickup);
  const [house, setHouse] = useState(initial?.house ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [deliverOn, setDeliverOn] = useState(initial?.deliverOn ?? initial?.onDate ?? today);
  const [deliverAt, setDeliverAt] = useState(initial?.deliverAt ?? "");
  const [paid, setPaid] = useState(!!initial?.paid);
  const active = menu.filter((m) => m.active !== false);
  const options = [...active.map((m) => ({ value: m.id, label: itemLabel(m) })), { value: OFF_MENU, label: "Something else…" }];

  const fill = () => {
    const p = parseOrder(message, menu);
    setLines(p.lines.map((l) => ({ itemId: l.itemId, label: l.label, qty: String(l.qty), unitPrice: l.unitMinor ? fromMinor(l.unitMinor, currency) : "", sure: l.sure })));
    if (p.customer) setCustomer(p.customer);
    setStated(p.statedTotalMinor);
    setUnmatched(p.unmatched);
    setRead(true);
    if (!p.lines.length) toast("Couldn't find any menu items in that message. Add them below.", "error");
  };
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch, sure: true } : l)));
  const pick = (i: number, v: string) => {
    if (v === OFF_MENU) return setLine(i, { itemId: null, label: lines[i].itemId ? "" : lines[i].label });
    const m = menu.find((x) => x.id === v)!;
    setLine(i, { itemId: m.id, label: itemLabel(m), unitPrice: m.priceMinor ? fromMinor(m.priceMinor, currency) : lines[i].unitPrice });
  };

  const save = () => run(() => {
    const body = {
      onDate, customer: customer || null, currency,
      lines: lines.filter((l) => l.label.trim()).map((l) => ({ itemId: l.itemId, label: l.label.trim(), qty: Math.max(1, parseInt(l.qty, 10) || 1), unitPrice: cleanAmount(l.unitPrice) })),
      amount: amount ? cleanAmount(amount) : null, rawMessage: message || null, notes: notes || null,
      pickup, house: pickup ? null : house || null, location: pickup ? null : location || null,
      deliverOn: deliverAt ? deliverOn : null, deliverAt: deliverAt || null, ...(paid !== !!initial?.paid ? { paid } : {}),
    };
    return api(`/api/ops/bakem.order.${initial ? "update" : "create"}`, initial ? { ...body, id: initial.id } : body);
  });
  const del = async () => {
    if (!initial || !(await askConfirm("Delete this order?", { note: "You can undo this from Recently deleted for 30 days.", danger: true }))) return;
    await run(() => api("/api/ops/bakem.order.delete", { id: initial.id }));
  };

  return (
    <form className="grid gap-4 bk-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {pasteOpen ? (
        <label className="field">
          <span className="label">Paste the order message</span>
          <textarea className="textarea" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={"e.g.\n2x Honeycomb bread – Cream cheese, Round\n1x Chicken bread – Standard loaf"} />
          <button type="button" className="btn btn-sm justify-self-start" disabled={!message.trim()} onClick={fill}><Icon name="check" size={15} />Fill in from message</button>
        </label>
      ) : (
        <button type="button" className="btn btn-sm btn-ghost justify-self-start" onClick={() => setPasteOpen(true)}>Paste the message again</button>
      )}

      {read && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field"><span className="label">Date</span><input className="input" type="date" value={onDate} onChange={(e) => setOnDate(e.target.value)} required /></label>
            <label className="field"><span className="label">Customer <span className="t-meta">(optional)</span></span><input className="input" value={customer} onChange={(e) => setCustomer(e.target.value)} autoCapitalize="words" /></label>
          </div>

          <fieldset className="grid gap-2">
            <legend className="label mb-1">What they ordered</legend>
            {lines.map((l, i) => (
              <div key={i} className={`bk-line${l.sure === false ? " unsure" : ""}`}>
                <div className="bk-line-item">
                  <Dropdown size="sm" ariaLabel={`Item ${i + 1}`} value={l.itemId ?? OFF_MENU} options={options} onChange={(v) => pick(i, v)} />
                  {!l.itemId && <input className="input" aria-label={`Item ${i + 1} name`} value={l.label} placeholder="What was it?" onChange={(e) => setLine(i, { label: e.target.value })} />}
                </div>
                <label className="bk-qty"><span className="sr-only">Quantity</span><span aria-hidden>×</span>
                  <input className="input" inputMode="numeric" aria-label={`Item ${i + 1} quantity`} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, "") })} /></label>
                <input className="input bk-price" inputMode="decimal" aria-label={`Item ${i + 1} price each (${currency})`} placeholder="Price" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: cleanAmount(e.target.value) })} />
                <button type="button" className="icon-ghost" aria-label={`Remove item ${i + 1}`} onClick={() => setLines(lines.filter((_, k) => k !== i))}><Icon name="close" size={15} /></button>
                {l.sure === false && <p className="t-meta bk-line-note">Check this one — the message wasn&apos;t clear.</p>}
              </div>
            ))}
            {unmatched.length > 0 && <p className="t-meta">Not matched: {unmatched.map((u) => `“${u}”`).join(", ")}</p>}
            <button type="button" className="btn btn-sm justify-self-start" onClick={() => setLines([...lines, { itemId: active[0]?.id ?? null, label: active[0] ? itemLabel(active[0]) : "", qty: "1", unitPrice: active[0]?.priceMinor ? fromMinor(active[0].priceMinor, currency) : "" }])}>+ Add item</button>
          </fieldset>

          <div className="bk-total">
            <span className="t-small text-ink-2">Total</span>
            <span className="t-num text-[1.5rem]">{formatMoney(sum, currency)}</span>
          </div>
          {stated !== null && stated !== sum && <p className="t-meta">The message says {formatMoney(stated, currency)}. Check the prices, or type what you were paid below.</p>}
          {lines.some((l) => !l.unitPrice) && <p className="t-meta">Some items have no price yet. Add prices in the Menu tab and they fill in next time.</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field"><span className="label">You were paid <span className="t-meta">(if different)</span></span>
              <input className="input" inputMode="decimal" value={amount} placeholder={fromMinor(sum, currency)} onChange={(e) => setAmount(cleanAmount(e.target.value))} /></label>
            <label className="field"><span className="label">Note <span className="t-meta">(optional)</span></span><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          </div>

          <fieldset className="grid gap-3">
            <legend className="label mb-1">Delivery</legend>
            <div className="seg" role="radiogroup" aria-label="Pickup or delivery">
              <button type="button" role="radio" aria-checked={!pickup} className={`btn btn-sm${!pickup ? " btn-primary" : ""}`} onClick={() => setPickup(false)}>Delivery</button>
              <button type="button" role="radio" aria-checked={pickup} className={`btn btn-sm${pickup ? " btn-primary" : ""}`} onClick={() => setPickup(true)}>Pickup</button>
            </div>
            {!pickup && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field"><span className="label">House no.</span><input className="input" value={house} onChange={(e) => setHouse(e.target.value)} /></label>
                <label className="field"><span className="label">Location link</span><input className="input" inputMode="url" value={location} placeholder="Paste the map link they sent" onChange={(e) => setLocation(e.target.value)} /></label>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field"><span className="label">{pickup ? "Pickup on" : "Deliver on"}</span><input className="input" type="date" value={deliverOn} onChange={(e) => setDeliverOn(e.target.value)} /></label>
              <label className="field"><span className="label">{pickup ? "Pickup at" : "Deliver at"} <span className="t-meta">({pickup ? "optional" : "30-minute window"})</span></span><input className="input" type="time" step={1800} value={deliverAt} onChange={(e) => setDeliverAt(e.target.value)} /></label>
            </div>
            <label className="check"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Already paid</label>
          </fieldset>

          {error && <p role="alert" className="error">{error}</p>}
          <div className="form-foot">
            {initial && <button type="button" className="trash-btn" aria-label="Delete this order" title="Delete" onClick={del}><Icon name="trash" size={18} /></button>}
            {!initial && close && <button type="button" className="btn flex-1" style={{ minHeight: 48 }} onClick={close}>Cancel</button>}
            <button className="btn flex-1 btn-primary" style={{ minHeight: 48 }} disabled={busy || !lines.length}>{busy ? "Saving…" : "Save order"}</button>
          </div>
        </>
      )}
      {!read && <button type="button" className="btn btn-sm btn-ghost justify-self-start" onClick={() => { setRead(true); setPasteOpen(false); setLines([{ itemId: active[0]?.id ?? null, label: active[0] ? itemLabel(active[0]) : "", qty: "1", unitPrice: active[0]?.priceMinor ? fromMinor(active[0].priceMinor, currency) : "" }]); }}>Or add it by hand</button>}
    </form>
  );
}

/* ───────────── Grocery run: total, what was in it, receipt screenshots ───────────── */

type Item = { name: string; cost: string };
export function PurchaseForm({ currency, today, suggestions, initial }: {
  currency: string; today: string; suggestions: string[];
  initial?: { id: string; onDate: string; store: string | null; totalMinor: number; items: { name: string; cost?: string | null }[]; notes: string | null; files: { id: string; filename: string }[] };
}) {
  const { busy, error, run, router } = useSave();
  const [onDate, setOnDate] = useState(initial?.onDate ?? today);
  const [store, setStore] = useState(initial?.store ?? "");
  const [total, setTotal] = useState(initial ? fromMinor(initial.totalMinor, currency) : "");
  const [items, setItems] = useState<Item[]>(initial?.items.length ? initial.items.map((x) => ({ name: x.name, cost: x.cost ?? "" })) : [{ name: "", cost: "" }]);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const itemsSum = useMemo(() => items.reduce((a, x) => { try { return a + (x.cost ? toMinor(cleanAmount(x.cost), currency) : 0); } catch { return a; } }, 0), [items, currency]);

  const upload = async (purchaseId: string) => {
    let failed = 0;
    for (const picked of files) {
      try {
        const { file } = await compressIfImage(picked);
        const fd = new FormData(); fd.set("purchaseId", purchaseId); fd.set("file", file);
        const res = await fetch("/api/bakem/receipt", { method: "POST", body: fd, credentials: "same-origin" });
        if (!res.ok) failed++;
      } catch { failed++; }
    }
    if (failed) toast(`${failed} receipt${failed === 1 ? "" : "s"} couldn't be added`, "error");
  };

  const save = () => run(async () => {
    const body = { onDate, store: store || null, total: cleanAmount(total || fromMinor(itemsSum, currency)), currency, items: items.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), cost: cleanAmount(x.cost) })), notes: notes || null };
    const r = await api<{ id: string; message?: string }>(`/api/ops/bakem.purchase.${initial ? "update" : "create"}`, initial ? { ...body, id: initial.id } : body);
    if (files.length) await upload(initial?.id ?? r.id);
    return r;
  });
  const del = async () => {
    if (!initial || !(await askConfirm("Delete this grocery run?", { note: "Its receipts go too. You can undo this from Recently deleted for 30 days.", danger: true }))) return;
    await run(() => api("/api/ops/bakem.purchase.delete", { id: initial.id }));
  };
  const removeReceipt = async (id: string, name: string) => {
    if (!(await askConfirm(`Remove ${name}?`, { note: "You can undo this from Recently deleted for 30 days.", danger: true }))) return;
    try { await api("/api/ops/bakem.receipt.delete", { id }); toast("Receipt removed"); router.refresh(); } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <form className="grid gap-4 bk-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field"><span className="label">Date</span><input className="input" type="date" value={onDate} onChange={(e) => setOnDate(e.target.value)} required /></label>
        <label className="field"><span className="label">Where from <span className="t-meta">(optional)</span></span><input className="input" value={store} placeholder="noon" onChange={(e) => setStore(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Total paid</span>
        <input className="input" inputMode="decimal" value={total} placeholder={itemsSum ? fromMinor(itemsSum, currency) : "0"} onChange={(e) => setTotal(cleanAmount(e.target.value))} required={!itemsSum} />
        {itemsSum > 0 && !total && <span className="t-meta">Leave empty to use the items&apos; total ({formatMoney(itemsSum, currency)}).</span>}
      </label>

      <fieldset className="grid gap-2">
        <legend className="label mb-1">What you got <span className="t-meta">(optional)</span></legend>
        <datalist id="bk-supplies">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        {items.map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2 items-center">
            <input className="input" list="bk-supplies" aria-label={`Item ${i + 1}`} placeholder="Flour, cream cheese…" value={x.name} onChange={(e) => setItems(items.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} />
            <input className="input text-right" inputMode="decimal" aria-label={`Item ${i + 1} cost`} placeholder="Cost" value={x.cost} onChange={(e) => setItems(items.map((y, k) => (k === i ? { ...y, cost: cleanAmount(e.target.value) } : y)))} />
            <button type="button" className="icon-ghost" aria-label={`Remove item ${i + 1}`} onClick={() => setItems(items.filter((_, k) => k !== i))}><Icon name="close" size={15} /></button>
          </div>
        ))}
        <button type="button" className="btn btn-sm justify-self-start" onClick={() => setItems([...items, { name: "", cost: "" }])}>+ Add item</button>
      </fieldset>

      <div className="field">
        <span className="label">Receipt screenshots <span className="t-meta">(optional)</span></span>
        {initial?.files.length ? (
          <ul className="bk-files">{initial.files.map((f) => (
            <li key={f.id}><a href={`/api/bakem/receipt/${f.id}?view=1`} target="_blank" rel="noopener">{f.filename}</a>
              <button type="button" className="icon-ghost" aria-label={`Remove ${f.filename}`} onClick={() => removeReceipt(f.id, f.filename)}><Icon name="close" size={14} /></button></li>
          ))}</ul>
        ) : null}
        {files.length > 0 && <ul className="bk-files">{files.map((f, i) => (
          <li key={i}><span>{f.name}</span><button type="button" className="icon-ghost" aria-label={`Don't add ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))}><Icon name="close" size={14} /></button></li>
        ))}</ul>}
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
        <button type="button" className="btn btn-sm justify-self-start" onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} />Add screenshots</button>
      </div>

      <label className="field"><span className="label">Note <span className="t-meta">(optional)</span></span><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Enough flour for 3 orders" /></label>

      {error && <p role="alert" className="error">{error}</p>}
      <div className="form-foot">
        {initial && <button type="button" className="trash-btn" aria-label="Delete this grocery run" title="Delete" onClick={del}><Icon name="trash" size={18} /></button>}
        <button className="btn flex-1 btn-primary" style={{ minHeight: 48 }} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

/* ───────────── Menu prices: one list, one Save ───────────── */

export function PriceList({ menu, currency }: { menu: (MenuItem & { active: boolean })[]; currency: string }) {
  const { busy, error, run } = useSave();
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(menu.map((m) => [m.id, m.priceMinor ? fromMinor(m.priceMinor, currency) : ""])));
  const dirty = menu.some((m) => (m.priceMinor ? fromMinor(m.priceMinor, currency) : "") !== prices[m.id]);
  const products = [...new Set(menu.map((m) => m.product))];
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(() => api("/api/ops/bakem.menu.prices", { currency, prices: menu.map((m) => ({ id: m.id, price: prices[m.id] || null })) })); }}>
      {products.map((p) => {
        const items = menu.filter((m) => m.product === p);
        const priced = items.filter((m) => m.active && m.priceMinor).map((m) => m.priceMinor!);
        return (
        <details key={p} className="panel px-4 py-3 bk-prod">
          <summary className="bk-prod-sum">
            <span className="t-h3">{p}</span>
            <span className="t-meta">{items.length > 1 ? `${items.length} options · ` : ""}{priced.length ? (items.length > 1 ? `from ${formatMoney(Math.min(...priced), currency)}` : formatMoney(priced[0], currency)) : "no price"}</span>
          </summary>
          <ul className="list mt-2">
            {menu.filter((m) => m.product === p).map((m) => (
              <li key={m.id} className="bk-price-row" style={{ opacity: m.active ? 1 : 0.5 }}>
                <label htmlFor={`price-${m.id}`} className="t-small min-w-0">{m.variant ?? m.product}{!m.active && " (off the menu)"}</label>
                <input id={`price-${m.id}`} className="input text-right" inputMode="decimal" placeholder="Price" value={prices[m.id]} onChange={(e) => setPrices({ ...prices, [m.id]: cleanAmount(e.target.value) })} />
              </li>
            ))}
          </ul>
        </details>
        );
      })}
      {error && <p role="alert" className="error">{error}</p>}
      {dirty && <div className="flex justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save prices"}</button></div>}
    </form>
  );
}

/* ───────────── Tabs ───────────── */

export function BakemTabs({ tabs, start }: { tabs: { key: string; label: string; count?: number; body: React.ReactNode }[]; start?: string }) {
  const [tab, setTab] = useState(start && tabs.some((t) => t.key === start) ? start : tabs[0].key);
  // On a phone the tab row scrolls: keep the chosen tab in view.
  useEffect(() => { document.getElementById(`bt-${tab}`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [tab]);
  return (
    <div className="grid gap-5 min-w-0" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div className="seg-tabs bk-tabs" role="tablist" aria-label="bake^m">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`bt-${t.key}`} aria-selected={tab === t.key} aria-controls={`bp-${t.key}`} onClick={() => setTab(t.key)}>
            {t.label}{t.count ? <span className="tab-count">{t.count}</span> : null}
          </button>
        ))}
      </div>
      {tabs.map((t) => <div key={t.key} id={`bp-${t.key}`} role="tabpanel" aria-labelledby={`bt-${t.key}`} hidden={tab !== t.key}>{t.body}</div>)}
    </div>
  );
}

/* ───────────── Currency for bake^m ───────────── */

export function CurrencyPicker({ value, options }: { value: string; options: string[] }) {
  const router = useRouter();
  const change = async (c: string) => {
    if (c === value) return;
    if (!(await askConfirm(`Use ${c} for bake^m?`, { note: `Your prices, grocery runs and orders keep their numbers, now in ${c}.` }))) return;
    try { await api("/api/ops/bakem.currency.set", { currency: c }); toast(`bake^m now uses ${c}`); router.refresh(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <div className="flex items-center gap-2">
      <span className="t-small text-ink-2">Currency</span>
      <Dropdown size="sm" ariaLabel="bake^m currency" value={value} options={options.map((c) => ({ value: c, label: c }))} onChange={change} />
    </div>
  );
}
