import { moneyOutlook, type Owner } from "@/server/queries";
import { formatMoney } from "@/lib/money";
import { monthLabel } from "@/lib/shares";

/** "Saved by next December": shares (with planned top-ups), their rent from now on, and savings goals (with their plans). One card per currency. */
export async function MoneyOutlook({ o }: { o: Owner }) {
  const x = await moneyOutlook(o);
  if (!x.totals.length) return null;
  const when = monthLabel(x.until, "long");
  return (
    <div className="grid gap-4">
      {x.totals.map((t) => (
        <section key={t.currency} className="panel outlook p-4 sm:p-5" aria-label={`Saved by ${when} (${t.currency})`}>
          <div className="outlook-head">
            <div>
              <p className="t-small text-ink-2">Saved by {when}</p>
              <p className="t-num outlook-total">{formatMoney(t.totalByMinor, t.currency)}</p>
            </div>
            <p className="t-small text-ink-2 text-right">Now<br /><span className="t-num outlook-now">{formatMoney(t.totalNowMinor, t.currency)}</span></p>
          </div>
          <ul className="list mt-3">
            {t.lines.filter((l) => l.byMinor > 0 || l.nowMinor > 0).map((l) => (
              <li key={l.label} className="py-2 flex justify-between gap-3 t-small"><span>{l.label}</span><span className="t-num">{formatMoney(l.byMinor, t.currency)}</span></li>
            ))}
          </ul>
          <p className="t-meta mt-2">If you stick to your planned monthly amounts.</p>
        </section>
      ))}
    </div>
  );
}
