import "dotenv/config";
import { defineConfig } from "prisma/config";

const rawDatabaseUrl = (process.env.DATABASE_URL || "").trim();
const prismaCliUrl = rawDatabaseUrl.replace(/^mariadb:\/\//, "mysql://");

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: prismaCliUrl,
  },
  migrations: {
    seed: "npx tsx prisma/seed.ts",
  },
});