import { notFound } from "next/navigation";
import { pageOwner } from "@/server/queries";
import { deliveryOwnerFor } from "@/server/bakem-delivery";
import { DeliveriesClient } from "./DeliveriesClient";
import { SpaceHeader } from "@/components/SpaceHeader";

export const dynamic = "force-dynamic";

/** The driver's list: today's bake^m deliveries, nearest-sensible first, ticked off one by one. */
export default async function DeliveriesPage() {
  const me = await pageOwner();
  const o = await deliveryOwnerFor(me);
  if (!o) notFound();
  return (
    <div className="grid gap-5 max-w-[640px] mx-auto w-full">
      <SpaceHeader href="/deliveries" />
      <p className="t-meta -mt-3">Go from the top card down. Tap Done after each one.</p>
      <DeliveriesClient />
    </div>
  );
}
