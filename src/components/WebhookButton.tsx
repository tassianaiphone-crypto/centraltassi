"use client";

import { useState, useTransition } from "react";
import { setTelegramWebhookAction } from "@/app/actions";
import { btnPrimary } from "@/components/ui";

export default function WebhookButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        className={btnPrimary}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setTelegramWebhookAction();
            setMsg(r.ok ? { ok: true, text: `Webhook ativo: ${r.url}` } : { ok: false, text: r.error });
          })
        }
      >
        {pending ? "Conectando…" : "🔗 Conectar bot ao site (ativar webhook)"}
      </button>
      {msg && <span className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</span>}
    </div>
  );
}
