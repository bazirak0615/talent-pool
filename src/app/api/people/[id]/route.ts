// 개별 사람 조회 / 수정 (notes, roleGroup 수동 보정, 연차 최신화 플래그)
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = parseInt(params.id, 10);
  if (!Number.isFinite(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const person = await prisma.person.findUnique({
    where: { id },
    include: { messages: { orderBy: { sentAt: "desc" } } },
  });
  if (!person) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(person);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = parseInt(params.id, 10);
  if (!Number.isFinite(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });

  const body = (await req.json()) as Record<string, unknown>;

  const data: Record<string, unknown> = {};

  // 텍스트 필드
  const textFields = ["notes", "position", "company", "phone", "email", "roleSubGroup"] as const;
  for (const f of textFields) {
    if (typeof body[f] === "string") data[f] = body[f];
  }

  // 직군 (수동 보정 플래그)
  if (typeof body.roleGroup === "string") {
    data.roleGroup = body.roleGroup;
    data.roleGroupManual = true;
    data.roleGroupConfidence = "high";
  }

  // 연차
  if (typeof body.yearsMin === "number") data.yearsMin = body.yearsMin;
  if (typeof body.yearsMax === "number") data.yearsMax = body.yearsMax;
  if (body.yearsMin === null) data.yearsMin = null;
  if (body.yearsMax === null) data.yearsMax = null;

  // 키워드 (배열 → JSON 문자열)
  if (Array.isArray(body.keywords)) {
    data.keywords = JSON.stringify(body.keywords);
  }

  const updated = await prisma.person.update({ where: { id }, data });
  return NextResponse.json(updated);
}
