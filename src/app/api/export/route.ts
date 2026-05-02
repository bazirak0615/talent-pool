// JSON 추출 — 선택 ids 또는 전체/필터 결과
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { personToExportShape } from "@/lib/csv-parser";

function today(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    ids?: number[];
    all?: boolean;
  };

  const where =
    body.ids && body.ids.length > 0 ? { id: { in: body.ids } } : {};
  const people = await prisma.person.findMany({ where });

  // 주의: notes는 절대 포함하지 않음
  const shaped = people.map((p) =>
    personToExportShape({
      firstName: p.firstName,
      lastName: p.lastName,
      fullName: p.fullName,
      linkedinUrl: p.linkedinUrl,
      position: p.position,
      company: p.company,
      yearsMin: p.yearsMin,
      rawProfile: p.rawProfile,
      keywords: p.keywords,
    })
  );

  const filename = `[${today()}]LinkedinUsers.json`;
  return new NextResponse(JSON.stringify(shaped, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
