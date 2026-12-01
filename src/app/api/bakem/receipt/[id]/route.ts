import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, AuthError } from "@/server/auth/core";
import { readReceipt } from "@/server/bakem";
import { UserError } from "@/server/audit";

/** Owner-checked receipt view/download. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await requireUser();
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { file, bytes } = await readReceipt(s.user.id, id);
    const inline = new URL(req.url).searchParams.get("view") === "1";
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": file.contentType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.filename.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof UserError) return NextResponse.json({ error: "Not found" }, { status: 404 });
    console.error("[bakem] receipt download failed", (e as Error).message);
    return NextResponse.json({ error: "Download failed" }, { status: 500 });
  }
}
