// Google OAuth 시작 — 동의 화면으로 리다이렉트
import { NextResponse } from "next/server";
import { getAuthUrl } from "@/lib/google-sheets";

export async function GET() {
  try {
    const url = getAuthUrl();
    return NextResponse.redirect(url);
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
