// Claude Haiku로 발신 메시지에서 제안 기업명 추출 → 메모에 저장
const { PrismaClient } = require("@prisma/client");
const Anthropic = require("@anthropic-ai/sdk").default;

const p = new PrismaClient();
const SENDERS = ["OWNER1 Yang", "OWNER2 Choi"];
const SELF_IDS = [7795, 3167]; // 홍길동/홍길동2 본인 personId
const CHUNK = 10;
let rateLimitTs = [];

async function rateLimit() {
  const now = Date.now();
  rateLimitTs = rateLimitTs.filter((t) => now - t < 60000);
  if (rateLimitTs.length >= 30) {
    const wait = 60000 - (now - rateLimitTs[0]) + 100;
    await new Promise((r) => setTimeout(r, wait));
    return rateLimit();
  }
  rateLimitTs.push(Date.now());
}

async function callWithRetry(client, params, retries = 3) {
  for (let i = 0; i <= retries; i++) {
    try {
      return await client.messages.create(params);
    } catch (e) {
      if ((e.status === 429 || e.status === 529) && i < retries) {
        await new Promise((r) => setTimeout(r, (i + 1) * 10000));
        continue;
      }
      throw e;
    }
  }
}

async function main() {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  // 1. 후보자에게 매핑된 홍길동/홍길동2 발신 메시지 수집
  const messages = await p.message.findMany({
    where: {
      fromName: { in: SENDERS },
      personId: { notIn: SELF_IDS },
    },
    orderBy: { sentAt: "asc" },
    include: { person: { select: { id: true, fullName: true, notes: true } } },
  });

  // personId별 그룹핑
  const candidateMessages = new Map();
  for (const m of messages) {
    if (!candidateMessages.has(m.personId)) {
      candidateMessages.set(m.personId, { person: m.person, msgs: [] });
    }
    candidateMessages.get(m.personId).msgs.push(m);
  }

  console.log(`후보자 ${candidateMessages.size}명, 발신 메시지 ${messages.length}건`);

  // 2. 기존 [제안기업] 메모 제거
  const allWithNotes = await p.person.findMany({
    where: { notes: { contains: "[제안기업]" } },
    select: { id: true, notes: true },
  });
  for (const person of allWithNotes) {
    const newNotes = person.notes.replace(/\[제안기업\].*\n?/g, "").trim();
    await p.person.update({ where: { id: person.id }, data: { notes: newNotes || "" } });
  }
  console.log(`기존 [제안기업] 메모 ${allWithNotes.length}건 제거`);

  // 3. CHUNK 단위로 Claude에 분석 요청
  const entries = Array.from(candidateMessages.entries());
  let totalUpdated = 0;
  let totalSkipped = 0;

  for (let i = 0; i < entries.length; i += CHUNK) {
    const chunk = entries.slice(i, i + CHUNK);

    const itemLines = chunk.map(([pid, data], idx) => {
      const msgTexts = data.msgs
        .slice(0, 3)
        .map((m) => m.text.slice(0, 500))
        .join("\n---\n");
      return `[${idx + 1}] 후보자: ${data.person.fullName}\n${msgTexts}`;
    }).join("\n\n===\n\n");

    try {
      await rateLimit();
      const res = await callWithRetry(client, {
        model: "claude-haiku-4-5-20251001",
        max_tokens: chunk.length * 50,
        temperature: 0,
        system: `발신 메시지에서 홍길동/홍길동2가 후보자에게 제안한 기업명을 추출하세요.

규칙:
- ACME(ACME)는 발신자 회사이므로 제외
- "주식회사", "㈜", ".inc" 등 법인 접미사 제거. 예: "주식회사 인포시즈" → "인포시즈"
- 커피챗/네트워킹/채용 제안에서 언급된 기업만 추출
- 일반 인사/안부 메시지에는 제안 기업 없음 → 빈 문자열
- JSON 배열로만 답하세요, 순서 유지`,
        messages: [{
          role: "user",
          content: `아래 ${chunk.length}명에 대한 발신 메시지에서 제안된 기업명을 추출하세요.

${itemLines}

응답 포맷 (다른 말 금지):
["기업명1", "", "기업명3", ...]
빈 문자열 = 제안 기업 없음`,
        }],
      });

      const text = res.content[0].type === "text" ? res.content[0].text : "";
      let parsed = [];
      try {
        const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        parsed = JSON.parse(m ? m[1].trim() : text.trim());
      } catch {}

      for (let j = 0; j < chunk.length; j++) {
        const [pid, data] = chunk[j];
        const company = (parsed[j] ?? "").trim();
        if (!company) { totalSkipped++; continue; }

        const tag = `[제안기업] ${company}`;
        const currentNotes = (data.person.notes ?? "").replace(/\[제안기업\].*\n?/g, "").trim();
        const newNotes = currentNotes ? `${tag}\n${currentNotes}` : tag;

        await p.person.update({ where: { id: pid }, data: { notes: newNotes } });
        console.log(`  ${data.person.fullName} → ${company}`);
        totalUpdated++;
      }

      if ((i / CHUNK + 1) % 5 === 0 || i + CHUNK >= entries.length) {
        console.log(`진행: ${Math.min(i + CHUNK, entries.length)}/${entries.length}`);
      }
    } catch (e) {
      console.log(`배치 실패: ${e.message}`);
    }
  }

  console.log(`\n=== 완료 ===`);
  console.log(`제안기업 추출: ${totalUpdated}명`);
  console.log(`제안 없음: ${totalSkipped}명`);
}

main().finally(() => p.$disconnect());
