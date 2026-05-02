// Google Sheets OAuth + 시트 읽기
import { google } from "googleapis";
import fs from "fs";
import path from "path";

const TOKEN_PATH = path.join(process.cwd(), "data", "google-token.json");
const SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"];

export function getOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const baseUrl =
    process.env.NEXTAUTH_URL || "http://localhost:3000";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${baseUrl}/api/auth/google/callback`;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Google OAuth 환경변수(GOOGLE_CLIENT_ID/SECRET)가 없습니다. .env 파일을 확인하세요."
    );
  }
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getAuthUrl(): string {
  const oauth2 = getOAuthClient();
  return oauth2.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  });
}

export async function exchangeCodeForToken(code: string): Promise<void> {
  const oauth2 = getOAuthClient();
  const { tokens } = await oauth2.getToken(code);
  ensureDataDir();
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2), "utf-8");
}

function ensureDataDir() {
  const dir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function loadSavedTokens(): Record<string, unknown> | null {
  if (!fs.existsSync(TOKEN_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(TOKEN_PATH, "utf-8"));
  } catch {
    return null;
  }
}

export function getAuthorizedClient() {
  const oauth2 = getOAuthClient();
  const tokens = loadSavedTokens();
  if (!tokens) {
    throw new Error(
      "구글 OAuth 토큰이 없습니다. /api/auth/google 를 먼저 실행해 동의하세요."
    );
  }
  oauth2.setCredentials(tokens as any);
  return oauth2;
}

export type PeopleRow = {
  firstName: string;
  lastName: string;
  linkedinUrl: string;
  position: string;
  company: string;
  email: string;
  connectedOn: string;
};

export type MessageRow = {
  sentAt: string | null;
  direction: string | null;
  fromName: string | null;
  toName: string | null;
  linkedinUrl: string | null;      // D열: 발신자 URL
  recipientUrl: string | null;     // F열: 대화 상대(후보자) URL
  text: string;
};

// "1촌 목록" 탭: 헤더 자동 감지로 컬럼 매핑
const HEADER_PATTERNS: Record<keyof PeopleRow, RegExp> = {
  firstName: /first\s*name|이름|성명|given/i,
  lastName: /last\s*name|성$|family/i,
  linkedinUrl: /linkedin|url|프로필|link|profile/i,
  position: /position|직[책함무위]|포지션|title|headline/i,
  company: /company|회사|기업|조직|organization|employer|소속/i,
  email: /email|이메일|e-mail/i,
  connectedOn: /connected|연결|날짜|date/i,
};

// 헤더 미매칭 시 이메일 감지용
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function autoMapColumns(headerRow: string[]): Record<keyof PeopleRow, number> {
  const map: Partial<Record<keyof PeopleRow, number>> = {};
  const lower = headerRow.map((h) => h.toLowerCase().trim());

  for (const [field, pattern] of Object.entries(HEADER_PATTERNS) as [keyof PeopleRow, RegExp][]) {
    const idx = lower.findIndex((h) => pattern.test(h));
    if (idx !== -1) map[field] = idx;
  }

  // 필수 키 fallback — LinkedIn 기본 내보내기 순서
  if (map.firstName === undefined) map.firstName = 0;
  if (map.lastName === undefined) map.lastName = 1;
  if (map.linkedinUrl === undefined) map.linkedinUrl = 2;
  if (map.email === undefined) map.email = 3;
  if (map.company === undefined) map.company = 4;
  if (map.position === undefined) map.position = 5;
  if (map.connectedOn === undefined) map.connectedOn = 6;

  console.log("[시트 매핑] 헤더:", headerRow, "→ 매핑:", map);
  return map as Record<keyof PeopleRow, number>;
}

export async function fetchPeopleTab(spreadsheetId: string): Promise<PeopleRow[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuthorizedClient() });

  // 먼저 헤더 포함 전체 읽기
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "1촌 목록!A1:Z",
  });
  const allRows = res.data.values ?? [];
  if (allRows.length < 2) return [];

  // 실제 헤더행 찾기: 컬럼이 3개 이상인 첫 번째 행
  let headerIdx = 0;
  for (let i = 0; i < Math.min(10, allRows.length); i++) {
    if (allRows[i].length >= 3) {
      headerIdx = i;
      break;
    }
  }

  const headerRow = allRows[headerIdx].map((h) => (h ?? "").toString().trim());
  const colMap = autoMapColumns(headerRow);
  const dataRows = allRows.slice(headerIdx + 1);

  return dataRows
    .map((r) => {
      const get = (idx: number) => (idx >= 0 ? (r[idx] ?? "").toString().trim() : "");
      return {
        firstName: get(colMap.firstName),
        lastName: get(colMap.lastName),
        linkedinUrl: get(colMap.linkedinUrl),
        position: get(colMap.position),
        company: get(colMap.company),
        email: get(colMap.email),
        connectedOn: get(colMap.connectedOn),
      };
    })
    .filter((r) => r.linkedinUrl);
}

// "1촌 메시지" 탭: 컬럼 명세가 불확실하므로 넓게 읽어서 모든 텍스트를 보존
// A=sentAt, B=direction, C=fromName, D=linkedinUrl, E=toName, F..I=본문 가능 후보
export async function fetchMessagesTab(
  spreadsheetId: string
): Promise<MessageRow[]> {
  const sheets = google.sheets({ version: "v4", auth: getAuthorizedClient() });
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "1촌 메시지!A2:L",
  });
  const rows = res.data.values ?? [];
  return rows
    .map((r) => {
      const sentAt = (r[0] ?? "").toString().trim() || null;
      const direction = (r[1] ?? "").toString().trim() || null;
      const fromName = (r[2] ?? "").toString().trim() || null;
      const linkedinUrl = (r[3] ?? "").toString().trim() || null;
      const toName = (r[4] ?? "").toString().trim() || null;
      const recipientUrl = (r[5] ?? "").toString().trim() || null; // F열: 대화 상대 URL
      // G열(index6)부터가 본문
      const tail = r.slice(6).map((x) => (x ?? "").toString()).join("\n").trim();
      const text = tail || (r[8] ?? "").toString();
      return { sentAt, direction, fromName, toName, linkedinUrl, recipientUrl, text };
    })
    .filter((m) => m.text && m.text.length > 0);
}
