# Central Social — Guia completo, passo a passo

Este guia leva você do zero até o sistema publicando sozinho nas suas redes. Siga na ordem. Cada passo diz **onde clicar** e **o que copiar**.

> **Regra de ouro do sistema:** nenhuma publicação (criada por você, pela IA ou vinda do Telegram) é publicada sem a sua aprovação. O publicador só envia posts com status **Aprovado** e cujo horário já chegou. Se você editar um post aprovado, a aprovação é reiniciada.

## Como as peças se encaixam

| Peça | Para que serve |
| --- | --- |
| **GitHub** | Guarda o código do sistema |
| **Netlify** | Hospeda o site e roda o agendador (a cada 5 min) |
| **Supabase** | Banco de dados (Postgres) + armazenamento de imagens e vídeos |
| **OpenAI** | A "mídia social" de IA: calendário, legendas, hashtags, artes |
| **Telegram** | Seu assistente no celular: enviar mídia, aprovar, comandos |
| **Meta / TikTok / Google / Pinterest** | Permissões para publicar nas contas |

**Fluxo de produção:** Planejamento (IA ou importação) → Produção (IA cria texto e arte) → Aguardando aprovação (você revisa) → Aprovado (entra na fila) → Publicado (sistema registra o link).

## Passo 0 — O que você precisa ter

- Conta no **GitHub** (github.com)
- Conta no **Supabase** (supabase.com) — o plano gratuito serve para começar
- Conta no **Netlify** (netlify.com)
- Conta na **OpenAI** com cartão cadastrado (platform.openai.com) — para a IA
- **Telegram** instalado no celular
- Contas profissionais nas redes (Instagram profissional/criador, Página do Facebook, etc.)
- No computador: **Node.js 20+** e **Git** instalados (só para o passo 1 e para rodar localmente)

## Passo 1 — Colocar o código no GitHub

1. Entre em github.com → botão **New repository** (Novo repositório).
2. Nome: `central-social`. Marque **Private** (privado). **Não** marque "Add a README". Clique **Create repository**.
3. No computador, abra o terminal dentro da pasta do projeto (a pasta onde está o arquivo `package.json`) e rode, um comando por vez:

```bash
git init
git add .
git commit -m "Primeira versão da Central Social"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/central-social.git
git push -u origin main
```

4. Atualize a página do GitHub: os arquivos devem aparecer.

> O arquivo `.env` **não** vai para o GitHub (está no `.gitignore`). Isso é proposital: senhas e chaves nunca ficam no repositório.

## Passo 2 — Supabase (banco de dados e arquivos)

### 2.1 Criar o projeto

1. Em supabase.com → **New project**.
2. **Name:** `central-social`. **Database Password:** crie uma senha forte e **guarde-a** (você vai usá-la já já). **Region:** `South America (São Paulo)`.
3. Clique **Create new project** e aguarde ~2 minutos.

### 2.2 Criar as tabelas

1. No menu lateral do Supabase abra **SQL Editor** → **New query**.
2. Abra o arquivo `supabase/schema.sql` deste projeto, copie **todo** o conteúdo, cole no editor e clique **Run**.
3. Deve aparecer "Success". Em **Table Editor** você verá tabelas como `users`, `projects`, `posts`, `social_accounts`…

*(Alternativa para quem usa terminal: `DATABASE_URL="sua-url" npx drizzle-kit push --config=drizzle.supabase.config.ts`.)*

### 2.3 Copiar a URL de conexão (DATABASE_URL)

1. Clique no botão verde **Connect** (topo da página do projeto).
2. Aba **Connection string** → método **Session pooler** → copie a URI. Ela é parecida com:
   `postgresql://postgres.abcdxyz:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`
3. Troque `[YOUR-PASSWORD]` pela senha do passo 2.1 (se a senha tiver símbolos como `@` ou `#`, troque por `%40` e `%23`). Este é o seu **DATABASE_URL**.

### 2.4 Copiar as chaves de armazenamento

