import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { consumeWhiteboardRateLimit, publicWhiteboardRateKey } from "@/lib/whiteboard-rate-limit";

const publicBoardKey = "noon-public";
const pointSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
const strokeSchema = z.object({
  id: z.string().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().min(1).max(64),
  opacity: z.number().min(0).max(1),
  points: z.array(pointSchema).min(1).max(1000),
});
const boardStateSchema = z.object({
  background: z.enum(["plain", "grid", "ruled", "arabic-lines"]),
  strokes: z.array(strokeSchema).max(40),
  texts: z.array(z.object({
    id: z.string().min(1).max(80), text: z.string().max(80),
    x: z.number().min(0).max(1), y: z.number().min(0).max(1),
    size: z.number().min(8).max(120), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  })).max(100),
  celebration: z.object({ id: z.string().max(80), kind: z.enum(["bravo", "clap", "star"]) }).optional(),
});

async function getOrCreatePublicBoard() {
  return prisma.whiteboard.upsert({
    where: { publicKey: publicBoardKey },
    update: { isOpen: true },
    create: {
      publicKey: publicBoardKey,
      title: "NOON public Arabic whiteboard",
      isOpen: true,
      state: { background: "arabic-lines", strokes: [], texts: [] },
    },
    select: { id: true, state: true, title: true, updatedAt: true },
  });
}

export async function GET() {
  const board = await getOrCreatePublicBoard();
  return NextResponse.json({ board }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  const board = await getOrCreatePublicBoard();
  return NextResponse.json({ board }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_800_000) return NextResponse.json({ error: "Board state is too large" }, { status: 413 });

  const allowed = await consumeWhiteboardRateLimit(publicWhiteboardRateKey(request, "edit"), 240, 60_000);
  if (!allowed) return NextResponse.json({ error: "Too many updates. Wait a moment and try again." }, { status: 429 });

  const body = await request.json().catch(() => null);
  const parsed = z.object({ id: z.string().min(1).max(80), state: boardStateSchema }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid board data" }, { status: 400 });
  if (JSON.stringify(parsed.data.state).length > 1_800_000) return NextResponse.json({ error: "Board state is too large" }, { status: 413 });

  const result = await prisma.whiteboard.updateMany({
    where: { id: parsed.data.id, publicKey: publicBoardKey, isOpen: true },
    data: { state: parsed.data.state as Prisma.InputJsonValue },
  });
  if (result.count === 0) return NextResponse.json({ error: "Whiteboard is not available" }, { status: 404 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
