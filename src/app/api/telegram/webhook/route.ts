import { NextResponse } from "next/server";
import { handleUpdate } from "@/lib/telegram-bot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Health check: permite testar a rota pelo navegador sem registrar um webhook.
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "central-social-telegram-webhook",
    accepts: ["POST"],
  });
}

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ ok: false, error: "Invalid webhook secret" }, { status: 401 });
  }
  try {
    const update = await req.json();
    await handleUpdate(update);
  } catch (e) {
    console.error("webhook error", e);
  }
  // Sempre 200 para o Telegram não ficar reenviando a mesma mensagem.
  return NextResponse.json({ ok: true });
}
