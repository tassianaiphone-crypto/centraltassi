"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteAccountAction, saveAccountAction } from "@/app/actions";
import { btnDanger, btnGhost, btnPrimary, Field, inputCls, PLATFORM_ICON, PLATFORM_LABEL } from "@/components/ui";

type Acc = {
  id: number;
  platform: string;
  handle: string;
  displayName: string;
  externalId: string;
  connected: boolean;
};

const ID_HINT: Record<string, string> = {
  instagram: "ID da conta Instagram Business (Graph API)",
  facebook: "ID da Página do Facebook",
  tiktok: "Não necessário (o token já identifica a conta)",
  youtube: "Não necessário (use o refresh token)",
  pinterest: "ID do quadro (board_id) onde os pins serão criados",
};

function AccountForm({ projectId, acc, onDone }: { projectId: number; acc?: Acc; onDone: () => void }) {
  const [platform, setPlatform] = useState(acc?.platform ?? "instagram");
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const router = useRouter();
  return (
    <form
      className="grid gap-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4 md:grid-cols-2"
      action={(fd) =>
        start(async () => {
          const r = await saveAccountAction(fd);
          if (!r.ok) return setErr(r.error);
          router.refresh();
          onDone();
        })
      }
    >
      <input type="hidden" name="projectId" value={projectId} />
      {acc && <input type="hidden" name="id" value={acc.id} />}
      <Field label="Rede social">
        <select name="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} className={inputCls}>
          {Object.entries(PLATFORM_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{PLATFORM_ICON[k]} {v}</option>
          ))}
        </select>
      </Field>
      <Field label="@ da conta">
        <input name="handle" defaultValue={acc?.handle} className={inputCls} placeholder="elora.maternidade" required />
      </Field>
      <Field label="Nome de exibição (opcional)">
        <input name="displayName" defaultValue={acc?.displayName} className={inputCls} />
      </Field>
      <Field label="ID da conta/página/quadro" hint={ID_HINT[platform]}>
        <input name="externalId" defaultValue={acc?.externalId} className={inputCls} />
      </Field>
      <Field label="Token de acesso" hint={acc?.connected ? "Já salvo. Deixe vazio para manter." : "Sem token a conta fica em MODO TESTE (simula a publicação)."}>
        <input name="accessToken" type="password" className={inputCls} autoComplete="off" placeholder={acc?.connected ? "••••••••" : ""} />
      </Field>
      {platform === "youtube" && (
        <Field label="Refresh token (YouTube)" hint="Necessário junto com GOOGLE_CLIENT_ID/SECRET.">
          <input name="refreshToken" type="password" className={inputCls} autoComplete="off" />
        </Field>
      )}
      <div className="flex items-center gap-2 md:col-span-2">
        <button className={btnPrimary} disabled={pending}>{pending ? "Salvando…" : "Salvar conta"}</button>
        <button type="button" className={btnGhost} onClick={onDone}>Cancelar</button>
        {err && <span className="text-sm text-rose-600">{err}</span>}
      </div>
    </form>
  );
}

export default function AccountManager({ projectId, accounts }: { projectId: number; accounts: Acc[] }) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-3">
      {accounts.length === 0 && editing !== "new" && <p className="text-sm text-slate-500">Nenhuma conta ainda. Adicione Instagram, Facebook, TikTok, YouTube ou Pinterest.</p>}
      {accounts.map((a) =>
        editing === a.id ? (
          <AccountForm key={a.id} projectId={projectId} acc={a} onDone={() => setEditing(null)} />
        ) : (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{PLATFORM_ICON[a.platform]}</span>
              <div>
                <p className="text-sm font-semibold">@{a.handle}</p>
                <p className="text-xs text-slate-500">
                  {PLATFORM_LABEL[a.platform]} •{" "}
                  {a.connected ? <span className="text-emerald-600">token configurado</span> : <span className="text-amber-600">modo teste (sem token)</span>}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button className={btnGhost} onClick={() => setEditing(a.id)}>Editar</button>
              <button
                className={btnDanger}
                onClick={() => {
                  if (confirm(`Remover @${a.handle}?`)) start(async () => { await deleteAccountAction(a.id); router.refresh(); });
                }}
              >
                Remover
              </button>
            </div>
          </div>
        ),
      )}
      {editing === "new" ? (
        <AccountForm projectId={projectId} onDone={() => setEditing(null)} />
      ) : (
        <button className={btnPrimary} onClick={() => setEditing("new")}>＋ Adicionar conta</button>
      )}
    </div>
  );
}
