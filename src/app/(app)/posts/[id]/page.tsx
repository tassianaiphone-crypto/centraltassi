import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, posts, postTargets, projects, socialAccounts } from "@/db/schema";
import { mediaItems } from "@/lib/storage";
import { formatDateTime, toInputValue } from "@/lib/time";
import { PageHeader } from "@/components/ui";
import PostEditor from "@/components/PostEditor";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [post] = await db.select().from(posts).where(eq(posts.id, Number(id))).limit(1);
  if (!post) notFound();
  const projs = await db.select().from(projects).orderBy(asc(projects.name));
  const accs = await db.select().from(socialAccounts);
  const project = projs.find((p) => p.id === post.projectId)!;
  const tgts = await db
    .select({ t: postTargets, a: socialAccounts })
    .from(postTargets)
    .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.accountId))
    .where(eq(postTargets.postId, post.id));
  const media = await mediaItems(post.mediaIds);
  const log = await db.select().from(activityLog).where(eq(activityLog.postId, post.id)).orderBy(desc(activityLog.createdAt)).limit(15);
  return (
    <>
      <PageHeader title={post.title || `Publicação #${post.id}`} subtitle={`${project.name} • origem: ${post.source}`} />
      <PostEditor
        key={`${post.id}-${post.updatedAt.getTime()}-${post.status}`}
        projects={projs.map((p) => ({
          id: p.id,
          name: p.name,
          timezone: p.timezone,
          accounts: accs.filter((a) => a.projectId === p.id).map((a) => ({ id: a.id, platform: a.platform, handle: a.handle })),
        }))}
        post={{
          id: post.id,
          projectId: post.projectId,
          title: post.title,
          brief: post.brief,
          format: post.format,
          caption: post.caption,
          hashtags: post.hashtags,
          cta: post.cta,
          status: post.status,
          source: post.source,
          scheduledAt: toInputValue(post.scheduledAt, project.timezone),
          mediaIds: post.mediaIds,
        }}
        media={media.map((m) => ({ id: m.id, kind: m.kind, url: m.publicUrl.startsWith("http://localhost") ? `/api/media/${m.id}` : m.publicUrl }))}
        selected={tgts.map((x) => x.a.id)}
        targets={tgts.map((x) => ({
          accountId: x.a.id,
          platform: x.a.platform,
          handle: x.a.handle,
          status: x.t.status,
          url: x.t.publishedUrl,
          error: x.t.error,
          simulated: x.t.simulated,
        }))}
        log={log.map((l) => ({ message: l.message, at: formatDateTime(l.createdAt, project.timezone) }))}
      />
    </>
  );
}
