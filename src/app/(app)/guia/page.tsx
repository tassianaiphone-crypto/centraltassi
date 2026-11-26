import fs from "fs";
import path from "path";
import Markdown from "react-markdown";
import { Card, PageHeader } from "@/components/ui";

export default function GuiaPage() {
  let content = "Guia não encontrado. Veja o arquivo GUIA.md no repositório.";
  try {
    content = fs.readFileSync(path.join(process.cwd(), "GUIA.md"), "utf8");
  } catch {}
  return (
    <>
      <PageHeader title="Guia passo a passo" subtitle="Do zero até tudo funcionando: GitHub, Supabase, Netlify, IA, Telegram e redes sociais." />
      <Card>
        <article
          className="max-w-none text-sm leading-relaxed text-slate-700
          [&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:border-b [&_h2]:pb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900
          [&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-slate-900 [&_p]:my-3
          [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1
          [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[12px] [&_code]:text-violet-700
          [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-slate-900 [&_pre]:p-4 [&_pre_code]:bg-transparent [&_pre_code]:text-slate-100
          [&_a]:text-violet-700 [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-amber-300 [&_blockquote]:bg-amber-50 [&_blockquote]:p-3
          [&_table]:my-3 [&_table]:w-full [&_th]:border [&_th]:bg-slate-50 [&_th]:p-2 [&_td]:border [&_td]:p-2"
        >
          <Markdown>{content}</Markdown>
        </article>
      </Card>
    </>
  );
}
