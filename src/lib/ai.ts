// Camada de IA (OpenAI). Todas as chamadas passam por aqui.

export type ProjectCtx = {
  name: string;
  niche: string;
  audience: string;
  tone: string;
  brandNotes: string;
  defaultHashtags: string;
  timezone: string;
};

export function aiConfigured() {
  return !!process.env.OPENAI_API_KEY;
}

function requireKey() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("A IA não está configurada. Adicione OPENAI_API_KEY nas variáveis de ambiente (veja o Guia).");
  return key;
}

async function chat(system: string, user: string, json: boolean): Promise<string> {
  const key = requireKey();
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.8,
      ...(json ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Erro da IA (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function chatJSON<T>(system: string, user: string): Promise<T> {
  const text = await chat(system, user + "\n\nResponda SOMENTE com JSON válido.", true);
  return JSON.parse(text) as T;
}

function brand(p: ProjectCtx) {
  return `Projeto/marca: ${p.name}
Nicho: ${p.niche || "não informado"}
Público: ${p.audience || "não informado"}
Tom de voz: ${p.tone || "natural, próximo e profissional"}
Observações da marca: ${p.brandNotes || "nenhuma"}
Hashtags fixas: ${p.defaultHashtags || "nenhuma"}`;
}

const SYSTEM = "Você é uma social media sênior brasileira. Escreve em português do Brasil, com copy envolvente, sem exageros e sem inventar fatos ou promessas. Nunca use texto genérico de robô.";

export type GeneratedContent = {
  title: string;
  caption: string;
  hashtags: string;
  cta: string;
  imagePrompt: string;
};

export async function generatePostContent(
  project: ProjectCtx,
  opts: { brief: string; format: string; platforms: string[]; currentCaption?: string },
): Promise<GeneratedContent> {
  const r = await chatJSON<Partial<GeneratedContent>>(
    SYSTEM,
    `${brand(project)}

Crie uma postagem.
Tema/ideia: ${opts.brief || "escolha um tema relevante para o nicho"}
Formato: ${opts.format}
Redes: ${opts.platforms.join(", ") || "Instagram"}
${opts.currentCaption ? `Rascunho existente (aproveite a ideia): ${opts.currentCaption}` : ""}

Retorne JSON com as chaves: title (título curto interno), caption (legenda completa, sem hashtags e sem a chamada para ação), hashtags (8 a 15 hashtags separadas por espaço, com #), cta (uma frase de chamada para ação), imagePrompt (descrição detalhada, em inglês, de uma arte/foto para a publicação, sem texto escrito na imagem).`,
  );
  return {
    title: r.title || opts.brief.slice(0, 60),
    caption: r.caption || "",
    hashtags: r.hashtags || project.defaultHashtags,
    cta: r.cta || "",
    imagePrompt: r.imagePrompt || opts.brief,
  };
}

export async function improveCaption(project: ProjectCtx, caption: string, instruction?: string): Promise<string> {
  return (
    await chat(
      SYSTEM,
      `${brand(project)}

Melhore a legenda abaixo mantendo a ideia original. ${instruction ? `Instrução extra: ${instruction}.` : "Deixe-a mais envolvente, clara e com gancho forte na primeira linha."}
Retorne apenas a legenda melhorada, sem hashtags e sem explicações.

Legenda:
${caption}`,
      false,
    )
  ).trim();
}

export async function suggestHashtags(project: ProjectCtx, caption: string, platforms: string[]): Promise<string> {
  const r = await chatJSON<{ hashtags?: string }>(
    SYSTEM,
    `${brand(project)}
Redes: ${platforms.join(", ") || "Instagram"}
Sugira de 10 a 15 hashtags (mistura de alcance alto, médio e nicho) para esta legenda. JSON: {"hashtags": "#a #b #c"}.

Legenda:
${caption}`,
  );
  return r.hashtags || "";
}

export type PlanItem = {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  title: string;
  brief: string;
  format: string;
  platforms: string[];
  caption?: string;
  hashtags?: string;
  cta?: string;
};

export async function planCalendar(
  project: ProjectCtx,
  opts: { startDate: string; days: number; perWeek: number; platforms: string[]; focus: string },
): Promise<PlanItem[]> {
  const r = await chatJSON<{ items?: PlanItem[] }>(
    SYSTEM,
    `${brand(project)}

Planeje um calendário editorial.
Início: ${opts.startDate} (YYYY-MM-DD). Duração: ${opts.days} dias. Frequência: ${opts.perWeek} posts por semana.
Redes: ${opts.platforms.join(", ")}.
Foco/campanhas: ${opts.focus || "mix equilibrado de educação, bastidores, prova social e vendas"}.
Varie os formatos (image, carousel, video, reel) e os pilares de conteúdo. Horários de bom engajamento no Brasil (HH:mm).
JSON: {"items":[{"date":"YYYY-MM-DD","time":"HH:mm","title":"...","brief":"ideia detalhada do conteúdo","format":"image|carousel|video|reel","platforms":["instagram"]}]}`,
  );
  return (r.items || []).filter((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.date));
}

export async function structureCalendarText(project: ProjectCtx, text: string, today: string): Promise<PlanItem[]> {
  const r = await chatJSON<{ items?: PlanItem[] }>(
    SYSTEM,
    `${brand(project)}
Hoje é ${today}. Abaixo está o conteúdo bruto de um calendário editorial enviado pelo usuário (extraído de PDF, Word, planilha ou Markdown). Extraia TODAS as publicações previstas.
Regras: datas em YYYY-MM-DD (se faltar o ano, use o ano mais próximo no futuro); hora em HH:mm (se faltar, use 12:00); format em image|carousel|video|reel|text; platforms entre instagram, facebook, tiktok, youtube, pinterest (se não houver, use ["instagram"]); se houver legenda/hashtags/cta prontos, preencha caption, hashtags, cta.
JSON: {"items":[{"date","time","title","brief","format","platforms","caption","hashtags","cta"}]}

CONTEÚDO:
${text.slice(0, 24000)}`,
  );
  return (r.items || []).filter((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.date));
}

export type TelegramIntent = {
  intent: "post" | "idea" | "chat";
  handles: string[]; // sem @
  platforms: string[];
  date: string | null; // YYYY-MM-DD
  time: string | null; // HH:mm
  caption: string | null;
  wantsAICaption: boolean;
  topic: string | null;
  reply: string | null;
};

export async function parseTelegramMessage(
  text: string,
  ctx: { handles: string[]; today: string; weekday: string; hasMedia: boolean; project?: ProjectCtx },
): Promise<TelegramIntent> {
  return chatJSON<TelegramIntent>(
    "Você é o assistente de uma social media no Telegram. Interprete a mensagem do usuário e devolva JSON estruturado. Português do Brasil.",
    `Hoje é ${ctx.today} (${ctx.weekday}). Contas cadastradas (handles): ${ctx.handles.join(", ") || "nenhuma"}.
${ctx.project ? brand(ctx.project) : ""}
A mensagem ${ctx.hasMedia ? "veio acompanhada de imagem/vídeo" : "não tem mídia"}.

Mensagem: """${text}"""

Retorne JSON: {"intent":"post|idea|chat","handles":["handle sem @ citado"],"platforms":["instagram|facebook|tiktok|youtube|pinterest citadas"],"date":"YYYY-MM-DD ou null (resolva 'próxima sexta', 'amanhã' etc. a partir de hoje)","time":"HH:mm ou null","caption":"legenda exata fornecida pelo usuário (após 'use esta legenda' etc.) ou null","wantsAICaption":boolean (true se pede para a IA criar/melhorar a legenda),"topic":"tema se for pedido de ideia/post criado pela IA, senão null","reply":"se intent=chat, sua resposta curta e útil; senão null"}
intent=post quando há mídia ou pedido de publicar algo específico; intent=idea quando pede para a IA criar uma postagem sobre um tema; intent=chat para dúvidas e conversa.`,
  );
}

/** Gera a imagem com a IA e devolve os bytes (PNG). */
export async function generateImage(prompt: string): Promise<Buffer> {
  const key = requireKey();
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-1";
  const body: Record<string, unknown> = { model, prompt: prompt.slice(0, 3800), size: model.startsWith("dall-e") ? "1024x1024" : "1024x1024", n: 1 };
  if (model.startsWith("dall-e")) body.response_format = "b64_json";
  else body.quality = process.env.OPENAI_IMAGE_QUALITY || "medium";
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Erro ao gerar imagem (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const b64 = data.data?.[0]?.b64_json;
  if (b64) return Buffer.from(b64, "base64");
  const url = data.data?.[0]?.url;
  if (url) return Buffer.from(await (await fetch(url)).arrayBuffer());
  throw new Error("A IA não retornou imagem.");
}
