import { PrismaClient } from "@/app/generated/prisma/client";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PrismaPg } from "@prisma/adapter-pg";

export function getPrisma() {
  let connectionString: string | undefined;

  try {
    const { env } = getCloudflareContext({ async: false });
    connectionString = env?.HYPERDRIVE?.connectionString;
  } catch {
    connectionString = process.env.DATABASE_URL;
  }

  const finalConnectionString = connectionString ?? process.env.DATABASE_URL;

  if (!finalConnectionString) {
    throw new Error("Missing HYPERDRIVE connectionString or DATABASE_URL");
  }

  const adapter = new PrismaPg({ connectionString: finalConnectionString });
  return new PrismaClient({ adapter });
}
