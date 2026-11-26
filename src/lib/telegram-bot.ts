import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { posts, postTargets, projects, socialAccounts, telegramLinks } from "@/db/schema";
import {
  aiConfigured,
  improveCaption,
  parseTelegramMessage,
  planCalendar,
  type TelegramIntent,
} from "@/lib/ai";
import { importCalendarFile, createPlannedPosts } from "@/lib/importer";
import {
  approvePost,
  fullCaption,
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
import { appUrl, mediaItems, saveMedia } from "@/lib/storage";
import { downloadTelegramFile, send, sendMedia, tg, type InlineKeyboard } from "@/lib/telegram";
import { formatDateTime, todayInZone, weekdayInZone, zonedToUtc } from "@/lib/time";

type TgFile = { file_id: string; mime_type?: string; file_name?: string };
type TgMsg = {
  message_id: number;
  chat: { id: number };
  from?: { username?: string };
  text?: string;
  caption?: string;
  photo?: TgFile[];
  video?: TgFile;
  animation?: TgFile;
  document?: TgFile;
  media_group_id?: string;
};
type TgUpdate = {
  message?: TgMsg;
  callback_query?: { id: string; data?: string; message?: TgMsg };
};
type Link = typeof telegramLinks.$inferSelect;
type State = Link["state"];

const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const CALENDAR_EXT = ["pdf", "xlsx", "xls", "docx", "csv", "md", "markdown", "txt"];

const HELP = `🤖 *Assistente da Central Social*

Envie uma foto, vídeo ou álbum (carrossel) e escreva, por exemplo:
"Publique no @elora.maternidade na próxima sexta às 18h. Use esta legenda: ..."

Eu monto tudo e mando uma prévia para você aprovar. Nada é publicado sem a sua aprovação.

Comandos:
/projetos — lista e escolhe o projeto ativo
/contas — contas do projeto
/pendentes — publicações aguardando aprovação
/fila — próximas publicações aprovadas
/ideia tema — a IA cria uma postagem
/planejar 14 — a IA planeja o calendário (dias)
/ajuda — esta mensagem

Também aceito calendários (PDF, Excel, Word, CSV ou Markdown) como documento: eu importo para o projeto ativo.`;

// ---------------- utilidades de data (sem IA) ----------------
function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function parseWhen(text: string, tz: string): { date: string | null; time: string | null } {
  const t = norm(text);
  const today = todayInZone(tz);
  let date: string | null = null;
  const dm = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (dm) {
    let y = dm[3] ? Number(dm[3]) : Number(today.slice(0, 4));
    if (y < 100) y += 2000;
    date = `${y}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
  } else if (/\bdepois de amanha\b/.test(t)) date = addDays(today, 2);
  else if (/\bamanha\b/.test(t)) date = addDays(today, 1);
  else if (/\bhoje\b/.test(t)) date = today;
  else {
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    for (let i = 0; i < 7; i++) {
      if (new RegExp(`\\b${WEEKDAYS[i]}`).test(t)) {
        let diff = (i - dow + 7) % 7;
        if (diff === 0 && /proxim[ao]/.test(t)) diff = 7;
        date = addDays(today, diff);
        break;
      }
    }
  }
  let time: string | null = null;
  const tm = t.match(/\b(\d{1,2})\s*(?::|h)\s*(\d{2})?\b/) || t.match(/\bas\s+(\d{1,2})\b/);
  if (tm) time = `${tm[1].padStart(2, "0")}:${(tm[2] || "00").padStart(2, "0")}`;
  return { date, time };
}

function heuristicParse(text: string, handles: string[], tz: string): TelegramIntent {
  const found = [...text.matchAll(/@([\w.]+)/g)].map((m) => m[1].toLowerCase().replace(/\.$/, ""));
  const known = found.filter((h) => handles.includes(h));
  const cap = text.match(/(?:use\s+(?:esta|essa)\s+legenda|legenda)\s*[:\-–]?\s*([\s\S]+)$/i);
  const { date, time } = parseWhen(cap ? text.slice(0, cap.index) : text, tz);
  const platforms = ["instagram", "facebook", "tiktok", "youtube", "pinterest"].filter((p) => norm(text).includes(p));
  return {
    intent: "post",
    handles: known,
    platforms,
    date,
    time,
    caption: cap ? cap[1].trim().replace(/^["“]|["”]$/g, "") : null,
    wantsAICaption: /(crie|criar|gere|gerar|escreva|faca|faz).{0,25}legenda|legenda (com|pela) ia/i.test(text),
    topic: null,
    reply: null,
  };
}

// ---------------- estado / vínculo ----------------
async function setState(link: Link, patch: Partial<State>) {
  const state = { ...link.state, ...patch };
  await db.update(telegramLinks).set({ state }).where(eq(telegramLinks.id, link.id));
  link.state = state;
}

async function allAccounts() {
  return db
    .select({ a: socialAccounts, p: projects })
    .from(socialAccounts)
    .innerJoin(projects, eq(projects.id, socialAccounts.projectId))
    .orderBy(asc(projects.name), asc(socialAccounts.platform));
}

async function activeProject(link: Link) {
  const list = await db.select().from(projects).orderBy(asc(projects.id));
  if (link.state.projectId) {
    const p = list.find((x) => x.id === link.state.projectId);
    if (p) return p;
  }
  return list.length >= 1 ? list[0] : null;
}

// ---------------- prévia e fluxo ----------------
async function targetsOf(postId: number) {
  return db
    .select({ t: postTargets, a: socialAccounts })
    .from(postTargets)
    .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.accountId))
    .where(eq(postTargets.postId, postId));
}

function preview(post: NonNullable<Awaited<ReturnType<typeof getPost>>>, tz: string, tgts: Awaited<ReturnType<typeof targetsOf>>, projectName: string) {
  return `📝 Prévia #${post.id} — ${projectName}
🎯 ${tgts.map((x) => `${x.a.platform} @${x.a.handle}`).join(", ") || "sem conta definida"}
🗓️ ${post.scheduledAt ? formatDateTime(post.scheduledAt, tz) : "sem data"}
🎞️ Formato: ${post.format} • ${post.mediaIds.length} mídia(s)

${fullCaption(post) || "(sem legenda)"}

⚠️ Só será publicado depois que você aprovar.`;
}

async function showPreview(chatId: string, postId: number) {
  const post = await getPost(postId);
  if (!post) return;
  const project = await getProject(post.projectId);
  const tz = project?.timezone || "America/Sao_Paulo";
  const tgts = await targetsOf(postId);
  const items = await mediaItems(post.mediaIds);
  if (items.length && appUrl().startsWith("https://")) {
    await sendMedia(chatId, items.map((m) => ({ kind: m.kind, url: m.publicUrl })));
  }
  const kb: InlineKeyboard = [
    [
      { text: "✅ Aprovar", callback_data: `ap:${postId}` },
      { text: "❌ Reprovar", callback_data: `rj:${postId}` },
    ],
    [
      { text: "✏️ Legenda", callback_data: `ed:${postId}` },
      { text: "✨ IA melhora", callback_data: `ai:${postId}` },
    ],
    [
      { text: "📅 Horário", callback_data: `sc:${postId}` },
      { text: "👥 Contas", callback_data: `ps:${postId}` },
    ],
  ];
  await send(chatId, preview(post, tz, tgts, project?.name || ""), kb);
}

async function pickAccounts(chatId: string, postId: number) {
  const post = await getPost(postId);
  if (!post) return;
  const all = await allAccounts();
  const multi = new Set(all.map((x) => x.p.id)).size > 1;
  const list = multi ? all : all.filter((x) => x.p.id === post.projectId);
  const chosen = new Set((await targetsOf(postId)).map((x) => x.a.id));
  if (!list.length) {
    await send(chatId, "Você ainda não cadastrou contas. Cadastre no painel (Projetos → Contas) e tente de novo.");
    return;
  }
  const kb: InlineKeyboard = list.map((x) => [
    {
      text: `${chosen.has(x.a.id) ? "✅" : "⬜"} ${multi ? x.p.name + " · " : ""}${x.a.platform} @${x.a.handle}`,
      callback_data: `ac:${postId}:${x.a.id}`,
    },
  ]);
  kb.push([{ text: "➡️ Continuar", callback_data: `go:${postId}` }]);
  await send(chatId, "Em qual(is) conta(s) publicar? Toque para marcar:", kb);
}

/** Descobre o que falta no post e pergunta; quando completo, envia a prévia. */
async function continueFlow(link: Link, chatId: string, postId: number) {
  const post = await getPost(postId);
  if (!post) return;
  const tgts = await targetsOf(postId);
  if (!tgts.length) return pickAccounts(chatId, postId);
  if (!post.caption.trim() && post.format !== "text") {
    await setState(link, { postId, awaiting: null });
    return void (await send(chatId, "Recebi sem legenda. Quer que eu crie uma?", [
      [
        { text: "✨ Criar com IA", callback_data: `ai:${postId}` },
        { text: "✍️ Vou escrever", callback_data: `ed:${postId}` },
      ],
      [{ text: "Seguir sem legenda", callback_data: `nc:${postId}` }],
    ]));
  }
  if (!post.scheduledAt) {
    await setState(link, { postId, awaiting: "schedule" });
    return void (await send(chatId, "Quando devo publicar? Responda por exemplo: \"sexta 18h\", \"amanhã 9:30\" ou \"25/12 20h\"."));
  }
  await setState(link, { postId, awaiting: null });
  if (post.status === "draft" || post.status === "planning") await requestApproval(postId);
  await showPreview(chatId, postId);
}

// ---------------- criação a partir de mídia ----------------
function pickFile(m: TgMsg): { file: TgFile; mime: string; name: string } | null {
  if (m.photo?.length) {
    const f = m.photo[m.photo.length - 1];
    return { file: f, mime: "image/jpeg", name: `foto-${f.file_id.slice(-6)}.jpg` };
  }
  if (m.video) return { file: m.video, mime: m.video.mime_type || "video/mp4", name: m.video.file_name || "video.mp4" };
  if (m.animation) return { file: m.animation, mime: m.animation.mime_type || "video/mp4", name: m.animation.file_name || "anim.mp4" };
  if (m.document) {
    const mime = m.document.mime_type || "";
    if (mime.startsWith("image/") || mime.startsWith("video/")) return { file: m.document, mime, name: m.document.file_name || "arquivo" };
  }
  return null;
}

async function parseInstruction(text: string, handles: string[], tz: string, hasMedia: boolean, project?: Awaited<ReturnType<typeof getProject>> | null) {
  if (aiConfigured()) {
    try {
      return await parseTelegramMessage(text, {
        handles,
        today: todayInZone(tz),
        weekday: weekdayInZone(tz),
        hasMedia,
        project: project ? projectCtx(project) : undefined,
      });
    } catch {
      /* cai no parser simples */
    }
  }
  return heuristicParse(text, handles, tz);
}

async function handleMedia(link: Link, chatId: string, m: TgMsg) {
  const picked = pickFile(m)!;
  const dl = await downloadTelegramFile(picked.file.file_id);
  const mediaId = await saveMedia(dl.buffer, picked.mime, picked.name);

  // álbum: mensagens com o mesmo media_group_id viram um carrossel
  if (m.media_group_id && link.state.groupId === m.media_group_id && link.state.postId) {
    const post = await getPost(link.state.postId);
    if (post) {
      await db
        .update(posts)
        .set({ mediaIds: [...post.mediaIds, mediaId], format: "carousel", updatedAt: new Date() })
        .where(eq(posts.id, post.id));
      await send(chatId, `➕ Mídia adicionada ao carrossel #${post.id} (${post.mediaIds.length + 1} itens).`);
      return;
    }
  }

  const accounts = await allAccounts();
  const handles = accounts.map((x) => x.a.handle.toLowerCase());
  const base = await activeProject(link);
  if (!base) return void (await send(chatId, "Crie um projeto no painel antes de enviar publicações."));
  const text = m.caption || "";
  const intent = text
    ? await parseInstruction(text, handles, base.timezone, true, base)
    : ({ handles: [], platforms: [], date: null, time: null, caption: null, wantsAICaption: false } as Partial<TelegramIntent>);

  const matched = accounts.filter((x) =>
    (intent.handles || []).map((h) => h.toLowerCase().replace(/^@/, "")).includes(x.a.handle.toLowerCase()),
  );
  const project = matched[0]?.p ?? base;
  const isVideo = picked.mime.startsWith("video/");
  const scheduledAt = intent.date ? zonedToUtc(intent.date, intent.time || "12:00", project.timezone) : null;

  const [post] = await db
    .insert(posts)
    .values({
      projectId: project.id,
      title: (intent.caption || text || "Enviado pelo Telegram").slice(0, 60),
      format: isVideo ? "reel" : "image",
      caption: intent.caption || "",
      mediaIds: [mediaId],
      status: "draft",
      source: "telegram",
      scheduledAt,
    })
    .returning();
  let targetIds = matched.filter((x) => x.p.id === project.id).map((x) => x.a.id);
  if (!targetIds.length && intent.platforms?.length) {
    targetIds = accounts.filter((x) => x.p.id === project.id && intent.platforms!.includes(x.a.platform)).map((x) => x.a.id);
  }
  if (targetIds.length) await setTargets(post.id, targetIds);
  await logActivity(post.id, "Recebida pelo Telegram.");
  await setState(link, { projectId: project.id, postId: post.id, groupId: m.media_group_id, awaiting: null });

  if (intent.wantsAICaption && !post.caption) {
    try {
      await send(chatId, "✨ Criando a legenda...");
      await produceContent(post.id, { withImage: false });
    } catch (e) {
      await send(chatId, `Não consegui criar a legenda: ${e instanceof Error ? e.message : "erro"}`);
    }
  }
  await continueFlow(link, chatId, post.id);
}

