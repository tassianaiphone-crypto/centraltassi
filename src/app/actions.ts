"use server";

import { randomBytes } from "crypto";
import { and, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { PLATFORMS, posts, postTargets, projects, socialAccounts, telegramLinks, users } from "@/db/schema";
import { generatePostContent, improveCaption, planCalendar, suggestHashtags, generateImage } from "@/lib/ai";
import { endSession, hashPassword, requireUser, startSession, verifyPassword } from "@/lib/auth";
import { createPlannedPosts } from "@/lib/importer";
import { processQueue } from "@/lib/publish";
import {
  approvePost,
  getPost,
  getProject,
  logActivity,
  produceContent,
  projectCtx,
  rejectPost,
  requestApproval,
  setTargets,
  touchContent,
} from "@/lib/posts";
import { appUrl, saveMedia } from "@/lib/storage";
import { tg, telegramConfigured } from "@/lib/telegram";
import { fromInputValue, todayInZone } from "@/lib/time";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Erro inesperado" });
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// ---------------- autenticação ----------------
export async function loginAction(_prev: { error?: string } | undefined, form: FormData) {
  const [{ total }] = await db.select({ total: count() }).from(users);
  const email = str(form, "email").toLowerCase();
  const password = str(form, "password");
  if (total === 0) {
    const name = str(form, "name") || "Admin";
    if (password.length < 8) return { error: "A senha precisa ter pelo menos 8 caracteres." };
    if (!email.includes("@")) return { error: "Informe um e-mail válido." };
    const [u] = await db.insert(users).values({ name, email, passwordHash: hashPassword(password) }).returning();
    await startSession(u.id);
    redirect("/");
  }
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!u || !verifyPassword(password, u.passwordHash)) return { error: "E-mail ou senha incorretos." };
  await startSession(u.id);
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function changePasswordAction(form: FormData): Promise<Res> {
  const user = await requireUser();
  const next = str(form, "newPassword");
  if (!verifyPassword(str(form, "current"), user.passwordHash)) return { ok: false, error: "Senha atual incorreta." };
  if (next.length < 8) return { ok: false, error: "A nova senha precisa ter 8+ caracteres." };
  await db.update(users).set({ passwordHash: hashPassword(next) }).where(eq(users.id, user.id));
  return { ok: true };
}

// ---------------- projetos ----------------
export async function saveProjectAction(form: FormData): Promise<Res<{ id: number }>> {
  await requireUser();
  try {
    const id = Number(form.get("id")) || null;
    const values = {
      name: str(form, "name"),
      niche: str(form, "niche"),
      audience: str(form, "audience"),
      tone: str(form, "tone"),
      brandNotes: str(form, "brandNotes"),
      defaultHashtags: str(form, "defaultHashtags"),
      timezone: str(form, "timezone") || "America/Sao_Paulo",
      color: str(form, "color") || "#7c3aed",
    };
    if (!values.name) return { ok: false, error: "Dê um nome ao projeto." };
    if (id) {
      await db.update(projects).set(values).where(eq(projects.id, id));
      revalidatePath("/", "layout");
      return { ok: true, id };
    }
    const [p] = await db.insert(projects).values(values).returning({ id: projects.id });
    revalidatePath("/", "layout");
    return { ok: true, id: p.id };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteProjectAction(id: number) {
  await requireUser();
  await db.delete(projects).where(eq(projects.id, id));
  revalidatePath("/", "layout");
  redirect("/projects");
}

// ---------------- contas ----------------
export async function saveAccountAction(form: FormData): Promise<Res> {
  await requireUser();
  try {
    const id = Number(form.get("id")) || null;
    const platform = str(form, "platform");
    if (!(PLATFORMS as readonly string[]).includes(platform)) return { ok: false, error: "Rede inválida." };
    const handle = str(form, "handle").replace(/^@/, "");
    if (!handle) return { ok: false, error: "Informe o @ da conta." };
    const base = {
      platform,
      handle,
      displayName: str(form, "displayName"),
      externalId: str(form, "externalId"),
    };
    if (id) {
      const token = str(form, "accessToken");
      const refresh = str(form, "refreshToken");
      await db
        .update(socialAccounts)
        .set({ ...base, ...(token ? { accessToken: token } : {}), ...(refresh ? { refreshToken: refresh } : {}) })
        .where(eq(socialAccounts.id, id));
    } else {
      await db.insert(socialAccounts).values({
        ...base,
        projectId: Number(form.get("projectId")),
        accessToken: str(form, "accessToken"),
        refreshToken: str(form, "refreshToken"),
      });
    }
    revalidatePath("/projects", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteAccountAction(id: number) {
  await requireUser();
  await db.delete(socialAccounts).where(eq(socialAccounts.id, id));
  revalidatePath("/projects", "layout");
}

// ---------------- publicações ----------------
export async function savePostAction(form: FormData): Promise<Res<{ id: number }>> {
  await requireUser();
  try {
    const id = Number(form.get("id")) || null;
    const projectId = Number(form.get("projectId"));
    const project = await getProject(projectId);
    if (!project) return { ok: false, error: "Escolha um projeto." };
    const accountIds = form.getAll("accountIds").map(Number).filter(Boolean);
    let mediaIds: number[] = [];
    try {
      mediaIds = JSON.parse(str(form, "mediaIds") || "[]");
    } catch {}
    const values = {
      projectId,
      title: str(form, "title"),
      brief: str(form, "brief"),
      format: str(form, "format") || "image",
      caption: String(form.get("caption") ?? "").trim(),
      hashtags: str(form, "hashtags"),
      cta: str(form, "cta"),
      mediaIds,
      scheduledAt: fromInputValue(str(form, "scheduledAt"), project.timezone),
      updatedAt: new Date(),
    };
    let postId = id;
    if (id) {
      const old = await getPost(id);
      if (!old) return { ok: false, error: "Publicação não encontrada." };
      if (old.status === "published" || old.status === "publishing") return { ok: false, error: "Publicação já enviada — não pode ser editada." };
      const changed =
        old.caption !== values.caption ||
        old.hashtags !== values.hashtags ||
        old.cta !== values.cta ||
        old.format !== values.format ||
        JSON.stringify(old.mediaIds) !== JSON.stringify(values.mediaIds) ||
        (old.scheduledAt?.getTime() ?? 0) !== (values.scheduledAt?.getTime() ?? 0);
      await db.update(posts).set(values).where(eq(posts.id, id));
      await setTargets(id, accountIds);
      if (changed) await touchContent(id);
    } else {
      const source = str(form, "source") || "manual";
      const [p] = await db
        .insert(posts)
        .values({ ...values, status: "draft", source })
        .returning({ id: posts.id });
      postId = p.id;
      await setTargets(p.id, accountIds);
      await logActivity(p.id, source === "ai" ? "Criada com ajuda da IA." : "Criada manualmente.");
    }

    const intent = str(form, "intent");
    if (intent === "request") await requestApproval(postId!);
    if (intent === "approve") {
      const r = await approvePost(postId!);
      if (!r.ok) return { ok: false, error: r.error! };
    }
    revalidatePath("/", "layout");
    return { ok: true, id: postId! };
  } catch (e) {
    return fail(e);
  }
}

export async function approveAction(postId: number): Promise<Res> {
  await requireUser();
  const r = await approvePost(postId);
  revalidatePath("/", "layout");
  return r.ok ? { ok: true } : { ok: false, error: r.error! };
}

export async function rejectAction(postId: number): Promise<Res> {
  await requireUser();
  await rejectPost(postId);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function requestApprovalAction(postId: number): Promise<Res> {
  await requireUser();
  await requestApproval(postId);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deletePostAction(postId: number): Promise<Res> {
  await requireUser();
  await db.delete(posts).where(eq(posts.id, postId));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Só funciona para posts JÁ aprovados: antecipa o horário para agora e roda a fila. */
export async function publishNowAction(postId: number): Promise<Res<{ summary: string }>> {
  await requireUser();
  try {
    const post = await getPost(postId);
    if (!post || post.status !== "approved" || !post.approvedAt) return { ok: false, error: "Aprove a publicação antes de publicar." };
    await db.update(posts).set({ scheduledAt: new Date(Date.now() - 1000) }).where(eq(posts.id, postId));
    const r = await processQueue({ postId });
    revalidatePath("/", "layout");
    return { ok: true, summary: r[0]?.result ?? "sem alterações" };
  } catch (e) {
    return fail(e);
  }
}

export async function retryPostAction(postId: number): Promise<Res> {
  await requireUser();
  const post = await getPost(postId);
  if (!post || post.status !== "failed" || !post.approvedAt) return { ok: false, error: "Nada para repetir." };
  await db.update(postTargets).set({ status: "pending", error: null }).where(and(eq(postTargets.postId, postId), eq(postTargets.status, "failed")));
  await db.update(posts).set({ status: "approved" }).where(eq(posts.id, postId));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function runQueueAction(): Promise<Res<{ count: number }>> {
  await requireUser();
  try {
    const r = await processQueue();
    revalidatePath("/", "layout");
    return { ok: true, count: r.length };
  } catch (e) {
    return fail(e);
  }
}

// ---------------- IA ----------------
export async function aiDraftAction(input: {
  projectId: number;
  brief: string;
  format: string;
  platforms: string[];
  caption?: string;
  withImage?: boolean;
}): Promise<Res<{ content: { title: string; caption: string; hashtags: string; cta: string }; mediaId?: number; imageError?: string }>> {
  await requireUser();
  try {
    const project = await getProject(input.projectId);
    if (!project) return { ok: false, error: "Projeto não encontrado." };
    const content = await generatePostContent(projectCtx(project), {
      brief: input.brief,
      format: input.format,
      platforms: input.platforms,
      currentCaption: input.caption,
    });
    let mediaId: number | undefined;
    let imageError: string | undefined;
    if (input.withImage && !["video", "reel", "text"].includes(input.format)) {
      try {
        mediaId = await saveMedia(await generateImage(content.imagePrompt), "image/png", "arte-ia.png");
      } catch (e) {
        imageError = e instanceof Error ? e.message : "erro";
      }
    }
    return { ok: true, content, mediaId, imageError };
  } catch (e) {
    return fail(e);
  }
}

export async function aiImproveCaptionAction(projectId: number, caption: string, instruction: string): Promise<Res<{ caption: string }>> {
  await requireUser();
  try {
    const project = await getProject(projectId);
    if (!project) return { ok: false, error: "Projeto não encontrado." };
    if (!caption.trim()) return { ok: false, error: "Escreva uma legenda para eu melhorar." };
    return { ok: true, caption: await improveCaption(projectCtx(project), caption, instruction) };
  } catch (e) {
    return fail(e);
  }
}

export async function aiHashtagsAction(projectId: number, caption: string, platforms: string[]): Promise<Res<{ hashtags: string }>> {
  await requireUser();
  try {
    const project = await getProject(projectId);
    if (!project) return { ok: false, error: "Projeto não encontrado." };
    return { ok: true, hashtags: await suggestHashtags(projectCtx(project), caption, platforms) };
  } catch (e) {
    return fail(e);
  }
}

export async function aiProducePostAction(postId: number, withImage: boolean): Promise<Res<{ imageError?: string | null }>> {
  await requireUser();
  try {
    const r = await produceContent(postId, { withImage });
    revalidatePath("/", "layout");
    return { ok: true, imageError: r.imageError };
  } catch (e) {
    return fail(e);
  }
}

export async function aiPlanCalendarAction(form: FormData): Promise<Res<{ created: number }>> {
  await requireUser();
  try {
    const projectId = Number(form.get("projectId"));
    const project = await getProject(projectId);
    if (!project) return { ok: false, error: "Projeto não encontrado." };
    const platforms = form.getAll("platforms").map(String);
    if (!platforms.length) return { ok: false, error: "Escolha pelo menos uma rede." };
    const items = await planCalendar(projectCtx(project), {
      startDate: str(form, "startDate") || todayInZone(project.timezone),
      days: Math.min(Math.max(Number(form.get("days")) || 14, 7), 60),
      perWeek: Math.min(Math.max(Number(form.get("perWeek")) || 3, 1), 14),
      platforms,
      focus: str(form, "focus"),
    });
    const created = await createPlannedPosts(projectId, items, "ai");
    revalidatePath("/", "layout");
    return { ok: true, created };
  } catch (e) {
    return fail(e);
  }
}

// ---------------- Telegram ----------------
export async function createTelegramLinkAction() {
  const user = await requireUser();
  const code = randomBytes(4).toString("hex").toUpperCase();
  await db.insert(telegramLinks).values({ userId: user.id, code });
  revalidatePath("/telegram");
}

export async function deleteTelegramLinkAction(id: number) {
  await requireUser();
  await db.delete(telegramLinks).where(eq(telegramLinks.id, id));
  revalidatePath("/telegram");
}

export async function setTelegramWebhookAction(): Promise<Res<{ url: string }>> {
  await requireUser();
  if (!telegramConfigured()) return { ok: false, error: "Defina TELEGRAM_BOT_TOKEN nas variáveis de ambiente." };
  const url = `${appUrl()}/api/telegram/webhook`;
  if (!url.startsWith("https://")) return { ok: false, error: `O Telegram exige HTTPS. URL atual: ${url}. Defina APP_URL com o endereço público do site.` };
  const r = await tg("setWebhook", {
    url,
    secret_token: process.env.TELEGRAM_WEBHOOK_SECRET || undefined,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  if (r === null) return { ok: false, error: "O Telegram recusou o webhook. Confira o token do bot." };
  await tg("setMyCommands", {
    commands: [
      { command: "ajuda", description: "O que o assistente faz" },
      { command: "projetos", description: "Escolher o projeto ativo" },
      { command: "pendentes", description: "Publicações aguardando aprovação" },
      { command: "fila", description: "Próximas publicações aprovadas" },
      { command: "ideia", description: "IA cria uma postagem" },
      { command: "planejar", description: "IA planeja o calendário" },
    ],
  });
  return { ok: true, url };
}
