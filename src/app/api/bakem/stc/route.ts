import { NextResponse } from "next/server";
import { rateLimit } from "@/server/auth/core";
import { siteOwner, smsKeyOk, ingestSms } from "@/server/bakem-web";
import { sendPushToOwner } from "@/server/notify";
import { formatMoney } from "@/lib/money";

export const dynamic = "force-dynamic";

/**
 * The owner's iPhone Shortcut forwards each STC Pay text here: JSON {"key": "...", "text": "..."}.
 * The key is shown on the bake^m page. We read the amount and sender and suggest which order it pays for.
 */
export async function POST(req: Request) {
  if (!(await rateLimit("bakem-stc", 60, 3600))) return NextResponse.json({ error: "Too many" }, { status: 429 });
  const ct = req.headers.get("content-type") ?? "";
  let key = new URL(req.url).searchParams.get("key") ?? req.headers.get("x-bakem-key") ?? "";
  let text = "";
  if (ct.includes("json")) {
    const b = (await req.json().catch(() => ({}))) as { key?: unknown; text?: unknown };
    if (typeof b.key === "string") key = b.key;
    if (typeof b.text === "string") text = b.text;
  } else text = await req.text();
  const o = await siteOwner();
  if (!o || !smsKeyOk(o, key)) return NextResponse.json({ error: "Wrong key" }, { status: 401 });
  text = text.trim().slice(0, 2000);
  if (!text) return NextResponse.json({ error: "No message text" }, { status: 400 });
  const { payment, guess, candidates } = await ingestSms(o.id, text);
  const amt = payment.amountMinor !== null ? formatMoney(payment.amountMinor, payment.currency) : "Money";
  await sendPushToOwner(o.id, { title: `${amt} received`, body: `${payment.sender ?? "STC Pay"}${candidates.length > 1 ? ` — ${candidates.length} orders match, tap to choose` : guess ? " — tap to confirm the order" : " — no matching order yet"}`, url: "/finance/bakem", tag: "bakem-pay" }, `bakem-pay:${payment.id}`).catch(() => null);
  return NextResponse.json({ ok: true, amount: payment.amountMinor, sender: payment.sender, matched: !!guess });
}
