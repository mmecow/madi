import { NextRequest, NextResponse } from "next/server";
import { passcodeOk } from "@/lib/passcode";

export const dynamic = "force-dynamic";

// Gemini 음성(TTS). 세 모델 모두 Gemini API 무료 티어가 있어요 (모델마다 한도가 따로라 차례로 시도해요).
// 3.8 모델은 새 요청 형식(voiceConfig.voice, speech_metadata.style)을 쓰고, 소리를 WAV로 바로 줘요.
// 모두 안 되면 앱이 알아서 기기 음성으로 읽어요.
const TTS_MODELS = [
  { id: "gemini-3.8-flash-tts", v38: true },
  { id: "gemini-3.8-flash-lite-tts", v38: true },
  { id: "gemini-3.1-flash-tts-preview", v38: false },
];
const STYLE = "natural, warm and clear, like a native speaker talking in an everyday conversation";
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
    const body38 = {
      contents: [{ role: "user", parts: [{ text, speech_metadata: { style: STYLE } }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { voice } } },
    };
    const bodyOld = {
      contents: [{ parts: [{ text: `Say this in a ${STYLE} voice: ${text}` }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    };
    let res: Response, data: any;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(model.v38 ? body38 : bodyOld),
      });
      data = await res.json().catch(() => null);
    } catch {
      last = { error: "Gemini에 연결하지 못했어요.", status: 503 };
      continue;
    }
    if (res.status === 401 || res.status === 403) return err("Gemini API 키를 확인해주세요.", 502);
    if (res.status === 429) { last = { error: "오늘 Gemini 음성 무료 한도를 다 썼어요.", status: 429 }; continue; }
    // 모델이 없거나(404) 요청 형식이 안 맞거나(400) 서버 오류면 다음 모델로
    if (!res.ok) { if (last.status !== 429) last = { error: `Gemini 음성 오류 (HTTP ${res.status})`, status: 502 }; continue; }

    const part = (data?.candidates?.[0]?.content?.parts || []).find((p: any) => p?.inlineData?.data);
    if (!part) { if (last.status !== 429) last = { error: "음성이 비어 있어요.", status: 502 }; continue; }
    const raw = Buffer.from(part.inlineData.data, "base64");
    // 3.8은 이미 WAV(RIFF 헤더 포함)로 줘요. 예전 모델은 헤더 없는 PCM이라 헤더를 붙여요.
    const isWav = raw.length > 12 && raw.toString("ascii", 0, 4) === "RIFF" && raw.toString("ascii", 8, 12) === "WAVE";
    const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) || 24000;
    const wav = isWav ? raw : pcmToWav(raw, rate);
    return new Response(new Uint8Array(wav), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store", "Content-Length": String(wav.length), "X-Madi-TTS-Model": model.id },
    });
  }
  return err(last.error, last.status);
}
