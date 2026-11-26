import { isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { telegramLinks } from "@/db/schema";

export type InlineKeyboard = { text: string; callback_data: string }[][];

export function telegramConfigured() {
  return !!process.env.TELEGRAM_BOT_TOKEN;
}

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) {
    console.error("Telegram error", method, json.description);
    return null;
  }
  return json.result as T;
}

export function send(chatId: string | number, text: string, keyboard?: InlineKeyboard) {
  return tg("sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 4000),
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

export async function sendMedia(chatId: string | number, items: { kind: string; url: string }[], caption?: string) {
  if (!items.length) return;
  if (items.length === 1) {
    const it = items[0];
    await tg(it.kind === "video" ? "sendVideo" : "sendPhoto", {
      chat_id: chatId,
      [it.kind === "video" ? "video" : "photo"]: it.url,
      ...(caption ? { caption: caption.slice(0, 1000) } : {}),
    });
    return;
  }
  await tg("sendMediaGroup", {
    chat_id: chatId,
    media: items.slice(0, 10).map((it, idx) => ({
      type: it.kind === "video" ? "video" : "photo",
      media: it.url,
      ...(idx === 0 && caption ? { caption: caption.slice(0, 1000) } : {}),
    })),
  });
}

export async function downloadTelegramFile(fileId: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN!;
  const info = await tg<{ file_path: string }>("getFile", { file_id: fileId });
  if (!info) throw new Error("Não consegui obter o arquivo do Telegram (limite de 20 MB para bots).");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${info.file_path}`);
  if (!res.ok) throw new Error("Falha ao baixar o arquivo do Telegram.");
  return { buffer: Buffer.from(await res.arrayBuffer()), path: info.file_path };
}

/** Avisa todos os chats vinculados (ex.: publicação concluída). */
export async function notifyLinked(text: string, keyboard?: InlineKeyboard) {
  if (!telegramConfigured()) return;
  const rows = await db.select().from(telegramLinks).where(isNotNull(telegramLinks.chatId));
  await Promise.all(rows.map((r) => send(r.chatId!, text, keyboard).catch(() => null)));
}
