import Link from "next/link";
import type { ReactNode } from "react";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { posts } from "@/db/schema";
import { logoutAction } from "@/app/actions";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/", label: "Painel", icon: "🏠" },
  { href: "/posts", label: "Publicações", icon: "📝" },
  { href: "/calendar", label: "Calendário", icon: "🗓️" },
  { href: "/projects", label: "Projetos e contas", icon: "📂" },
  { href: "/import", label: "Importar calendário", icon: "📥" },
  { href: "/telegram", label: "Telegram", icon: "🤖" },
  { href: "/guia", label: "Guia passo a passo", icon: "📖" },
];

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const [{ pending }] = await db.select({ pending: count() }).from(posts).where(eq(posts.status, "awaiting_approval"));
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-slate-200 bg-white md:fixed md:inset-y-0 md:w-64 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-5 py-4 md:block">
          <Link href="/" className="flex items-center gap-2 text-lg font-bold text-violet-700">
            <span className="text-2xl">✨</span> Central Social
          </Link>
          <form action={logoutAction} className="md:hidden">
            <button className="text-sm text-slate-500">Sair</button>
          </form>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:block md:space-y-1 md:overflow-visible">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700"
            >
              <span>{n.icon}</span>
              <span className="whitespace-nowrap">{n.label}</span>
              {n.href === "/posts" && pending > 0 && (
                <span className="ml-auto rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">{pending}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="hidden border-t border-slate-100 p-4 md:absolute md:bottom-0 md:block md:w-full">
          <p className="truncate text-sm font-medium text-slate-800">{user.name}</p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
          <form action={logoutAction}>
            <button className="mt-2 text-xs font-medium text-rose-600 hover:underline">Sair</button>
          </form>
        </div>
      </aside>
      <main className="w-full p-4 md:ml-64 md:p-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
