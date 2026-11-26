"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  aiDraftAction,
  aiHashtagsAction,
  aiImproveCaptionAction,
  aiProducePostAction,
  deletePostAction,
  publishNowAction,
  rejectAction,
  retryPostAction,
  savePostAction,
} from "@/app/actions";
import {
  btnDanger,
  btnGhost,
  btnGreen,
  btnPrimary,
  Field,
  FORMAT_LABEL,
  inputCls,
  PLATFORM_ICON,
  PLATFORM_LABEL,
  StatusBadge,
} from "@/components/ui";

type Proj = { id: number; name: string; timezone: string; accounts: { id: number; platform: string; handle: string }[] };
type PostData = {
  id?: number;
  projectId: number;
  title: string;
  brief: string;
  format: string;
  caption: string;
  hashtags: string;
  cta: string;
  status: string;
  source: string;
  scheduledAt: string;
  mediaIds: number[];
};
type Media = { id: number; kind: string; url: string };
type Target = { accountId: number; platform: string; handle: string; status: string; url: string | null; error: string | null; simulated: boolean };

export default function PostEditor({
  projects,
  post,
  media: initialMedia,
  selected,
  targets,
  log,
}: {
  projects: Proj[];
  post: PostData;
  media: Media[];
  selected: number[];
  targets: Target[];
  log: { message: string; at: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [f, setF] = useState(post);
  const [media, setMedia] = useState<Media[]>(initialMedia);
  const [accIds, setAccIds] = useState<number[]>(selected);
  const [instruction, setInstruction] = useState("");
  const [withImage, setWithImage] = useState(true);
  const [source, setSource] = useState(post.source);

  const locked = f.status === "published" || f.status === "publishing";
  const project = projects.find((p) => p.id === f.projectId);
  const set = <K extends keyof PostData>(k: K, v: PostData[K]) => setF((x) => ({ ...x, [k]: v }));
  const platformsSelected = [...new Set(project?.accounts.filter((a) => accIds.includes(a.id)).map((a) => a.platform) ?? [])];

  const flash = (ok: boolean, text: string) => setMsg({ ok, text });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy("Enviando arquivo…");
    try {
      for (const file of Array.from(files)) {
        let id: number | null = null;
        let kind = file.type.startsWith("video/") ? "video" : "image";
        let url = "";
        // 1) tenta envio direto ao Supabase Storage (sem limite do servidor)
        const sign = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "sign", filename: file.name, mimeType: file.type }),
        });
        if (sign.ok) {
          const s = await sign.json();
          const fd = new FormData();
          fd.append("cacheControl", "3600");
          fd.append("", file);
          const put = await fetch(s.uploadUrl, { method: "PUT", body: fd });
          if (!put.ok) throw new Error("Falha no envio direto ao Supabase: " + (await put.text()).slice(0, 150));
          const reg = await fetch("/api/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "register", publicUrl: s.publicUrl, mimeType: file.type, filename: file.name, size: file.size }),
          });
          const j = await reg.json();
          id = j.id;
          url = s.publicUrl;
        } else {
          // 2) fallback: envio pelo servidor
          const fd = new FormData();
          fd.append("file", file);
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || "Falha no upload (arquivo muito grande? Configure o Supabase Storage).");
          id = j.id;
          kind = j.kind;
          url = `/api/media/${j.id}`;
        }
        if (id) setMedia((m) => [...m, { id: id!, kind, url }]);
        if (kind === "video") set("format", f.format === "video" ? "video" : "reel");
      }
      flash(true, "Arquivo enviado.");
    } catch (e) {
      flash(false, e instanceof Error ? e.message : "Erro no upload");
    }
    setBusy("");
  }

  function save(intent: "save" | "request" | "approve") {
    start(async () => {
      const fd = new FormData();
      if (f.id) fd.set("id", String(f.id));
      fd.set("projectId", String(f.projectId));
      for (const k of ["title", "brief", "format", "caption", "hashtags", "cta", "scheduledAt"] as const) fd.set(k, f[k]);
      accIds.forEach((id) => fd.append("accountIds", String(id)));
      fd.set("mediaIds", JSON.stringify(media.map((m) => m.id)));
      fd.set("intent", intent);
      fd.set("source", source);
      const r = await savePostAction(fd);
      if (!r.ok) return flash(false, r.error);
      flash(true, intent === "approve" ? "✅ Aprovado! Será publicado automaticamente no horário." : "Salvo.");
      if (!f.id) router.push(`/posts/${r.id}`);
      else router.refresh();
    });
  }

  async function aiDraft() {
    if (!project) return;
    setBusy("A IA está criando o conteúdo…");
    const r = await aiDraftAction({
      projectId: f.projectId,
      brief: f.brief,
      format: f.format,
      platforms: platformsSelected,
      caption: f.caption,
      withImage: withImage && media.length === 0,
    });
    setBusy("");
    if (!r.ok) return flash(false, r.error);
    setF((x) => ({ ...x, title: x.title || r.content.title, caption: r.content.caption, hashtags: r.content.hashtags, cta: r.content.cta }));
    setSource("ai");
    if (r.mediaId) setMedia((m) => [...m, { id: r.mediaId!, kind: "image", url: `/api/media/${r.mediaId}` }]);
    flash(!r.imageError, r.imageError ? `Texto criado, mas a imagem falhou: ${r.imageError}` : "Conteúdo criado! Revise e aprove.");
  }

  async function improve() {
    setBusy("Melhorando a legenda…");
    const r = await aiImproveCaptionAction(f.projectId, f.caption, instruction);
    setBusy("");
    if (!r.ok) return flash(false, r.error);
    set("caption", r.caption);
    flash(true, "Legenda melhorada.");
  }

  async function hashtags() {
    setBusy("Buscando hashtags…");
    const r = await aiHashtagsAction(f.projectId, f.caption || f.brief, platformsSelected);
    setBusy("");
    if (!r.ok) return flash(false, r.error);
    set("hashtags", r.hashtags);
  }

  async function produceSaved() {
    if (!f.id) return;
    setBusy("A IA está produzindo o post…");
    const r = await aiProducePostAction(f.id, withImage && media.length === 0);
    setBusy("");
    if (!r.ok) return flash(false, r.error);
    flash(!r.imageError, r.imageError ? `Texto criado; imagem falhou: ${r.imageError}` : "Conteúdo produzido pela IA!");
    router.refresh();
  }

  const isNew = !f.id;
  const working = pending || !!busy;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <fieldset disabled={locked} className="space-y-5">
        {/* IA */}
        <section className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-fuchsia-50 p-5">
          <h2 className="mb-1 font-semibold text-violet-900">✨ Peça para a IA criar</h2>
          <p className="mb-3 text-sm text-violet-800/80">Descreva a ideia. A IA escreve legenda, hashtags, chamada para ação e cria a arte.</p>
          <textarea
            value={f.brief}
            onChange={(e) => set("brief", e.target.value)}
            rows={2}
            className={inputCls}
            placeholder="Ex.: 3 dicas para o bebê dormir melhor, tom acolhedor, convidar para o e-book"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={btnPrimary} onClick={aiDraft} disabled={working}>✨ Criar conteúdo com IA</button>
            {!isNew && f.status === "planning" && (
              <button type="button" className={btnGhost} onClick={produceSaved} disabled={working}>Produzir e enviar p/ aprovação</button>
            )}
            <label className="flex items-center gap-1.5 text-sm text-violet-900">
              <input type="checkbox" checked={withImage} onChange={(e) => setWithImage(e.target.checked)} /> Criar imagem/arte também
            </label>
          </div>
        </section>

        {/* Dados */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Projeto">
              <select
                className={inputCls}
                value={f.projectId}
                disabled={!isNew}
                onChange={(e) => {
                  set("projectId", Number(e.target.value));
                  setAccIds([]);
                }}
              >
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Formato">
              <select className={inputCls} value={f.format} onChange={(e) => set("format", e.target.value)}>
                {Object.entries(FORMAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Título interno">
              <input className={inputCls} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Só você vê" />
            </Field>
          </div>

          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Mídia (imagem, carrossel, vídeo ou Reel)</span>
            <div className="flex flex-wrap gap-3">
              {media.map((m) => (
                <div key={m.id} className="group relative h-28 w-28 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {m.kind === "video" ? (
                    <video src={m.url} className="h-full w-full object-cover" muted />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => setMedia((x) => x.filter((y) => y.id !== m.id))}
                    className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-xs text-white"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <label className="flex h-28 w-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-xs text-slate-500 hover:border-violet-400 hover:text-violet-600">
                <span className="text-2xl">＋</span> Enviar
                <input type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
              </label>
            </div>
            {media.length > 1 && f.format !== "carousel" && <p className="mt-1 text-xs text-amber-600">Várias mídias: escolha o formato “Carrossel”.</p>}
          </div>

          <Field label="Legenda">
            <textarea className={inputCls} rows={7} value={f.caption} onChange={(e) => set("caption", e.target.value)} placeholder="Escreva sua legenda ou peça para a IA…" />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${inputCls} max-w-xs`} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Instrução (opcional): mais curta, mais divertida…" />
            <button type="button" className={btnGhost} onClick={improve} disabled={working}>✨ Melhorar legenda</button>
            <button type="button" className={btnGhost} onClick={hashtags} disabled={working}># Sugerir hashtags</button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Hashtags">
              <textarea className={inputCls} rows={2} value={f.hashtags} onChange={(e) => set("hashtags", e.target.value)} />
            </Field>
            <Field label="Chamada para ação (CTA)">
              <textarea className={inputCls} rows={2} value={f.cta} onChange={(e) => set("cta", e.target.value)} placeholder="Ex.: Salve para ler depois e envie para uma amiga 💜" />
            </Field>
          </div>
        </section>

        {/* Onde e quando */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Publicar em quais contas?</span>
            {project?.accounts.length ? (
              <div className="flex flex-wrap gap-2">
                {project.accounts.map((a) => {
                  const on = accIds.includes(a.id);
                  return (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => setAccIds((x) => (on ? x.filter((i) => i !== a.id) : [...x, a.id]))}
                      className={`rounded-full border px-3.5 py-1.5 text-sm transition ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-violet-400"}`}
                    >
                      {PLATFORM_ICON[a.platform]} {PLATFORM_LABEL[a.platform]} · @{a.handle}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-amber-700">Este projeto ainda não tem contas. Cadastre em Projetos e contas.</p>
            )}
          </div>
          <Field label={`Dia e horário (${project?.timezone ?? ""})`}>
            <input type="datetime-local" className={`${inputCls} max-w-xs`} value={f.scheduledAt} onChange={(e) => set("scheduledAt", e.target.value)} />
          </Field>
        </section>
      </fieldset>

      {/* Lateral: ações */}
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Status</span>
            <StatusBadge status={f.status} />
          </div>
          <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            🔒 Nenhuma publicação sai sem a sua aprovação. Editar um post já aprovado reinicia a aprovação.
          </p>
          {busy && <p className="text-sm text-violet-700">⏳ {busy}</p>}
          {msg && <p className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>}
          {!locked && (
            <div className="space-y-2">
              <button className={`${btnGreen} w-full`} disabled={working} onClick={() => save("approve")}>✅ Aprovar e agendar</button>
              <button className={`${btnPrimary} w-full`} disabled={working} onClick={() => save("request")}>Enviar para aprovação</button>
              <button className={`${btnGhost} w-full`} disabled={working} onClick={() => save("save")}>Salvar rascunho</button>
            </div>
          )}
          {!isNew && (
            <div className="space-y-2 border-t border-slate-100 pt-3">
              {f.status === "approved" && (
                <button
                  className={`${btnGhost} w-full`}
                  disabled={working}
                  onClick={() => start(async () => { const r = await publishNowAction(f.id!); flash(r.ok, r.ok ? `Resultado: ${r.summary}` : r.error); router.refresh(); })}
                >
                  🚀 Publicar agora (já aprovado)
                </button>
              )}
              {f.status === "failed" && (
                <button className={`${btnGhost} w-full`} disabled={working} onClick={() => start(async () => { await retryPostAction(f.id!); router.refresh(); })}>
                  🔁 Tentar publicar de novo
                </button>
              )}
              {!locked && f.status !== "rejected" && (
                <button className={`${btnDanger} w-full`} disabled={working} onClick={() => start(async () => { await rejectAction(f.id!); router.refresh(); })}>❌ Reprovar</button>
              )}
              <button
                className={`${btnDanger} w-full`}
                disabled={working}
                onClick={() => { if (confirm("Excluir esta publicação?")) start(async () => { await deletePostAction(f.id!); router.push("/posts"); }); }}
              >
                🗑️ Excluir
              </button>
            </div>
          )}
        </div>

        {targets.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-2 text-sm font-semibold">Resultado por conta</h3>
            <ul className="space-y-2 text-sm">
              {targets.map((t) => (
                <li key={t.accountId}>
                  {PLATFORM_ICON[t.platform]} @{t.handle} —{" "}
                  <span className={t.status === "published" ? "text-emerald-600" : t.status === "failed" ? "text-rose-600" : "text-slate-500"}>
                    {t.status === "published" ? "publicado" : t.status === "failed" ? "falhou" : t.status === "processing" ? "processando" : "pendente"}
                  </span>
                  {t.simulated && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-800">simulado</span>}
                  {t.url && <a href={t.url} target="_blank" className="block truncate text-xs text-violet-700 underline">{t.url}</a>}
                  {t.error && <span className="block text-xs text-rose-600">{t.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {log.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-2 text-sm font-semibold">Histórico</h3>
            <ul className="space-y-1.5 text-xs text-slate-600">
              {log.map((l, i) => (
                <li key={i}><span className="text-slate-400">{l.at}</span> — {l.message}</li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
