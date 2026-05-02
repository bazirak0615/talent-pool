// 하위직군 목록 — 대분류별 소분류 집계
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  const roleGroup = req.nextUrl.searchParams.get("roleGroup") ?? "";

  const where = roleGroup ? { roleGroup, roleSubGroup: { not: null } } : { roleSubGroup: { not: null } };

  const results = await prisma.person.groupBy({
    by: ["roleGroup", "roleSubGroup"],
    where,
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
  });

  // { "제품": [{ name: "PM", count: 123 }, ...], ... }
  const grouped: Record<string, { name: string; count: number }[]> = {};
  for (const r of results) {
    if (!r.roleGroup || !r.roleSubGroup) continue;
    if (!grouped[r.roleGroup]) grouped[r.roleGroup] = [];
    grouped[r.roleGroup].push({ name: r.roleSubGroup, count: r._count.id });
  }

  return NextResponse.json(grouped);
}
