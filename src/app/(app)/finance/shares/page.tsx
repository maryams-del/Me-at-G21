import { pageOwner, sharesState } from "@/server/queries";
import { SpaceHeader } from "@/components/SpaceHeader";
import { PageAddProvider, PageAddButton, PageAddPanel } from "@/components/PageAdd";
import { Empty } from "@/components/ui";
import { OpForm, OpButton, ItemRow, type FieldDef } from "@/components/OpForm";
import { MoneyOutlook } from "@/components/MoneyOutlook";
import { currencyField } from "@/components/fields";
import { formatMoney, fromMinor } from "@/lib/money";
import { todayLocal } from "@/lib/time";
import { fmtDate } from "@/lib/format";
import { monthLabel, monthOf } from "@/lib/shares";

const shareFields = (cur: string): FieldDef[] => [
  { name: "name", label: "What is it?", required: true, placeholder: "Truck" },
  { name: "totalCost", label: "Total cost", type: "amount", required: true, placeholder: "30000" },
  { name: "monthlyRent", label: "Rent it earns a month (all owners)", type: "amount", required: true, placeholder: "1200" },
  { name: "targetMonthly", label: "My goal: what I want to get each month", type: "amount", nullable: true, placeholder: "1000" },
  { name: "payoutsStart", label: "Rent starts (any day in that month)", type: "date", required: true },
  { name: "plannedMonthly", label: "I plan to put in each month", type: "amount", nullable: true, help: "Only used for the forecast." },
  currencyField(cur),
  { name: "notes", label: "Note", type: "textarea", nullable: true },
];

