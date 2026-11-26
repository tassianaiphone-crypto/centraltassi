import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { posts, projects, socialAccounts } from "@/db/schema";
import { Card, PageHeader, PlatformChip } from "@/components/ui";
import ProjectForm from "@/components/ProjectForm";

export default async function ProjectsPage() {
  const list = await db.select().from(projects).orderBy(asc(projects.name));
  const accs = await db.select().from(socialAccounts);
  const postCounts = await db.select({ projectId: posts.projectId, n: count() }).from(posts).where(eq(posts.status, "awaiting_approval")).groupBy(posts.projectId);
  return (
    <>
      <PageHeader title="Projetos e contas" subtitle="Cada projeto (cliente/marca) tem suas próprias contas no Instagram, Facebook, TikTok, YouTube e Pinterest." />
      <div className="mb-8 grid gap-4 md:grid-cols-2">
        {list.map((p) => (
          <Link key={p.id} href={`/projects/${p.id}`}>
            <Card className="h-full transition hover:border-violet-300">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl" style={{ background: p.color }} />
                <div>
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.niche || "sem nicho definido"}</p>
                </div>
                {(postCounts.find((c) => c.projectId === p.id)?.n ?? 0) > 0 && (
                  <span className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    {postCounts.find((c) => c.projectId === p.id)?.n} p/ aprovar
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {accs.filter((a) => a.projectId === p.id).map((a) => (
                  <PlatformChip key={a.id} platform={a.platform} handle={a.handle} />
                ))}
                {accs.filter((a) => a.projectId === p.id).length === 0 && <span className="text-xs text-slate-400">Sem contas ainda</span>}
              </div>
            </Card>
          </Link>
        ))}
      </div>
      <Card>
        <h2 className="mb-4 font-semibold">＋ Novo projeto</h2>
        <ProjectForm />
      </Card>
    </>
  );
}
