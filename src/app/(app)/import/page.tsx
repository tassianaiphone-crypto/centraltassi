import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { imports, projects } from "@/db/schema";
import { Card, PageHeader } from "@/components/ui";
import ImportForm from "@/components/ImportForm";
import { formatDateTime } from "@/lib/time";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const sp = await searchParams;
  const projs = await db.select().from(projects).orderBy(asc(projects.name));
  const history = await db
    .select({ i: imports, name: projects.name })
    .from(imports)
    .innerJoin(projects, eq(projects.id, imports.projectId))
    .orderBy(desc(imports.createdAt))
    .limit(10);
  return (
    <>
      <PageHeader title="Importação inteligente de calendário" subtitle="Envie o calendário editorial pronto e o sistema preenche o calendário automaticamente." />
      <Card className="mb-6">
        <ImportForm projects={projs.map((p) => ({ id: p.id, name: p.name }))} initial={Number(sp.project) || undefined} />
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Como funciona</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li><b>Planilhas e CSV</b> com colunas como <code>Data, Hora, Rede, Formato, Tema, Legenda, Hashtags, CTA</code> são lidas direto, sem IA.</li>
            <li><b>PDF, Word e Markdown</b> (texto livre ou tabelas) são lidos pela IA, que identifica datas, redes e temas.</li>
            <li>Cada linha vira uma vaga em <b>Planejamento</b> (ou direto em <b>Aguardando aprovação</b> se já tiver legenda).</li>
            <li>Nada é publicado: você produz, revisa e aprova cada post.</li>
            <li>Também dá para mandar o arquivo como <b>documento no Telegram</b>.</li>
          </ul>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Importações recentes</h2>
          {history.length === 0 && <p className="text-sm text-slate-500">Nenhuma ainda.</p>}
          <ul className="divide-y divide-slate-100 text-sm">
            {history.map((h) => (
              <li key={h.i.id} className="flex justify-between gap-2 py-2">
                <span className="truncate">{h.i.filename} <span className="text-slate-400">→ {h.name}</span></span>
                <span className="shrink-0 text-xs text-slate-500">{h.i.itemsCreated} itens • {h.i.origin} • {formatDateTime(h.i.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
