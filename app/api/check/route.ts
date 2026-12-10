import { NextResponse } from "next/server";
import { passcodeOk } from "@/lib/passcode";

export const dynamic = "force-dynamic";

// 앱이 처음 열릴 때 비밀번호가 맞는지(또는 잠금이 꺼져 있는지) 확인
export async function GET(req: Request) {
  if (!passcodeOk(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