1. **Project Settings** (engrenagem) → **API**.
2. Copie o **Project URL** (`https://xxxx.supabase.co`) → será o **SUPABASE_URL**.
3. Em **Project API keys**, copie a chave **service_role** (clique em *Reveal*) → será a **SUPABASE_SERVICE_ROLE_KEY**.

> ⚠️ A `service_role` é secreta: nunca coloque no GitHub nem compartilhe. Ela só vai nas variáveis do Netlify.

O sistema cria sozinho o bucket público `media` no primeiro upload. Imagens e vídeos enviados vão direto do navegador para o Supabase (isso permite vídeos maiores que o limite do Netlify) e as redes sociais baixam a mídia de lá.

## Passo 3 — OpenAI (a IA)

1. Entre em platform.openai.com → **Billing** → adicione crédito (ex.: US$ 10 duram bastante).
2. **API keys** → **Create new secret key** → copie (começa com `sk-`). Será a **OPENAI_API_KEY**.
3. Os modelos padrão são `gpt-4o-mini` (texto, barato) e `gpt-image-1` (imagens). Para imagens, a OpenAI pode exigir verificação da organização em *Settings → Organization → Verify*. Se não quiser verificar, defina `OPENAI_IMAGE_MODEL=dall-e-3`.

## Passo 4 — Netlify (publicar o site)

### 4.1 Importar do GitHub

1. Em app.netlify.com → **Add new site** → **Import an existing project** → **GitHub** → autorize e escolha `central-social`.
2. Configurações de build (já vêm do arquivo `netlify.toml`): **Build command** `npm run build`. Não precisa mexer em nada.
3. **Antes** de clicar em Deploy, abra **Add environment variables** (ou depois: *Site configuration → Environment variables*).

### 4.2 Variáveis de ambiente

Crie estas variáveis (nome exato → valor):

| Nome | Valor |
| --- | --- |
| `DATABASE_URL` | URI do Supabase (passo 2.3) |
| `AUTH_SECRET` | texto aleatório longo (gere com `openssl rand -hex 32` ou digite 40+ caracteres aleatórios) |
| `CRON_SECRET` | outro texto aleatório longo |
| `SUPABASE_URL` | Project URL (passo 2.4) |
| `SUPABASE_SERVICE_ROLE_KEY` | chave service_role (passo 2.4) |
| `OPENAI_API_KEY` | chave da OpenAI (passo 3) |
| `APP_URL` | `https://NOME-DO-SEU-SITE.netlify.app` (você sabe o endereço após o primeiro deploy — pode voltar e preencher) |
| `TELEGRAM_BOT_TOKEN` | token do bot (passo 7) |
| `TELEGRAM_WEBHOOK_SECRET` | texto aleatório só com letras, números, `_` e `-` |

As demais (YouTube, TikTok) são opcionais — veja o passo 9.

### 4.3 Deploy

1. Clique **Deploy**. Aguarde o build (2–4 min).
2. Copie o endereço do site (ex.: `https://central-social-ana.netlify.app`). Se quiser, mude em *Site configuration → Change site name*.
3. Volte em *Environment variables*, ajuste `APP_URL` com o endereço final e faça **Deploys → Trigger deploy → Clear cache and deploy site**.

> A partir daqui, toda vez que você atualizar o código no GitHub (`git push`), o Netlify republica sozinho.

## Passo 5 — Primeiro acesso (seu login e senha)

1. Abra o site. Na primeira vez a tela pede para **criar o login de administrador**: nome, e-mail e senha (8+ caracteres).
2. Depois disso, a tela vira "Entrar" — só quem tem e-mail e senha acessa. Todas as páginas e ações do painel exigem login.

## Passo 6 — Projetos e contas

1. Menu **Projetos e contas** → **Novo projeto**. Preencha nome, nicho, público, tom de voz, hashtags fixas e observações da marca — **a IA usa tudo isso** para escrever como a marca.
2. Dentro do projeto, **Adicionar conta**: escolha a rede, digite o @ (ex.: `elora.maternidade`) e, quando tiver, o ID e o token (passo 9).
3. **Sem token a conta fica em "modo teste"**: o sistema percorre todo o fluxo e marca como *simulado* — nada é postado de verdade. Ótimo para treinar enquanto as aprovações das redes não saem.
4. Repita para cada cliente/marca. Cada projeto tem as suas contas.