async function handleCalendarFile(link: Link, chatId: string, m: TgMsg) {
  const doc = m.document!;
  const project = await activeProject(link);
  if (!project) return void (await send(chatId, "Crie um projeto no painel antes de importar calendários."));
  await send(chatId, `📥 Lendo o calendário "${doc.file_name}" para o projeto ${project.name}...`);
  const dl = await downloadTelegramFile(doc.file_id);
  const created = await importCalendarFile(project.id, dl.buffer, doc.file_name || "calendario.txt", "telegram");
  await send(chatId, `✅ Importei ${created} publicação(ões) para o calendário de ${project.name}. Use /pendentes ou abra o painel para produzir e aprovar.`);
}

// ---------------- comandos ----------------
async function listPosts(chatId: string, statuses: string[], title: string) {
  const rows = await db
    .select()
    .from(posts)
    .where(inArray(posts.status, statuses))
    .orderBy(asc(posts.scheduledAt))
    .limit(10);
  if (!rows.length) return void (await send(chatId, `${title}: nada por aqui. ✨`));
  const kb: InlineKeyboard = rows.map((p) => [
    { text: `#${p.id} ${p.title.slice(0, 28) || "post"} · ${p.scheduledAt ? formatDateTime(p.scheduledAt) : "s/ data"}`, callback_data: `pv:${p.id}` },
  ]);
  await send(chatId, `${title} (toque para ver):`, kb);
}

