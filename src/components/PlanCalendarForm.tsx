"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { aiPlanCalendarAction } from "@/app/actions";
import { btnPrimary, Field, inputCls, PLATFORM_ICON, PLATFORM_LABEL } from "@/components/ui";

export default function PlanCalendarForm({ projectId, platforms, today }: { projectId: number; platforms: string[]; today: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const options = platforms.length ? platforms : ["instagram"];
  return (
    <form
      className="grid gap-3 md:grid-cols-4"
      action={(fd) =>
        start(async () => {
          setMsg(null);
          const r = await aiPlanCalendarAction(fd);
          setMsg(r.ok ? { ok: true, text: `${r.created} vagas criadas no calendário!` } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        })
      }
    >
      <input type="hidden" name="projectId" value={projectId} />
      <Field label="Começar em">
        <input type="date" name="startDate" defaultValue={today} className={inputCls} />
      </Field>
      <Field label="Duração (dias)">
        <input type="number" name="days" defaultValue={30} min={7} max={60} className={inputCls} />
      </Field>
      <Field label="Posts por semana">
        <input type="number" name="perWeek" defaultValue={4} min={1} max={14} className={inputCls} />
      </Field>
      <Field label="Redes">
        <div className="flex flex-wrap gap-2 pt-1">
          {options.map((p) => (
            <label key={p} className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="platforms" value={p} defaultChecked /> {PLATFORM_ICON[p]} {PLATFORM_LABEL[p]}
            </label>
          ))}
        </div>
      </Field>
      <div className="md:col-span-4">
        <Field label="Foco / campanhas do período (opcional)">
          <input name="focus" className={inputCls} placeholder="Ex.: lançamento do curso em 15/07, dicas de sono do bebê, dia das mães…" />
        </Field>
      </div>
      <div className="flex items-center gap-3 md:col-span-4">
        <button className={btnPrimary} disabled={pending}>{pending ? "A IA está planejando…" : "✨ Planejar calendário com IA"}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
