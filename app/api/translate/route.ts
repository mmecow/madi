import { NextRequest, NextResponse } from "next/server";
import { passcodeOk } from "@/lib/passcode";

export const dynamic = "force-dynamic";

// 환경변수 (Vercel → Settings → Environment Variables)
//   GEMINI_API_KEY  필수
//   APP_PASSCODE    선택. 정하면 비밀번호 잠금이 켜져요
//   GEMINI_MODEL    선택. 아래 기본 모델 대신 먼저 쓸 모델 이름 (예: gemini-3.5-flash)

// 앞에서부터 시도하고, 모델이 없어졌거나(404) 그 모델의 무료 한도를 다 쓰면(429) 다음 모델로 넘어가요.
// 모두 Gemini API 무료 티어가 있는 모델이에요 (2027년 1월 가격 페이지 기준).
const DEFAULT_MODELS = ["gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];

const MAX_PROMPT_CHARS = 12000;
const MAX_TOKENS_CAP = 4000;
const THINKING_HEADROOM = 2048; // Gemini 3 모델은 생각(thinking) 토큰도 출력 한도에 포함돼요

// ─── Rate limiter: IP당 1분에 20번 (서버 인스턴스별, 대략적인 보호) ───
const RATE_LIMIT = 20;
const WINDOW_MS = 60 * 1000;
const ipMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string) {
  const now = Date.now();
  const entry = ipMap.get(ip);
  if (!entry || now > entry.resetAt) {
    ipMap.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, resetIn: WINDOW_MS };
  }
  if (entry.count >= RATE_LIMIT) return { allowed: false, resetIn: entry.resetAt - now };
  entry.count++;
  return { allowed: true, resetIn: entry.resetAt - now };
}

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const endpoint = (model: string, stream: boolean) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:` +
  (stream ? "streamGenerateContent?alt=sse" : "generateContent");

// stream=true 이면 응답 본문을 읽지 않고 돌려줘요 (오류일 때만 읽음)
async function callGemini(apiKey: string, model: string, prompt: string, maxTokens: number, stream = false) {
  const isGemini3 = model.startsWith("gemini-3");
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: maxTokens + (isGemini3 ? THINKING_HEADROOM : 0),
    responseMimeType: "application/json", // 앱의 모든 요청은 JSON 응답을 기대해요
    temperature: 0.4,
  };
  if (isGemini3) generationConfig.thinkingConfig = { thinkingLevel: "low" }; // 번역은 빠른 게 중요

  const send = async (cfg: Record<string, unknown>) => {
    const res = await fetch(endpoint(model, stream), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: cfg }),
    });
    const data = stream && res.ok ? null : await res.json().catch(() => null);
    return { res, data };
  };

  let out = await send(generationConfig);
  // 이 모델이 thinking 설정을 모르면 설정 없이 한 번 더
  if (out.res.status === 400 && /thinking/i.test(out.data?.error?.message || "") && generationConfig.thinkingConfig) {
    const { thinkingConfig, ...rest } = generationConfig;
    out = await send(rest);
  }
  return out;
}

const partsText = (cand: any) =>
  (cand?.content?.parts || [])
    .filter((p: any) => !p.thought && typeof p.text === "string")
    .map((p: any) => p.text)
    .join("");

// Gemini의 SSE 스트림을 한 줄씩 JSON 이벤트로 바꿔서 앱에 그대로 흘려보내요.
//   {"d":"조각"} ... {"done":true,"truncated":false,"model":"..."}  또는  {"error":"..."}
function relayStream(upstream: Response, model: string) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  return new ReadableStream({
    async start(controller) {
      const emit = (obj: unknown) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      const reader = upstream.body!.getReader();
      let buf = "";
      let finish = "";
      let block = "";
      let any = false;
      const handle = (line: string) => {
        if (!line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") return;
        let ev: any;
        try { ev = JSON.parse(payload); } catch { return; }
        const cand = ev?.candidates?.[0];
        const t = partsText(cand);
        if (t) { any = true; emit({ d: t }); }
        if (cand?.finishReason) finish = cand.finishReason;
        if (ev?.promptFeedback?.blockReason) block = ev.promptFeedback.blockReason;
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            handle(buf.slice(0, i).replace(/\r$/, ""));
            buf = buf.slice(i + 1);
          }
        }
        if (buf) handle(buf);
        if (!any) emit({ error: block ? `Gemini가 이 내용을 처리하지 않았어요 (${block}).` : "빈 응답이 왔어요. 다시 시도해주세요.", status: 502 });
        else emit({ done: true, truncated: finish === "MAX_TOKENS", model });
      } catch {
        emit({ error: "응답을 받다가 연결이 끊겼어요. 다시 시도해주세요.", status: 503 });
      } finally {
        controller.close();
      }
    },
  });
}

export async function POST(req: NextRequest) {
  if (!passcodeOk(req)) return json({ error: "비밀번호가 맞지 않아요." }, 401);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: "서버에 GEMINI_API_KEY가 설정되지 않았어요." }, 500);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { allowed, resetIn } = checkRateLimit(ip);
  if (!allowed) {
    const seconds = Math.ceil(resetIn / 1000);
    return NextResponse.json(
      { error: `요청이 너무 많아요. ${seconds}초 뒤에 다시 시도해주세요.` },
      { status: 429, headers: { "Retry-After": String(seconds) } },
    );
  }

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "잘못된 요청이에요." }, 400); }
  const prompt = typeof body?.prompt === "string" ? body.prompt : "";
  if (!prompt.trim()) return json({ error: "번역할 내용이 없어요." }, 400);
  if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "문장이 너무 길어요. 나눠서 시도해주세요." }, 413);
  const maxTokens = Math.min(Math.max(parseInt(body?.max_tokens, 10) || 1500, 100), MAX_TOKENS_CAP);
  const stream = body?.stream === true;

  const preferred = process.env.GEMINI_MODEL?.trim();
  const models = preferred ? [preferred, ...DEFAULT_MODELS.filter(m => m !== preferred)] : DEFAULT_MODELS;
  let lastError = { error: "사용 가능한 모델을 찾지 못했어요.", status: 502 };

  try {
    for (const model of models) {
      const { res, data } = await callGemini(apiKey, model, prompt, maxTokens, stream);

      if (res.status === 404) { lastError = { error: `모델을 사용할 수 없어요 (${model})`, status: 502 }; continue; }
      if (res.status === 429) { lastError = { error: "오늘 무료 사용량을 다 썼거나 요청이 너무 많아요. 잠시 후 다시 시도해주세요.", status: 429 }; continue; }
      if (res.status === 400 && /api key/i.test(data?.error?.message || "")) {
        return json({ error: "Gemini API 키가 올바르지 않아요. Vercel 환경변수를 확인해주세요." }, 500);
      }
      if (!res.ok) {
        return json({ error: `Gemini 오류 (HTTP ${res.status}) ${data?.error?.message || ""}`.trim() }, res.status >= 500 ? 503 : 502);
      }

      if (stream) {
        return new Response(relayStream(res, model), {
          headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
        });
      }

      const cand = data?.candidates?.[0];
      if (!cand) {
        const reason = data?.promptFeedback?.blockReason;
        return json({ error: reason ? `Gemini가 이 내용을 처리하지 않았어요 (${reason}).` : "빈 응답이 왔어요. 다시 시도해주세요." }, 502);
      }
      const text = partsText(cand);
      return json({ text, truncated: cand.finishReason === "MAX_TOKENS", model });
    }
  } catch {
    return json({ error: "Gemini에 연결하지 못했어요. 잠시 후 다시 시도해주세요." }, 503);
  }

  return json({ error: lastError.error }, lastError.status);
}
