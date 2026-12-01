import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { bakePurchases, bakePurchaseFiles, auditEvents } from "@/db/schema";
import { UserError } from "./audit";
import { ALLOWED_TYPES, MAX_FILE_BYTES, readDecrypted, removeStored, sniffType, storeEncrypted } from "./storage";

/** Attach a receipt screenshot (or PDF) to a grocery run. Encrypted before storage, like document files. */
export async function uploadReceipt(ownerId: string, purchaseId: string, file: { name: string; bytes: Buffer }) {
  if (file.bytes.length === 0) throw new UserError("The file is empty");
  if (file.bytes.length > MAX_FILE_BYTES) throw new UserError("Files must be 4 MB or smaller");
  const type = sniffType(file.bytes);
  if (!type || !ALLOWED_TYPES[type]) throw new UserError("Only photos (JPEG, PNG, HEIC, WebP) or PDFs");
  const db = getDb();
  const [p] = await db.select({ id: bakePurchases.id }).from(bakePurchases).where(and(eq(bakePurchases.id, purchaseId), eq(bakePurchases.ownerId, ownerId), isNull(bakePurchases.deletedAt)));
  if (!p) throw new UserError("Grocery run not found");
  const safeName = (file.name || "receipt").replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "receipt";
  const stored = await storeEncrypted(ownerId, file.bytes);
  try {
    const [f] = await db.insert(bakePurchaseFiles).values({ ownerId, purchaseId, storageKey: stored.storageKey, filename: safeName, contentType: type, sizeBytes: file.bytes.length, sha256: stored.sha256 }).returning({ id: bakePurchaseFiles.id });
    await db.insert(auditEvents).values({ ownerId, category: "bakem", action: "uploaded", entityType: "bake_purchase_file", entityId: f.id, summary: `Added receipt ${safeName}` });
    return { id: f.id };
  } catch (e) {
    await removeStored(stored.storageKey);
    throw e;
  }
}

export async function readReceipt(ownerId: string, fileId: string) {
  const [f] = await getDb().select().from(bakePurchaseFiles).where(and(eq(bakePurchaseFiles.id, fileId), eq(bakePurchaseFiles.ownerId, ownerId), isNull(bakePurchaseFiles.deletedAt)));
  if (!f) throw new UserError("File not found");
  return { file: f, bytes: await readDecrypted(f.storageKey, f.sha256) };
}
