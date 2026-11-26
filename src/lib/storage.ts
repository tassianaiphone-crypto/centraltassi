import { randomUUID } from "crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { media } from "@/db/schema";

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "media";

export function appUrl() {
  const raw =
    process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.URL || process.env.DEPLOY_PRIME_URL || "http://localhost:3000";
  return raw.replace(/\/$/, "");
}

export function supabaseConfigured() {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function sbHeaders(extra: Record<string, string> = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return { Authorization: `Bearer ${key}`, apikey: key, ...extra };
}

async function ensureBucket() {
  const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
  await fetch(`${base}/storage/v1/bucket`, {
    method: "POST",
    headers: sbHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
  }).catch(() => null); // já existe → ignora
}

function kindOf(mime: string) {
  return mime.startsWith("video/") ? "video" : "image";
}

function safeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "arquivo";
}

/** Salva um arquivo (Supabase Storage se configurado; senão no próprio banco). */
export async function saveMedia(buffer: Buffer, mimeType: string, filename = "arquivo"): Promise<number> {
  const kind = kindOf(mimeType);
  if (supabaseConfigured()) {
    const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
    const path = `${new Date().getFullYear()}/${randomUUID()}-${safeName(filename)}`;
    await ensureBucket();
    const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": mimeType, "x-upsert": "true" }),
      body: new Uint8Array(buffer),
    });
    if (!res.ok) throw new Error(`Falha no upload para o Supabase Storage: ${await res.text()}`);
    const url = `${base}/storage/v1/object/public/${BUCKET}/${path}`;
    const [row] = await db.insert(media).values({ kind, mimeType, filename, size: buffer.length, url }).returning({ id: media.id });
    return row.id;
  }
  const [row] = await db
    .insert(media)
    .values({ kind, mimeType, filename, size: buffer.length, data: buffer })
    .returning({ id: media.id });
  return row.id;
}

/** Gera URL assinada para o navegador enviar direto ao Supabase (vídeos grandes). */
export async function createSignedUpload(filename: string, mimeType: string) {
  const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
  const path = `${new Date().getFullYear()}/${randomUUID()}-${safeName(filename)}`;
  await ensureBucket();
  const res = await fetch(`${base}/storage/v1/object/upload/sign/${BUCKET}/${path}`, {
    method: "POST",
    headers: sbHeaders({ "Content-Type": "application/json" }),
    body: "{}",
  });
  if (!res.ok) throw new Error(`Falha ao assinar upload: ${await res.text()}`);
  const json = (await res.json()) as { url: string };
  const publicUrl = `${base}/storage/v1/object/public/${BUCKET}/${path}`;
  return { uploadUrl: `${base}/storage/v1${json.url}`, publicUrl, mimeType, filename };
}

export async function registerExternalMedia(url: string, mimeType: string, filename: string, size: number) {
  const [row] = await db
    .insert(media)
    .values({ kind: kindOf(mimeType), mimeType, filename, size, url })
    .returning({ id: media.id });
  return row.id;
}

export async function mediaUrl(id: number): Promise<string | null> {
  const [m] = await db.select({ url: media.url }).from(media).where(eq(media.id, id)).limit(1);
  if (!m) return null;
  return m.url || `${appUrl()}/api/media/${id}`;
}

export async function mediaItems(ids: number[]) {
  if (!ids.length) return [];
  const rows = await db
    .select({ id: media.id, kind: media.kind, mimeType: media.mimeType, url: media.url, filename: media.filename })
    .from(media)
    .where(inArray(media.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ ...r, publicUrl: r.url || `${appUrl()}/api/media/${r.id}` }));
}
