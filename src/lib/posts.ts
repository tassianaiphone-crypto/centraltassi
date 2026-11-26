import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, posts, postTargets, projects, socialAccounts } from "@/db/schema";
import { generateImage, generatePostContent, type ProjectCtx } from "@/lib/ai";
import { saveMedia } from "@/lib/storage";

export type Post = typeof posts.$inferSelect;
export type Project = typeof projects.$inferSelect;

export async function logActivity(postId: number | null, message: string) {
  await db.insert(activityLog).values({ postId, message });
}

export function projectCtx(p: Project): ProjectCtx {
  return p;
}

export function fullCaption(p: Pick<Post, "caption" | "cta" | "hashtags">) {
  return [p.caption.trim(), p.cta.trim(), p.hashtags.trim()].filter(Boolean).join("\n\n");
}

export async function getProject(id: number) {
  const [p] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  return p ?? null;
}

export async function getPost(id: number) {
  const [p] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  return p ?? null;
}

export async function accountsForPlatforms(projectId: number, platforms: string[]) {
  if (!platforms.length) return [];
  return db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.projectId, projectId), inArray(socialAccounts.platform, platforms)));
}

export async function setTargets(postId: number, accountIds: number[]) {
  const existing = await db.select().from(postTargets).where(eq(postTargets.postId, postId));
  const keep = new Set(accountIds);
  for (const t of existing) {
    if (!keep.has(t.accountId) && t.status !== "published") {
      await db.delete(postTargets).where(eq(postTargets.id, t.id));
    }
  }
  const have = new Set(existing.map((t) => t.accountId));
  const toAdd = accountIds.filter((id) => !have.has(id));
  if (toAdd.length) {
    await db.insert(postTargets).values(toAdd.map((accountId) => ({ postId, accountId }))).onConflictDoNothing();
  }
}

/** Qualquer alteração de conteúdo/horário em post aprovado volta para "aguardando aprovação". */
export async function touchContent(postId: number) {
  const post = await getPost(postId);
  if (post && (post.status === "approved" || post.status === "rejected" || post.status === "failed")) {
    await db
      .update(posts)
      .set({ status: "awaiting_approval", approvedAt: null, updatedAt: new Date() })
      .where(eq(posts.id, postId));
    await logActivity(postId, "Conteúdo alterado — a aprovação foi reiniciada.");
  }
}

export async function approvePost(postId: number): Promise<{ ok: boolean; error?: string }> {
  const post = await getPost(postId);
  if (!post) return { ok: false, error: "Publicação não encontrada." };
  if (post.status === "published" || post.status === "publishing") return { ok: false, error: "Esta publicação já foi enviada." };
  if (!post.caption.trim() && !post.mediaIds.length) return { ok: false, error: "Adicione legenda ou mídia antes de aprovar." };
  if (!post.scheduledAt) return { ok: false, error: "Defina dia e horário antes de aprovar." };
  const targets = await db.select().from(postTargets).where(eq(postTargets.postId, postId));
  if (!targets.length) return { ok: false, error: "Escolha pelo menos uma conta/rede social." };
  await db
    .update(postTargets)
    .set({ status: "pending", error: null })
    .where(and(eq(postTargets.postId, postId), eq(postTargets.status, "failed")));
  await db.update(posts).set({ status: "approved", approvedAt: new Date(), updatedAt: new Date() }).where(eq(posts.id, postId));
  await logActivity(postId, "Aprovada por você — entrou na fila de publicação.");
  return { ok: true };
}

export async function rejectPost(postId: number) {
  await db.update(posts).set({ status: "rejected", approvedAt: null, updatedAt: new Date() }).where(eq(posts.id, postId));
  await logActivity(postId, "Reprovada.");
}

export async function requestApproval(postId: number) {
  await db
    .update(posts)
    .set({ status: "awaiting_approval", approvedAt: null, updatedAt: new Date() })
    .where(eq(posts.id, postId));
}

/** Etapa "Produção": IA escreve legenda/hashtags/CTA e (opcional) cria a imagem. */
export async function produceContent(postId: number, opts: { withImage?: boolean } = {}) {
  const post = await getPost(postId);
  if (!post) throw new Error("Publicação não encontrada.");
  const project = await getProject(post.projectId);
  if (!project) throw new Error("Projeto não encontrado.");
  const targets = await db
    .select({ platform: socialAccounts.platform })
    .from(postTargets)
    .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.accountId))
    .where(eq(postTargets.postId, postId));
  const platforms = [...new Set(targets.map((t) => t.platform))];

  const content = await generatePostContent(projectCtx(project), {
    brief: post.brief || post.title,
    format: post.format,
    platforms,
    currentCaption: post.caption,
  });

  const patch: Partial<typeof posts.$inferInsert> = {
    title: post.title || content.title,
    caption: content.caption,
    hashtags: content.hashtags,
    cta: content.cta,
    updatedAt: new Date(),
  };

  let imageError: string | null = null;
  const wantsImage = opts.withImage && post.format !== "video" && post.format !== "reel" && post.format !== "text";
  if (wantsImage && post.mediaIds.length === 0) {
    try {
      const buf = await generateImage(content.imagePrompt);
      const id = await saveMedia(buf, "image/png", `ia-${postId}.png`);
      patch.mediaIds = [id];
    } catch (e) {
      imageError = e instanceof Error ? e.message : "erro ao gerar imagem";
    }
  }
  await db.update(posts).set(patch).where(eq(posts.id, postId));
  await touchContent(postId);
  const fresh = await getPost(postId);
  if (fresh && (fresh.status === "planning" || fresh.status === "draft")) await requestApproval(postId);
  await logActivity(postId, `Conteúdo produzido pela IA${imageError ? ` (imagem não gerada: ${imageError})` : ""}.`);
  return { imageError };
}
