import Link from "next/link";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { posts, postTargets, projects, socialAccounts } from "@/db/schema";
import { btnPrimary, FORMAT_LABEL, PageHeader, PLATFORM_ICON, STATUS_LABEL, StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/time";

const COLUMNS: { key: string; title: string; statuses: string[] }[] = [
  { key: "plan", title: "1 · Planejamento", statuses: ["planning", "draft"] },
  { key: "wait", title: "2 · Aguardando aprovação", statuses: ["awaiting_approval"] },
  { key: "ok", title: "3 · Aprovado (fila)", statuses: ["approved", "publishing"] },
  { key: "pub", title: "4 · Publicado", statuses: ["published"] },
  { key: "bad", title: "Falhou / reprovado", statuses: ["failed", "rejected"] },
];

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ status?: string; project?: string }> }) {
  const sp = await searchParams;
  const projs = await db.select().from(projects).orderBy(asc(projects.name));
  const conds: SQL[] = [];
  if (sp.status) conds.push(eq(posts.status, sp.status));
  if (sp.project) conds.push(eq(posts.projectId, Number(sp.project)));
  const list = await db.select().from(posts).where(conds.length ? and(...conds) : undefined).orderBy(asc(posts.scheduledAt)).limit(300);
  const ids = list.map((p) => p.id);
  const tg = ids.length
    ? await db
        .select({ postId: postTargets.postId, platform: socialAccounts.platform })
        .from(postTargets)
        .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.accountId))
        .where(inArray(postTargets.postId, ids))
    : [];
  const pMap = new Map(projs.map((p) => [p.id, p]));

  return (
    <>
      <PageHeader
        title="Publicações"
        subtitle="Fluxo de produção: Planejamento → Aguardando aprovação → Aprovado → Publicado."
        actions={<Link href="/posts/new" className={btnPrimary}>＋ Adicionar publicação</Link>}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <Link href="/posts" className={`rounded-full px-3 py-1 ${!sp.project && !sp.status ? "bg-violet-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>Todas</Link>
        {projs.map((p) => (
          <Link key={p.id} href={`/posts?project=${p.id}`} className={`rounded-full px-3 py-1 ${sp.project === String(p.id) ? "bg-violet-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
            {p.name}
          </Link>
        ))}
        {sp.status && <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">Filtro: {STATUS_LABEL[sp.status]}</span>}
      </div>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {COLUMNS.map((col) => {
          const items = list.filter((p) => col.statuses.includes(p.status));
          return (
            <section key={col.key} className="w-72 shrink-0">
              <h2 className="mb-2 flex items-center justify-between text-sm font-semibold text-slate-700">
                {col.title}
                <span className="rounded-full bg-slate-200 px-2 text-xs">{items.length}</span>
              </h2>
              <div className="space-y-2.5">
                {items.map((p) => {
                  const proj = pMap.get(p.id === 0 ? 0 : p.projectId);
                  const plats = [...new Set(tg.filter((t) => t.postId === p.id).map((t) => t.platform))];
                  return (
                    <Link key={p.id} href={`/posts/${p.id}`} className="block rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-violet-300">
                      <div className="flex gap-3">
                        {p.mediaIds[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/media/${p.mediaIds[0]}`} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-slate-100 object-cover" />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xl">📝</div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{p.title || `Post #${p.id}`}</p>
                          <p className="text-xs text-slate-500">{proj?.name} • {FORMAT_LABEL[p.format]}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="text-slate-600">🗓️ {formatDateTime(p.scheduledAt, proj?.timezone)}</span>
                        <span>{plats.map((x) => PLATFORM_ICON[x]).join(" ")}</span>
                      </div>
                      {(col.key === "bad" || col.key === "ok") && <div className="mt-2"><StatusBadge status={p.status} /></div>}
                    </Link>
                  );
                })}
                {items.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400">vazio</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
