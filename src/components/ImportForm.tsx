"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { btnPrimary, Field, inputCls } from "@/components/ui";

export default function ImportForm({ projects, initial }: { projects: { id: number; name: string }[]; initial?: number }) {
  const [projectId, setProjectId] = useState(initial ?? projects[0]?.id ?? 0);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();

  async function submit() {
    if (!file) return setMsg({ ok: false, text: "Escolha um arquivo." });
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    fd.set("projectId", String(projectId));
    fd.set("file", file);
    const res = await fetch("/api/import", { method: "POST", body: fd });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: j.error || "Erro ao importar." });
    setMsg({ ok: true, text: `✅ ${j.created} publicação(ões) adicionadas ao calendário!` });
    setFile(null);
    router.refresh();
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Projeto de destino">
        <select className={inputCls} value={projectId} onChange={(e) => setProjectId(Number(e.target.value))}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label="Arquivo do calendário" hint="PDF, Excel (.xlsx), Word (.docx), CSV ou Markdown (.md)">
        <input type="file" accept=".pdf,.xlsx,.xls,.docx,.csv,.md,.markdown,.txt" className={inputCls} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
      <div className="flex items-center gap-3 md:col-span-2">
        <button className={btnPrimary} onClick={submit} disabled={busy || !projects.length}>{busy ? "Lendo o arquivo…" : "📥 Importar para o calendário"}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