## Passo 7 — Assistente no Telegram

### 7.1 Criar o bot

1. No Telegram, procure **@BotFather** → envie `/newbot`.
2. Escolha um nome (ex.: `Central Social da Ana`) e um usuário terminado em `bot` (ex.: `central_ana_bot`).
3. O BotFather devolve o **token** (`123456:ABC...`). Coloque-o na variável `TELEGRAM_BOT_TOKEN` do Netlify e faça um novo deploy.
4. Crie também `TELEGRAM_WEBHOOK_SECRET` (qualquer texto aleatório com letras e números).

### 7.2 Conectar o bot ao site

1. No painel, menu **Telegram** → botão **Conectar bot ao site (ativar webhook)**. Deve aparecer "Webhook ativo".
2. Clique **Gerar código de vínculo**. Aparece algo como `/vincular 9F2A71C3`.
3. No Telegram, abra o seu bot e envie exatamente essa mensagem. O bot responde "✅ vinculado".

> Só chats vinculados conseguem falar com o assistente — qualquer outra pessoa que achar o seu bot recebe uma negativa.

### 7.3 Como usar

- **Enviar publicação:** mande uma foto/vídeo (ou vários de uma vez, para carrossel) e escreva, por exemplo: *"Publique no @elora.maternidade na próxima sexta-feira às 18h. Use esta legenda: …"*. O assistente monta tudo e envia a **prévia com botões** ✅ Aprovar / ❌ Reprovar / ✏️ Legenda / ✨ IA melhora / 📅 Horário / 👥 Contas.
- **Sem legenda:** ele pergunta se você quer que a IA crie.
- **Importar calendário:** envie o PDF, Excel, Word, CSV ou Markdown como *documento*.
- **Comandos:** `/projetos`, `/contas`, `/pendentes`, `/fila`, `/ideia tema`, `/planejar 30`, `/ajuda`.
- Ele também avisa quando algo é publicado ou falha.

> Limite do Telegram para bots: arquivos de até 20 MB. Vídeos maiores devem ser enviados pelo painel.

## Passo 8 — Publicação automática (agendador)

O arquivo `netlify/functions/publish-cron.mts` é uma **função agendada**: a cada 5 minutos ela chama `/api/cron/publish` do seu site usando o `CRON_SECRET`. Essa rotina publica os posts **aprovados** cujo horário chegou.

1. Confirme que `CRON_SECRET` e `APP_URL` estão definidos no Netlify e que houve deploy depois disso.
2. Em Netlify → **Logs → Functions → publish-cron** você verá uma linha a cada 5 minutos (`publish-cron: 200 {...}`).
3. Teste: crie um post, aprove com horário de daqui a 6 minutos e veja a publicação acontecer. Ou use o botão **🚀 Processar fila** no Painel.

Plano B (se preferir): use o site cron-job.org para chamar `POST https://SEU-SITE/api/cron/publish` a cada 5 minutos com o cabeçalho `Authorization: Bearer SEU_CRON_SECRET`.

Observação: o horário de publicação pode atrasar até 5 minutos. Vídeos grandes no Instagram são processados em etapas: o sistema inicia o envio e conclui na rodada seguinte do agendador.

## Passo 9 — Liberar a publicação em cada rede

Cada rede exige um **app de desenvolvedor** e um **token**. Isso é regra delas, não do sistema. Enquanto não tiver o token, use o modo teste. No cadastro da conta você preenche **ID** e **Token de acesso**.

### Instagram + Facebook (Meta)

Requisitos: Instagram **Profissional** (comercial ou criador) ligado a uma **Página do Facebook**.

