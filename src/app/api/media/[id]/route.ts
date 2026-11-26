import { eq } from "drizzle-orm";
import { db } from "@/db";
import { media } from "@/db/schema";

export const dynamic = "force-dynamic";

// Pública de propósito: Instagram/Facebook/TikTok precisam baixar a mídia por URL.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const [m] = await db.select().from(media).where(eq(media.id, Number(id))).limit(1);
  if (!m) return new Response("Not found", { status: 404 });
  if (m.url) return Response.redirect(m.url, 302);
  if (!m.data) return new Response("Empty", { status: 404 });
  return new Response(new Uint8Array(m.data), {
    headers: {
      "Content-Type": m.mimeType,
      "Content-Length": String(m.data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
