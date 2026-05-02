// Sales Navigator CSV 업로드 — rawProfile 갱신 & 연차 최신화
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { parseCsv, rowToRawProfile } from "@/lib/csv-parser";
import { normalizeLinkedinUrl, fullName } from "@/lib/merge";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!file || typeof (file as File).text !== "function") {
    return NextResponse.json({ error: "file 필드가 필요합니다." }, { status: 400 });
  }
  const content = await (file as File).text();
  const rows = parseCsv(content);

  const report = { total: rows.length, updated: 0, created: 0, skipped: 0 };

  for (const r of rows) {
    const mapped = rowToRawProfile(r);
    const url = normalizeLinkedinUrl(mapped.linkedinUrl);
    if (!url) {
      report.skipped++;
      continue;
    }
    const existing = await prisma.person.findUnique({ where: { linkedinUrl: url } });
    const rawProfileJson = JSON.stringify({
      firstName: mapped.firstName,
      lastName: mapped.lastName,
      fullName: fullName(mapped.firstName, mapped.lastName),
      headline: mapped.headline,
      linkedinUrl: url,
      positions: [
        {
          companyName: mapped.companyName,
          title: mapped.title,
          description: "",
        },
      ],
      totalDuration: { years: mapped.years ?? 0 },
      skills: [],
      educations: [],
      languages: [],
      _rawCsvRow: mapped.raw,
    });

    const data = {
      rawProfile: rawProfileJson,
      yearsMin: mapped.years ?? null,
      yearsMax: mapped.years ?? null,
      yearsUpdatedAt: new Date(),
    };

    if (existing) {
      await prisma.person.update({ where: { id: existing.id }, data });
      report.updated++;
    } else {
      await prisma.person.create({
        data: {
          linkedinUrl: url,
          owner: "기타",
          firstName: mapped.firstName || null,
          lastName: mapped.lastName || null,
          fullName: fullName(mapped.firstName, mapped.lastName) || null,
          rawPosition: mapped.title || null,
          rawCompany: mapped.companyName || null,
          ...data,
        },
      });
      report.created++;
    }
  }

  return NextResponse.json(report);
}