async function ideaFlow(link: Link, chatId: string, topic: string, intent?: Partial<TelegramIntent>) {
  const accounts = await allAccounts();
  const matched = accounts.filter((x) => (intent?.handles || []).map((h) => h.toLowerCase()).includes(x.a.handle.toLowerCase()));
  const project = matched[0]?.p ?? (await activeProject(link));
  if (!project) return void (await send(chatId, "Crie um projeto no painel primeiro."));
  await send(chatId, "✨ Criando a postagem com IA (texto + arte)...");
  const scheduledAt = intent?.date ? zonedToUtc(intent.date, intent.time || "12:00", project.timezone) : null;
  const [post] = await db
    .insert(posts)
    .values({ projectId: project.id, title: topic.slice(0, 60), brief: topic, format: "image", status: "draft", source: "ai", scheduledAt })
    .returning();
  const ids = matched.filter((x) => x.p.id === project.id).map((x) => x.a.id);
  if (ids.length) await setTargets(post.id, ids);
  try {
    const r = await produceContent(post.id, { withImage: true });
    if (r.imageError) await send(chatId, `⚠️ Texto criado, mas a imagem falhou: ${r.imageError}`);
  } catch (e) {
    return void (await send(chatId, `Não consegui criar: ${e instanceof Error ? e.message : "erro"}`));
  }
  await setState(link, { projectId: project.id, postId: post.id });
  await continueFlow(link, chatId, post.id);
}

