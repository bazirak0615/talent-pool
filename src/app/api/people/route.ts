// 사람 목록 조회 + 필터
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const owners = sp.getAll("owner"); // 다중
  const roleGroups = sp.getAll("role"); // 다중
  const roleSubGroups = sp.getAll("subRole"); // 하위직군 다중
  const company = sp.get("company")?.trim() ?? "";
  const yearsMin = sp.get("yearsMin") ? parseInt(sp.get("yearsMin")!, 10) : null;
  const yearsMax = sp.get("yearsMax") ? parseInt(sp.get("yearsMax")!, 10) : null;
  const hasChat = sp.get("hasChat");
  const hasPhone = sp.get("hasPhone");
  const hasEmail = sp.get("hasEmail");
  const hasNotes = sp.get("hasNotes");

  const where: Prisma.PersonWhereInput = {};
  const AND: Prisma.PersonWhereInput[] = [];

  if (q) {
    const fields = ["fullName", "firstName", "lastName", "position", "rawPosition", "company", "rawCompany", "keywords", "notes"];
    // 전체 검색어로 OR 매칭 + 단어별 AND 매칭
    const variants = (term: string) => [term, term.toLowerCase(), term.toUpperCase()];
    const fieldContains = (term: string): Prisma.PersonWhereInput[] =>
      fields.flatMap((f) => variants(term).map((v) => ({ [f]: { contains: v } })));

    const words = q.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      // 다중 단어: 각 단어가 어딘가에 포함 (AND) + 전체 문자열 매칭도 시도
      const wordAnds = words.map((w) => ({ OR: fieldContains(w) }));
      // 띄어쓰기 없이 붙여쓴 경우도 매칭
      const joined = words.join("");
      AND.push({ OR: [{ AND: wordAnds }, ...fieldContains(q), ...fieldContains(joined)] });
    } else {
      AND.push({ OR: fieldContains(q) });
    }
  }
  if (owners.length > 0) {
    // "홍길동" 선택 시 owner가 "홍길동" 또는 "둘다"인 사람 포함
    const ownerValues = [...owners];
    if (ownerValues.includes("홍길동") || ownerValues.includes("홍길동2")) {
      if (!ownerValues.includes("둘다")) ownerValues.push("둘다");
    }
    AND.push({ owner: { in: ownerValues } });
  }
  if (roleGroups.length > 0) AND.push({ roleGroup: { in: roleGroups } });
  if (roleSubGroups.length > 0) AND.push({ roleSubGroup: { in: roleSubGroups } });
  if (company) {
    const cVariants = (term: string) => [term, term.toLowerCase(), term.toUpperCase()];
    const cFields = (term: string): Prisma.PersonWhereInput[] =>
      cVariants(term).flatMap((v) => [{ company: { contains: v } }, { rawCompany: { contains: v } }]);

    const cWords = company.split(/\s+/).filter(Boolean);
    if (cWords.length > 1) {
      const wordAnds = cWords.map((w) => ({ OR: cFields(w) }));
      const joined = cWords.join("");
      AND.push({ OR: [{ AND: wordAnds }, ...cFields(company), ...cFields(joined)] });
    } else {
      AND.push({ OR: cFields(company) });
    }
  }
  if (yearsMin !== null) AND.push({ yearsMin: { gte: yearsMin } });
  if (yearsMax !== null) AND.push({ yearsMax: { lte: yearsMax } });
  if (hasChat === "1") AND.push({ hasChat: true });
  if (hasPhone === "1") AND.push({ phone: { not: null } });
  if (hasEmail === "1") AND.push({ email: { not: null } });
  if (hasNotes === "1") AND.push({ notes: { not: null }, NOT: { notes: "" } });

  if (AND.length > 0) where.AND = AND;

  const people = await prisma.person.findMany({
    where,
    orderBy: [{ owner: "asc" }, { fullName: "asc" }],
    take: 20000,
  });

  return NextResponse.json({ count: people.length, people });
}
