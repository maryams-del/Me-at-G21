/**
 * Shares in something that earns a monthly rent (e.g. a truck), in integer minor units.
 *
 *  - Her part of the rent for a month = rent × (what she has put in by the end of that month ÷ total cost).
 *    Money counts from the month it goes in. Nothing is paid before `payoutsStart`.
 *  - A target monthly payout (e.g. 1,000 of the 1,200) means putting in cost × target ÷ rent (e.g. 25,000 of 30,000).
 *  - The forecast adds the planned monthly top-up from next month on, stopping at the target (or the full cost).
 */

export type ShareInput = {
  totalCostMinor: number;
  monthlyRentMinor: number;
  targetMonthlyMinor: number | null;
  payoutsStart: string; // YYYY-MM-DD (any day; the month is what counts)
  plannedMonthlyMinor: number | null;
};
export type Contribution = { onDate: string; amountMinor: number };
export type ForecastMonth = {
  month: string; // YYYY-MM
  investedMinor: number; // put in by the end of this month
  topUpMinor: number; // put in during this month (actual, or planned for future months)
  payoutMinor: number; // her part of the rent for this month
  planned: boolean; // true for months after the current one
};

export const monthOf = (d: string) => d.slice(0, 7);
export function nextMonth(m: string): string {
  const y = +m.slice(0, 4), mo = +m.slice(5, 7);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

/** "Next December": December this year, or December next year if it's already December. */
export function nextDecember(today: string): string {
  const y = +today.slice(0, 4);
  return today.slice(5, 7) === "12" ? `${y + 1}-12` : `${y}-12`;
}

/** What must be put in for a monthly payout of `targetMonthly` (rounded up to a whole unit of money). */
export function investedForPayout(s: Pick<ShareInput, "totalCostMinor" | "monthlyRentMinor">, targetMonthlyMinor: number): number {
  if (s.monthlyRentMinor <= 0) return s.totalCostMinor;
  return Math.min(s.totalCostMinor, Math.ceil((s.totalCostMinor * targetMonthlyMinor) / s.monthlyRentMinor));
}

/** The most she can own: the target if there is one, otherwise the whole thing. */
export function capMinor(s: ShareInput): number {
  return s.targetMonthlyMinor ? investedForPayout(s, s.targetMonthlyMinor) : s.totalCostMinor;
}

export function payoutFor(s: Pick<ShareInput, "totalCostMinor" | "monthlyRentMinor">, investedMinor: number): number {
  if (s.totalCostMinor <= 0) return 0;
  return Math.round((s.monthlyRentMinor * Math.min(investedMinor, s.totalCostMinor)) / s.totalCostMinor);
}

export function investedBy(contribs: Contribution[], month: string): number {
  return contribs.filter((c) => monthOf(c.onDate) <= month).reduce((a, c) => a + c.amountMinor, 0);
}

/**
 * Month-by-month from the first month anything happens (first money in or first payout month)
 * through `until` (YYYY-MM). Past and current months use what was actually put in; later months add the plan.
 */
export function forecast(s: ShareInput, contribs: Contribution[], today: string, until: string): ForecastMonth[] {
  const current = monthOf(today);
  const firstMoney = contribs.length ? contribs.map((c) => monthOf(c.onDate)).sort()[0] : current;
  let m = [firstMoney, monthOf(s.payoutsStart), current].sort()[0];
  const cap = capMinor(s);
  const out: ForecastMonth[] = [];
  let invested = 0;
  for (let guard = 0; m <= until && guard < 600; guard++, m = nextMonth(m)) {
    let topUp: number;
    if (m <= current) {
      topUp = contribs.filter((c) => monthOf(c.onDate) === m).reduce((a, c) => a + c.amountMinor, 0);
    } else {
      topUp = Math.max(0, Math.min(s.plannedMonthlyMinor ?? 0, cap - invested));
    }
    invested += topUp;
    const payout = m >= monthOf(s.payoutsStart) ? payoutFor(s, invested) : 0;
    out.push({ month: m, investedMinor: invested, topUpMinor: topUp, payoutMinor: payout, planned: m > current });
  }
  return out;
}

export type ShareSummary = {
  investedMinor: number; // actually put in so far
  ownedPct: number; // of the whole thing, 0–100 (one decimal)
  thisMonthPayoutMinor: number; // her part of the rent for the current month (0 before payouts start)
  monthlyNowMinor: number; // what her current stake earns a month once payouts run
  capMinor: number; // what she's building up to
  toGoMinor: number;
  targetReachedMonth: string | null; // YYYY-MM, from the plan; null if the plan never gets there
  byHorizon: { month: string; investedMinor: number; payoutsMinor: number; monthlyMinor: number };
  months: ForecastMonth[];
};

export function summarize(s: ShareInput, contribs: Contribution[], today: string, until = nextDecember(today)): ShareSummary {
  const invested = contribs.reduce((a, c) => a + c.amountMinor, 0);
  const cap = capMinor(s);
  const months = forecast(s, contribs, today, until);
  const current = monthOf(today);
  const thisMonth = months.find((x) => x.month === current);
  // When would the plan reach the target? Look up to 50 years ahead.
  let reached: string | null = invested >= cap ? current : null;
  if (!reached && (s.plannedMonthlyMinor ?? 0) > 0) {
    const longRun = forecast(s, contribs, today, `${+today.slice(0, 4) + 50}-12`);
    reached = longRun.find((x) => x.investedMinor >= cap)?.month ?? null;
  }
  const last = months[months.length - 1];
  return {
    investedMinor: invested,
    ownedPct: s.totalCostMinor > 0 ? Math.round((invested / s.totalCostMinor) * 1000) / 10 : 0,
    thisMonthPayoutMinor: thisMonth?.payoutMinor ?? 0,
    monthlyNowMinor: payoutFor(s, invested),
    capMinor: cap,
    toGoMinor: Math.max(0, cap - invested),
    targetReachedMonth: reached,
    byHorizon: {
      month: until,
      investedMinor: last?.investedMinor ?? invested,
      payoutsMinor: months.filter((x) => x.month >= current).reduce((a, x) => a + x.payoutMinor, 0),
      monthlyMinor: last?.payoutMinor ?? 0,
    },
    months,
  };
}

export function monthLabel(m: string, style: "short" | "long" = "short"): string {
  const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1));
  return d.toLocaleDateString("en-GB", { month: style === "short" ? "short" : "long", year: "numeric", timeZone: "UTC" });
}
