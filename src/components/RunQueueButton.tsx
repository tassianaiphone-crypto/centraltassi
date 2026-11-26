"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runQueueAction } from "@/app/actions";
import { btnGhost } from "@/components/ui";

export default function RunQueueButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const router = useRouter();
  return (
    <button
      className={btnGhost}
      disabled={pending}
      title="Publica agora tudo que já foi aprovado e está com o horário vencido"
      onClick={() =>
        start(async () => {
          const r = await runQueueAction();
          setMsg(r.ok ? `${r.count} processada(s)` : r.error);
          router.refresh();
          setTimeout(() => setMsg(""), 4000);
        })
      }
    >
      {pending ? "Processando…" : msg || "🚀 Processar fila"}
    </button>
  );
}
