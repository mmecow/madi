import { NextRequest, NextResponse } from "next/server";
import { passcodeOk } from "@/lib/passcode";

export const dynamic = "force-dynamic";

// 기기 간 기록 동기화 (선택 기능)
// Vercel → Storage(Marketplace) → Upstash Redis 를 이 프로젝트에 연결하면
// KV_REST_API_URL / KV_REST_API_TOKEN 환경변수가 자동으로 생겨요.
// 남이 기록을 읽지 못하도록 APP_PASSCODE 도 정해져 있어야만 켜져요.
const KEY = "madi:state";
const MAX_BYTES = 900_000;

const redisEnv = () => ({
  url: (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, ""),
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "",
});

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function redis(cmd: string[]) {
  const { url, token } = redisEnv();
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error) throw new Error(data?.error || `HTTP ${res.status}`);
  return data?.result;
}

async function readState() {
  const raw = await redis(["GET", KEY]);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function gate(req: NextRequest) {
  if (!passcodeOk(req)) return json({ error: "비밀번호가 맞지 않아요." }, 401);
  const { url, token } = redisEnv();
  if (!url || !token) return json({ enabled: false, reason: "redis" });
  if (!(process.env.APP_PASSCODE || "").trim()) return json({ enabled: false, reason: "passcode" });
  return null;
}

export async function GET(req: NextRequest) {
  const blocked = gate(req);
  if (blocked) return blocked;
  try {
    return json({ enabled: true, data: await readState() });
  } catch {
    return json({ error: "동기화 저장소에 연결하지 못했어요." }, 503);
  }
}

export async function PUT(req: NextRequest) {
  const blocked = gate(req);
  if (blocked) return blocked;

  const raw = await req.text();
  if (raw.length > MAX_BYTES) return json({ error: "기록이 너무 커요." }, 413);
  let body: any;
  try { body = JSON.parse(raw); } catch { return json({ error: "잘못된 요청이에요." }, 400); }
  const updatedAt = Number(body?.updatedAt) || 0;
  const s = body?.state;
  if (!updatedAt || !s || !Array.isArray(s.history) || !Array.isArray(s.favTimestamps) || !Array.isArray(s.customTones)) {
    return json({ error: "잘못된 요청이에요." }, 400);
  }

  try {
    // 다른 기기가 더 최근에 저장했으면 덮어쓰지 않고 그 내용을 돌려줘요
    const current = await readState();
    if (current && Number(current.updatedAt) > updatedAt) return json({ enabled: true, conflict: true, data: current }, 409);
    const next = { updatedAt, state: { history: s.history, favTimestamps: s.favTimestamps, customTones: s.customTones } };
    await redis(["SET", KEY, JSON.stringify(next)]);
    return json({ enabled: true, ok: true, updatedAt });
  } catch {
    return json({ error: "동기화 저장소에 연결하지 못했어요." }, 503);
  }
}
