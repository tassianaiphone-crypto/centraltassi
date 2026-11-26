import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { importCalendarFile } from "@/lib/importer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const form = await req.formData();
    const file = form.get("file");
    const projectId = Number(form.get("projectId"));
    if (!(file instanceof File) || !projectId) return NextResponse.json({ error: "Escolha o projeto e o arquivo." }, { status: 400 });
    const created = await importCalendarFile(projectId, Buffer.from(await file.arrayBuffer()), file.name, "panel");
    return NextResponse.json({ created });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erro ao importar" }, { status: 400 });
  }
}
