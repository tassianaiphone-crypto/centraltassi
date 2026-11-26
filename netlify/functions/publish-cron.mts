// Agendador do Netlify: a cada 5 minutos chama a fila de publicação do app.
// A fila só publica posts JÁ APROVADOS cujo horário chegou.
export default async () => {
  const base = process.env.APP_URL || process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.log("APP_URL/URL ou CRON_SECRET ausentes — nada a fazer.");
    return;
  }
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/cron/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    });
    console.log("publish-cron:", res.status, await res.text());
  } catch (e) {
    console.error("publish-cron falhou", e);
  }
};

export const config = {
  schedule: "*/5 * * * *",
};
