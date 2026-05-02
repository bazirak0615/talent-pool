// 배치 정규화 — 10명씩 묶어 API 1회 호출 (Claude Haiku)
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { normalizeBatch } from "@/lib/gemini";

const BATCH = 100; // DB에서 가져올 인원
const CHUNK = 10;  // API 1회 호출당 인원

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { batch?: number };
  const limit = Math.min(body.batch ?? BATCH, 500);

  const totalResults = { processed: 0, failed: 0, remaining: 0, errors: [] as string[] };

  const targets = await prisma.person.findMany({
    where: {
      normalizedAt: null,
      roleGroupManual: false,
      OR: [
        { rawPosition: { not: null } },
        { rawCompany: { not: null } },
      ],
    },
    orderBy: { id: "asc" },
    take: limit,
  });

  // CHUNK 단위로 묶어서 배치 처리
  for (let i = 0; i < targets.length; i += CHUNK) {
    const chunk = targets.slice(i, i + CHUNK);
    try {
      const results = await normalizeBatch(
        chunk.map((p) => ({ rawPosition: p.rawPosition ?? "", rawCompany: p.rawCompany ?? "" }))
      );

      for (let j = 0; j < chunk.length; j++) {
        const p = chunk[j];
        const r = results[j];
        try {
          await prisma.person.update({
            where: { id: p.id },
            data: {
              position: r.position_normalized,
              company: p.rawCompany ?? null,
              roleGroup: r.role_group,
              roleSubGroup: r.role_sub_group || null,
              roleGroupConfidence: r.role_group_confidence,
              normalizedAt: new Date(),
            },
          });
          totalResults.processed++;
        } catch (e) {
          totalResults.failed++;
          if (totalResults.errors.length < 10) {
            totalResults.errors.push(`#${p.id}: ${(e as Error).message}`);
          }
        }
      }
    } catch (e) {
      // 배치 전체 실패 시
      totalResults.failed += chunk.length;
      if (totalResults.errors.length < 10) {
        totalResults.errors.push(`배치 실패 (${chunk.length}명): ${(e as Error).message}`);
      }
    }
  }

  const remaining = await prisma.person.count({
    where: { normalizedAt: null, roleGroupManual: false },
  });
  totalResults.remaining = remaining;

  await prisma.syncCheckpoint.upsert({
    where: { key: "normalize_cursor" },
    create: { key: "normalize_cursor", value: String(remaining) },
    update: { value: String(remaining) },
  });

  return NextResponse.json(totalResults);
}

export async function GET() {
  const total = await prisma.person.count();
  const done = await prisma.person.count({
    where: { normalizedAt: { not: null } },
  });
  return NextResponse.json({ total, done, remaining: total - done });
}

// DELETE: 정규화 결과 전체 리셋 (재정규화용)
export async function DELETE() {
  // 모든 person의 normalizedAt, position, roleGroup 등을 초기화
  const updated = await prisma.person.updateMany({
    where: { roleGroupManual: false },
    data: {
      normalizedAt: null,
      position: null,
      roleGroup: null,
      roleSubGroup: null,
      roleGroupConfidence: null,
    },
  });
  // 캐시도 삭제
  const cached = await prisma.normalizationCache.deleteMany({
    where: { kind: "position" },
  });
  return NextResponse.json({
    message: "정규화 리셋 완료",
    personsReset: updated.count,
    cacheCleared: cached.count,
  });
}
