// 시트 동기화 — 홍길동/홍길동2 두 시트를 읽어 merge & upsert
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { fetchPeopleTab, fetchMessagesTab } from "@/lib/google-sheets";
import {
  normalizeLinkedinUrl,
  computeRowHash,
  decideOwner,
  fullName,
} from "@/lib/merge";
import { extractContactFromMessages } from "@/lib/extract";

type Combined = {
  firstName: string;
  lastName: string;
  linkedinUrl: string;
  rawPosition: string;
  rawCompany: string;
  sheetEmail: string;
  inOWNER1: boolean;
  inOWNER2: boolean;
};

export async function POST() {
  const SHEET_SM = process.env.SHEET_ID_OWNER1;
  const SHEET_ES = process.env.SHEET_ID_OWNER2;
  if (!SHEET_SM || !SHEET_ES) {
    return NextResponse.json(
      { error: "SHEET_ID_OWNER1 / SHEET_ID_OWNER2 환경변수가 없습니다." },
      { status: 400 }
    );
  }

  const report = {
    OWNER1People: 0,
    OWNER2People: 0,
    OWNER1Messages: 0,
    OWNER2Messages: 0,
    upserted: 0,
    messagesInserted: 0,
    errors: [] as string[],
  };

  // 1. 인물 수집
  const map = new Map<string, Combined>();
  try {
    const sm = await fetchPeopleTab(SHEET_SM);
    report.OWNER1People = sm.length;
    for (const r of sm) {
      const key = normalizeLinkedinUrl(r.linkedinUrl);
      if (!key) continue;
      const prev = map.get(key);
      map.set(key, {
        firstName: r.firstName || prev?.firstName || "",
        lastName: r.lastName || prev?.lastName || "",
        linkedinUrl: key,
        rawPosition: r.position || prev?.rawPosition || "",
        rawCompany: r.company || prev?.rawCompany || "",
        sheetEmail: r.email || prev?.sheetEmail || "",
        inOWNER1: true,
        inOWNER2: prev?.inOWNER2 ?? false,
      });
    }
  } catch (e) {
    report.errors.push(`홍길동 시트 로드 실패: ${(e as Error).message}`);
  }

  try {
    const es = await fetchPeopleTab(SHEET_ES);
    report.OWNER2People = es.length;
    for (const r of es) {
      const key = normalizeLinkedinUrl(r.linkedinUrl);
      if (!key) continue;
      const prev = map.get(key);
      map.set(key, {
        firstName: r.firstName || prev?.firstName || "",
        lastName: r.lastName || prev?.lastName || "",
        linkedinUrl: key,
        rawPosition: r.position || prev?.rawPosition || "",
        rawCompany: r.company || prev?.rawCompany || "",
        sheetEmail: r.email || prev?.sheetEmail || "",
        inOWNER1: prev?.inOWNER1 ?? false,
        inOWNER2: true,
      });
    }
  } catch (e) {
    report.errors.push(`홍길동2 시트 로드 실패: ${(e as Error).message}`);
  }

  // 2. 메시지 수집 (시트별)
  const messagesByUrl = new Map<
    string,
    Array<{
      sentAt: Date | null;
      direction: string | null;
      fromName: string | null;
      toName: string | null;
      text: string;
    }>
  >();

  const pushMsgs = async (sheetId: string, who: "sm" | "es") => {
    try {
      const msgs = await fetchMessagesTab(sheetId);
      if (who === "sm") report.OWNER1Messages = msgs.length;
      else report.OWNER2Messages = msgs.length;
      for (const m of msgs) {
        // F열(recipientUrl)이 후보자 URL. D열(linkedinUrl)은 발신자 URL
        const key = normalizeLinkedinUrl(m.recipientUrl ?? m.linkedinUrl ?? "");
        if (!key) continue;
        const arr = messagesByUrl.get(key) ?? [];
        const d = m.sentAt ? new Date(m.sentAt) : null;
        arr.push({
          sentAt: d && !isNaN(d.getTime()) ? d : null,
          direction: m.direction,
          fromName: m.fromName,
          toName: m.toName,
          text: m.text,
        });
        messagesByUrl.set(key, arr);
      }
    } catch (e) {
      report.errors.push(
        `${who === "sm" ? "홍길동" : "홍길동2"} 메시지 로드 실패: ${
          (e as Error).message
        }`
      );
    }
  };
  await pushMsgs(SHEET_SM, "sm");
  await pushMsgs(SHEET_ES, "es");

  // 3. Upsert
  for (const c of map.values()) {
    const owner = decideOwner(c.inOWNER1, c.inOWNER2);
    const hash = computeRowHash({
      firstName: c.firstName,
      lastName: c.lastName,
      url: c.linkedinUrl,
      position: c.rawPosition,
      company: c.rawCompany,
    });
    const fn = fullName(c.firstName, c.lastName);

    const msgs = messagesByUrl.get(c.linkedinUrl) ?? [];
    const { phone, email: msgEmail } = extractContactFromMessages(msgs.map((m) => m.text));
    const email = c.sheetEmail || msgEmail;
    // 상대방이 답장한 적 있는지 (fromName이 홍길동/홍길동2가 아닌 메시지가 있으면 대화 성립)
    const SENDERS = ["OWNER1 Yang", "OWNER2 Choi"];
    const hasChat = msgs.some((m) => m.fromName && !SENDERS.includes(m.fromName));

    try {
      const existing = await prisma.person.findUnique({
        where: { linkedinUrl: c.linkedinUrl },
      });

      const data = {
        owner,
        firstName: c.firstName || null,
        lastName: c.lastName || null,
        fullName: fn || null,
        rawPosition: c.rawPosition || null,
        rawCompany: c.rawCompany || null,
        phone,
        email,
        hasChat,
        rowHash: hash,
      };

      let personId: number;
      if (!existing) {
        const created = await prisma.person.create({
          data: { linkedinUrl: c.linkedinUrl, ...data },
        });
        personId = created.id;
      } else {
        // rowHash 바뀐 경우 정규화 재수행 대상으로 표시(normalizedAt=null)
        const changed = existing.rowHash !== hash;
        const updated = await prisma.person.update({
          where: { id: existing.id },
          data: {
            ...data,
            normalizedAt: changed ? null : existing.normalizedAt,
          },
        });
        personId = updated.id;
      }
      report.upserted++;

      // 메시지 교체 저장 (간단화: 전량 삭제 후 재삽입)
      if (msgs.length > 0) {
        await prisma.message.deleteMany({ where: { personId } });
        await prisma.message.createMany({
          data: msgs.map((m) => ({
            personId,
            sentAt: m.sentAt,
            direction: m.direction,
            fromName: m.fromName,
            toName: m.toName,
            text: m.text,
          })),
        });
        report.messagesInserted += msgs.length;
      }
    } catch (e) {
      report.errors.push(
        `${c.linkedinUrl} upsert 실패: ${(e as Error).message}`
      );
    }
  }

  return NextResponse.json(report);
}
