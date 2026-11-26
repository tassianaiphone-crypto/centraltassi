import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects, socialAccounts } from "@/db/schema";
import { deleteProjectAction } from "@/app/actions";
import { todayInZone } from "@/lib/time";
import { aiConfigured } from "@/lib/ai";
import { btnDanger, btnGhost, btnPrimary, Card, PageHeader } from "@/components/ui";
import ProjectForm from "@/components/ProjectForm";
import AccountManager from "@/components/AccountManager";
import PlanCalendarForm from "@/components/PlanCalendarForm";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [project] = await db.select().from(projects).where(eq(projects.id, Number(id))).limit(1);
  if (!project) notFound();
  const accounts = await db.select().from(socialAccounts).where(eq(socialAccounts.projectId, project.id));
  const del = deleteProjectAction.bind(null, project.id);
  return (
    <>
      <PageHeader
        title={project.name}
        subtitle={project.niche}
        actions={
          <>
            <Link href={`/posts?project=${project.id}`} className={btnGhost}>Ver publicações</Link>
            <Link href={`/import?project=${project.id}`} className={btnGhost}>📥 Importar calendário</Link>
            <Link href={`/posts/new?project=${project.id}`} className={btnPrimary}>＋ Publicação</Link>
          </>
        }
      />
      <div className="space-y-6">
        <Card>
          <h2 className="mb-4 font-semibold">Contas das redes sociais</h2>
          <AccountManager
            projectId={project.id}
            accounts={accounts.map((a) => ({
              id: a.id,
              platform: a.platform,
              handle: a.handle,
              displayName: a.displayName,
              externalId: a.externalId,
              connected: !!(a.accessToken || a.refreshToken),
            }))}
          />
        </Card>
        <Card>
          <h2 className="mb-1 font-semibold">✨ A IA planeja seu calendário editorial</h2>
          <p className="mb-4 text-sm text-slate-500">
            Gera as vagas do calendário (status “Planejamento”). Depois você manda a IA produzir cada post e aprova.
            {!aiConfigured() && <span className="ml-1 font-medium text-amber-700">Configure OPENAI_API_KEY para ativar.</span>}
          </p>
          <PlanCalendarForm projectId={project.id} platforms={[...new Set(accounts.map((a) => a.platform))]} today={todayInZone(project.timezone)} />
        </Card>
        <Card>
          <h2 className="mb-4 font-semibold">Identidade do projeto (a IA usa isto)</h2>
          <ProjectForm project={project} />
        </Card>
        <form action={del}>
          <button className={btnDanger}>Excluir projeto e todas as suas publicações</button>
        </form>
      </div>
    </>
  );
}
