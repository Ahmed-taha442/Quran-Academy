import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export function publicWhiteboardRateKey(request: Request, category: string) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const address = forwarded || request.headers.get("x-real-ip") || "unknown";
  const digest = createHash("sha256").update(address).digest("hex").slice(0, 32);
  return `whiteboard:${category}:${digest}`;
}

export async function consumeWhiteboardRateLimit(key: string, limit: number, windowMs: number) {
  const now = BigInt(Date.now());
  const windowStart = now - BigInt(windowMs);
  const affected = await prisma.$executeRaw`
    INSERT INTO "RateLimit" ("key", "count", "lastRequest")
    VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE
    SET "count" = CASE WHEN "RateLimit"."lastRequest" < ${windowStart} THEN 1 ELSE "RateLimit"."count" + 1 END,
        "lastRequest" = ${now}
    WHERE "RateLimit"."lastRequest" < ${windowStart} OR "RateLimit"."count" < ${limit}
  `;
  return affected > 0;
}
