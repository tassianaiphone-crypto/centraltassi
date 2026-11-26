import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Uso: DATABASE_URL="postgresql://..." npx drizzle-kit push --config=drizzle.supabase.config.ts
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: { url: process.env.DATABASE_URL!, ssl: "require" },
});
