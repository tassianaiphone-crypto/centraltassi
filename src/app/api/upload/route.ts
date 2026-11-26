import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createSignedUpload, registerExternalMedia, saveMedia, supabaseConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST multipart (file)           → salva pelo servidor (imagens / arquivos pequenos)
 * POST json {action:"sign",...}    → devolve URL assinada do Supabase (vídeos grandes, envio direto do navegador)
 * POST json {action:"register",..} → registra a mídia enviada direto ao Supabase
 */
export async function POST(req: Request) {
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const ct = req.headers.get("content-type") || "";

  if (ct.includes("application/json")) {
    const body = await req.json();
    if (!supabaseConfigured()) return NextResponse.json({ error: "supabase_not_configured" }, { status: 501 });
    if (body.action === "sign") {
      return NextResponse.json(await createSignedUpload(String(body.filename || "arquivo"), String(body.mimeType || "application/octet-stream")));
    }
    if (body.action === "register") {
      const id = await registerExternalMedia(String(body.publicUrl), String(body.mimeType), String(body.filename || ""), Number(body.size || 0));
      return NextResponse.json({ id, kind: String(body.mimeType).startsWith("video/") ? "video" : "image" });
    }
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Arquivo ausente" }, { status: 400 });
  if (!/^(image|video)\//.test(file.type)) return NextResponse.json({ error: "Envie apenas imagem ou vídeo." }, { status: 400 });
  const id = await saveMedia(Buffer.from(await file.arrayBuffer()), file.type, file.name);
  return NextResponse.json({ id, kind: file.type.startsWith("video/") ? "video" : "image" });
}
