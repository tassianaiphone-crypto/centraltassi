import { db } from "@/db";
import { imports, posts, PLATFORMS } from "@/db/schema";
import { aiConfigured, structureCalendarText, type PlanItem } from "@/lib/ai";
import { accountsForPlatforms, getProject, logActivity, projectCtx, setTargets } from "@/lib/posts";
import { todayInZone, zonedToUtc } from "@/lib/time";

export async function extractText(buffer: Buffer, filename: string): Promise<{ text: string; tabular: boolean }> {
  const ext = filename.toLowerCase().split(".").pop() || "";
  if (["csv", "tsv", "txt", "md", "markdown"].includes(ext)) {
    return { text: buffer.toString("utf8"), tabular: ext === "csv" || ext === "tsv" };
  }
  if (ext === "xlsx" || ext === "xls") {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
    const text = wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: ";", dateNF: "dd/mm/yyyy" })).join("\n");
    return { text, tabular: true };
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const r = await mammoth.extractRawText({ buffer });
    return { text: r.value, tabular: false };
  }
  if (ext === "pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const r = await pdfText(pdf, { mergePages: true });
    return { text: Array.isArray(r.text) ? r.text.join("\n") : r.text, tabular: false };
  }
  throw new Error("Formato não suportado. Envie PDF, Excel (.xlsx), Word (.docx), CSV ou Markdown (.md).");
}

// ---------- leitura determinística de planilhas/CSV ----------
function splitLine(line: string, d: string) {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === d && !q) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function parseDate(s: string, year: number): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/);
  if (m) {
    let y = m[3] ? Number(m[3]) : year;
    if (y < 100) y += 2000;
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

function parseTime(s: string): string {
  const m = s.match(/(\d{1,2})(?:[:h](\d{2}))?/);
  if (!m) return "12:00";
  return `${m[1].padStart(2, "0")}:${(m[2] || "00").padStart(2, "0")}`;
}

function parsePlatforms(s: string): string[] {
  const n = norm(s);
  const found = PLATFORMS.filter((p) => n.includes(p) || (p === "instagram" && n.includes("insta")) || (p === "youtube" && n.includes("yt")));
  return found.length ? [...found] : ["instagram"];
}

function parseFormat(s: string): string {
  const n = norm(s);
  if (n.includes("carrossel") || n.includes("carousel")) return "carousel";
  if (n.includes("reel")) return "reel";
  if (n.includes("video")) return "video";
  if (n.includes("texto")) return "text";
  return "image";
}

export function parseTable(text: string, year: number): PlanItem[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const delim = [";", ",", "\t"].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const headers = splitLine(lines[0], delim).map(norm);
  const idx = (...keys: string[]) => headers.findIndex((h) => keys.some((k) => h.includes(k)));
  const cDate = idx("data", "date", "dia");
  if (cDate < 0) return [];
  const cTime = idx("hora", "horario", "time");
  const cPlat = idx("rede", "plataforma", "platform", "canal");
  const cTitle = idx("titulo", "title", "tema", "assunto", "pauta");
  const cBrief = idx("descricao", "ideia", "brief", "conteudo", "roteiro", "briefing");
  const cFormat = idx("formato", "format", "tipo");
  const cCap = idx("legenda", "caption", "texto");
  const cTags = idx("hashtag");
  const cCta = idx("cta", "chamada");
  const items: PlanItem[] = [];
  for (const line of lines.slice(1)) {
    const c = splitLine(line, delim);
    const date = parseDate(c[cDate] || "", year);
    if (!date) continue;
    items.push({
      date,
      time: cTime >= 0 ? parseTime(c[cTime] || "") : "12:00",
      title: (cTitle >= 0 ? c[cTitle] : "") || (cBrief >= 0 ? c[cBrief] : "").slice(0, 60) || "Publicação",
      brief: (cBrief >= 0 ? c[cBrief] : "") || (cTitle >= 0 ? c[cTitle] : ""),
      format: cFormat >= 0 ? parseFormat(c[cFormat] || "") : "image",
      platforms: cPlat >= 0 ? parsePlatforms(c[cPlat] || "") : ["instagram"],
      caption: cCap >= 0 ? c[cCap] : "",
      hashtags: cTags >= 0 ? c[cTags] : "",
      cta: cCta >= 0 ? c[cCta] : "",
    });
  }
  return items;
}

/** Cria as vagas no calendário a partir de itens planejados (IA ou importação). */
export async function createPlannedPosts(projectId: number, items: PlanItem[], source: "ai" | "import") {
  const project = await getProject(projectId);
  if (!project) throw new Error("Projeto não encontrado.");
  let created = 0;
  for (const it of items) {
    const platforms = (it.platforms?.length ? it.platforms : ["instagram"]).filter((p) => (PLATFORMS as readonly string[]).includes(p));
    const hasCaption = !!it.caption?.trim();
    const [row] = await db
      .insert(posts)
      .values({
        projectId,
        title: it.title || "Publicação",
        brief: it.brief || it.title || "",
        format: ["image", "carousel", "video", "reel", "text"].includes(it.format) ? it.format : "image",
        caption: it.caption || "",
        hashtags: it.hashtags || "",
        cta: it.cta || "",
        status: hasCaption ? "awaiting_approval" : "planning",
        source,
        scheduledAt: zonedToUtc(it.date, it.time || "12:00", project.timezone),
      })
      .returning({ id: posts.id });
    const accs = await accountsForPlatforms(projectId, platforms);
    if (accs.length) await setTargets(row.id, accs.map((a) => a.id));
    await logActivity(row.id, source === "ai" ? "Planejada pela IA no calendário editorial." : "Importada de calendário enviado.");
    created++;
  }
  return created;
}

export async function importCalendarFile(projectId: number, buffer: Buffer, filename: string, origin: "panel" | "telegram") {
  const project = await getProject(projectId);
  if (!project) throw new Error("Projeto não encontrado.");
  const { text, tabular } = await extractText(buffer, filename);
  if (!text.trim()) throw new Error("Não encontrei texto no arquivo (se for PDF escaneado, envie uma versão com texto).");
  const year = Number(todayInZone(project.timezone).slice(0, 4));
  let items: PlanItem[] = tabular ? parseTable(text, year) : [];
  if (!items.length) {
    if (!aiConfigured()) {
      throw new Error("Para ler este tipo de arquivo preciso da IA (configure OPENAI_API_KEY). Planilhas/CSV com colunas Data, Hora, Rede, Tema também funcionam sem IA.");
    }
    items = await structureCalendarText(projectCtx(project), text, todayInZone(project.timezone));
  }
  if (!items.length) throw new Error("Não consegui identificar publicações com datas no arquivo.");
  const created = await createPlannedPosts(projectId, items, "import");
  await db.insert(imports).values({ projectId, filename, origin, itemsCreated: created });
  return created;
}
