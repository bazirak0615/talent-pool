// 두 계정(홍길동/홍길동2) 시트 머지 유틸
import crypto from "crypto";

// LinkedIn URL 정규화: 쿼리/해시/trailing slash 제거 + 소문자화
export function normalizeLinkedinUrl(url: string): string {
  if (!url) return "";
  let u = url.trim();
  try {
    const parsed = new URL(u);
    parsed.search = "";
    parsed.hash = "";
    let path = parsed.pathname.replace(/\/+$/g, "");
    u = `${parsed.origin}${path}`.toLowerCase();
  } catch {
    u = u.split("?")[0].split("#")[0].replace(/\/+$/g, "").toLowerCase();
  }
  return u;
}

export function computeRowHash(parts: {
  firstName?: string | null;
  lastName?: string | null;
  url?: string | null;
  position?: string | null;
  company?: string | null;
}): string {
  const raw = [
    parts.firstName ?? "",
    parts.lastName ?? "",
    parts.url ?? "",
    parts.position ?? "",
    parts.company ?? "",
  ].join("|");
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function decideOwner(inOWNER1: boolean, inOWNER2: boolean): string {
  if (inOWNER1 && inOWNER2) return "둘다";
  if (inOWNER1) return "홍길동";
  if (inOWNER2) return "홍길동2";
  return "기타";
}

export function fullName(first?: string | null, last?: string | null): string {
  const f = (first ?? "").trim();
  const l = (last ?? "").trim();
  // 사양: "라스트네임 + 퍼스트네임"
  return `${l} ${f}`.trim();
}
