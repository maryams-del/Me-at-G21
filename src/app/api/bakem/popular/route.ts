import { NextResponse } from "next/server";
import { corsHeaders, popular, siteOwner } from "@/server/bakem-web";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

/** What sold most this week, for the menu site's "Most loved this week" card. Product names and unit counts only. */
export async function GET(req: Request) {
  const cors = corsHeaders(req.headers.get("origin"));
  try {
    const o = await siteOwner();
    let top = o ? await popular(o.id, 7) : [];
    if (o && !top.length) top = await popular(o.id, 30);
    return NextResponse.json({ top: top.slice(0, 5) }, { headers: { ...cors, "Cache-Control": "public, max-age=300, s-maxage=600" } });
  } catch (e) {
    console.error("[bakem-popular]", (e as Error).message);
    return NextResponse.json({ top: [] }, { headers: cors });
  }
}
