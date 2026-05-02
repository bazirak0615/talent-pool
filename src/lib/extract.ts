// 전화번호 / 이메일 정규식 추출 유틸

const PHONE_REGEX = /(01[016789])[\s.-]?(\d{3,4})[\s.-]?(\d{4})/g;
const EMAIL_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

// 제외 목록 — 운영자 본인/시트 소유자 번호처럼 추출되면 노이즈가 되는 항목을 적어둔다.
// 운영 환경에서 본인 번호로 교체하세요.
const EXCLUDE_PHONES: string[] = []; // 예: ["010-1234-5678"]
const EXCLUDE_DOMAINS = ["example.com", "linkedin.com"];

export function extractPhone(text: string): string | null {
  if (!text) return null;
  // URL 속 숫자 오탐 방지
  const cleaned = text.replace(/https?:\/\/[^\s]+/g, "");
  PHONE_REGEX.lastIndex = 0;
  let m;
  while ((m = PHONE_REGEX.exec(cleaned)) !== null) {
    const phone = `${m[1]}-${m[2]}-${m[3]}`;
    if (!EXCLUDE_PHONES.includes(phone)) return phone;
  }
  return null;
}

export function extractEmail(text: string): string | null {
  if (!text) return null;
  EMAIL_REGEX.lastIndex = 0;
  let m;
  while ((m = EMAIL_REGEX.exec(text)) !== null) {
    const email = m[1].toLowerCase();
    if (EXCLUDE_DOMAINS.some((d) => email.endsWith(d))) continue;
    return email;
  }
  return null;
}

// 여러 메시지 본문을 이어붙여 최초 발견되는 전화/이메일을 반환
export function extractContactFromMessages(texts: string[]): {
  phone: string | null;
  email: string | null;
} {
  const joined = texts.join("\n");
  return {
    phone: extractPhone(joined),
    email: extractEmail(joined),
  };
}
