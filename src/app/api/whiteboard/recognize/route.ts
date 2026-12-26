import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { getVercelOidcToken } from "@vercel/oidc";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const recognizedLetterSchema = z.object({ letter: z.string().trim().min(1).max(4), confidence: z.number().min(0).max(1).optional() });
const allowedLetters = new Set(Array.from("ءاأإآبتثجحخدذرزسشصضطظعغفقكلمنهويىة"));

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as typeof session.user & { role?: string }).role;
  if (role !== "TEACHER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json().catch(() => null);
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_500_000) return NextResponse.json({ error: "Image is too large" }, { status: 413 });
  const parsed = z.object({ image: z.string().max(1_400_000).startsWith("data:image/png;base64,") }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid image" }, { status: 400 });
  const board = await prisma.whiteboard.findUnique({ where: { teacherId: session.user.id }, select: { id: true, isOpen: true } });
  if (!board?.isOpen) return NextResponse.json({ error: "Whiteboard is not open" }, { status: 404 });

  const now = BigInt(Date.now());
  const windowStart = now - BigInt(60_000);
  const allowed = await prisma.$executeRaw`
    INSERT INTO "RateLimit" ("key", "count", "lastRequest")
    VALUES (${`whiteboard-ai:${session.user.id}`}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE
    SET "count" = CASE WHEN "RateLimit"."lastRequest" < ${windowStart} THEN 1 ELSE "RateLimit"."count" + 1 END,
        "lastRequest" = ${now}
    WHERE "RateLimit"."lastRequest" < ${windowStart} OR "RateLimit"."count" < 5
  `;
  if (allowed === 0) return NextResponse.json({ error: "Recognition limit reached. Try again in a minute." }, { status: 429 });

  let apiKey = process.env.AI_GATEWAY_API_KEY;
  if (!apiKey) {
    try {
      apiKey = await getVercelOidcToken();
    } catch {
      apiKey = undefined;
    }
  }
  if (!apiKey) return NextResponse.json({ error: "AI_NOT_CONFIGURED" }, { status: 503 });

  const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      model: "deepseek/deepseek-v4-flash-vision-exp",
      temperature: 0,
      max_tokens: 100,
      messages: [
        { role: "system", content: "You are an Arabic handwriting recognition assistant for a beginner classroom. Inspect the provided whiteboard image. Ignore typed text and identify the clearest single hand-drawn Arabic letter. Reply only as JSON: {\"letter\":\"one Arabic character\",\"confidence\":0.0}. If there is no clear single hand-drawn letter, return {\"letter\":\"\",\"confidence\":0}. Do not identify words or invent a letter." },
        { role: "user", content: [{ type: "text", text: "Recognize the single Arabic letter drawn on the whiteboard." }, { type: "image_url", image_url: { url: parsed.data.image } }] },
      ],
    }),
  }).catch(() => null);

  if (!response?.ok) return NextResponse.json({ error: "AI recognition is temporarily unavailable" }, { status: 502 });
  const result = await response.json().catch(() => null) as { choices?: Array<{ message?: { content?: unknown } }> } | null;
  const content = result?.choices?.[0]?.message?.content;
  const raw = typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => typeof part === "object" && part && "text" in part ? String(part.text) : "").join("") : "";
  const jsonText = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) return NextResponse.json({ error: "AI did not return a letter" }, { status: 422 });
  let decoded: unknown;
  try {
    decoded = JSON.parse(jsonText);
  } catch {
    return NextResponse.json({ error: "AI returned an invalid response" }, { status: 422 });
  }
  const recognition = recognizedLetterSchema.safeParse(decoded);
  if (!recognition.success || !allowedLetters.has(recognition.data.letter)) return NextResponse.json({ error: "AI could not identify one Arabic letter" }, { status: 422 });
  return NextResponse.json({ letter: recognition.data.letter }, { headers: { "Cache-Control": "private, no-store" } });
}
