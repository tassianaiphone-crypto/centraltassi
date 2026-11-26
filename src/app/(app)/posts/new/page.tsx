import { asc } from "drizzle-orm";
import { db } from "@/db";
import { projects, socialAccounts } from "@/db/schema";
import { Card, PageHeader } from "@/components/ui";
import PostEditor from "@/components/PostEditor";
import Link from "next/link";

export default async function NewPostPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const sp = await searchParams;
  const projs = await db.select().from(projects).orderBy(asc(projects.name));
  const accs = await db.select().from(socialAccounts);
  if (!projs.length) {
    return (
      <Card>
        <p className="mb-2 font-semibold">Crie um projeto primeiro</p>
        <Link href="/projects" className="text-violet-700 underline">Ir para Projetos</Link>
      </Card>
    );
  }
  const projectId = projs.find((p) => p.id === Number(sp.project))?.id ?? projs[0].id;
  return (
    <>
      <PageHeader title="Adicionar publicação" subtitle="Crie com a IA, escreva você mesmo, envie imagem, carrossel, vídeo ou Reel." />
      <PostEditor
        projects={projs.map((p) => ({
          id: p.id,
          name: p.name,
          timezone: p.timezone,
          accounts: accs.filter((a) => a.projectId === p.id).map((a) => ({ id: a.id, platform: a.platform, handle: a.handle })),
        }))}
        post={{
          projectId,
          title: "",
          brief: "",
          format: "image",
          caption: "",
          hashtags: "",
          cta: "",
          status: "draft",
          source: "manual",
          scheduledAt: "",
          mediaIds: [],
        }}
        media={[]}
        selected={[]}
        targets={[]}
        log={[]}
      />
    </>
  );
}
