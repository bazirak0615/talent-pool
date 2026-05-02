// Google OAuth 콜백 — 토큰 저장 후 어드민으로 복귀
import { NextRequest, NextResponse } from "next/server";
import { exchangeCodeForToken } from "@/lib/google-sheets";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  if (!code) {
    return NextResponse.json({ error: "code 파라미터가 없습니다." }, { status: 400 });
  }
  try {
    await exchangeCodeForToken(code);
    // req.url 은 컨테이너 내부 바인딩(http://0.0.0.0:3000)을 반영하므로
    // ALB 뒤에서는 NEXTAUTH_URL 을 베이스로 삼아 공개 도메인으로 리다이렉트.
    const baseUrl = process.env.NEXTAUTH_URL || new URL(req.url).origin;
    return NextResponse.redirect(new URL("/admin?auth=ok", baseUrl));
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
