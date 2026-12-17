"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, toast } from "@/components/api";
import { askConfirmFor } from "@/components/ConfirmDialog";
import { formatMoney } from "@/lib/money";
import type { DeliveryCard, UpcomingCard } from "@/server/bakem-delivery";

type State = { list: DeliveryCard[]; upcoming: UpcomingCard[]; deliveredToday: number; ordersEver: number; hasStart: boolean };

export function DeliveriesClient() {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; house: string | null } | null>(null);
  const pos = useRef<[number, number] | null>(null);

  const load = useCallback(async () => {
    const q = pos.current ? `?lat=${pos.current[0]}&lng=${pos.current[1]}` : "";
    try {
      const r = await fetch(`/api/bakem/deliveries${q}`, { cache: "no-store" });
      if (r.ok) setS(await r.json());
    } catch { /* offline: keep what's shown */ }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 30_000);
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    // Where the phone is, so the order starts from here (only if he allows it).
    let watch: number | null = null;
    if ("geolocation" in navigator) {
      watch = navigator.geolocation.watchPosition((p) => {
        const first = !pos.current;
        pos.current = [p.coords.latitude, p.coords.longitude];
        if (first) load();
      }, () => {}, { enableHighAccuracy: false, maximumAge: 60_000 });
    }
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onShow); if (watch !== null) navigator.geolocation.clearWatch(watch); };
  }, [load]);

  const act = async (c: Pick<DeliveryCard, "id" | "house">, action: "done" | "undone" | "cash" | "nocash") => {
    setBusy(c.id);
    try {
      await api("/api/bakem/deliveries", { id: c.id, action });
      if (action === "done") setUndo({ id: c.id, house: c.house });
      if (action === "undone") setUndo(null);
      await load();
    } catch (e) { toast(e instanceof Error ? e.message : "Couldn't save", "error"); }
    finally { setBusy(null); }
  };

  if (!s) return <p className="t-meta">Loading…</p>;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <div className="tile min-h-0"><p className="t-small text-ink-2">To go today</p><p className="t-num text-[1.6rem] mt-1">{s.list.length}</p></div>
        <div className="tile min-h-0"><p className="t-small text-ink-2">Done today</p><p className="t-num text-[1.6rem] mt-1">{s.deliveredToday}</p></div>
        <div className="tile min-h-0"><p className="t-small text-ink-2">Orders since start</p><p className="t-num text-[1.6rem] mt-1">{s.ordersEver}</p></div>
      </div>

      {undo && (
        <div className="panel p-3 flex items-center justify-between gap-3">
          <span className="t-small">House {undo.house ?? "—"} marked done.</span>
          <button className="btn btn-sm btn-ghost" onClick={() => act(undo, "undone")}>Undo</button>
        </div>
      )}

      {s.list.length === 0 ? <p className="panel p-5 t-small text-ink-2">No deliveries left today. New ones appear here by themselves.</p> : (
        <ol className="grid gap-3" aria-label="Deliveries, in order">
          {s.list.map((c, i) => {
            const paid = c.payment === "paid";
            return (
              <li key={c.id} className={`panel p-4 dl-card${i === 0 ? " dl-next" : ""}`}>
                <div className="flex items-start gap-3">
                  <span className="dl-num" aria-hidden>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="dl-house">House {c.house || "—"} {c.ready ? <span className="chip chip-pine align-middle">Ready</span> : <span className="chip align-middle">Being packed</span>}</p>
                    {c.location
                      ? <a className="dl-map" href={c.location} target="_blank" rel="noopener">Open in Google Maps</a>
                      : <p className="t-meta">No location — ask the customer</p>}
                    {c.window && <p className={`t-meta mt-1${c.late ? " dl-late" : ""}`}>{c.late ? "Late · " : ""}{c.window}</p>}
                    <p className="mt-2">
                      {paid ? <span className="chip chip-pine">{c.cash ? "Cash collected" : "Paid"}</span>
                        : <span className="chip chip-rust">Collect {formatMoney(c.amountMinor, c.currency)}</span>}
                    </p>
                  </div>
                  <button className="btn btn-primary dl-done" disabled={busy === c.id} onClick={() => act(c, "done")}>Done</button>
                </div>
                {!paid && <button className="btn btn-sm mt-3" disabled={busy === c.id} onClick={() => act(c, "cash")}>Cash collected</button>}
                {c.cash && <button className="btn btn-sm btn-ghost mt-3" disabled={busy === c.id} onClick={() => act(c, "nocash")}>Undo cash</button>}
              </li>
            );
          })}
        </ol>
      )}
      {s.upcoming.length > 0 && (
        <section className="grid gap-3" aria-labelledby="dl-up">
          <h2 id="dl-up" className="t-h3">Coming up</h2>
          <ul className="grid gap-3">
            {s.upcoming.map((c) => (
              <li key={c.id} className="panel p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="t-small font-semibold">{c.day}{c.window ? ` · ${c.window}` : ""}</p>
                    <p className="dl-house">House {c.house || "—"}</p>
                    {c.location
                      ? <a className="dl-map" href={c.location} target="_blank" rel="noopener">Open in Google Maps</a>
                      : <p className="t-meta">No location — ask the customer</p>}
                    <p className="mt-2">{c.payment === "paid" ? <span className="chip chip-pine">Paid</span> : <span className="chip chip-rust">Collect {formatMoney(c.amountMinor, c.currency)}</span>}</p>
                  </div>
                  <button className="btn dl-done" disabled={busy === c.id} onClick={async () => {
                    if (await askConfirmFor(`This order is due ${c.day === "Tomorrow" ? "tomorrow" : c.day}. Already delivered to house ${c.house || "—"}?`)) act(c, "done");
                  }}>Done</button>
                </div>
                {c.payment !== "paid" && <button className="btn btn-sm mt-3" disabled={busy === c.id} onClick={() => act(c, "cash")}>Cash collected</button>}
              </li>
            ))}
          </ul>
          <p className="t-meta">These move into your list on the day.</p>
        </section>
      )}
      {!s.hasStart && s.list.length > 1 && <p className="t-meta">Turn on location for this site to get the order from where you are.</p>}
    </>
  );
}
