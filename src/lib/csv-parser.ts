// Sales Navigator CSV 파서 — 매우 단순한 RFC4180 구현

export type CsvRow = Record<string, string>;

function parseLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuote = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === ",") {
        out.push(cur);
        cur = "";
      } else if (ch === '"') {
        inQuote = true;
      } else {
        cur += ch;
      }
    }
  }
  out.push(cur);
  return out;
}

export function parseCsv(content: string): CsvRow[] {
  // CRLF → LF
  const normalized = content.replace(/\r\n/g, "\n");
  // 따옴표 안 줄바꿈 보존을 위해 상태기계로 분할
  const lines: string[] = [];
  let buf = "";
  let inQuote = false;
  for (const ch of normalized) {
    if (ch === '"') inQuote = !inQuote;
    if (ch === "\n" && !inQuote) {
      lines.push(buf);
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf) lines.push(buf);
  if (lines.length === 0) return [];

  const header = parseLine(lines[0]).map((h) => h.trim());
  const rows: CsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = parseLine(lines[i]);
    const row: CsvRow = {};
    header.forEach((h, j) => {
      row[h] = (cells[j] ?? "").trim();
    });
    rows.push(row);
  }
  return rows;
}

// Sales Navigator CSV → LinkedIn 스키마 rawProfile로 느슨하게 매핑
// 컬럼명이 정확히 일치하지 않을 수 있으므로 여러 후보를 시도
function pick(row: CsvRow, keys: string[]): string {
  for (const k of keys) {
    const found = Object.keys(row).find(
      (rk) => rk.toLowerCase() === k.toLowerCase()
    );
    if (found && row[found]) return row[found];
  }
  return "";
}

export function rowToRawProfile(row: CsvRow): {
  firstName: string;
  lastName: string;
  linkedinUrl: string;
  headline: string;
  companyName: string;
  title: string;
  years: number | null;
  raw: Record<string, unknown>;
} {
  const firstName = pick(row, ["First Name", "first_name", "firstName"]);
  const lastName = pick(row, ["Last Name", "last_name", "lastName"]);
  const linkedinUrl = pick(row, [
    "LinkedIn Url",
    "Linkedin Url",
    "Profile URL",
    "Profile Url",
    "linkedinUrl",
    "Public Profile Url",
  ]);
  const headline = pick(row, ["Headline", "Title", "headline"]);
  const companyName = pick(row, [
    "Company",
    "Current Company",
    "Company Name",
    "companyName",
  ]);
  const title = pick(row, ["Current Title", "Job Title", "Title", "title"]);
  const yearsStr = pick(row, [
    "Years in Position",
    "Years at Current Company",
    "Total Years",
    "Years of Experience",
  ]);
  const years = yearsStr ? parseInt(yearsStr.replace(/[^\d]/g, ""), 10) : null;

  return {
    firstName,
    lastName,
    linkedinUrl,
    headline,
    companyName,
    title: title || headline,
    years: Number.isFinite(years as number) ? (years as number) : null,
    raw: row,
  };
}

// DB Person → 내보내기용 LinkedIn 유저 JSON 스키마(최선 매핑)
export function personToExportShape(p: {
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  linkedinUrl: string;
  position: string | null;
  company: string | null;
  yearsMin: number | null;
  rawProfile: string | null;
  keywords: string | null;
}): Record<string, unknown> {
  if (p.rawProfile) {
    try {
      return JSON.parse(p.rawProfile);
    } catch {
      // fallthrough
    }
  }
  let kws: string[] = [];
  try {
    kws = p.keywords ? JSON.parse(p.keywords) : [];
  } catch {}
  return {
    firstName: p.firstName ?? "",
    lastName: p.lastName ?? "",
    fullName: p.fullName ?? "",
    headline: p.position ?? "",
    linkedinUrl: p.linkedinUrl,
    positions: p.company
      ? [{ companyName: p.company, title: p.position ?? "", description: "" }]
      : [],
    totalDuration: { years: p.yearsMin ?? 0 },
    skills: kws,
    educations: [],
    languages: [],
  };
}
