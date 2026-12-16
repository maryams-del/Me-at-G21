"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, toast } from "@/components/api";
import { askConfirmFor } from "@/components/ConfirmDialog";
import { formatMoney } from "@/lib/money";
import { acceptMessage, declineMessage, waLink, fill, MESSAGE_KEYS, MESSAGE_INFO, DEFAULT_MESSAGES, type MatchReason, type MessageTemplates, type MessageKey } from "@/lib/bakem-web";
import type { WebOrderView, PaymentView } from "@/server/bakem-web";
import type { QueueCard } from "@/server/bakem-delivery";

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

const REASON: Record<MatchReason, string> = { payer: "Matches previously paid account", name: "Name matches", amount: "Amount matches" };
const openWhatsApp = (text: string, phone: string | null) => window.open(waLink(phone, text), "_blank", "noopener");

export function WebOrders({ orders, payments, templates }: { orders: WebOrderView[]; payments: PaymentView[]; templates: MessageTemplates }) {
  const { busy, run } = useOp();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const [declining, setDeclining] = useState<string | null>(null);
  const open = orders.filter((o) => o.payment !== "paid");
  if (!orders.length && !payments.length) return null;

  // WhatsApp opens straight from the tap (phones block it after a wait); the save runs alongside.
  const approve = (o: WebOrderView) => {
    const final = o.priceTbc && amounts[o.id] ? Math.round(Number(amounts[o.id]) * 100) : o.totalMinor;
    openWhatsApp(acceptMessage({ ...o, totalMinor: final }, templates), o.phone);
    run(o.id, "bakem.web.approve", { id: o.id, amount: amounts[o.id] || null });
  };
  const decline = (o: WebOrderView) => {
    setDeclining(null);
    openWhatsApp(declineMessage(o, templates), o.phone);
    run(o.id, "bakem.web.reject", { id: o.id });
  };

  return (
    <section className="grid gap-3 min-w-0" style={{ gridTemplateColumns: "minmax(0, 1fr)" }} aria-label="Website orders">
      {payments.map((p) => (
        <div key={p.id} className="panel p-4 bk-pay">
          <p className="font-semibold">{p.amountMinor !== null ? formatMoney(p.amountMinor, p.currency) : "Money"} received{p.sender ? <> from <span className="whitespace-nowrap">{p.sender}</span></> : ""} <span className="t-meta font-normal">· {ago(p.createdAt)}</span></p>
          {!p.sender && p.amountMinor === null && p.text && <p className="t-meta mt-1 line-clamp-3">{p.text}</p>}
          {p.candidates.length > 0 ? (
            <>
              <p className="t-small text-ink-2 mt-1">{p.candidates.length === 1 ? "This order matches:" : `${p.candidates.length} orders match — pick the right one:`}</p>
              <ul className="grid gap-2 mt-2">
                {p.candidates.map((c) => (
                  <li key={c.orderId} className="bk-cand">
                    <div className="min-w-0">
                      <p className="t-small font-semibold">{c.customer} · {formatMoney(c.totalMinor, p.currency)}</p>
                      <p className="flex flex-wrap gap-1 mt-1">{c.reasons.map((r) => <span key={r} className={r === "payer" ? "chip chip-pine" : "chip chip-fill"}>{REASON[r]}</span>)}</p>
                    </div>
                    <button className="btn btn-sm btn-primary shrink-0" disabled={!!busy} onClick={() => run(p.id, "bakem.web.payment", { id: c.orderId, payment: "paid", paymentId: p.id })}>Mark paid</button>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="t-small text-ink-2 mt-1">No order matches by name or amount. Pick one below, or dismiss it.</p>}
          <div className="flex flex-wrap gap-2 mt-3 items-center">
            {open.length > 0 && (
              <>
                <select className="select input-sm max-w-[14rem]" aria-label="Which order is this for?" value={pick[p.id] ?? ""} onChange={(e) => setPick({ ...pick, [p.id]: e.target.value })}>
                  <option value="">{p.candidates.length ? "A different order…" : "Which order?"}</option>
                  {open.filter((o) => !p.candidates.some((c) => c.orderId === o.id)).map((o) => <option key={o.id} value={o.id}>{o.customer} · {formatMoney(o.totalMinor, o.currency)}</option>)}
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
        const paid = o.payment === "paid";
        return (
          <div key={o.id} className={`panel p-4 bk-web${pending ? " bk-web-wait" : ""}`}>
            <div className="flex justify-between gap-3 items-start">
              <div className="min-w-0">
                <p className="font-semibold">{o.customer} <span className={o.pickup ? "chip chip-mustard ml-1" : "chip chip-pine ml-1"}>{o.pickup ? "Pickup" : "Delivery"}</span> <span className="t-meta font-normal">· {ago(o.createdAt)}</span></p>
                <p className="t-small text-ink-2">{o.lines.map((l) => `${l.qty} × ${l.label}`).join(", ")}</p>
              </div>
              <span className="t-num shrink-0">{formatMoney(o.totalMinor, o.currency)}{o.priceTbc && <span className="t-meta block text-right">+ TBC</span>}</span>
            </div>
            {pending ? (
              declining === o.id ? (
                <div className="flex flex-wrap gap-2 mt-3 items-center">
                  <span className="t-small">Decline {o.customer}&apos;s order and message them?</span>
                  <button className="btn btn-sm btn-danger" disabled={!!busy} onClick={() => decline(o)}>Decline</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setDeclining(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 mt-3 items-center">
                  {o.priceTbc && (
                    <input className="input input-sm w-28" inputMode="decimal" placeholder="Final total" aria-label="Final total"
                      value={amounts[o.id] ?? ""} onChange={(e) => setAmounts({ ...amounts, [o.id]: e.target.value.replace(/[^\d.]/g, "") })} />
                  )}
                  <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => approve(o)}>{busy === o.id ? "Saving…" : "Approve"}</button>
                  <button className="btn btn-sm" disabled={!!busy} onClick={() => setDeclining(o.id)}>Decline</button>
                </div>
              )
            ) : (
              <div className="flex flex-wrap gap-2 mt-3 items-center">
                <span className="chip chip-fill">Approved</span>
                <button className={`btn btn-sm${paid ? " btn-primary" : ""}`} aria-pressed={paid} disabled={!!busy || paid} onClick={() => run(o.id, "bakem.web.payment", { id: o.id, payment: "paid" })}>Paid</button>
                <button className={`btn btn-sm${o.payment === "cod" ? " btn-primary" : ""}`} aria-pressed={o.payment === "cod"} disabled={!!busy || o.payment === "cod"}
                  onClick={() => run(o.id, "bakem.web.payment", { id: o.id, payment: "cod" }, paid ? "Change this order to not paid?" : undefined)}>Not paid</button>
                <button className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => run(o.id, "bakem.web.hide", { id: o.id })}>Done</button>
              </div>
            )}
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
    <details className="panel p-4" open>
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

/** Who drives, and where deliveries start from. */
export function DeliverySetup({ driver, accounts, kitchenSet }: { driver: string | null; accounts: string[]; kitchenSet: boolean }) {
  const { busy, run } = useOp();
  const [loc, setLoc] = useState("");
  const here = () => {
    if (!("geolocation" in navigator)) return toast("This phone can't share its location", "error");
    navigator.geolocation.getCurrentPosition(
      (p) => run("k", "bakem.kitchen.set", { location: `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}` }),
      () => toast("Location is off for this site. Paste a map link instead.", "error"), { enableHighAccuracy: true, timeout: 15000 });
  };
  return (
    <details className="panel p-4" open>
      <summary className="font-semibold cursor-pointer">Deliveries</summary>
      <p className="t-small text-ink-2 mt-2">Approved delivery orders go on the driver&apos;s Deliveries list, in the best order to drive them. Pickups don&apos;t.</p>
      <label className="field mt-3"><span className="label">Driver</span>
        <select className="select" value={driver ?? ""} disabled={!!busy} onChange={(e) => run("d", "bakem.driver.set", { email: e.target.value || null })}>
          <option value="">No driver</option>
          {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {!accounts.length && <span className="t-meta">Invite the driver in Settings first.</span>}
      </label>
      <div className="field mt-3"><span className="label">Kitchen (where deliveries start) {kitchenSet && <span className="chip chip-pine ml-1">Saved</span>}</span>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" disabled={!!busy} onClick={here}>Use my current location</button>
          <input className="input input-sm flex-1 min-w-[12rem]" placeholder="…or paste a Google Maps link" value={loc} onChange={(e) => setLoc(e.target.value)} />
          {loc.trim() && <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run("k", "bakem.kitchen.set", { location: loc })}>Save</button>}
        </div>
      </div>
      <a className="btn btn-sm mt-3 justify-self-start" href="/deliveries">Open the driver&apos;s list</a>
    </details>
  );
}

/**
 * Orders still to make and hand over, soonest first. Orders in the same delivery window sit side by side.
 * Ready → Hisham's Done (deliveries) or Picked up (pickups) moves an order to History.
 */
export function OrderQueue({ groups, templates }: { groups: { key: string; when: string | null; cards: QueueCard[] }[]; templates: MessageTemplates }) {
  const { busy, run } = useOp();
  // Which card has its Edit choices open, and whether she's confirming a decline.
  const [edit, setEdit] = useState<{ id: string; step: "choose" | "decline" } | null>(null);
  const decline = (c: QueueCard) => {
    setEdit(null);
    openWhatsApp(declineMessage({ customer: c.customer || "there", totalMinor: c.amountMinor, currency: c.currency, payment: c.payment }, templates), c.phone);
    run(c.id, "bakem.order.decline", { id: c.id });
  };
  if (!groups.length) return <p className="panel p-5 t-small text-ink-2">Nothing due. Approved orders show up here, soonest first.</p>;
  return (
    <div className="grid gap-5 min-w-0" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      {groups.map((g) => (
        <section className="min-w-0" key={g.key} aria-label={g.when ?? "No time set"}>
          <h3 className="t-label mb-2" style={{ color: "var(--ink-3)" }}>{g.when ?? "No time set"}{g.cards.length > 1 ? ` · ${g.cards.length} orders` : ""}</h3>
          <div className="bk-qrow">
            {g.cards.map((c) => {
              const paid = c.payment === "paid";
              return (
                <article key={c.id} className={`panel p-4 bk-q${c.ready ? " bk-q-ready" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{c.customer || "Order"}</p>
                      <p className="bk-q-house">{c.pickup ? "Pickup" : `House ${c.house || "—"}`}</p>
                    </div>
                    <span className={c.pickup ? "chip chip-mustard" : "chip chip-pine"}>{c.pickup ? "Pickup" : "Delivery"}</span>
                  </div>
                  <ul className="t-small mt-2 grid gap-0.5">{c.lines.map((l, k) => <li key={k}>{l.qty} × {l.label}</li>)}</ul>
                  <p className="mt-2 t-small">{paid ? <><b>Paid</b>{c.cash ? " · cash collected" : ""}</> : <>To pay: <b className="t-num">{formatMoney(c.amountMinor, c.currency)}</b></>}</p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {!c.ready && <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run(c.id, "bakem.order.ready", { id: c.id, ready: true })}>Ready</button>}
                    {c.ready && !c.pickup && <span className="chip chip-fill self-center">Ready · waiting for Hisham</span>}
                    {c.pickup && <button className={`btn btn-sm${c.ready ? " btn-primary" : ""}`} disabled={!!busy} onClick={() => run(c.id, "bakem.order.complete", { id: c.id, done: true })}>Picked up</button>}
                    <span className="bk-paytog" role="group" aria-label="Payment">
                      <button className={paid ? "on" : ""} aria-pressed={paid} disabled={!!busy} onClick={() => !paid && run(c.id, "bakem.order.payment", { id: c.id, payment: "paid" })}>Paid</button>
                      <button className={!paid ? "on" : ""} aria-pressed={!paid} disabled={!!busy} onClick={() => paid && run(c.id, "bakem.order.payment", { id: c.id, payment: "cod" }, "Change this order to not paid?")}>Not paid</button>
                    </span>
                    {c.ready && !c.pickup && <button className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => run(c.id, "bakem.order.complete", { id: c.id, done: true }, "Mark as delivered? (Hisham normally does this.)")}>Delivered</button>}
                    {c.ready && <button className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => run(c.id, "bakem.order.ready", { id: c.id, ready: false })}>Not ready</button>}
                    <button className="btn btn-sm btn-ghost" aria-expanded={edit?.id === c.id} disabled={!!busy} onClick={() => setEdit(edit?.id === c.id ? null : { id: c.id, step: "choose" })}>{edit?.id === c.id ? "Close" : "Edit"}</button>
                  </div>
                  {edit?.id === c.id && (
                    <div className="rule-t mt-3 pt-3 flex flex-wrap gap-2 items-center">
                      {edit.step === "choose" ? (
                        <>
                          <button className="btn btn-sm" disabled={!!busy} onClick={() => setEdit({ id: c.id, step: "decline" })}>Decline order</button>
                          <button className="btn btn-sm btn-danger" disabled={!!busy} onClick={() => run(c.id, "bakem.order.delete", { id: c.id }, `Delete ${c.customer ? `${c.customer}'s` : "this"} order? It leaves your earnings${c.pickup ? "" : " and Hisham's list"}. The customer isn't messaged.`)}>Delete order</button>
                        </>
                      ) : (
                        <>
                          <span className="t-small w-full">Decline {c.customer ? `${c.customer}'s` : "this"} order and message them?{paid ? " They've paid, so the message mentions a refund." : ""}</span>
                          <button className="btn btn-sm btn-danger" disabled={!!busy} onClick={() => decline(c)}>Decline</button>
                          <button className="btn btn-sm btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Ready-made reply for people who order by message: copy, or share straight into WhatsApp. */
export function DmMessage({ text }: { text: string }) {
  const msg = fill(text, {});
  const copy = () => navigator.clipboard?.writeText(msg).then(() => toast("Copied — paste it in the chat"), () => toast("Couldn't copy", "error"));
  return (
    <div className="panel p-4">
      <p className="font-semibold">Reply for orders sent by message</p>
      <p className="t-small text-ink-2 mt-1">When someone orders in your DMs, send them this so they use the website.</p>
      <p className="t-small mt-3 whitespace-pre-line bk-dm">{msg}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <button className="btn btn-sm btn-primary" onClick={copy}>Copy message</button>
        <a className="btn btn-sm" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener">Send in WhatsApp</a>
      </div>
    </div>
  );
}

/** Every ready-made customer message, editable. Saving changes what Approve / Decline / Copy use from then on. */
export function MessagesEditor({ templates }: { templates: MessageTemplates }) {
  const { busy, run } = useOp();
  const [draft, setDraft] = useState<MessageTemplates>(templates);
  const preview = (k: MessageKey) => {
    const sample = { customer: "Sara Khan", lines: [{ label: "Honeycomb bread · Nutella · Round (20 pcs)", qty: 1 }, { label: "Garlic bread · With cheese", qty: 1 }], totalMinor: 11100, currency: "SAR", due: "Today, between 8 and 8:30 pm" };
    if (k === "accept") return acceptMessage({ ...sample, payment: "unpaid" }, draft);
    if (k === "decline") return declineMessage({ ...sample, payment: "paid" }, draft);
    return null;
  };
  return (
    <details className="panel p-4">
      <summary className="font-semibold cursor-pointer">Customer messages</summary>
      <p className="t-small text-ink-2 mt-2">Change the wording any time. Words in {"{curly brackets}"} are filled in for each order, so keep them.</p>
      <div className="grid gap-5 mt-4">
        {MESSAGE_KEYS.map((k) => {
          const changed = draft[k] !== templates[k];
          const custom = templates[k] !== DEFAULT_MESSAGES[k];
          const p = preview(k);
          const sub = MESSAGE_INFO[k].label.startsWith("↳");
          return (
            <div key={k} className={`grid gap-2${sub ? " bk-msg-sub" : ""}`}>
              <label className="label" htmlFor={`msg-${k}`}>{MESSAGE_INFO[k].label}</label>
              {MESSAGE_INFO[k].help && <span className="t-meta -mt-1">{MESSAGE_INFO[k].help}</span>}
              <textarea id={`msg-${k}`} className="textarea" rows={sub ? 2 : Math.min(16, draft[k].split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 32)), 1))} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              <div className="flex flex-wrap gap-2">
                {changed && <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run(k, "bakem.message.set", { key: k, text: draft[k] })}>Save</button>}
                {changed && <button className="btn btn-sm btn-ghost" onClick={() => setDraft({ ...draft, [k]: templates[k] })}>Undo</button>}
                {!changed && custom && <button className="btn btn-sm btn-ghost" disabled={!!busy} onClick={() => { setDraft({ ...draft, [k]: DEFAULT_MESSAGES[k] }); run(k, "bakem.message.set", { key: k, text: null }); }}>Back to default</button>}
              </div>
              {p && <details><summary className="t-meta cursor-pointer">Preview</summary><p className="t-small mt-2 whitespace-pre-line bk-dm">{p}</p></details>}
            </div>
          );
        })}
      </div>
    </details>
  );
}
