import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { env } from "../src/env";
import { db } from "../src/server/db/client";
import { account, user } from "../src/server/db/schema";

async function main(): Promise<void> {
  const isProd = process.env.NODE_ENV === "production";
  const hasConfirm = process.argv.includes("--confirm");

  if (isProd && !hasConfirm) {
    console.error(
      "Refusing to run db:seed in production without --confirm flag."
    );
    process.exit(1);
  }

  const email = env.SUPER_ADMIN_EMAIL.trim().toLowerCase();

  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (existing.length > 0) {
    console.info("Super admin already exists; skipping seed.");
    return;
  }

  const userId = randomUUID();
  const accountId = randomUUID();
  const passwordHash = await hashPassword(env.SUPER_ADMIN_INITIAL_PASSWORD);

  await db.insert(user).values({
    id: userId,
    name: "Super Admin",
    email,
    emailVerified: true,
    role: "super_admin",
    banned: false,
    twoFactorEnabled: false,
    mustChangePassword: true,
    dailyIntrospectionLimit: 50,
  });

  await db.insert(account).values({
    id: accountId,
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
  });

  console.info("Seeded super_admin account with mustChangePassword=true.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(
      "Failed to seed super_admin:",
      err instanceof Error ? err.message : "Unknown error"
    );
    process.exit(1);
  });
