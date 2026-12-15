import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/server/auth/core";
import { json } from "@/server/http";
import { UserError } from "@/server/audit";
import { deliveryOwnerFor, deliveriesState, deliveryAction } from "@/server/bakem-delivery";

export const dynamic = "force-dynamic";

async function owner() {
  const s = await requireUser();
  const o = await deliveryOwnerFor(s.user);
  if (!o) throw new UserError("Deliveries aren't shared with you");
  return o;
}

/** The driver's list, in the order to drive it. ?lat=&lng= = where his phone is (optional). */
export async function GET(req: Request) {
  return json(async () => {
    const o = await owner();
    const u = new URL(req.url);
    const lat = Number(u.searchParams.get("lat")), lng = Number(u.searchParams.get("lng"));
    const from = u.searchParams.has("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] as [number, number] : null;
    return deliveriesState(o, from);
  }, { mutation: false });
}

const body = z.object({ id: z.string().uuid(), action: z.enum(["done", "undone", "cash", "nocash"]) });
export async function POST(req: Request) {
  const b = body.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });
  return json(async () => {
    const o = await owner();
    if (!(await deliveryAction(o.id, b.data.id, b.data.action))) throw new UserError("Order not found");
    return { ok: true };
  });
}
