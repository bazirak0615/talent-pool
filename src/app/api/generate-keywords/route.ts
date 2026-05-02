// 키워드 생성 배치 — rawProfile 기반으로 Claude Haiku가 핵심 역량 키워드 5개 추출
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import Anthropic from "@anthropic-ai/sdk";
import { claudeLimiter } from "@/lib/rate-limiter";

const MODEL = "claude-haiku-4-5-20251001";
const CHUNK = 10;

function getClient() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY 환경변수가 없습니다.");
  return new Anthropic({ apiKey: key });
}

function stripJsonFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (m) return m[1].trim();
  return s.trim();
}

async function callWithRetry(
  client: Anthropic,
  params: Parameters<Anthropic["messages"]["create"]>[0],
  maxRetries = 3
): Promise<Anthropic.Message> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return (await client.messages.create(params)) as Anthropic.Message;
    } catch (e: any) {
      const status = e?.status ?? e?.error?.status ?? 0;
      if ((status === 429 || status === 529) && attempt < maxRetries) {
        const wait = Math.min(30000, (attempt + 1) * 10000);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      throw e;
    }
  }
  throw new Error("unreachable");
}

// rawProfile에서 LLM 입력용 요약 생성
function summarizeProfile(raw: string): string {
  try {
    const p = JSON.parse(raw);
    const lines: string[] = [];
    if (p.headline) lines.push(`헤드라인: ${p.headline}`);
    if (p.industryName) lines.push(`산업: ${p.industryName}`);
    for (const pos of (p.positions ?? []).slice(0, 5)) {
      const period = pos.startEndDate
        ? `${pos.startEndDate.start?.year ?? "?"}~${pos.startEndDate.end?.year ?? "현재"}`
        : "";
      lines.push(`- ${pos.title ?? ""} @ ${pos.companyName ?? ""} (${period})`);
      if (pos.description) lines.push(`  ${pos.description.slice(0, 200)}`);
    }
    if (p.skills?.length) lines.push(`스킬: ${p.skills.slice(0, 15).join(", ")}`);
    if (p.educations?.length) {
      for (const e of p.educations.slice(0, 2)) {
        lines.push(`학력: ${e.schoolName ?? ""} ${e.degreeName ?? ""} ${e.fieldOfStudy ?? ""}`);
      }
    }
    return lines.join("\n").slice(0, 2000);
  } catch {
    return raw.slice(0, 2000);
  }
}

const SYSTEM_PROMPT = `당신은 인재 분류 전문가입니다. 인물의 전체 경력/스킬/학력을 보고 핵심 역량 키워드를 추출합니다.

■ 키워드 규칙:
- 짧은 단어/약어 위주 (2~4글자 또는 영문 약어)
- 좋은 예: 이커머스, 핀테크, B2B, SaaS, SEO, IFRS, 북미사업, 뷰티, 0→1, MSA, AWS, 멀티모달
- 나쁜 예: "대용량 트래픽 처리 경험이 있는", "쿠팡에서 근무한", "프로젝트 관리 및 리더십"
- 회사명은 키워드에 넣지 말 것
- 직함(PM, 개발자 등)은 키워드에 넣지 말 것 (이미 별도 분류됨)
- 산업/도메인, 기술스택, 시장/지역, 비즈니스모델 위주
- 정확히 5개`;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { batch?: number };
  const limit = Math.min(body.batch ?? 100, 500);

  const targets = await prisma.person.findMany({
    where: {
      rawProfile: { not: null },
      OR: [
        { keywords: null },
        { keywords: "[]" },
      ],
    },
    orderBy: { id: "asc" },
    take: limit,
    select: { id: true, rawProfile: true },
  });

  const results = { processed: 0, failed: 0, remaining: 0, errors: [] as string[] };

  for (let i = 0; i < targets.length; i += CHUNK) {
    const chunk = targets.slice(i, i + CHUNK);

    const itemLines = chunk.map((p, idx) => {
      const summary = summarizeProfile(p.rawProfile!);
      return `[${idx + 1}]\n${summary}`;
    }).join("\n\n");

    try {
      await claudeLimiter.acquire();
      const client = getClient();

      const res = await callWithRetry(client, {
        model: MODEL,
        max_tokens: CHUNK * 80,
        temperature: 0,
        system: SYSTEM_PROMPT,
        messages: [{
          role: "user",
          content: `아래 ${chunk.length}명의 핵심 역량 키워드를 각 5개씩 추출하세요. JSON 배열의 배열로만 답하세요.

${itemLines}

응답 포맷 (다른 말 금지):
[["키워드1","키워드2","키워드3","키워드4","키워드5"], ...]`,
        }],
      });

      const text = res.content[0].type === "text" ? res.content[0].text : "";
      let parsed: string[][] = [];
      try {
        parsed = JSON.parse(stripJsonFence(text));
      } catch {}

      for (let j = 0; j < chunk.length; j++) {
        const kws = parsed[j] ?? [];
        try {
          await prisma.person.update({
            where: { id: chunk[j].id },
            data: { keywords: JSON.stringify(kws.slice(0, 5)) },
          });
          results.processed++;
        } catch {
          results.failed++;
        }
      }
    } catch (e) {
      results.failed += chunk.length;
      if (results.errors.length < 10) {
        results.errors.push(`배치 실패: ${(e as Error).message}`);
      }
    }
  }

  const remaining = await prisma.person.count({
    where: {
      rawProfile: { not: null },
      OR: [{ keywords: null }, { keywords: "[]" }],
    },
  });
  results.remaining = remaining;

  return NextResponse.json(results);
}

export async function GET() {
  const withProfile = await prisma.person.count({ where: { rawProfile: { not: null } } });
  const withKeywords = await prisma.person.count({
    where: { rawProfile: { not: null }, keywords: { not: null }, NOT: { keywords: "[]" } },
  });
  return NextResponse.json({
    total: withProfile,
    done: withKeywords,
    remaining: withProfile - withKeywords,
  });
}

// DELETE: 키워드 리셋
export async function DELETE() {
  const updated = await prisma.person.updateMany({
    where: { rawProfile: { not: null } },
    data: { keywords: null },
  });
  return NextResponse.json({ reset: updated.count });
}
