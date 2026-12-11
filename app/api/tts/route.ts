import { NextRequest, NextResponse } from "next/server";
import { passcodeOk } from "@/lib/passcode";

export const dynamic = "force-dynamic";

// Gemini 음성(TTS). 두 모델 모두 Gemini API 무료 티어가 있어요 (한도는 번역보다 훨씬 작아요).
// 한도를 넘거나 오류가 나면 앱이 알아서 기기 음성으로 읽어요.
const TTS_MODELS = ["gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"];
const VOICE = process.env.GEMINI_TTS_VOICE?.trim() || "Aoede"; // 밝고 또렷한 목소리
const MAX_CHARS = 500;
// 앱 설정에서 고를 수 있는 목소리 (Gemini 기본 제공 목소리 중 일부)
const VOICES = ["Aoede", "Leda", "Zephyr", "Kore", "Puck", "Charon", "Fenrir", "Orus"];

const err = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

// Gemini는 24kHz 16비트 모노 PCM을 줘요. 브라우저가 재생하도록 WAV 헤더를 붙여요.
function pcmToWav(pcm: Buffer, rate = 24000) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function POST(req: NextRequest) {
  if (!passcodeOk(req)) return err("비밀번호가 맞지 않아요.", 401);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return err("서버에 GEMINI_API_KEY가 설정되지 않았어요.", 500);

  let body: any;
  try { body = await req.json(); } catch { return err("잘못된 요청이에요.", 400); }
  const voice = VOICES.includes(body?.voice) ? body.voice : VOICE;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return err("읽을 내용이 없어요.", 400);
  if (text.length > MAX_CHARS) return err("문장이 너무 길어요.", 413);

  let last = { error: "음성을 만들지 못했어요.", status: 502 };
  for (const model of TTS_MODELS) {
    let res: Response, data: any;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Say clearly and naturally: ${text}` }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          },
        }),
      });
      data = await res.json().catch(() => null);
    } catch {
      last = { error: "Gemini에 연결하지 못했어요.", status: 503 };
      continue;
    }
    if (res.status === 404) { last = { error: "음성 모델을 쓸 수 없어요.", status: 502 }; continue; }
    if (res.status === 429) { last = { error: "오늘 Gemini 음성 무료 한도를 다 썼어요.", status: 429 }; continue; }
    if (!res.ok) return err(`Gemini 음성 오류 (HTTP ${res.status})`, res.status >= 500 ? 503 : 502);

    const part = (data?.candidates?.[0]?.content?.parts || []).find((p: any) => p?.inlineData?.data);
    if (!part) { last = { error: "음성이 비어 있어요.", status: 502 }; continue; }
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) || 24000;
    const wav = pcmToWav(Buffer.from(part.inlineData.data, "base64"), rate);
    return new Response(new Uint8Array(wav), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store", "Content-Length": String(wav.length) },
    });
  }
  return err(last.error, last.status);
}
