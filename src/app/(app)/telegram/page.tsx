import { desc } from "drizzle-orm";
import { db } from "@/db";
import { telegramLinks } from "@/db/schema";
import { createTelegramLinkAction, deleteTelegramLinkAction } from "@/app/actions";
import { appUrl } from "@/lib/storage";
import { telegramConfigured, tg } from "@/lib/telegram";
import { btnDanger, btnGhost, btnPrimary, Card, PageHeader } from "@/components/ui";
import WebhookButton from "@/components/WebhookButton";

export default async function TelegramPage() {
  const links = await db.select().from(telegramLinks).orderBy(desc(telegramLinks.createdAt));
  const configured = telegramConfigured();
  const me = configured ? await tg<{ username: string }>("getMe", {}) : null;
  const webhook = configured ? await tg<{ url: string; last_error_message?: string }>("getWebhookInfo", {}) : null;
  return (
    <>
      <PageHeader title="Assistente no Telegram" subtitle="Converse com o seu sistema: envie fotos, vídeos, calendários e aprove publicações pelo celular." />
      <div className="space-y-6">
        <Card>
          <h2 className="mb-3 font-semibold">1 · Conexão do bot</h2>
          {!configured ? (
            <p className="text-sm text-amber-700">
              Bot não configurado. Crie o bot no @BotFather e defina <code>TELEGRAM_BOT_TOKEN</code> (e <code>TELEGRAM_WEBHOOK_SECRET</code>) nas variáveis de ambiente. Veja o Guia, passo 7.
            </p>
          ) : (
            <div className="space-y-3 text-sm">
              <p>🤖 Bot: <b>@{me?.username ?? "?"}</b></p>
              <p>
                Webhook: {webhook?.url ? <span className="text-emerald-600">{webhook.url}</span> : <span className="text-amber-700">não ativado</span>}
                {webhook?.last_error_message && <span className="block text-rose-600">Último erro: {webhook.last_error_message}</span>}
              </p>
              <p className="text-xs text-slate-500">URL esperada: {appUrl()}/api/telegram/webhook</p>
              <WebhookButton />
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">2 · Vincular seu Telegram (segurança)</h2>
          <p className="mb-3 text-sm text-slate-600">
            Só chats vinculados conseguem usar o assistente. Gere um código, abra o seu bot no Telegram e envie <code>/vincular CÓDIGO</code>.
          </p>
          <form action={createTelegramLinkAction}><button className={btnPrimary}>＋ Gerar código de vínculo</button></form>
          <ul className="mt-4 space-y-2">
            {links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                <span>
                  {l.chatId ? (
                    <span className="text-emerald-600">✅ Vinculado {l.username ? `(@${l.username})` : ""}</span>
                  ) : (
                    <>Aguardando: <code className="rounded bg-violet-100 px-2 py-0.5 font-bold text-violet-800">/vincular {l.code}</code></>
                  )}
                </span>
                <form action={deleteTelegramLinkAction.bind(null, l.id)}>
                  <button className={l.chatId ? btnDanger : btnGhost}>{l.chatId ? "Desvincular" : "Cancelar"}</button>
                </form>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">3 · O que você pode fazer</h2>
          <div className="grid gap-4 text-sm text-slate-700 md:grid-cols-2">
            <div>
              <p className="mb-1 font-semibold">Enviar publicação</p>
              <p>Mande uma foto/vídeo (ou álbum para carrossel) com a legenda:</p>
              <blockquote className="mt-2 rounded-lg bg-slate-50 p-3 text-slate-600">
                Publique no @elora.maternidade na próxima sexta-feira às 18h. Use esta legenda: Hoje é dia de cuidar de você, mamãe 💜
              </blockquote>
              <p className="mt-2">Sem legenda? Eu pergunto se você quer que a IA crie. Eu mostro a <b>prévia com botões</b> ✅ Aprovar / ❌ Reprovar.</p>
            </div>
            <div>
              <p className="mb-1 font-semibold">Comandos</p>
              <ul className="space-y-1">
                <li><code>/projetos</code> escolher projeto ativo</li>
                <li><code>/pendentes</code> o que aguarda aprovação</li>
                <li><code>/fila</code> próximas publicações aprovadas</li>
                <li><code>/ideia tema</code> IA cria texto + arte</li>
                <li><code>/planejar 30</code> IA planeja o calendário</li>
                <li>Envie um <b>PDF/Excel/Word/CSV/MD</b> como documento para importar um calendário</li>
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
