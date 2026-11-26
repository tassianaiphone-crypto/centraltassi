import Link from "next/link";
import { and, asc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { posts, projects } from "@/db/schema";
import { btnGhost, PageHeader, STATUS_COLOR, STATUS_LABEL } from "@/components/ui";
import { dayKey, todayInZone } from "@/lib/time";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; project?: string }> }) {
  const sp = await searchParams;
  const projs = await db.select().from(projects).orderBy(asc(projects.name));
  const tzDefault = projs[0]?.timezone ?? "America/Sao_Paulo";
  const today = todayInZone(tzDefault);
  const ym = /^\d{4}-\d{2}$/.test(sp.m || "") ? sp.m! : today.slice(0, 7);
  const [year, month] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = first.getUTCDay();
  const prev = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);

  const conds: SQL[] = [gte(posts.scheduledAt, new Date(Date.UTC(year, month - 1, 1) - 86400000)), lte(posts.scheduledAt, new Date(Date.UTC(year, month, 2)))];
  if (sp.project) conds.push(eq(posts.projectId, Number(sp.project)));
  const list = await db.select().from(posts).where(and(...conds)).orderBy(asc(posts.scheduledAt));
  const pMap = new Map(projs.map((p) => [p.id, p]));
  const byDay = new Map<string, typeof list>();
  for (const p of list) {
    const k = dayKey(p.scheduledAt!, pMap.get(p.projectId)?.timezone ?? tzDefault);
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  const qp = (m: string) => `/calendar?m=${m}${sp.project ? `&project=${sp.project}` : ""}`;
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, i) => i - offset + 1);

  return (
    <>
      <PageHeader
        title="Calendário editorial"
        subtitle="Todas as publicações planejadas, aprovadas e publicadas."
        actions={
          <>
            <Link href={qp(prev)} className={btnGhost}>←</Link>
            <span className="flex items-center px-2 text-sm font-semibold">{MONTHS[month - 1]} {year}</span>
            <Link href={qp(next)} className={btnGhost}>→</Link>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href={`/calendar?m=${ym}`} className={`rounded-full px-3 py-1 ${!sp.project ? "bg-violet-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>Todos</Link>
        {projs.map((p) => (
          <Link key={p.id} href={`/calendar?m=${ym}&project=${p.id}`} className={`rounded-full px-3 py-1 ${sp.project === String(p.id) ? "bg-violet-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
            {p.name}
          </Link>
        ))}
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[760px] grid-cols-7 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
            <div key={d} className="bg-slate-50 py-2 text-center text-xs font-semibold text-slate-500">{d}</div>
          ))}
          {cells.map((d, i) => {
            const inMonth = d >= 1 && d <= daysInMonth;
            const key = `${ym}-${String(d).padStart(2, "0")}`;
            const items = inMonth ? byDay.get(key) ?? [] : [];
            return (
              <div key={i} className={`min-h-28 bg-white p-1.5 ${inMonth ? "" : "bg-slate-50"} ${key === today ? "ring-2 ring-inset ring-violet-400" : ""}`}>
                {inMonth && <p className="mb-1 text-xs font-semibold text-slate-500">{d}</p>}
                <div className="space-y-1">
                  {items.map((p) => (
                    <Link
                      key={p.id}
                      href={`/posts/${p.id}`}
                      title={`${p.title} — ${STATUS_LABEL[p.status]}`}
                      className={`block truncate rounded-md px-1.5 py-1 text-[11px] font-medium ring-1 ring-inset ${STATUS_COLOR[p.status]}`}
                      style={{ borderLeft: `3px solid ${pMap.get(p.projectId)?.color}` }}
                    >
                      {new Intl.DateTimeFormat("pt-BR", { timeZone: pMap.get(p.projectId)?.timezone, hour: "2-digit", minute: "2-digit" }).format(p.scheduledAt!)} {p.title || `#${p.id}`}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
