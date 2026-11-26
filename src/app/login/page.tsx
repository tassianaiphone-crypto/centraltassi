import { redirect } from "next/navigation";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const [{ total }] = await db.select({ total: count() }).from(users);
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-500 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-3xl">✨</div>
          <h1 className="text-2xl font-bold text-slate-900">Central Social</h1>
          <p className="mt-1 text-sm text-slate-500">
            {total === 0 ? "Primeiro acesso: crie seu login de administrador." : "Entre para gerenciar suas redes."}
          </p>
        </div>
        <LoginForm firstAccess={total === 0} />
      </div>
    </main>
  );
}
