// 발신 메시지에서 제안 회사명 추출 → 메모에 저장
// 메시지가 홍길동/홍길동2 본인 레코드에 매핑되어 있으므로, toName으로 후보자 이름 매칭
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

const COMPANY_PATTERNS = [
  /보신\s+(.+?)\s*에서\s+\S+님/,
  /기업\s+(.+?)\s*에서는/,
  /기업\s+(.+?)\s*에서\s/,
  /보신\s+(.+?)\s*에서/,
  /(\S+?)\s*에서\s+\S+님을\s*만나/,
  /(\S+?)\s*에서\s+\S+님과/,
  /(\S+?)\s*측에서\s/,
  /(\S+?)\s*에서는\s+(?:솔루션|엔지니어|개발|채용|매니저|디자이너|PM|리드)/,
  /(\S+?)\s*에서\s+(?:커피챗|면접|미팅)/,
];

const SENDERS = ["OWNER1 Yang", "OWNER2 Choi"];
const SKIP = ["ACME", "ACME", "ACME", "링크드인", "LinkedIn", "저희", "기업과"];

function cleanCompany(raw) {
  let c = raw.trim();
  c = c.replace(/^(주식회사|㈜|주\)|사\)|데이터를\s*'분석'이\s*아니라.*기업)\s*/g, "");
  c = c.replace(/\s*(주식회사|㈜|\.inc|\.co|\.kr|\.com|\.net)$/gi, "");
  c = c.replace(/^['""']/g, "").replace(/['""']$/g, "");
  return c.trim();
}

async function main() {
  // 1. 모든 person을 fullName으로 인덱싱 (이름 → person)
  const allPeople = await p.person.findMany({
    select: { id: true, fullName: true, firstName: true, lastName: true, notes: true },
  });

  // fullName, "LastName FirstName", "FirstName LastName" 등으로 매핑
  const nameMap = new Map();
  for (const person of allPeople) {
    if (person.fullName) nameMap.set(person.fullName.toLowerCase(), person);
    if (person.firstName && person.lastName) {
      nameMap.set(`${person.firstName} ${person.lastName}`.toLowerCase(), person);
      nameMap.set(`${person.lastName} ${person.firstName}`.toLowerCase(), person);
    }
  }

  // 2. 홍길동/홍길동2 발신 메시지 가져오기
  const messages = await p.message.findMany({
    where: { fromName: { in: SENDERS } },
    orderBy: { sentAt: "asc" },
  });

  console.log(`발신 메시지: ${messages.length}건`);
  console.log(`Person DB: ${allPeople.length}명`);

  // 3. toName으로 후보자 매칭 + 회사명 추출
  const proposals = new Map(); // personId → { name, companies, notes }

  for (const m of messages) {
    const toName = (m.toName ?? "").trim();
    if (!toName) continue;
    if (SENDERS.some(s => s === toName)) continue; // 서로에게 보낸 메시지 스킵

    // toName으로 person 찾기
    const person = nameMap.get(toName.toLowerCase());
    if (!person) continue;
    if (proposals.has(person.id)) continue; // 첫 제안만

    // 회사명 패턴 매칭
    for (const pat of COMPANY_PATTERNS) {
      const match = m.text.match(pat);
      if (match) {
        let company = cleanCompany(match[1]);
        if (company.length < 2 || company.length > 30) continue;
        if (SKIP.some(s => company.toLowerCase().includes(s.toLowerCase()))) continue;

        if (!proposals.has(person.id)) {
          proposals.set(person.id, { name: person.fullName, companies: new Set(), notes: person.notes });
        }
        proposals.get(person.id).companies.add(company);
        break;
      }
    }
  }

  console.log(`\n제안 회사 추출: ${proposals.size}명`);

  let updated = 0;
  for (const [pid, data] of proposals) {
    const companies = Array.from(data.companies).join(", ");
    const tag = `[제안기업] ${companies}`;

    if (data.notes && data.notes.includes("[제안기업]")) {
      continue; // 이미 있으면 스킵
    }

    const newNotes = data.notes ? `${tag}\n${data.notes}` : tag;
    await p.person.update({
      where: { id: pid },
      data: { notes: newNotes },
    });
    console.log(`  ${data.name} → ${companies}`);
    updated++;
  }

  console.log(`\n업데이트: ${updated}명`);
}

main().finally(() => p.$disconnect());
