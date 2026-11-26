import { and, eq, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { posts, postTargets, projects, socialAccounts } from "@/db/schema";
import { fullCaption, logActivity } from "@/lib/posts";
import { publishToPlatform } from "@/lib/platforms";
import { mediaItems } from "@/lib/storage";
import { notifyLinked } from "@/lib/telegram";

/**
 * REGRA DE OURO: só publica posts com status "approved" E approvedAt preenchido.
 * Nenhum outro caminho no sistema chama os publicadores.
 */
export async function processQueue(opts: { postId?: number } = {}) {
  const now = new Date();
  const due = await db
    .select({ id: posts.id })
    .from(posts)
    .where(
      and(
        isNotNull(posts.approvedAt),
        lte(posts.scheduledAt, now),
        or(eq(posts.status, "approved"), eq(posts.status, "publishing")),
        opts.postId ? eq(posts.id, opts.postId) : undefined,
      ),
    )
    .limit(10);

  const summary: { postId: number; result: string }[] = [];
  for (const { id } of due) {
    // "claim" atômico para evitar execuções simultâneas
    const claimed = await db
      .update(posts)
      .set({ status: "publishing", updatedAt: new Date() })
      .where(
        and(
          eq(posts.id, id),
          isNotNull(posts.approvedAt),
          or(eq(posts.status, "approved"), and(eq(posts.status, "publishing"), sql`${posts.updatedAt} < now() - interval '20 seconds'`)),
        ),
      )
      .returning();
    if (!claimed.length) continue;
    const post = claimed[0];
    summary.push({ postId: id, result: await runPost(post) });
  }
  return summary;
}

async function runPost(post: typeof posts.$inferSelect): Promise<string> {
  const items = await mediaItems(post.mediaIds);
  const targets = await db
    .select({ t: postTargets, a: socialAccounts })
    .from(postTargets)
    .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.accountId))
    .where(and(eq(postTargets.postId, post.id), inArray(postTargets.status, ["pending", "processing", "failed"])));

  for (const { t, a } of targets) {
    try {
      const r = await publishToPlatform({
        account: a,
        title: post.title,
        caption: post.caption,
        text: fullCaption(post),
        format: post.format,
        items: items.map((m) => ({ kind: m.kind, publicUrl: m.publicUrl, mimeType: m.mimeType })),
        meta: t.meta ?? {},
      });
      if (r.state === "processing") {
        await db.update(postTargets).set({ status: "processing", meta: r.meta, error: null }).where(eq(postTargets.id, t.id));
      } else {
        await db
          .update(postTargets)
          .set({
            status: "published",
            publishedUrl: r.url ?? null,
            externalId: r.externalId ?? null,
            simulated: !!r.simulated,
            error: null,
            publishedAt: new Date(),
          })
          .where(eq(postTargets.id, t.id));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "erro desconhecido";
      await db.update(postTargets).set({ status: "failed", error: msg }).where(eq(postTargets.id, t.id));
      await logActivity(post.id, `Falha em @${a.handle} (${a.platform}): ${msg}`);
    }
  }

  const all = await db.select().from(postTargets).where(eq(postTargets.postId, post.id));
  const failed = all.filter((x) => x.status === "failed");
  const processing = all.filter((x) => x.status === "processing" || x.status === "pending");

  if (processing.length) {
    // volta para "approved" para a próxima rodada continuar de onde parou
    await db.update(posts).set({ status: "approved", updatedAt: new Date(0) }).where(eq(posts.id, post.id));
    return "processing";
  }
  if (failed.length) {
    await db.update(posts).set({ status: "failed", updatedAt: new Date() }).where(eq(posts.id, post.id));
    await notifyLinked(`⚠️ Falha ao publicar "${post.title || "post #" + post.id}".\n${failed.map((f) => f.error).join("\n")}`);
    return "failed";
  }
  await db.update(posts).set({ status: "published", publishedAt: new Date(), updatedAt: new Date() }).where(eq(posts.id, post.id));
  const accs = await db
    .select({ a: socialAccounts, t: postTargets })
    .from(postTargets)
    .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.accountId))
    .where(eq(postTargets.postId, post.id));
  await logActivity(post.id, "Publicada com sucesso.");
  const [proj] = await db.select().from(projects).where(eq(projects.id, post.projectId)).limit(1);
  await notifyLinked(
    `✅ Publicado${proj ? ` (${proj.name})` : ""}: ${post.title || "post #" + post.id}\n` +
      accs.map((x) => `• ${x.a.platform} @${x.a.handle}${x.t.simulated ? " (simulado — conta sem token)" : ""} ${x.t.publishedUrl ?? ""}`).join("\n"),
  );
  return "published";
}
