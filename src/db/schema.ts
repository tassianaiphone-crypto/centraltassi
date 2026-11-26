import {
  boolean,
  customType,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const PLATFORMS = ["instagram", "facebook", "tiktok", "youtube", "pinterest"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const POST_STATUSES = [
  "planning", // IA/importação planejou a vaga no calendário
  "draft", // rascunho (ex.: veio do Telegram, falta completar)
  "awaiting_approval", // aguardando sua aprovação
  "approved", // aprovado → entra na fila de publicação
  "publishing",
  "published",
  "failed",
  "rejected",
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  niche: text("niche").default("").notNull(),
  audience: text("audience").default("").notNull(),
  tone: text("tone").default("").notNull(),
  brandNotes: text("brand_notes").default("").notNull(),
  defaultHashtags: text("default_hashtags").default("").notNull(),
  timezone: text("timezone").default("America/Sao_Paulo").notNull(),
  color: text("color").default("#7c3aed").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const socialAccounts = pgTable("social_accounts", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  handle: text("handle").notNull(), // ex.: elora.maternidade (sem @)
  displayName: text("display_name").default("").notNull(),
  // ID da conta na plataforma: IG user id, FB page id, Pinterest board id, etc.
  externalId: text("external_id").default("").notNull(),
  accessToken: text("access_token").default("").notNull(),
  refreshToken: text("refresh_token").default("").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").default("").notNull(),
  brief: text("brief").default("").notNull(), // tema / ideia / instruções
  format: text("format").default("image").notNull(), // image | carousel | video | reel | text
  caption: text("caption").default("").notNull(),
  hashtags: text("hashtags").default("").notNull(),
  cta: text("cta").default("").notNull(),
  mediaIds: jsonb("media_ids").$type<number[]>().default([]).notNull(),
  status: text("status").default("draft").notNull(),
  source: text("source").default("manual").notNull(), // manual | ai | telegram | import
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const postTargets = pgTable(
  "post_targets",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    accountId: integer("account_id")
      .notNull()
      .references(() => socialAccounts.id, { onDelete: "cascade" }),
    status: text("status").default("pending").notNull(), // pending | published | failed
    publishedUrl: text("published_url"),
    externalId: text("external_id"),
    simulated: boolean("simulated").default(false).notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().default({}).notNull(), // estado retomável (ex.: id do container do Instagram)
    error: text("error"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("post_target_unique").on(t.postId, t.accountId)],
);

export const media = pgTable("media", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // image | video
  mimeType: text("mime_type").notNull(),
  filename: text("filename").default("").notNull(),
  size: integer("size").default(0).notNull(),
  // Se estiver no Supabase Storage, `url` é preenchida; senão os bytes ficam em `data`.
  url: text("url"),
  data: bytea("data"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const telegramLinks = pgTable("telegram_links", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  chatId: text("chat_id"),
  username: text("username"),
  state: jsonb("state")
    .$type<{
      projectId?: number;
      postId?: number;
      awaiting?: "caption" | "schedule" | null;
      groupId?: string;
    }>()
    .default({})
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const imports = pgTable("imports", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  origin: text("origin").default("panel").notNull(), // panel | telegram
  itemsCreated: integer("items_created").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const activityLog = pgTable("activity_log", {
  id: serial("id").primaryKey(),
  postId: integer("post_id").references(() => posts.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