export default async function SharesPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const sp = await searchParams;
  const o = await pageOwner();
  const rows = await sharesState(o);
  const today = todayLocal(o.timezone);
  const nextJan = `${+today.slice(0, 4) + (today.slice(5, 7) === "01" ? 0 : 1)}-01-01`;

  return (
    <>
      <PageAddProvider initialOpen={sp.add === "1" ? (rows.length ? "topup" : "new") : null}>
        <SpaceHeader href="/finance/shares">
          <PageAddButton label="Add" choices={[...(rows.length ? [{ key: "topup", label: "Put money in" }] : []), { key: "new", label: "New shares" }]} />
        </SpaceHeader>
        {rows.length > 0 && (
          <PageAddPanel id="topup" title="Put money in">
            <OpForm op="investment.topup" submitLabel="Save" initial={{ onDate: today, investmentId: rows[0].inv.id }} fields={[
              ...(rows.length > 1 ? [{ name: "investmentId", label: "Into", type: "select" as const, required: true, options: rows.map((r) => ({ value: r.inv.id, label: r.inv.name })) }] : []),
              { name: "amount", label: "Amount", type: "amount", required: true },
              { name: "onDate", label: "Date", type: "date", required: true },
              { name: "notes", label: "Note", nullable: true },
            ]} fixed={rows.length === 1 ? { investmentId: rows[0].inv.id } : {}} />
          </PageAddPanel>
        )}
        <PageAddPanel id="new" title="New shares">
          <OpForm op="investment.create" submitLabel="Save" initial={{ currency: o.defaultCurrency, payoutsStart: nextJan, openingDate: today }}
            fields={[...shareFields(o.defaultCurrency).slice(0, 5),
              { name: "openingAmount", label: "Putting in now", type: "amount", nullable: true, placeholder: "10000" },
              ...shareFields(o.defaultCurrency).slice(5)]} />
        </PageAddPanel>
      </PageAddProvider>
      <div className="mb-6" />

      {rows.length === 0 && <Empty>Nothing here yet. Tap + to add what you&apos;re buying shares in, like a truck that earns rent.</Empty>}

      <div className="grid gap-6">
        {rows.map(({ inv, contribs, summary: s }) => {
          const cur = inv.currency;
          const pct = s.capMinor > 0 ? Math.min(100, Math.floor((s.investedMinor / s.capMinor) * 100)) : 0;
          const started = monthOf(today) >= monthOf(inv.payoutsStart);
          const horizon = monthLabel(s.byHorizon.month, "long");
          const shown = s.months.filter((m) => m.month >= monthOf(today));
          return (
            <article key={inv.id} className="grid gap-5">
              <div className="panel p-4 sm:p-5">
                <ItemRow name={inv.name}
                  head={<><h2 className="t-h2">{inv.name}</h2>
                    <p className="t-small text-ink-2">{formatMoney(inv.totalCostMinor, cur)} · earns {formatMoney(inv.monthlyRentMinor, cur)} a month</p></>}
                  edit={<OpForm op="investment.update" fixed={{ id: inv.id }} compact submitLabel="Save" fields={shareFields(cur)}
                    initial={{ ...inv, totalCost: fromMinor(inv.totalCostMinor, cur), monthlyRent: fromMinor(inv.monthlyRentMinor, cur),
                      targetMonthly: inv.targetMonthlyMinor ? fromMinor(inv.targetMonthlyMinor, cur) : "", plannedMonthly: inv.plannedMonthlyMinor ? fromMinor(inv.plannedMonthlyMinor, cur) : "" }}
                    deleteAction={{ op: "investment.delete", input: { id: inv.id }, confirm: `Delete “${inv.name}” and its history?`, note: "You can undo this from Recently deleted for 30 days." }} />} />

                <div className="money-tiles mt-4">
                  <div className="tile slate min-h-0">
                    <p className="t-small">{started ? "You get this month" : `You'll get from ${monthLabel(monthOf(inv.payoutsStart), "long")}`}</p>
                    <p className="t-num text-[1.9rem] md:text-[2.4rem] mt-2">{formatMoney(started ? s.thisMonthPayoutMinor : s.monthlyNowMinor, cur)}</p>
                  </div>
                  <div className="tile min-h-0">
                    <p className="t-small text-ink-2">You&apos;ve put in</p>
                    <p className="t-num text-[1.9rem] md:text-[2.4rem] mt-2">{formatMoney(s.investedMinor, cur)}</p>
                    <p className="t-meta mt-1">{s.ownedPct}% of the {inv.name.toLowerCase()}</p>
                  </div>
                </div>

                {inv.targetMonthlyMinor ? (
                  <div className="mt-5 grid gap-1">
                    <div className="flex justify-between items-end gap-3 t-small">
                      <span>Goal: {formatMoney(inv.targetMonthlyMinor, cur)} a month</span>
                      <span className="text-ink-2">{formatMoney(s.investedMinor, cur)} of {formatMoney(s.capMinor, cur)}</span>
                    </div>
                    <div className="bar" style={{ height: 12 }}><i style={{ width: `${pct}%` }} /></div>
                    <p className="t-meta">{s.toGoMinor === 0 ? "Goal reached" : `${formatMoney(s.toGoMinor, cur)} to go`}
                      {s.toGoMinor > 0 && (s.targetReachedMonth ? ` · at your plan you'll get there in ${monthLabel(s.targetReachedMonth, "long")}` : inv.plannedMonthlyMinor ? "" : " · add a monthly plan to see when you'll get there")}</p>
                  </div>
                ) : null}
              </div>

              <div className="panel p-4 sm:p-5">
                <div className="money-tiles">
                  <div className="tile mustard min-h-0"><p className="t-small">Rent you&apos;ll get till {horizon}</p><p className="t-num text-[1.6rem] md:text-[2rem] mt-2">{formatMoney(s.byHorizon.payoutsMinor, cur)}</p></div>
                  <div className="tile min-h-0"><p className="t-small text-ink-2">Monthly by {horizon}</p><p className="t-num text-[1.6rem] md:text-[2rem] mt-2">{formatMoney(s.byHorizon.monthlyMinor, cur)}</p></div>
                </div>
                <h3 className="t-h3 mt-5 mb-2">Month by month</h3>
                <div className="share-table" role="table" aria-label={`${inv.name}: month by month`}>
                  <div role="row" className="share-row share-row-head t-meta"><span role="columnheader">Month</span><span role="columnheader">Put in</span><span role="columnheader">Total in</span><span role="columnheader">You get</span></div>
                  {shown.map((m) => (
                    <div role="row" key={m.month} className={`share-row t-small${m.planned ? " planned" : ""}`}>
                      <span role="cell">{monthLabel(m.month)}</span>
                      <span role="cell">{m.topUpMinor ? `+${formatMoney(m.topUpMinor, cur)}` : "—"}</span>
                      <span role="cell">{formatMoney(m.investedMinor, cur)}</span>
                      <span role="cell" className="t-num">{m.payoutMinor ? formatMoney(m.payoutMinor, cur) : "—"}</span>
                    </div>
                  ))}
                </div>
                <p className="t-meta mt-2">{inv.plannedMonthlyMinor ? `Faded months use your plan of ${formatMoney(inv.plannedMonthlyMinor, cur)} a month.` : "Faded months assume you put nothing more in."}</p>
              </div>

              <div className="panel p-4 sm:p-5">
                <h3 className="t-h3 mb-2">Money put in</h3>
                {contribs.length === 0 ? <p className="t-meta">Nothing yet.</p> : (
                  <ul className="list">
                    {contribs.map((c) => (
                      <li key={c.id} className="py-2" style={{ opacity: c.voidedAt ? 0.5 : 1 }}>
                        <ItemRow name="this top-up"
                          head={<p className="t-small" style={{ textDecoration: c.voidedAt ? "line-through" : undefined }}>{fmtDate(c.onDate)}{c.notes ? ` · ${c.notes}` : ""}</p>}
                          aside={<span className="t-small t-num" style={{ textDecoration: c.voidedAt ? "line-through" : undefined }}>{formatMoney(c.amountMinor, cur)}</span>}
                          edit={c.voidedAt ? <p className="t-small">Removed {fmtDate(c.voidedAt.toISOString().slice(0, 10))}.</p> : (
                            <div className="grid gap-3"><p className="t-small">Put in by mistake? Remove it and it stops counting (it stays here, crossed out).</p>
                              <OpButton op="investment.topup.void" input={{ id: c.id }} label="Remove this top-up" className="btn btn-sm" confirmText={`Remove ${formatMoney(c.amountMinor, cur)} from ${fmtDate(c.onDate)}?`} /></div>
                          )} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {rows.length > 0 && <div className="mt-6"><MoneyOutlook o={o} /></div>}
    </>
  );
}
