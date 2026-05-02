// 키워드 지연 생성 — 요청 시 LLM 1회 호출 후 DB 저장
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { generateKeywords } from "@/lib/gemini";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = parseInt(params.id, 10);
  if (!Number.isFinite(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const p = await prisma.person.findUnique({ where: { id } });
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (p.keywords) {
    try {
      return NextResponse.json({ keywords: JSON.parse(p.keywords), cached: true });
    } catch {}
  }

  try {
    const kws = await generateKeywords({
      position: p.position ?? p.rawPosition ?? "",
      company: p.company ?? p.rawCompany ?? "",
      rawProfile: p.rawProfile,
    });
    await prisma.person.update({
      where: { id },
      data: { keywords: JSON.stringify(kws) },
    });
    return NextResponse.json({ keywords: kws, cached: false });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
