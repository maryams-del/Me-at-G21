import { PageHeader } from "@/components/ui";
import { type GlyphKind } from "@/components/Glyph";
import { pageOwner, attentionCount, customSpacesState, dashboardState } from "@/server/queries";
import { deliveryOwnerFor } from "@/server/bakem-delivery";
import { isSpaceGlyph, spacesOrderOf, spacesPinsOf, bySavedOrder, BUILTIN_SPACES, builtinSpace, builtinGlyphOptions, spaceOverridesOf, SECTION_TINT, CUSTOM_TINT } from "@/lib/spaces";
import { formatMoney } from "@/lib/money";
import { relDays } from "@/lib/format";
import { addDays, dmy } from "@/lib/time";
import { SpacesStacks, type StackGroup, type CardEdit } from "@/components/SpacesStacks";
import { spaceNeeds } from "@/lib/spaceNeeds";
import { spaceFields } from "../spaces/fields";

type Item = { href: string; label: string; glyph: GlyphKind; d: string; note?: string; stat?: string; edit: CardEdit };

/** Spaces: every section of the app in one place (the "Spaces" menu item on phone and web). */
export default async function Spaces({ searchParams }: { searchParams: Promise<{ focus?: string }> }) {
  const { focus } = await searchParams;
  return <SpacesPage focus={focus?.slice(0, 200)} />;
}

async function SpacesPage({ focus }: { focus?: string }) {
  const o = await pageOwner();
  const n = await attentionCount(o);
  const mine = await customSpacesState(o);
  const s = await dashboardState(o);
  const money = (rows: { sum: number | string; cur: string }[]) => rows.length ? rows.map((c) => formatMoney(Number(c.sum), c.cur)).join(" + ") : null;
  const owedToMe = s.debts.filter((d) => d.debt.status === "open" && d.debt.direction === "lent");
  const subTotals = Object.entries(s.subscriptions.totals);
  const nextRoutine = s.routines.filter((r) => r.due && !r.routine.paused).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0))[0];
  const stat: Record<string, string | undefined> = {
    "/finance/charity": money(s.charityMonth) ? `${money(s.charityMonth)} this month` : undefined,
    "/finance/savings": s.savings.length ? `${s.savings.length} goal${s.savings.length === 1 ? "" : "s"} · ${Math.round(s.savings.reduce((a, g) => a + g.pct, 0) / s.savings.length)}%` : undefined,
    "/finance/debts": owedToMe.length ? `${owedToMe.length} owe${owedToMe.length === 1 ? "s" : ""} you` : undefined,
    "/finance/subscriptions": subTotals.length ? `${subTotals.map(([c, t]) => formatMoney(t.monthly, c)).join(" + ")} a month` : undefined,
    "/care/routines": nextRoutine ? `${nextRoutine.routine.name} ${nextRoutine.overdue ? "overdue" : `due ${relDays(nextRoutine.daysLeft)}`}` : undefined,
    "/faith/fasts": s.fasts.hasInitial || s.fasts.ledger.length ? `${s.fasts.balance} left` : undefined,
    "/education/applications": s.appDeadlines.length ? `${s.appDeadlines.length} deadline${s.appDeadlines.length === 1 ? "" : "s"} soon` : undefined,
    "/projects": s.tasksDueSoon.length ? `${s.tasksDueSoon.length} due this week` : undefined,
    "/admin/expiries": s.expiring[0] ? `${s.expiring[0].label} · ${dmy(s.expiring[0].expiresOn)}` : undefined,
    "/inbox": n ? `${n} to look at` : undefined,
  };
  // A small dot on a space means something there needs the owner soon.
  const needs = spaceNeeds(s, n);
  // Built-in spaces, as the owner has set them up (renamed, re-iconed, moved or removed).
  const groups: { title: string; items: Item[] }[] = [];
  // Sections for the edit form: built-in ones plus any the owner made up.
  const madeUp = [...new Set([...mine.map((c) => c.space.section), ...Object.values(spaceOverridesOf(o.settings)).map((x) => x.section).filter((x): x is string => !!x)])];
  const delivers = !!(await deliveryOwnerFor(o));
  for (const base of BUILTIN_SPACES) {
    const sp = builtinSpace(base.href, o.settings)!;
    // Removed spaces don't show anywhere (their data and history stay).
    if (sp.hidden || (base.driverOnly && !delivers)) continue;
    const item: Item = { href: sp.href, label: sp.label, glyph: sp.glyph, d: sp.note ?? sp.d, edit: {
      op: "space.builtin.update", fixed: { href: sp.href }, fields: spaceFields(madeUp, builtinGlyphOptions(base)),
      initial: { name: sp.label, glyph: sp.glyph, section: sp.section, description: sp.note },
      del: { op: "space.builtin.hide", input: { href: sp.href }, confirm: `Remove “${sp.label}” from your Spaces? Nothing inside it is deleted.` } } };
    const g = groups.find((x) => x.title === sp.section);
    if (g) g.items.push(item); else groups.push({ title: sp.section, items: [item] });
  }
  // The owner's own spaces: under a built-in group, or in sections they made up.
  for (const c of mine) {
    const item: Item = { href: `/spaces/${c.space.id}`, label: c.space.name, glyph: isSpaceGlyph(c.space.glyph) ? c.space.glyph : "projects",
      d: c.space.description ?? "Your own space", stat: c.open ? `${c.open} to do` : c.done ? "All done" : undefined, edit: {
        op: "space.update", fixed: { id: c.space.id }, fields: spaceFields(madeUp),
        initial: { name: c.space.name, glyph: c.space.glyph, section: c.space.section, description: c.space.description },
        del: { op: "space.delete", input: { id: c.space.id }, confirm: `Delete the space “${c.space.name}” and everything in its list?` } } };
    const g = groups.find((x) => x.title === c.space.section);
    if (g) g.items.push(item); else groups.push({ title: c.space.section, items: [item] });
  }
  const sections = [...new Set([...mine.map((c) => c.space.section), ...groups.map((g) => g.title)])];
  const order = spacesOrderOf(o.settings);
  const builtIn = new Set(Object.keys(SECTION_TINT));
  const stacked: StackGroup[] = bySavedOrder(groups, (g) => g.title, order.sections).map((g) => ({
    title: g.title,
    tint: SECTION_TINT[g.title] ?? CUSTOM_TINT,
    custom: !builtIn.has(g.title),
    cards: bySavedOrder(g.items, (i) => i.href, order.cards[g.title]).map((i) => ({ key: i.href, href: i.href, label: i.label, glyph: i.glyph, d: i.d, stat: i.stat ?? stat[i.href], needs: !!needs[i.href], edit: i.edit })),
  }));
  return (
    <>
      <PageHeader title="Spaces" />
      <SpacesStacks focus={focus} groups={stacked} pins={spacesPinsOf(o.settings)} addFields={spaceFields(sections)} addInitial={{ section: "Life admin", glyph: "projects" }} />
    </>
  );
}
