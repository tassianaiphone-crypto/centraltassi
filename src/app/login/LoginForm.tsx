"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/actions";
import { btnPrimary, inputCls } from "@/components/ui";

export default function LoginForm({ firstAccess }: { firstAccess: boolean }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      {firstAccess && <input name="name" placeholder="Seu nome" className={inputCls} required />}
      <input name="email" type="email" placeholder="E-mail" className={inputCls} required autoComplete="email" />
      <input
        name="password"
        type="password"
        placeholder={firstAccess ? "Crie uma senha (mín. 8 caracteres)" : "Senha"}
        className={inputCls}
        required
        autoComplete={firstAccess ? "new-password" : "current-password"}
      />
      {state?.error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{state.error}</p>}
      <button className={`${btnPrimary} w-full`} disabled={pending}>
        {pending ? "Entrando..." : firstAccess ? "Criar acesso e entrar" : "Entrar"}
      </button>
    </form>
  );
}
