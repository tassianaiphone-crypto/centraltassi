"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveProjectAction } from "@/app/actions";
import { btnPrimary, Field, inputCls } from "@/components/ui";

type P = {
  id?: number;
  name?: string;
  niche?: string;
  audience?: string;
  tone?: string;
  brandNotes?: string;
  defaultHashtags?: string;
  timezone?: string;
  color?: string;
};

export default function ProjectForm({ project }: { project?: P }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      action={(fd) =>
        start(async () => {
          const r = await saveProjectAction(fd);
          if (!r.ok) return setMsg({ ok: false, text: r.error });
          setMsg({ ok: true, text: "Salvo!" });
          if (!project?.id) router.push(`/projects/${r.id}`);
          else router.refresh();
        })
      }
    >
      {project?.id && <input type="hidden" name="id" value={project.id} />}
      <Field label="Nome do projeto / marca">
        <input name="name" defaultValue={project?.name} className={inputCls} placeholder="Ex.: Elora Maternidade" required />
      </Field>
      <Field label="Nicho">
        <input name="niche" defaultValue={project?.niche} className={inputCls} placeholder="Ex.: maternidade e bem-estar" />
      </Field>
      <Field label="Público-alvo">
        <input name="audience" defaultValue={project?.audience} className={inputCls} placeholder="Ex.: mães de primeira viagem, 25–40 anos" />
      </Field>
      <Field label="Tom de voz">
        <input name="tone" defaultValue={project?.tone} className={inputCls} placeholder="Ex.: acolhedor, leve, sem julgamentos" />
      </Field>
      <Field label="Hashtags fixas" hint="A IA sempre inclui estas.">
        <input name="defaultHashtags" defaultValue={project?.defaultHashtags} className={inputCls} placeholder="#maternidade #elora" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fuso horário" hint="Horários agendados usam este fuso.">
          <input name="timezone" defaultValue={project?.timezone ?? "America/Sao_Paulo"} className={inputCls} />
        </Field>
        <Field label="Cor">
          <input name="color" type="color" defaultValue={project?.color ?? "#7c3aed"} className="h-10 w-full rounded-lg border border-slate-300" />
        </Field>
      </div>
      <div className="md:col-span-2">
        <Field label="Observações da marca para a IA" hint="Palavras proibidas, produtos, links, estilo visual, regras do cliente…">
          <textarea name="brandNotes" defaultValue={project?.brandNotes} rows={3} className={inputCls} />
        </Field>
      </div>
      <div className="flex items-center gap-3 md:col-span-2">
        <button className={btnPrimary} disabled={pending}>
          {pending ? "Salvando…" : project?.id ? "Salvar projeto" : "Criar projeto"}
        </button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
