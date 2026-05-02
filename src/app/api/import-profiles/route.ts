// JSON 프로필 일괄 import — LinkedIn URL 매칭으로 DB 보강
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { normalizeLinkedinUrl } from "@/lib/merge";

type Position = {
  companyName?: string;
  title?: string;
  description?: string;
  companyLocation?: string;
  startEndDate?: {
    start?: { month?: number; year?: number };
    end?: { month?: number; year?: number };
  };
};

type ProfileJson = {
  linkedinUrl?: string;
  firstName?: string;
  lastName?: string;
  headline?: string;
  summary?: string;
  positions?: Position[];
  educations?: { schoolName?: string; degreeName?: string; fieldOfStudy?: string; startEndDate?: string }[];
  skills?: string[];
  totalDuration?: { years?: number; months?: number };
  industryName?: string;
  photoUrl?: string;
};

// positions에서 총 경력 연수 계산
function calcTotalYears(positions: Position[]): { min: number; max: number } {
  if (!positions || positions.length === 0) return { min: 0, max: 0 };

  let earliestStart: Date | null = null;
  let latestEnd: Date | null = null;

  for (const p of positions) {
    const s = p.startEndDate?.start;
    const e = p.startEndDate?.end;
    if (s?.year) {
      const d = new Date(s.year, (s.month ?? 1) - 1);
      if (!earliestStart || d < earliestStart) earliestStart = d;
    }
    if (e?.year) {
      const d = new Date(e.year, (e.month ?? 12) - 1);
      if (!latestEnd || d > latestEnd) latestEnd = d;
    }
  }

  if (!latestEnd) latestEnd = new Date(); // 현재 재직 중
  if (!earliestStart) return { min: 0, max: 0 };

  const diffMs = latestEnd.getTime() - earliestStart.getTime();
  const years = Math.round(diffMs / (365.25 * 24 * 60 * 60 * 1000));
  return { min: years, max: years };
}

// positions + skills에서 핵심 키워드 5개 추출 (LLM 없이)
function extractKeywords(profile: ProfileJson): string[] {
  const keywords: string[] = [];
  const seen = new Set<string>();

  const add = (kw: string) => {
    const k = kw.trim();
    if (k && !seen.has(k.toLowerCase())) {
      seen.add(k.toLowerCase());
      keywords.push(k);
    }
  };

  // 1. 산업
  if (profile.industryName) add(profile.industryName);

  // 2. 회사명에서 주요 회사 (상위 2개)
  const companies = (profile.positions ?? [])
    .map((p) => p.companyName?.trim())
    .filter(Boolean) as string[];
  for (const c of companies.slice(0, 2)) add(c);

  // 3. skills에서 상위 5개 (LinkedIn에서 endorsement 순으로 정렬되어 있음)
  for (const s of (profile.skills ?? []).slice(0, 5)) add(s);

  // 4. 직함에서 고유 키워드
  const titles = (profile.positions ?? [])
    .map((p) => p.title?.trim())
    .filter(Boolean) as string[];
  for (const t of titles.slice(0, 2)) add(t);

  return keywords.slice(0, 5);
}

export async function POST(req: NextRequest) {
  const body = await req.json() as ProfileJson[];
  if (!Array.isArray(body)) {
    return NextResponse.json({ error: "JSON 배열이 필요합니다." }, { status: 400 });
  }

  const report = { total: body.length, matched: 0, updated: 0, skipped: 0, errors: 0 };

  for (const profile of body) {
    const url = normalizeLinkedinUrl(profile.linkedinUrl ?? "");
    if (!url) { report.skipped++; continue; }

    try {
      const person = await prisma.person.findUnique({ where: { linkedinUrl: url } });
      if (!person) { report.skipped++; continue; }

      report.matched++;

      const years = calcTotalYears(profile.positions ?? []);
      const keywords = extractKeywords(profile);

      await prisma.person.update({
        where: { id: person.id },
        data: {
          yearsMin: years.min || null,
          yearsMax: years.max || null,
          yearsUpdatedAt: new Date(),
          keywords: keywords.length > 0 ? JSON.stringify(keywords) : null,
          rawProfile: JSON.stringify(profile),
        },
      });
      report.updated++;
    } catch {
      report.errors++;
    }
  }

  return NextResponse.json(report);
}
