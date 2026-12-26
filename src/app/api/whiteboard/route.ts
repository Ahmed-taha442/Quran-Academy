import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const role = (session.user as typeof session.user & { role?: string }).role;
  return { id: session.user.id, role };
}

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (user.role === "TEACHER") {
    const board = await prisma.whiteboard.findUnique({ where: { teacherId: user.id }, select: { id: true, state: true, title: true, isOpen: true, updatedAt: true } });
    return NextResponse.json({ board }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (user.role !== "STUDENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { teacherId: true } });
  if (!profile?.teacherId) return NextResponse.json({ error: "No assigned teacher" }, { status: 404 });
  const board = await prisma.whiteboard.findFirst({
    where: { teacherId: profile.teacherId, isOpen: true },
    select: { id: true, state: true, title: true, updatedAt: true, teacher: { select: { displayName: true } } },
  });
  return board
    ? NextResponse.json({ board }, { headers: { "Cache-Control": "private, no-store" } })
    : NextResponse.json({ error: "Whiteboard is not open" }, { status: 404 });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "TEACHER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 100) : "Arabic letters lesson";

  const board = await prisma.whiteboard.upsert({
    where: { teacherId: user.id },
    update: { isOpen: true, title: title || "Arabic letters lesson" },
    create: { teacherId: user.id, title: title || "Arabic letters lesson", state: { background: "arabic-lines", strokes: [], texts: [] } },
    select: { id: true, state: true, title: true, updatedAt: true },
  });
  return NextResponse.json({ board }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "TEACHER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_800_000) return NextResponse.json({ error: "Board state is too large" }, { status: 413 });

  const body = await request.json().catch(() => null);
  const parsed = z.object({ id: z.string().min(1).max(80), state: boardStateSchema }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid board data" }, { status: 400 });
  if (JSON.stringify(parsed.data.state).length > 1_800_000) return NextResponse.json({ error: "Board state is too large" }, { status: 413 });

  const result = await prisma.whiteboard.updateMany({
    where: { id: parsed.data.id, teacherId: user.id, isOpen: true },
    data: { state: parsed.data.state as Prisma.InputJsonValue },
  });
  if (result.count === 0) return NextResponse.json({ error: "Whiteboard is not available" }, { status: 404 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
