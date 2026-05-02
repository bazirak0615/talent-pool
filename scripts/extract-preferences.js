// Claude Haiku로 후보자 수신 메시지에서 희망조건/거절사유 추출 → 메모에 저장
// personId 매핑 + toName 이름매칭 양쪽 모두 사용
const { PrismaClient } = require("@prisma/client");
const Anthropic = require("@anthropic-ai/sdk").default;

const p = new PrismaClient();
const SENDERS = ["OWNER1 Yang", "OWNER2 Choi"];
const SELF_IDS = [7795, 3167];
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

  // 1. 모든 person을 이름으로 인덱싱
  const allPeople = await p.person.findMany({
    select: { id: true, fullName: true, firstName: true, lastName: true, notes: true },
  });
  const personById = new Map(allPeople.map((p) => [p.id, p]));
  const nameToPersonId = new Map();
  for (const person of allPeople) {
    if (SELF_IDS.includes(person.id)) continue;
    if (person.fullName) nameToPersonId.set(person.fullName.toLowerCase(), person.id);
    if (person.firstName && person.lastName) {
      nameToPersonId.set(`${person.firstName} ${person.lastName}`.toLowerCase(), person.id);
      nameToPersonId.set(`${person.lastName} ${person.firstName}`.toLowerCase(), person.id);
    }
  }

  // 2. 후보자가 보낸 모든 메시지 수집
  const allInbound = await p.message.findMany({
    where: { fromName: { notIn: SENDERS, not: null } },
    orderBy: { sentAt: "asc" },
    select: { personId: true, fromName: true, toName: true, text: true },
  });

  // personId별 그룹핑 (올바르게 매핑된 것 + 이름 매칭)
  const candidateMessages = new Map(); // personId → msgs[]

  for (const m of allInbound) {
    let pid = null;

    if (!SELF_IDS.includes(m.personId)) {
      // 올바르게 후보자에 매핑된 메시지
      pid = m.personId;
    } else {
      // 홍길동/홍길동2에 잘못 매핑된 메시지 → fromName으로 후보자 찾기
      const fromKey = (m.fromName ?? "").toLowerCase();
      pid = nameToPersonId.get(fromKey) ?? null;
    }

    if (!pid) continue;
    if (!candidateMessages.has(pid)) candidateMessages.set(pid, []);
    candidateMessages.get(pid).push(m);
  }

  console.log(`후보자 ${candidateMessages.size}명, 수신 메시지 ${allInbound.length}건`);

  // 3. 기존 [희망조건] 메모 제거
  const withPref = await p.person.findMany({
    where: { notes: { contains: "[희망조건]" } },
    select: { id: true, notes: true },
  });
  for (const person of withPref) {
    const newNotes = person.notes.replace(/\[희망조건\].*\n?/g, "").trim();
    await p.person.update({ where: { id: person.id }, data: { notes: newNotes || "" } });
  }
  console.log(`기존 [희망조건] 메모 ${withPref.length}건 제거`);

  // 4. CHUNK 단위로 Claude에 분석 요청
  const entries = Array.from(candidateMessages.entries());
  let totalUpdated = 0;
  let totalSkipped = 0;

  for (let i = 0; i < entries.length; i += CHUNK) {
    const chunk = entries.slice(i, i + CHUNK);

    const itemLines = chunk.map(([pid, msgs], idx) => {
      const person = personById.get(pid);
      const msgTexts = msgs
        .slice(0, 5)
        .map((m) => m.text.slice(0, 400))
        .join("\n---\n");
      return `[${idx + 1}] 후보자: ${person?.fullName ?? "?"}\n${msgTexts}`;
    }).join("\n\n===\n\n");

    try {
      await rateLimit();
      const res = await callWithRetry(client, {
        model: "claude-haiku-4-5-20251001",
        max_tokens: chunk.length * 80,
        temperature: 0,
        system: `후보자가 보낸 메시지에서 이직/커리어 관련 긍정적 희망조건만 추출하세요.

추출 대상:
- 희망 도메인/산업: "핀테크 관심", "이커머스 희망", "헬스케어"
- 희망 기업 규모/단계: "시리즈B 이상", "대기업 선호", "스타트업"
- 근무 조건: "리모트 희망", "연봉 중요", "스톡옵션 중요"
- 커리어 방향: "PM 전환 희망", "해외 근무 관심", "창업 준비 중"

규칙:
- 단순 거절("관심 없음", "이직 의사 없음", "사양합니다", "괜찮습니다", "타이밍 안 맞음", "고려하지 않음")은 제외 → 빈 문자열
- 단순 인사/감사/일정 조율 메시지만 있으면 → 빈 문자열
- 대화가 단절되는 거절만 있고 구체적 조건 언급이 없으면 → 빈 문자열
- 긍정적 희망조건이 있을 때만 추출 (어떤 도메인/규모/조건을 원하는지)
- 간결하게 핵심만 (쉼표 구분)
- JSON 배열로만 답하세요, 순서 유지`,
        messages: [{
          role: "user",
          content: `아래 ${chunk.length}명의 수신 메시지에서 긍정적 희망조건만 추출하세요. 단순 거절은 제외.

${itemLines}

응답 포맷 (다른 말 금지):
["조건1, 조건2", "", "", ...]
빈 문자열 = 희망조건 없음 또는 단순 거절`,
        }],
      });

      const text = res.content[0].type === "text" ? res.content[0].text : "";
      let parsed = [];
      try {
        const m2 = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        parsed = JSON.parse(m2 ? m2[1].trim() : text.trim());
      } catch {}

      for (let j = 0; j < chunk.length; j++) {
        const [pid] = chunk[j];
        const pref = (parsed[j] ?? "").trim();
        if (!pref) { totalSkipped++; continue; }

        const person = personById.get(pid);
        const tag = `[희망조건] ${pref}`;
        const currentNotes = (person?.notes ?? "").replace(/\[희망조건\].*\n?/g, "").trim();
        const newNotes = currentNotes ? `${currentNotes}\n${tag}` : tag;

        await p.person.update({ where: { id: pid }, data: { notes: newNotes } });
        console.log(`  ${person?.fullName} → ${pref}`);
        totalUpdated++;
      }

      if ((i / CHUNK + 1) % 10 === 0 || i + CHUNK >= entries.length) {
        console.log(`진행: ${Math.min(i + CHUNK, entries.length)}/${entries.length}`);
      }
    } catch (e) {
      console.log(`배치 실패: ${e.message}`);
    }
  }

  console.log(`\n=== 완료 ===`);
  console.log(`희망조건 추출: ${totalUpdated}명`);
  console.log(`특이사항 없음: ${totalSkipped}명`);
}

main().finally(() => p.$disconnect());