async function handleCommand(link: Link, chatId: string, text: string) {
  const [cmdRaw, ...rest] = text.trim().split(/\s+/);
  const cmd = cmdRaw.split("@")[0].toLowerCase();
  const arg = rest.join(" ");
  switch (cmd) {
    case "/start":
    case "/ajuda":
    case "/help":
      return void (await send(chatId, HELP.replace(/\*/g, "")));
    case "/projetos": {
      const list = await db.select().from(projects).orderBy(asc(projects.id));
      if (!list.length) return void (await send(chatId, "Nenhum projeto ainda. Crie no painel."));
      const active = await activeProject(link);
      return void (await send(
        chatId,
        `Projeto ativo: ${active?.name}\nToque para trocar:`,
        list.map((p) => [{ text: `${p.id === active?.id ? "✅ " : ""}${p.name}`, callback_data: `pj:${p.id}` }]),
      ));
    }
    case "/contas": {
      const p = await activeProject(link);
      const list = (await allAccounts()).filter((x) => x.p.id === p?.id);
      return void (await send(chatId, list.length ? `Contas de ${p?.name}:\n` + list.map((x) => `• ${x.a.platform} @${x.a.handle}${x.a.accessToken ? "" : " (sem token — modo teste)"}`).join("\n") : "Sem contas neste projeto."));
    }
    case "/pendentes":
      return listPosts(chatId, ["awaiting_approval"], "⏳ Aguardando sua aprovação");
    case "/fila":
      return listPosts(chatId, ["approved", "publishing"], "📤 Fila de publicação");
    case "/ideia":
      if (!arg) return void (await send(chatId, "Use: /ideia tema da postagem"));
      return ideaFlow(link, chatId, arg);
    case "/planejar": {
      const p = await activeProject(link);
      if (!p) return void (await send(chatId, "Crie um projeto primeiro."));
      const days = Math.min(Math.max(parseInt(arg) || 14, 7), 60);
      const accs = (await allAccounts()).filter((x) => x.p.id === p.id);
      const platforms = [...new Set(accs.map((x) => x.a.platform))];
      await send(chatId, `🗓️ Planejando ${days} dias para ${p.name}...`);
      const items = await planCalendar(projectCtx(p), {
        startDate: todayInZone(p.timezone),
        days,
        perWeek: 3,
        platforms: platforms.length ? platforms : ["instagram"],
        focus: "",
      });
      const n = await createPlannedPosts(p.id, items, "ai");
      return void (await send(chatId, `✅ ${n} vagas criadas no calendário (status "planejado"). Abra o painel para produzir o conteúdo e aprovar.`));
    }
    default:
      return void (await send(chatId, "Comando não reconhecido. Envie /ajuda."));
  }
}