1. Acesse developers.facebook.com → **Meus apps → Criar app** → tipo **Empresa** (Business).
2. Adicione os produtos **Instagram Graph API** e **Facebook Login for Business**.
3. Abra o **Graph API Explorer** (Ferramentas). Selecione seu app, clique **Generate Access Token** e marque as permissões: `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `business_management`.
4. Para obter um token de Página que **não expira**: troque o token de usuário por um de longa duração (`GET /oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=TOKEN`) e depois chame `GET /me/accounts` — o `access_token` de cada Página retornado é permanente.
5. **ID da Página do Facebook:** vem no mesmo `/me/accounts` (campo `id`). Cadastre a conta Facebook com esse ID e o token da Página.
6. **ID do Instagram:** `GET /{id-da-pagina}?fields=instagram_business_account&access_token=TOKEN_DA_PAGINA` → o `id` dentro de `instagram_business_account`. Cadastre a conta Instagram com esse ID e o mesmo token da Página.
7. Em modo *Desenvolvimento* o app funciona para contas que são administradoras/testadoras do app — suficiente para suas próprias contas. Para contas de clientes, adicione-os como testadores ou envie o app para **App Review**.

Regras do Instagram: a mídia precisa estar em URL pública (o Supabase Storage cuida disso); vídeos viram Reels; carrossel aceita até 10 itens; JPEG recomendado.

### TikTok

1. developers.tiktok.com → crie um app → adicione o produto **Content Posting API** (Direct Post) e o escopo `video.publish`.
2. Faça o fluxo OAuth para obter o `access_token` do usuário e cole no campo **Token de acesso** da conta.
3. Apps **não auditados** só publicam como **privado (SELF_ONLY)**. É o padrão (`TIKTOK_PRIVACY=SELF_ONLY`). Depois da auditoria do TikTok, mude para `PUBLIC_TO_EVERYONE`.
4. A publicação por URL exige que o domínio da mídia (seu `*.supabase.co`) esteja verificado no app do TikTok.
5. O token do TikTok expira em 24 h (há refresh token) — para uso profissional contínuo é preciso implementar a renovação ou gerar um novo token periodicamente.

### YouTube

1. console.cloud.google.com → crie um projeto → **APIs e serviços → Biblioteca** → ative **YouTube Data API v3**.
2. **Tela de consentimento OAuth** → externo → adicione o seu e-mail como usuário de teste → escopo `https://www.googleapis.com/auth/youtube.upload`.
3. **Credenciais → Criar credenciais → ID do cliente OAuth** (tipo *Aplicativo da Web*, URI de redirecionamento `https://developers.google.com/oauthplayground`). Copie o **Client ID** e o **Client Secret** para as variáveis `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` no Netlify.
4. Em developers.google.com/oauthplayground → engrenagem → marque *Use your own OAuth credentials* → cole Client ID/Secret → autorize o escopo `youtube.upload` → **Exchange authorization code for tokens** → copie o **Refresh token**.
5. No cadastro da conta YouTube, cole o refresh token no campo **Refresh token**.
6. A cota padrão permite poucos uploads por dia (≈ 6). Vídeos verticais curtos viram **Shorts** quando o formato for "Reel / Short".

### Pinterest

1. developers.pinterest.com → crie um app → gere um **access token** com escopos `pins:write`, `boards:read`.
2. **ID do quadro (board_id):** `GET https://api.pinterest.com/v5/boards` com o token → copie o `id` do quadro.
3. Cadastre a conta com esse board_id no campo **ID** e o token. O Pinterest publica imagens (e carrossel de imagens).

## Passo 10 — Rotina do dia a dia

1. **Projetos e contas →** abra o projeto → **A IA planeja seu calendário** (ex.: 30 dias, 4 posts por semana) ou **Importar calendário** (PDF/Excel/Word/CSV/MD).
2. **Publicações →** coluna *Planejamento*: abra uma vaga → **Criar conteúdo com IA** (legenda, hashtags, CTA e arte) ou escreva/envie sua própria mídia.
3. Revise e clique **Aprovar e agendar** (ou **Enviar para aprovação** para deixar para depois). Você também aprova pelo Telegram.
4. O agendador publica no dia e hora, registra o link e avisa no Telegram.
5. **Calendário** mostra tudo por mês. O **Painel** mostra o que está pendente e as integrações ativas.

