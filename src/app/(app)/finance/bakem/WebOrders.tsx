"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, toast } from "@/components/api";
import { askConfirmFor } from "@/components/ConfirmDialog";
import { formatMoney } from "@/lib/money";
import { driverMessage } from "@/lib/bakem-web";
import type { WebOrderView, PaymentView } from "@/server/bakem-web";

function useOp() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, op: string, input: unknown, confirm?: string) => {
    if (confirm && !(await askConfirmFor(confirm))) return;
    setBusy(key);
    try { const r = await api<{ message?: string }>(`/api/ops/${op}`, input); toast(r.message ?? "Saved"); router.refresh(); }
    catch (e) { toast(e instanceof Error ? e.message : "Couldn't save", "error"); }
    finally { setBusy(null); }
  };
  return { busy, run };
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const PAY_LABEL: Record<string, [string, string]> = { paid: ["Paid", "chip chip-pine"], cod: ["Pays on delivery", "chip chip-mustard"], unpaid: ["Not paid yet", "chip"] };

export function WebOrders({ orders, payments }: { orders: WebOrderView[]; payments: PaymentView[] }) {
  const { busy, run } = useOp();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const open = orders.filter((o) => o.payment !== "paid");
  if (!orders.length && !payments.length) return null;

  const toDriver = (o: WebOrderView) => {
    const text = driverMessage(o);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <section className="mb-8 grid gap-3" aria-label="Website orders">
      {payments.map((p) => (
        <div key={p.id} className="panel p-4 bk-pay">
          <p className="font-semibold">{p.amountMinor !== null ? formatMoney(p.amountMinor, p.currency) : "Money"} received{p.sender ? <> from <span className="whitespace-nowrap">{p.sender}</span></> : ""} <span className="t-meta font-normal">· {ago(p.createdAt)}</span></p>
          {p.guess ? (
            <p className="t-small text-ink-2 mt-1">Looks like <b>{p.guess.customer}</b>&apos;s order ({formatMoney(p.guess.totalMinor, p.currency)}) — matched by {p.guess.by === "name" ? "name" : "amount"}.</p>
          ) : <p className="t-small text-ink-2 mt-1">No order matches yet. Pick one below, or dismiss it.</p>}
          {!p.sender && p.amountMinor === null && p.text && <p className="t-meta mt-1 line-clamp-3">{p.text}</p>}
          <div className="flex flex-wrap gap-2 mt-3 items-center">
            {p.guess && <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run(p.id, "bakem.web.payment", { id: p.guess!.orderId, payment: "paid", paymentId: p.id })}>Mark {p.guess.customer} paid</button>}
            {open.length > 0 && (
              <>
                <select className="select input-sm max-w-[14rem]" aria-label="Which order is this for?" value={pick[p.id] ?? ""} onChange={(e) => setPick({ ...pick, [p.id]: e.target.value })}>
                  <option value="">{p.guess ? "A different order…" : "Which order?"}</option>
                  {open.filter((o) => o.id !== p.guess?.orderId).map((o) => <option key={o.id} value={o.id}>{o.customer} · {formatMoney(o.totalMinor, o.currency)}</option>)}
                </select>
                {pick[p.id] && <button className="btn btn-sm" disabled={!!busy} onClick={() => run(p.id, "bakem.web.payment", { id: pick[p.id], payment: "paid", paymentId: p.id })}>Mark paid</button>}
              </>
            )}
            <button className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => run(p.id, "bakem.payment.ignore", { id: p.id })}>Dismiss</button>
          </div>
        </div>
      ))}

      {orders.map((o) => {
        const pending = o.status === "pending";
        const [payTxt, payCls] = PAY_LABEL[o.payment] ?? PAY_LABEL.unpaid;
        return (
          <div key={o.id} className={`panel p-4 bk-web${pending ? " bk-web-wait" : ""}`}>
            <div className="flex justify-between gap-3 items-start">
              <div className="min-w-0">
                <p className="font-semibold">{o.customer} <span className="t-meta font-normal">· website · {ago(o.createdAt)}</span></p>
                <p className="t-small text-ink-2">{o.lines.map((l) => `${l.qty} × ${l.label}`).join(", ")}</p>
                <p className="t-meta mt-1">{[o.due && `Deliver by ${o.due}`, o.house && `House ${o.house}`, o.notes].filter(Boolean).join(" · ")}</p>
              </div>
              <span className="t-num shrink-0">{formatMoney(o.totalMinor, o.currency)}{o.priceTbc && <span className="t-meta block text-right">+ TBC</span>}</span>
            </div>
            <div className="flex flex-wrap gap-2 mt-3 items-center">
              <span className={pending ? "chip chip-rust" : "chip chip-fill"}>{pending ? "Waiting for you" : "Approved · in revenue"}</span>
              <span className={payCls}>{payTxt}</span>
              {o.location && <a className="chip" href={o.location} target="_blank" rel="noopener">Map</a>}
            </div>
            <div className="flex flex-wrap gap-2 mt-3 items-center">
              {pending && o.priceTbc && (
                <input className="input input-sm w-28" inputMode="decimal" placeholder="Final total" aria-label="Final total"
                  value={amounts[o.id] ?? ""} onChange={(e) => setAmounts({ ...amounts, [o.id]: e.target.value.replace(/[^\d.]/g, "") })} />
              )}
              {pending && <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run(o.id, "bakem.web.approve", { id: o.id, amount: amounts[o.id] || null })}>{busy === o.id ? "Saving…" : "Approve"}</button>}
              {o.payment !== "paid" && <button className="btn btn-sm" disabled={!!busy} onClick={() => run(o.id, "bakem.web.payment", { id: o.id, payment: "paid" })}>Mark paid</button>}
              {o.payment !== "cod" && <button className="btn btn-sm" disabled={!!busy} onClick={() => run(o.id, "bakem.web.payment", { id: o.id, payment: o.payment === "paid" ? "unpaid" : "cod" }, o.payment === "paid" ? "Mark this order as not paid?" : undefined)}>{o.payment === "paid" ? "Undo paid" : "Needs payment"}</button>}
              <button className="btn btn-sm" onClick={() => toDriver(o)}>Send to driver</button>
              {pending && <button className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => run(o.id, "bakem.web.reject", { id: o.id }, `Reject ${o.customer}'s order? It won't count as revenue.`)}>Reject</button>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** Where the iPhone Shortcut sends STC Pay texts, and the key it uses. */
export function SmsSetup({ url, keyValue }: { url: string; keyValue: string }) {
  const { busy, run } = useOp();
  const copy = (v: string) => navigator.clipboard?.writeText(v).then(() => toast("Copied"), () => toast("Couldn't copy", "error"));
  return (
    <details className="panel p-4 mt-6">
      <summary className="font-semibold cursor-pointer">STC Pay → bake^m (iPhone Shortcut)</summary>
      <ol className="t-small text-ink-2 mt-3 grid gap-1.5 list-decimal pl-5">
        <li>Shortcuts app → Automation → + → <b>Message</b>. Sender: STC Pay. Message contains: (leave empty, or a word every STC Pay transfer text has). Choose <b>Run Immediately</b>.</li>
        <li>Add the action <b>Get Contents of URL</b>. URL: the one below. Method: POST. Request body: JSON with two text fields — <code>key</code> = the key below, <code>text</code> = <i>Shortcut Input → Message</i>.</li>
        <li>Done. Each STC Pay text now shows up here with the order it most likely pays for.</li>
      </ol>
      <div className="grid gap-2 mt-3">
        <button className="btn btn-sm justify-self-start" onClick={() => copy(url)}>Copy URL</button>
        <code className="t-meta break-all">{url}</code>
        <button className="btn btn-sm justify-self-start" onClick={() => copy(keyValue)}>Copy key</button>
        <button className="btn btn-sm btn-ghost justify-self-start" disabled={!!busy} onClick={() => run("rot", "bakem.sms.rotate", {}, "Make a new key? The Shortcut stops working until you paste the new one in.")}>Make a new key</button>
      </div>
    </details>
  );
}