// ---------------- entrada principal ----------------
export async function handleUpdate(update: TgUpdate) {
  if (update.callback_query) return handleCallback(update.callback_query);
  const m = update.message;
  if (!m) return;
  const chatId = String(m.chat.id);
  const text = (m.text || "").trim();

  // vínculo seguro: /vincular CODIGO (ou /start CODIGO)
  const linkCmd = text.match(/^\/(?:vincular|start)(?:@\w+)?\s+([A-Za-z0-9-]{4,})/);
  if (linkCmd) {
    const [row] = await db.select().from(telegramLinks).where(eq(telegramLinks.code, linkCmd[1].toUpperCase())).limit(1);
    if (!row) return void (await send(chatId, "Código inválido. Gere um novo no painel (menu Telegram)."));
    await db.update(telegramLinks).set({ chatId, username: m.from?.username ?? null }).where(eq(telegramLinks.id, row.id));
    return void (await send(chatId, "✅ Telegram vinculado à sua Central Social! Envie /ajuda para ver o que posso fazer."));
  }

  const [link] = await db.select().from(telegramLinks).where(eq(telegramLinks.chatId, chatId)).limit(1);
  if (!link) {
    return void (await send(chatId, "🔒 Este chat não está vinculado. No painel, abra o menu Telegram, gere um código e envie aqui:\n/vincular SEU-CODIGO"));
  }

  try {
    if (pickFile(m)) return await handleMedia(link, chatId, m);
    if (m.document) {
      const ext = (m.document.file_name || "").toLowerCase().split(".").pop() || "";
      if (CALENDAR_EXT.includes(ext)) return await handleCalendarFile(link, chatId, m);
      return void (await send(chatId, "Não reconheci este arquivo. Envie imagem, vídeo ou um calendário (PDF, Excel, Word, CSV, MD)."));
    }
    if (!text) return;
    if (text.startsWith("/")) return await handleCommand(link, chatId, text);

    // respostas esperadas no fluxo
    if (link.state.awaiting && link.state.postId) {
      const post = await getPost(link.state.postId);
      if (post) {
        if (link.state.awaiting === "caption") {
          await db.update(posts).set({ caption: text, updatedAt: new Date() }).where(eq(posts.id, post.id));
          await touchContent(post.id);
          await setState(link, { awaiting: null });
          return await continueFlow(link, chatId, post.id);
        }
        if (link.state.awaiting === "schedule") {
          const project = await getProject(post.projectId);
          const tz = project?.timezone || "America/Sao_Paulo";
          let { date, time } = parseWhen(text, tz);
          if (!date && aiConfigured()) {
            const r = await parseInstruction(text, [], tz, false).catch(() => null);
            date = r?.date ?? null;
            time = r?.time ?? time;
          }
          if (!date) return void (await send(chatId, "Não entendi a data. Tente: \"sexta 18h\", \"amanhã 9:30\" ou \"25/12 20h\"."));
          await db.update(posts).set({ scheduledAt: zonedToUtc(date, time || "12:00", tz), updatedAt: new Date() }).where(eq(posts.id, post.id));
          await touchContent(post.id);
          await setState(link, { awaiting: null });
          return await continueFlow(link, chatId, post.id);
        }
      }
    }

    // linguagem natural
    const accounts = await allAccounts();
    const base = await activeProject(link);
    const tz = base?.timezone || "America/Sao_Paulo";
    const intent = await parseInstruction(text, accounts.map((x) => x.a.handle.toLowerCase()), tz, false, base);
    if (intent.intent === "idea" || (intent.intent === "post" && intent.topic)) {
      return await ideaFlow(link, chatId, intent.topic || text, intent);
    }
    if (intent.intent === "post" && intent.caption && base) {
      // texto puro com legenda pronta → rascunho sem mídia
      const matched = accounts.filter((x) => (intent.handles || []).map((h) => h.toLowerCase()).includes(x.a.handle.toLowerCase()));
      const project = matched[0]?.p ?? base;
      const [post] = await db
        .insert(posts)
        .values({
          projectId: project.id,
          title: intent.caption.slice(0, 60),
          format: "text",
          caption: intent.caption,
          status: "draft",
          source: "telegram",
          scheduledAt: intent.date ? zonedToUtc(intent.date, intent.time || "12:00", project.timezone) : null,
        })
        .returning();
      if (matched.length) await setTargets(post.id, matched.filter((x) => x.p.id === project.id).map((x) => x.a.id));
      return await continueFlow(link, chatId, post.id);
    }
    await send(chatId, intent.reply || "Envie uma foto/vídeo com instruções, ou use /ajuda para ver os comandos.");
  } catch (e) {
    console.error("telegram handler", e);
    await send(chatId, `⚠️ Erro: ${e instanceof Error ? e.message : "desconhecido"}`);
  }
}

