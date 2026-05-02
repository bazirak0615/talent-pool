// Claude Haiku 배치 정규화 + 캐시 + 레이트리미터
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "./db";
import { claudeLimiter } from "./rate-limiter";

const MODEL = "claude-haiku-4-5-20251001";

function getClient() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY 환경변수가 없습니다.");
  return new Anthropic({ apiKey: key });
}

export type NormalizeResult = {
  position_normalized: string;
  role_group: "스태프" | "비즈니스" | "개발" | "제품" | "C레벨";
  role_sub_group: string;
  role_group_confidence: "high" | "medium" | "low";
};

function stripJsonFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (m) return m[1].trim();
  return s.trim();
}

// 429/529 재시도 래퍼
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
        console.log(`[Claude] ${status} — ${wait / 1000}초 후 재시도 (${attempt + 1}/${maxRetries})`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      throw e;
    }
  }
  throw new Error("unreachable");
}

const SYSTEM_PROMPT = `당신은 한국 IT/스타트업 인재풀 분류 전문가입니다.

■ 대분류(role_group)와 소분류(role_sub_group) 매핑:

스태프: HR, 재무, 법무, 총무, 오퍼레이션, 어시스턴트, 비서
비즈니스: 영업, 마케팅, BD(사업개발), 전략, 컨설팅, 그로스, PR, 파트너십, CS(고객성공), AM(어카운트매니저)
개발: 백엔드, 프론트엔드, 풀스택, 모바일, 데이터엔지니어, ML엔지니어, AI엔지니어, 데이터사이언티스트, 데이터분석가, 보안, 인프라/DevOps, QA, 임베디드, 블록체인
제품: PM, PO, UX디자이너, UI디자이너, UX리서처, 프로덕트디자이너, 서비스기획
C레벨: CEO, CTO, COO, CFO, CPO, CMO, 대표, 공동창업자

■ 규칙:
- role_sub_group은 반드시 위 목록 중 하나. 유사 직함 통일:
  "프로덕트 매니저/Product Manager/제품 기획자" → PM
  "Account Executive/AE" → 영업
  "Software Engineer/개발자" → 백엔드/프론트엔드/풀스택 등
- position_normalized: 원래 직함의 간결한 한글 요약
- 포지션 부족 시 회사로 추론, confidence를 low로`;

// 단건 정규화 (캐시 우선)
export async function normalizePosition(
  rawPosition: string,
  rawCompany: string
): Promise<NormalizeResult> {
  const results = await normalizeBatch([{ rawPosition, rawCompany }]);
  return results[0];
}

// 배치 정규화 — 최대 10명씩 한 번의 API 호출로 처리
export async function normalizeBatch(
  items: { rawPosition: string; rawCompany: string }[]
): Promise<NormalizeResult[]> {
  const results: NormalizeResult[] = [];
  const uncachedItems: { idx: number; rawPosition: string; rawCompany: string }[] = [];

  // 1. 캐시 확인
  for (let i = 0; i < items.length; i++) {
    const { rawPosition, rawCompany } = items[i];
    const rawText = `${rawPosition || ""}|${rawCompany || ""}`;
    const cached = await prisma.normalizationCache.findUnique({
      where: { rawText },
    });
    if (cached && cached.kind === "position") {
      try {
        results[i] = JSON.parse(cached.result) as NormalizeResult;
        continue;
      } catch {}
    }
    results[i] = null as any; // placeholder
    uncachedItems.push({ idx: i, rawPosition, rawCompany });
  }

  if (uncachedItems.length === 0) return results;

  // 2. 캐시 미스 항목을 API로 처리
  await claudeLimiter.acquire();
  const client = getClient();

  const itemLines = uncachedItems
    .map((item, i) => `${i + 1}. 포지션: ${item.rawPosition || "(없음)"} | 회사: ${item.rawCompany || "(없음)"}`)
    .join("\n");

  const prompt = `아래 ${uncachedItems.length}명의 포지션을 분류하세요. JSON 배열로만 답하세요.

${itemLines}

응답 포맷 (다른 말 금지, 순서 유지):
[
  {"position_normalized":"한글 포지션명","role_group":"대분류","role_sub_group":"소분류","role_group_confidence":"high|medium|low"},
  ...
]`;

  const res = await callWithRetry(client, {
    model: MODEL,
    max_tokens: uncachedItems.length * 120,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: prompt }],
  });

  const text = res.content[0].type === "text" ? res.content[0].text : "";
  let parsed: NormalizeResult[] = [];
  try {
    const arr = JSON.parse(stripJsonFence(text));
    if (Array.isArray(arr)) parsed = arr;
  } catch {
    // 배열 파싱 실패 시 개별 fallback
  }

  // 3. 결과 매핑 + 캐시 저장
  for (let i = 0; i < uncachedItems.length; i++) {
    const item = uncachedItems[i];
    const result: NormalizeResult = parsed[i] ?? {
      position_normalized: item.rawPosition || "",
      role_group: "비즈니스",
      role_sub_group: "기타",
      role_group_confidence: "low",
    };
    results[item.idx] = result;

    const rawText = `${item.rawPosition || ""}|${item.rawCompany || ""}`;
    await prisma.normalizationCache.upsert({
      where: { rawText },
      create: { rawText, kind: "position", result: JSON.stringify(result) },
      update: { kind: "position", result: JSON.stringify(result) },
    });
  }

  return results;
}

// 단건 키워드 생성 (상세 드로어에서 사용)
export async function generateKeywords(input: {
  position: string;
  company: string;
  rawProfile?: string | null;
}): Promise<string[]> {
  const rawText = `kw|${input.position}|${input.company}|${(input.rawProfile ?? "").slice(0, 500)}`;
  const cached = await prisma.normalizationCache.findUnique({ where: { rawText } });
  if (cached && cached.kind === "keywords") {
    try { return JSON.parse(cached.result) as string[]; } catch {}
  }

  await claudeLimiter.acquire();
  const client = getClient();

  const res = await callWithRetry(client, {
    model: MODEL,
    max_tokens: 200,
    temperature: 0,
    system: `핵심 역량 키워드를 짧은 단어로 5개 추출. 회사명/직함 제외. 산업/도메인/기술스택/시장 위주. JSON 배열로만 답하세요.`,
    messages: [{ role: "user", content: `포지션: ${input.position || "(없음)"}\n회사: ${input.company || "(없음)"}\n프로필: ${(input.rawProfile ?? "").slice(0, 1500)}` }],
  });

  const text = res.content[0].type === "text" ? res.content[0].text : "";
  let keywords: string[] = [];
  try {
    const arr = JSON.parse(stripJsonFence(text));
    if (Array.isArray(arr)) keywords = arr.map((x) => String(x)).slice(0, 5);
  } catch {}

  await prisma.normalizationCache.upsert({
    where: { rawText },
    create: { rawText, kind: "keywords", result: JSON.stringify(keywords) },
    update: { kind: "keywords", result: JSON.stringify(keywords) },
  });

  return keywords;
}
