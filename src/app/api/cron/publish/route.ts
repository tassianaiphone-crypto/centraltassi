import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { processQueue } from "@/lib/publish";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (secret && (bearer === secret || req.headers.get("x-cron-secret") === secret)) return true;
  return !!(await getCurrentUser());
}

async function run(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await processQueue();
  return NextResponse.json({ ok: true, processed: result });
}

export const GET = run;
export const POST = run;
