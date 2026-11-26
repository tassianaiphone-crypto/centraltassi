import type { ReactNode } from "react";

export const STATUS_LABEL: Record<string, string> = {
  planning: "Planejamento",
  draft: "Rascunho",
  awaiting_approval: "Aguardando aprovação",
  approved: "Aprovado • na fila",
  publishing: "Publicando…",
  published: "Publicado",
  failed: "Falhou",
  rejected: "Reprovado",
};

export const STATUS_COLOR: Record<string, string> = {
  planning: "bg-slate-100 text-slate-700 ring-slate-200",
  draft: "bg-slate-100 text-slate-700 ring-slate-200",
  awaiting_approval: "bg-amber-100 text-amber-800 ring-amber-200",
  approved: "bg-sky-100 text-sky-800 ring-sky-200",
  publishing: "bg-indigo-100 text-indigo-800 ring-indigo-200",
  published: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  failed: "bg-rose-100 text-rose-800 ring-rose-200",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200",
};

export const PLATFORM_LABEL: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
};

export const PLATFORM_ICON: Record<string, string> = {
  instagram: "📸",
  facebook: "👍",
  tiktok: "🎵",
  youtube: "▶️",
  pinterest: "📌",
};

export const FORMAT_LABEL: Record<string, string> = {
  image: "Imagem",
  carousel: "Carrossel",
  video: "Vídeo",
  reel: "Reel / Short",
  text: "Texto",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_COLOR[status] ?? STATUS_COLOR.draft}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function PlatformChip({ platform, handle }: { platform: string; handle?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
      {PLATFORM_ICON[platform]} {handle ? `@${handle}` : PLATFORM_LABEL[platform]}
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200";
export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
export const btnDanger =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50";
export const btnGreen =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