### Planilhas e CSV — modelo de colunas

Primeira linha com os títulos (nomes parecidos já funcionam):

```
Data;Hora;Rede;Formato;Tema;Legenda;Hashtags;CTA
20/06/2025;18:00;instagram, facebook;carrossel;5 dicas de sono;;#sono #bebe;Salve este post
```

Datas aceitas: `20/06/2025`, `20/06`, `2025-06-20`. Redes: instagram, facebook, tiktok, youtube, pinterest (separe por vírgula). Se a coluna Legenda estiver preenchida, o post vai direto para **Aguardando aprovação**.

## Variáveis de ambiente (resumo)

| Variável | Obrigatória | Função |
| --- | --- | --- |
| `DATABASE_URL` | Sim | Conexão com o Supabase |
| `AUTH_SECRET` | Sim | Assina o cookie de login |
| `CRON_SECRET` | Sim | Protege a rota do agendador |
| `APP_URL` | Sim | Endereço público do site (webhook e URLs de mídia) |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Recomendada | Armazenar imagens/vídeos |
| `OPENAI_API_KEY` | Para IA | Texto, calendário e imagens |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_WEBHOOK_SECRET` | Para Telegram | Assistente |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | YouTube | Renovar token |
| `TIKTOK_PRIVACY`, `YOUTUBE_PRIVACY` | Opcional | Privacidade padrão |
| `OPENAI_MODEL`, `OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_QUALITY` | Opcional | Escolher modelos |

## Rodando no seu computador (opcional)

```bash
npm install
cp .env.example .env     # preencha os valores
npm run dev              # abre em http://localhost:3000
```

Para testar o Telegram localmente use um túnel HTTPS (ex.: `npx localtunnel --port 3000`) e defina `APP_URL` com o endereço do túnel.

## Solução de problemas

- **Build falhou no Netlify:** abra o log em *Deploys*. Normalmente falta `DATABASE_URL`. Verifique a senha e se trocou `[YOUR-PASSWORD]`.
- **Erro de conexão com o banco:** use a URI do **Session pooler** (porta 5432). Senhas com símbolos precisam ser codificadas (`@` → `%40`).
- **"A IA não está configurada":** falta `OPENAI_API_KEY` (e novo deploy depois de definir).
- **Imagem da IA falhou:** verifique saldo e a verificação da organização, ou troque para `OPENAI_IMAGE_MODEL=dall-e-3`.
- **Telegram não responde:** confira token, clique em *Conectar bot ao site*, veja se o painel mostra "Último erro" e se o chat foi vinculado com `/vincular`.
- **Conta aparece como "simulado":** a conta não tem token — preencha em Projetos → conta → Editar.
- **Instagram "media not ready"/falhou:** o sistema repete na rodada seguinte; se persistir, veja o erro em Publicações → post → Resultado por conta e use **Tentar publicar de novo**.
- **Nada publica sozinho:** confira se o post está **Aprovado**, se o horário já passou, e os logs da função `publish-cron`.
- **Timeout ao criar imagens pelo Telegram (`/ideia`):** o plano gratuito do Netlify limita o tempo das funções; crie a arte pelo painel.
- **Esqueci a senha:** no Supabase, *Table Editor → users*: apague o seu usuário; a tela volta ao modo "primeiro acesso" quando a tabela fica vazia.

## Segurança — lembretes

- Nunca compartilhe `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `TELEGRAM_BOT_TOKEN` ou tokens das redes.
- Tokens de contas ficam no banco; mantenha o projeto Supabase protegido com senha forte e não ative acesso público às tabelas (o app acessa direto pelo servidor).
- O arquivo `supabase/schema.sql` já ativa o **RLS** (Row Level Security) em todas as tabelas, sem políticas: isso impede que a API pública do Supabase leia seus dados. O app não usa essa API para os dados — acessa o banco pela conexão direta do servidor, que não é afetada pelo RLS.
