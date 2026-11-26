// Utilitários de fuso horário sem dependências externas.

function partsInZone(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(date)) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  return p;
}

/** Converte "2025-06-20" + "18:00" no fuso `tz` para um Date em UTC. */
export function zonedToUtc(dateStr: string, timeStr: string, tz: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = (timeStr || "00:00").split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm || 0, 0);
  let result = guess;
  for (let i = 0; i < 2; i++) {
    const p = partsInZone(new Date(result), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    result = guess - (asUtc - result);
  }
  return new Date(result);
}

/** Valor para <input type="datetime-local"> no fuso informado. */
export function toInputValue(date: Date | null | undefined, tz: string): string {
  if (!date) return "";
  const p = partsInZone(date, tz);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}`;
}

/** Converte valor de datetime-local (no fuso do projeto) para Date UTC. */
export function fromInputValue(value: string, tz: string): Date | null {
  if (!value) return null;
  const [d, t] = value.split("T");
  if (!d || !t) return null;
  return zonedToUtc(d, t, tz);
}

export function formatDateTime(date: Date | null | undefined, tz = "America/Sao_Paulo"): string {
  if (!date) return "Sem data";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: tz,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function dayKey(date: Date, tz: string): string {
  const p = partsInZone(date, tz);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${z(p.month)}-${z(p.day)}`;
}

export function todayInZone(tz: string): string {
  return dayKey(new Date(), tz);
}

export function weekdayInZone(tz: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long" }).format(new Date());
}
