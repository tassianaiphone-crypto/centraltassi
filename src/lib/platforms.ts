// Publicadores por rede social. Cada um é "retomável": vídeos longos podem ficar
// em estado "processing" e ser concluídos na próxima execução do agendador.

import type { socialAccounts } from "@/db/schema";

type Account = typeof socialAccounts.$inferSelect;
export type MediaItem = { kind: string; publicUrl: string; mimeType: string };
export type PublishInput = {
  account: Account;
  title: string;
  text: string; // legenda completa (legenda + CTA + hashtags)
  caption: string;
  format: string;
  items: MediaItem[];
  meta: Record<string, unknown>;
};
export type PublishResult =
  | { state: "done"; externalId?: string; url?: string; simulated?: boolean }
  | { state: "processing"; meta: Record<string, unknown> };

const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v21.0"}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function graph(path: string, params: Record<string, string>, token: string, method: "POST" | "GET" = "POST") {
  const body = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(method === "GET" ? `${GRAPH}${path}?${body}` : `${GRAPH}${path}`, {
    method,
    ...(method === "POST" ? { body } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Meta: ${json.error?.message || res.statusText}`);
  return json as Record<string, string>;
}

// ---------- Instagram ----------
async function instagram(i: PublishInput): Promise<PublishResult> {
  const { account: a } = i;
  const token = a.accessToken;
  let creationId = i.meta.creationId as string | undefined;

  if (!creationId) {
    if (!i.items.length) throw new Error("O Instagram exige ao menos uma imagem ou vídeo.");
    if (i.items.length === 1) {
      const it = i.items[0];
      const params: Record<string, string> =
        it.kind === "video"
          ? { media_type: "REELS", video_url: it.publicUrl, caption: i.text }
          : { image_url: it.publicUrl, caption: i.text };
      creationId = (await graph(`/${a.externalId}/media`, params, token)).id;
    } else {
      const children: string[] = [];
      for (const it of i.items.slice(0, 10)) {
        const params: Record<string, string> =
          it.kind === "video"
            ? { media_type: "VIDEO", video_url: it.publicUrl, is_carousel_item: "true" }
            : { image_url: it.publicUrl, is_carousel_item: "true" };
        children.push((await graph(`/${a.externalId}/media`, params, token)).id);
      }
      creationId = (
        await graph(`/${a.externalId}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: i.text }, token)
      ).id;
    }
  }

  for (let n = 0; n < 3; n++) {
    const st = await graph(`/${creationId}`, { fields: "status_code" }, token, "GET");
    if (st.status_code === "FINISHED") {
      const pub = await graph(`/${a.externalId}/media_publish`, { creation_id: creationId! }, token);
      let url: string | undefined;
      try {
        url = (await graph(`/${pub.id}`, { fields: "permalink" }, token, "GET")).permalink;
      } catch {}
      return { state: "done", externalId: pub.id, url };
    }
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error("Instagram não conseguiu processar a mídia.");
    await sleep(2500);
  }
  return { state: "processing", meta: { creationId } };
}

// ---------- Facebook ----------
async function facebook(i: PublishInput): Promise<PublishResult> {
  const { account: a } = i;
  const t = a.accessToken;
  const images = i.items.filter((x) => x.kind === "image");
  const video = i.items.find((x) => x.kind === "video");
  let id: string;
  if (video) {
    id = (await graph(`/${a.externalId}/videos`, { file_url: video.publicUrl, description: i.text, title: i.title }, t)).id;
  } else if (images.length === 1) {
    const r = await graph(`/${a.externalId}/photos`, { url: images[0].publicUrl, caption: i.text }, t);
    id = r.post_id || r.id;
  } else if (images.length > 1) {
    const ids: string[] = [];
    for (const img of images) {
      ids.push((await graph(`/${a.externalId}/photos`, { url: img.publicUrl, published: "false" }, t)).id);
    }
    const attached: Record<string, string> = { message: i.text };
    ids.forEach((fid, idx) => (attached[`attached_media[${idx}]`] = JSON.stringify({ media_fbid: fid })));
    id = (await graph(`/${a.externalId}/feed`, attached, t)).id;
  } else {
    id = (await graph(`/${a.externalId}/feed`, { message: i.text }, t)).id;
  }
  return { state: "done", externalId: id, url: `https://www.facebook.com/${id}` };
}

