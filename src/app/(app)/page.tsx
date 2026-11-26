import Link from "next/link";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { posts, projects, socialAccounts } from "@/db/schema";
import { aiConfigured } from "@/lib/ai";
import { supabaseConfigured } from "@/lib/storage";
import { telegramConfigured } from "@/lib/telegram";
import { formatDateTime } from "@/lib/time";
import { btnPrimary, Card, PageHeader, StatusBadge, STATUS_LABEL } from "@/components/ui";
import RunQueueButton from "@/components/RunQueueButton";

export default async function Dashboard() {
  const [allPosts, projs, accounts] = await Promise.all([
    db.select().from(posts),
    db.select().from(projects).orderBy(asc(projects.name)),
    db.select({ id: socialAccounts.id }).from(socialAccounts),
  ]);
  const pName = new Map(projs.map((p) => [p.id, p]));
  const counts = (s: string) => allPosts.filter((p) => p.status === s).length;

  const awaiting = await db.select().from(posts).where(eq(posts.status, "awaiting_approval")).orderBy(asc(posts.scheduledAt)).limit(6);
  const upcoming = await db
    .select()
    .from(posts)
    .where(and(inArray(posts.status, ["approved", "publishing"]), gte(posts.scheduledAt, new Date(Date.now() - 86400000))))
    .orderBy(asc(posts.scheduledAt))
    .limit(6);
  const recent = await db.select().from(posts).where(eq(posts.status, "published")).orderBy(desc(posts.publishedAt)).limit(5);

  const checks = [
    { ok: aiConfigured(), label: "IA (OpenAI)", env: "OPENAI_API_KEY" },
    { ok: telegramConfigured(), label: "Bot do Telegram", env: "TELEGRAM_BOT_TOKEN" },
    { ok: supabaseConfigured(), label: "Armazenamento Supabase (vídeos)", env: "SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY" },
    { ok: !!process.env.CRON_SECRET, label: "Agendador automático", env: "CRON_SECRET" },
  ];

  return (
    <>
      <PageHeader
        title="Painel"
        subtitle="Visão geral do seu fluxo: Planejamento → Produção → Aprovação → Publicação."
        actions={
          <>
            <RunQueueButton />
            <Link href="/posts/new" className={btnPrimary}>
              ＋ Adicionar publicação
            </Link>
          </>
        }
      />

      {projs.length === 0 && (
        <Card className="mb-6 border-violet-200 bg-violet-50">
          <p className="font-semibold text-violet-900">Comece por aqui 👋</p>
          <p className="mt-1 text-sm text-violet-800">
            Crie seu primeiro projeto e cadastre as contas das redes sociais.{" "}
            <Link href="/projects" className="font-semibold underline">Ir para Projetos</Link> — ou leia o{" "}
            <Link href="/guia" className="font-semibold underline">Guia passo a passo</Link>.
          </p>
        </Card>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["planning", "📋"],
          ["awaiting_approval", "⏳"],
          ["approved", "📤"],
          ["published", "✅"],
          ["failed", "⚠️"],
        ].map(([s, icon]) => (
          <Link key={s} href={`/posts?status=${s}`}>
            <Card className="transition hover:border-violet-300">
              <p className="text-2xl">{icon}</p>
              <p className="mt-1 text-3xl font-bold">{counts(s)}</p>
              <p className="text-xs text-slate-500">{STATUS_LABEL[s]}</p>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">⏳ Aguardando sua aprovação</h2>
          {awaiting.length === 0 && <p className="text-sm text-slate-500">Nada pendente. Nenhuma publicação sai sem a sua aprovação.</p>}
          <ul className="divide-y divide-slate-100">
            {awaiting.map((p) => (
              <li key={p.id}>
                <Link href={`/posts/${p.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{p.title || `Post #${p.id}`}</span>
                    <span className="text-xs text-slate-500">
                      {pName.get(p.projectId)?.name} • {formatDateTime(p.scheduledAt, pName.get(p.projectId)?.timezone)}
                    </span>
                  </span>
                  <StatusBadge status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">📤 Próximas publicações (aprovadas)</h2>
          {upcoming.length === 0 && <p className="text-sm text-slate-500">Fila vazia.</p>}
          <ul className="divide-y divide-slate-100">
            {upcoming.map((p) => (
              <li key={p.id}>
                <Link href={`/posts/${p.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{p.title || `Post #${p.id}`}</span>
                    <span className="text-xs text-slate-500">{pName.get(p.projectId)?.name}</span>
                  </span>
                  <span className="text-xs font-medium text-sky-700">{formatDateTime(p.scheduledAt, pName.get(p.projectId)?.timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">✅ Publicadas recentemente</h2>
          {recent.length === 0 && <p className="text-sm text-slate-500">Ainda sem publicações.</p>}
          <ul className="divide-y divide-slate-100">
            {recent.map((p) => (
              <li key={p.id}>
                <Link href={`/posts/${p.id}`} className="flex items-center justify-between py-2.5 text-sm hover:bg-slate-50">
                  <span className="truncate font-medium">{p.title || `Post #${p.id}`}</span>
                  <span className="text-xs text-slate-500">{formatDateTime(p.publishedAt, pName.get(p.projectId)?.timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">⚙️ Integrações</h2>
          <p className="mb-2 text-xs text-slate-500">
            {projs.length} projeto(s) • {accounts.length} conta(s) cadastrada(s)
          </p>
          <ul className="space-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.label} className="flex items-center justify-between gap-2">
                <span>{c.ok ? "🟢" : "⚪"} {c.label}</span>
                {!c.ok && <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{c.env}</code>}
              </li>
            ))}
          </ul>
          <Link href="/guia" className="mt-3 inline-block text-sm font-medium text-violet-700 hover:underline">
            Como configurar cada integração →
          </Link>
        </Card>
      </div>
    </>
  );
}
