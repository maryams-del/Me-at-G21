import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { rateLimit } from "@/server/auth/core";
import { corsHeaders, createWebOrder, webOrderInput, ipHash, webOrderPush } from "@/server/bakem-web";
import { sendPushToOwner } from "@/server/notify";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

/**
 * Called by the bake^m menu site (maryamayub.com/bakem) when a customer taps Place order.
 * Stored as "waiting for approval"; nothing counts as revenue until the owner approves it.
 */
export async function POST(req: Request) {
  const cors = corsHeaders(req.headers.get("origin"));
  if (!cors["Access-Control-Allow-Origin"]) return NextResponse.json({ error: "Not allowed" }, { status: 403, headers: cors });
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || "unknown";
  const key = ipHash(ip);
  if (!(await rateLimit(`bakem-web:${key}`, 6, 600)) || !(await rateLimit("bakem-web:all", 120, 3600)))
    return NextResponse.json({ error: "Too many orders — please message us on WhatsApp" }, { status: 429, headers: cors });
  const body = await req.json().catch(() => null);
  const p = webOrderInput.safeParse(body);
  if (!p.success) return NextResponse.json({ error: "Invalid order" }, { status: 400, headers: cors });
  if (p.data.website) return NextResponse.json({ ok: true }, { headers: cors }); // honeypot
  try {
    const r = await createWebOrder(p.data, ip);
    await sendPushToOwner(r.owner.id, webOrderPush(r.id, p.data.name, r.totalMinor, r.priceTbc, !!p.data.pickup, p.data.due ?? null), `bakem-web:${r.id}`).catch(() => null);
    return NextResponse.json({ ok: true, ref: r.id.slice(0, 8) }, { headers: { ...cors, "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[bakem-web] order failed", (e as Error).message);
    return NextResponse.json({ error: "Couldn't save" }, { status: 500, headers: cors });
  }
}