// ---------- TikTok ----------
async function tiktok(i: PublishInput): Promise<PublishResult> {
  const t = i.account.accessToken;
  const privacy = process.env.TIKTOK_PRIVACY || "SELF_ONLY"; // apps sem auditoria só postam como privado
  const video = i.items.find((x) => x.kind === "video");
  const images = i.items.filter((x) => x.kind === "image");
  const headers = { Authorization: `Bearer ${t}`, "Content-Type": "application/json; charset=UTF-8" };
  let res: Response;
  if (video) {
    res = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      headers,
      body: JSON.stringify({
        post_info: { title: i.text.slice(0, 2200), privacy_level: privacy },
        source_info: { source: "PULL_FROM_URL", video_url: video.publicUrl },
      }),
    });
  } else if (images.length) {
    res = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
      method: "POST",
      headers,
      body: JSON.stringify({
        post_info: { title: i.title.slice(0, 90), description: i.text.slice(0, 4000), privacy_level: privacy },
        source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: images.slice(0, 35).map((x) => x.publicUrl) },
        post_mode: "DIRECT_POST",
        media_type: "PHOTO",
      }),
    });
  } else {
    throw new Error("O TikTok exige vídeo ou imagens.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json.error?.code && json.error.code !== "ok")) throw new Error(`TikTok: ${json.error?.message || res.statusText}`);
  return { state: "done", externalId: json.data?.publish_id };
}

// ---------- YouTube ----------
async function youtubeToken(refresh: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Google: ${json.error_description || json.error}`);
  return json.access_token as string;
}

async function youtube(i: PublishInput): Promise<PublishResult> {
  const video = i.items.find((x) => x.kind === "video");
  if (!video) throw new Error("O YouTube exige um vídeo.");
  const token = i.account.refreshToken ? await youtubeToken(i.account.refreshToken) : i.account.accessToken;
  const file = await fetch(video.publicUrl);
  if (!file.ok) throw new Error("Não consegui baixar o vídeo para enviar ao YouTube.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const isShort = i.format === "reel";
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": video.mimeType || "video/mp4",
      "X-Upload-Content-Length": String(bytes.length),
    },
    body: JSON.stringify({
      snippet: { title: (i.title || i.caption.slice(0, 80) || "Vídeo") + (isShort ? " #Shorts" : ""), description: i.text },
      status: { privacyStatus: process.env.YOUTUBE_PRIVACY || "public", selfDeclaredMadeForKids: false },
    }),
  });
  if (!init.ok) throw new Error(`YouTube: ${(await init.text()).slice(0, 200)}`);
  const location = init.headers.get("location");
  if (!location) throw new Error("YouTube não retornou URL de upload.");
  const up = await fetch(location, { method: "PUT", headers: { "Content-Type": video.mimeType || "video/mp4" }, body: new Uint8Array(bytes) });
  const json = await up.json().catch(() => ({}));
  if (!up.ok) throw new Error(`YouTube: ${json.error?.message || up.statusText}`);
  return { state: "done", externalId: json.id, url: `https://www.youtube.com/watch?v=${json.id}` };
}

// ---------- Pinterest ----------
async function pinterest(i: PublishInput): Promise<PublishResult> {
  const images = i.items.filter((x) => x.kind === "image");
  if (!images.length) throw new Error("O Pinterest (nesta versão) publica imagens.");
  const media_source =
    images.length === 1
      ? { source_type: "image_url", url: images[0].publicUrl }
      : { source_type: "multiple_image_urls", items: images.slice(0, 5).map((x) => ({ url: x.publicUrl })) };
  const base = process.env.PINTEREST_API_BASE || "https://api.pinterest.com/v5";
  const res = await fetch(`${base}/pins`, {
    method: "POST",
    headers: { Authorization: `Bearer ${i.account.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      board_id: i.account.externalId,
      title: (i.title || i.caption).slice(0, 100),
      description: i.text.slice(0, 800),
      media_source,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Pinterest: ${json.message || res.statusText}`);
  return { state: "done", externalId: json.id, url: `https://www.pinterest.com/pin/${json.id}` };
}

export async function publishToPlatform(i: PublishInput): Promise<PublishResult> {
  // Conta ainda sem token → modo teste (simulação), claramente marcado como simulado.
  if (!i.account.accessToken && !i.account.refreshToken) {
    return { state: "done", simulated: true };
  }
  switch (i.account.platform) {
    case "instagram":
      return instagram(i);
    case "facebook":
      return facebook(i);
    case "tiktok":
      return tiktok(i);
    case "youtube":
      return youtube(i);
    case "pinterest":
      return pinterest(i);
    default:
      throw new Error(`Rede não suportada: ${i.account.platform}`);
  }
}