async function handleCallback(cb: NonNullable<TgUpdate["callback_query"]>) {
  const chatId = cb.message ? String(cb.message.chat.id) : null;
  if (!chatId || !cb.data) return;
  await tg("answerCallbackQuery", { callback_query_id: cb.id });
  const [link] = await db.select().from(telegramLinks).where(eq(telegramLinks.chatId, chatId)).limit(1);
  if (!link) return;
  const [action, a, b] = cb.data.split(":");
  const postId = Number(a);

  try {
    switch (action) {
      case "pj": {
        await setState(link, { projectId: postId });
        const p = await getProject(postId);
        return void (await send(chatId, `✅ Projeto ativo: ${p?.name}`));
      }
      case "pv":
        return await showPreview(chatId, postId);
      case "ap": {
        const r = await approvePost(postId);
        if (!r.ok) return void (await send(chatId, `⚠️ ${r.error}`));
        const post = await getPost(postId);
        return void (await send(chatId, `✅ Aprovado! Será publicado automaticamente em ${formatDateTime(post?.scheduledAt)}.`));
      }
      case "rj":
        await rejectPost(postId);
        return void (await send(chatId, "❌ Publicação reprovada. Ela não será publicada."));
      case "ed":
        await setState(link, { postId, awaiting: "caption" });
        return void (await send(chatId, "✏️ Envie agora a legenda completa."));
      case "sc":
        await setState(link, { postId, awaiting: "schedule" });
        return void (await send(chatId, "📅 Quando publicar? Ex.: \"sexta 18h\" ou \"25/12 20h\"."));
      case "ps":
        return await pickAccounts(chatId, postId);
      case "ac": {
        const accId = Number(b);
        const post = await getPost(postId);
        const [acc] = await db.select().from(socialAccounts).where(eq(socialAccounts.id, accId)).limit(1);
        if (!post || !acc) return;
        if (acc.projectId !== post.projectId) {
          await db.delete(postTargets).where(eq(postTargets.postId, postId));
          await db.update(posts).set({ projectId: acc.projectId }).where(eq(posts.id, postId));
        }
        const cur = (await targetsOf(postId)).map((x) => x.a.id);
        await setTargets(postId, cur.includes(accId) ? cur.filter((x) => x !== accId) : [...cur, accId]);
        await touchContent(postId);
        return await pickAccounts(chatId, postId);
      }
      case "go":
        return await continueFlow(link, chatId, postId);
      case "nc":
        await db.update(posts).set({ format: "text" }).where(eq(posts.id, postId));
        return await continueFlow(link, chatId, postId);
      case "ai": {
        const post = await getPost(postId);
        const project = post ? await getProject(post.projectId) : null;
        if (!post || !project) return;
        await send(chatId, "✨ Trabalhando na legenda...");
        if (post.caption.trim()) {
          const better = await improveCaption(projectCtx(project), post.caption);
          await db.update(posts).set({ caption: better, updatedAt: new Date() }).where(eq(posts.id, postId));
          await touchContent(postId);
        } else {
          await produceContent(postId, { withImage: false });
        }
        return await continueFlow(link, chatId, postId);
      }
    }
  } catch (e) {
    await send(chatId, `⚠️ Erro: ${e instanceof Error ? e.message : "desconhecido"}`);
  }
}
