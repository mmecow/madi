"use client";

import { useState, useRef, useEffect, useCallback, useMemo, useId } from "react";
import { createPortal } from "react-dom";
import { Copy, Check, Volume2, Minimize2, Star, X, RotateCw, Mic, Square, ArrowUp, ArrowLeftRight, ArrowRight, Plus, Clock, Languages, MessagesSquare, ChevronLeft, ChevronDown, Trash2, Settings, RefreshCw } from "lucide-react";
import { t, setUiLang, getUiLang, readSavedUiLang, langDisplayName, UI_LANGS } from "./i18n";

// ─── CONSTANTS ───────────────────────────────────────────────────
const LANGUAGES = [
  { code: "auto", label: "자동감지",   flag: "🔍", name: "auto-detect" },
  { code: "ko",   label: "한국어",     flag: "🇰🇷", name: "Korean" },
  { code: "en",   label: "English",    flag: "🇺🇸", name: "English" },
  { code: "ja",   label: "日本語",     flag: "🇯🇵", name: "Japanese" },
  { code: "zh",   label: "中文",       flag: "🇨🇳", name: "Simplified Chinese" },
  { code: "es",   label: "Español",    flag: "🇪🇸", name: "Spanish" },
  { code: "fr",   label: "Français",   flag: "🇫🇷", name: "French" },
  { code: "de",   label: "Deutsch",    flag: "🇩🇪", name: "German" },
  { code: "th",   label: "ไทย",        flag: "🇹🇭", name: "Thai" },
  { code: "vi",   label: "Tiếng Việt", flag: "🇻🇳", name: "Vietnamese" },
];
const TARGET_LANGS = LANGUAGES.filter(l => l.code !== "auto");
const langName = (code) => LANGUAGES.find(l => l.code === code)?.name || code;
const langFlag = (code) => LANGUAGES.find(l => l.code === code)?.flag || "";

// 음성 인식/합성에는 "ko" 보다 "ko-KR" 같은 지역 코드가 훨씬 안정적
const LOCALES = { ko:"ko-KR", en:"en-US", ja:"ja-JP", zh:"zh-CN", es:"es-ES", fr:"fr-FR", de:"de-DE", th:"th-TH", vi:"vi-VN" };

// 말투: 화면 이름은 앱 언어로, 모델에게는 영어 설명으로 보내요
const TONES = [
  { id: "natural",  emoji: "🌿", prompt: "natural and neutral, the way a native speaker would normally say it in everyday situations; not stiff, not slangy" },
  { id: "text",     emoji: "💬", prompt: "short, light text/chat message (like KakaoTalk or SMS): brief, casual, may drop words natives drop in texts; no emojis unless the input has them" },
  { id: "polite",   emoji: "🙇", prompt: "polite and respectful, for shops, clinics, service staff and strangers" },
  { id: "casual",   emoji: "😊", prompt: "casual and friendly, as with friends or close coworkers in conversation or chat" },
  { id: "business", emoji: "💼", prompt: "professional business tone for work emails, meetings and formal settings; clear and courteous" },
];
const DEFAULT_TONE = "natural";
// 예전 말투 이름 → 새 말투
const OLD_TONES = { formal: "business", message: "text", groupchat: "text" };
const fixTone = (id) => OLD_TONES[id] || id;
const toneLabel = (tn) => tn ? (tn.label || t(`tone_${tn.id}`)) : "";
const tonePrompt = (tn) => tn ? (tn.prompt || tn.label) : TONES[0].prompt;
const autoLabel = () => t("auto");
const langLabel = (code) => code === "auto" ? autoLabel() : (LANGUAGES.find(l => l.code === code)?.label || code);

const fmtDate = (item) => {
  try { return new Date(item.timestamp).toLocaleString(getUiLang(), { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" }); }
  catch (e) { return item.dateStr || ""; }
};

const HISTORY_LIMIT = 50; // 즐겨찾기는 이 제한과 별개로 항상 보존

// 색은 전부 CSS 변수 (app/globals.css) → 라이트/다크 모드가 한 번에 바뀌어요
const C = {
  surface:"var(--surface)", surface2:"var(--surface2)", inset:"var(--inset)",
  border:"var(--border)", borderActive:"var(--borderActive)",
  text:"var(--text)", textSub:"var(--textSub)", textMuted:"var(--textMuted)",
  tag:"var(--tag)", tagActive:"var(--tagActive)",
  accent:"var(--accent)", accent2:"var(--accent2)", accentInk:"var(--accentInk)", accentSoft:"var(--accentSoft)",
  bubble:"var(--bubble)", sheet:"var(--sheet)",
  danger:"var(--danger)", dangerBg:"var(--dangerBg)", dangerBorder:"var(--dangerBorder)",
  star:"var(--star)",
};
const GRAD = "linear-gradient(135deg, var(--accent), var(--accent2))";
const blur = (px = 24) => ({ backdropFilter:`blur(${px}px) saturate(160%)`, WebkitBackdropFilter:`blur(${px}px) saturate(160%)` });
const glass = (px = 24) => ({ background:C.surface, border:`1px solid ${C.border}`, boxShadow:"var(--shadow)", ...blur(px) });

// ─── SETTINGS (이 기기에만 저장) ─────────────────────────────────
const SETTINGS_KEY = "madi_settings_v1";
const DEFAULT_SETTINGS = { theme: "auto", enterSend: true, voice: "gemini", uiLang: "", rate: 1.15, geminiVoice: "Aoede", deviceVoices: {} };
function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "{}") }; }
  catch (e) { return DEFAULT_SETTINGS; }
}
const prefs = { voice: "gemini", rate: 1.15, geminiVoice: "Aoede", deviceVoices: {} }; // speak() 가 읽는 현재 설정

function useTheme(theme) {
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    const apply = () => {
      const t = theme === "auto" ? (mq?.matches ? "light" : "dark") : theme;
      document.documentElement.setAttribute("data-theme", t);
    };
    apply();
    if (theme !== "auto" || !mq) return;
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, [theme]);
}

// 배경: 유리 효과가 보이도록 은은한 파스텔 번짐 (화면 밖까지 넉넉하게 덮어요)
function Backdrop() {
  return (
    <div aria-hidden style={{ position:"fixed", top:"-15vh", height:"calc(var(--app-full, 100vh) + 30vh)", left:"-15vw", right:"-15vw", zIndex:0, overflow:"hidden", pointerEvents:"none", background:"var(--bg)" }}>
      <div style={{ position:"absolute", width:460, height:460, top:"6%", left:"-4%", borderRadius:"50%", background:"radial-gradient(circle, var(--blob1), transparent 65%)", filter:"blur(40px)" }} />
      <div style={{ position:"absolute", width:420, height:420, top:"40%", right:"-6%", borderRadius:"50%", background:"radial-gradient(circle, var(--blob2), transparent 65%)", filter:"blur(44px)" }} />
      <div style={{ position:"absolute", width:400, height:400, bottom:"4%", left:"14%", borderRadius:"50%", background:"radial-gradient(circle, var(--blob3), transparent 65%)", filter:"blur(50px)" }} />
    </div>
  );
}

// 마디 앱 로고: 그라데이션 위의 흰 "m" (홈 화면 아이콘과 같은 모양)
function AppLogo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ flexShrink:0, borderRadius: size * 0.26, display:"block" }}>
      <defs><linearGradient id="madiLogoG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7b5cff"/><stop offset="1" stopColor="#ff6fae"/></linearGradient></defs>
      <rect width="64" height="64" fill="url(#madiLogoG)"/>
      <path d="M18 44 V30 a7 7 0 0 1 14 0 V44 M32 30 a7 7 0 0 1 14 0 V44" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="48" cy="18" r="4" fill="#fff"/>
    </svg>
  );
}

// 마디 마스코트: 말풍선 친구
// 마디 캐릭터: 동그란 강아지 (직접 그린 만화 선 스타일)
function Mascot({ size = 64, className }) {
  const O = "#2b2340";
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ display:"block", flexShrink:0 }}>
      <g stroke={O} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 21 C10 19 3 27 3.5 38 C4 46 10 49 14 45 C17 42 17 36 18 31 Z" fill="#ffc6a6" />
        <path d="M45 21 C54 19 61 27 60.5 38 C60 46 54 49 50 45 C47 42 47 36 46 31 Z" fill="#ffc6a6" />
        <path d="M32 16 C46 16 54 25 54 36 C54 47 44 54 32 54 C20 54 10 47 10 36 C10 25 18 16 32 16 Z" fill="#fffdf8" />
        <path d="M28 16.5 C28 12 31 10 34 11.5 C32 12.5 32 14.5 33.5 16.3" fill="none" />
        <ellipse cx="25" cy="35" rx="2.1" ry="2.9" fill={O} stroke="none" />
        <ellipse cx="39" cy="35" rx="2.1" ry="2.9" fill={O} stroke="none" />
        <circle cx="25.7" cy="33.9" r=".8" fill="#fff" stroke="none" />
        <circle cx="39.7" cy="33.9" r=".8" fill="#fff" stroke="none" />
        <ellipse cx="32" cy="40.3" rx="2.6" ry="1.9" fill={O} stroke="none" />
        <path d="M27.8 43.6 Q30 46 32 43.6 Q34 46 36.2 43.6" fill="none" strokeWidth="1.9" />
        <ellipse cx="18.5" cy="41" rx="3.4" ry="2" fill="#ff9fc0" stroke="none" opacity=".7" />
        <ellipse cx="45.5" cy="41" rx="3.4" ry="2" fill="#ff9fc0" stroke="none" opacity=".7" />
      </g>
    </svg>
  );
}

// 화면 높이 맞추기
// 아이폰 홈 화면 앱(상태바 black-translucent)에서는 iOS가 화면 높이를 상태바만큼(약 60pt) 짧게 알려줘서
// position:fixed; bottom:0 이나 100% 로 그리면 아래에 빈 띠가 생겨요. 그래서 홈 화면 앱에서는
// 실제 화면 크기(screen)로 높이를 직접 정해요. 키보드가 열렸을 때만 보이는 영역(visualViewport)에 맞춰요.
function useViewportFit() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const isPhone = /iPhone|iPod/.test(navigator.userAgent);
    const standalone = navigator.standalone === true ||
      !!window.matchMedia?.("(display-mode: standalone)").matches ||
      !!window.matchMedia?.("(display-mode: fullscreen)").matches;
    root.dataset.standalone = standalone ? "1" : "0";

    const update = () => {
      const h = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      let full = Math.max(window.innerHeight, root.clientHeight, vv ? vv.height + vv.offsetTop : 0);
      // iOS 26 이후 홈 화면 앱 버그: 화면 맨 아래 약 60pt 띠를 iOS가 직접 칠해서 웹 화면이 거기까지 닿지 않아요.
      // 이때는 보이는 영역(innerHeight) 안에 앱을 다 넣어서 탭바가 잘리지 않게 해요.
      let shortVp = false;
      if (standalone && isPhone) {
        const portrait = window.matchMedia?.("(orientation: portrait)").matches ?? window.innerHeight >= window.innerWidth;
        const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
        const screenH = portrait ? long : short;
        shortVp = window.innerHeight < screenH - 20;
        full = shortVp ? window.innerHeight : Math.max(full, screenH);
      }
      root.dataset.shortvp = shortVp ? "1" : "0";
      root.style.setProperty("--app-full", `${Math.round(full)}px`);
      root.style.setProperty("--app-h", `${Math.round(h)}px`);
      root.style.setProperty("--app-top", `${Math.round(top)}px`);
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT");
      root.dataset.kb = vv && typing && window.innerHeight - vv.height > 120 ? "1" : "0";
      if (window.scrollY) window.scrollTo(0, 0);
    };
    const later = () => { update(); setTimeout(update, 80); setTimeout(update, 400); };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", later);
    window.addEventListener("pageshow", later);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", later);
      window.removeEventListener("pageshow", later);
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
    };
  }, []);
}

// ─── STORAGE ─────────────────────────────────────────────────────
// 기록·즐겨찾기·커스텀 톤은 이 기기의 브라우저(localStorage)에 저장돼요.
// 동기화가 켜져 있으면 같은 내용을 서버(Upstash Redis)에도 올려요.
const STORAGE_KEY = "madi_state_v1";
const SYNC_META_KEY = "madi_sync_meta_v1";
const storage = {
  get() {
    try { const v = window.localStorage?.getItem(STORAGE_KEY); return v ? JSON.parse(v) : null; } catch (e) {}
    return null;
  },
  set(obj) {
    try { window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(obj)); } catch (e) {}
  },
};
const syncMeta = {
  get() { try { return JSON.parse(window.localStorage.getItem(SYNC_META_KEY) || "{}"); } catch (e) { return {}; } },
  set(m) { try { window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(m)); } catch (e) {} },
};

// ─── API ─────────────────────────────────────────────────────────
// 번역 요청은 우리 서버 함수(/api/translate)로 보내고, 거기서 Gemini를 호출해요.
// API 키는 서버(Vercel 환경변수)에만 있고 브라우저에는 오지 않아요.
export const PASSCODE_KEY = "madi_passcode";
export const getPasscode = () => { try { return window.localStorage?.getItem(PASSCODE_KEY) || ""; } catch (e) { return ""; } };
const authHeaders = () => ({ "Content-Type": "application/json", "X-Madi-Passcode": getPasscode() });

function friendlyError(status, msg = "") {
  if (status === 401) {
    window.dispatchEvent(new Event("madi:passcode-required"));
    return t("err_passcode");
  }
  // 서버 메시지는 한국어라서, 앱 언어가 한국어일 때만 그대로 보여줘요
  const useMsg = getUiLang() === "ko" && msg;
  if (status === 429) return useMsg || t("err_quota");
  if (status === 529 || status === 503) return useMsg || t("err_busy");
  if (status === 413) return t("err_tooLong");
  if (status === 500) return useMsg || t("err_server");
  return useMsg || t("err_unknown", status);
}
const httpError = (status, msg) => Object.assign(new Error(friendlyError(status, msg)), { status });

async function callAPI(prompt, max_tokens = 1500, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res, data;
  try {
    res = await fetch("/api/translate", { method: "POST", headers: authHeaders(), body: JSON.stringify({ prompt, max_tokens }), signal: ctrl.signal });
    data = await res.json().catch(() => null);
  } catch (e) {
    if (e.name === "AbortError") throw new Error(t("err_timeout"));
    throw new Error(t("err_network"));
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok || data?.error) throw httpError(res.status, data?.error || "");
  return { text: data?.text || "", truncated: !!data?.truncated };
}

// 결과를 글자 단위로 받아오기 (스트리밍). onText(지금까지 받은 전체 텍스트)
async function streamAPI(prompt, max_tokens, onText, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch("/api/translate", { method: "POST", headers: authHeaders(), body: JSON.stringify({ prompt, max_tokens, stream: true }), signal: ctrl.signal });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw httpError(res.status, data?.error || "");
    }
    if (!res.body?.getReader) throw new Error("no-stream");
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", text = "", truncated = false, finished = false;
    const handle = (line) => {
      if (!line.trim()) return;
      let ev; try { ev = JSON.parse(line); } catch (e) { return; }
      if (ev.d) { text += ev.d; onText?.(text); }
      if (ev.error) throw Object.assign(new Error(ev.error), { status: ev.status || 502 });
      if (ev.done) { finished = true; truncated = !!ev.truncated; }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
    }
    handle(buf);
    if (!finished) throw new Error("stream-cut");
    return { text, truncated };
  } finally {
    clearTimeout(timer);
  }
}

// 모델이 JSON 앞뒤로 설명이나 ``` 를 붙여도 파싱되도록
function parseJSON(text) {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error(t("err_parse"));
  return JSON.parse(cleaned.slice(start, end + 1));
}

// JSON 요청 + 파싱 실패/잘림 시 토큰을 늘려 1회 재시도
async function askJSON(prompt, max_tokens = 1500, attempts = 2) {
  let tokens = max_tokens;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { text, truncated } = await callAPI(prompt, tokens);
    try { return parseJSON(text); }
    catch (e) {
      if (attempt === attempts - 1) throw new Error(truncated ? t("err_truncated") : t("err_parse"));
      if (truncated) tokens = Math.min(tokens * 2, 4000);
    }
  }
}

// 스트리밍으로 받고, 실패하면 일반 요청으로 딱 한 번만 다시 (요청은 최대 2번)
async function askJSONStream(prompt, max_tokens, onText) {
  let tokens = max_tokens;
  try {
    const { text, truncated } = await streamAPI(prompt, max_tokens, onText);
    try { return parseJSON(text); }
    catch (e) { if (truncated) tokens = Math.min(max_tokens * 2, 4000); }
  } catch (e) {
    if ([401, 413, 429].includes(e.status)) throw e;
  }
  return askJSON(prompt, tokens, 1);
}

// 스트리밍 중인 미완성 JSON에서 한 필드의 값만 미리 꺼내기
function partialField(text, key) {
  const m = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)').exec(text);
  if (!m) return "";
  const raw = m[1].replace(/\\$/, "");
  try { return JSON.parse(`"${raw}"`); } catch (e) { return raw.replace(/\\n/g, "\n").replace(/\\"/g, '"'); }
}

// 의미가 원문과 같으면(모델이 같은 말을 두 번 쓴 경우) 숨기기
const norm = (s = "") => String(s).toLowerCase().replace(/[\s.,!?¿¡。、！？'"’“”·…~-]/g, "");
const same = (a, b) => !!a && !!b && norm(a) === norm(b);

// ─── CLIPBOARD (권한이 없을 때 대비 fallback) ───────────────────────
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (e) { return false; }
}

// ─── SPEECH ──────────────────────────────────────────────────────
const VOICE_PREFS = {
  en: ["Google US English", "Samantha", "Karen", "Moira"],
  ko: ["Google 한국의", "Yuna"],
  ja: ["Google 日本語", "Kyoko", "Otoya"],
  zh: ["Google 普通话", "Tingting"],
  es: ["Google español", "Monica", "Paulina"],
  fr: ["Google français", "Amelie", "Thomas"],
  de: ["Google Deutsch", "Anna"],
  th: ["Google ภาษาไทย", "Kanya"],
  vi: ["Google Tiếng Việt", "Linh"],
};
const voiceCache = {};
if (typeof window !== "undefined" && window.speechSynthesis) {
  // 음성 목록을 미리 불러두기
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => { for (const k in voiceCache) delete voiceCache[k]; });
}
const normLang = (l = "") => l.replace("_", "-").toLowerCase();

// 설정에서 고를 수 있는 목소리
const GEMINI_VOICES = [
  { id: "Aoede", emoji: "🌸" }, { id: "Leda", emoji: "🎀" }, { id: "Zephyr", emoji: "☀️" }, { id: "Kore", emoji: "🎵" },
  { id: "Puck", emoji: "😄" }, { id: "Charon", emoji: "📘" }, { id: "Fenrir", emoji: "⚡" }, { id: "Orus", emoji: "🌊" },
];
const SPEEDS = [0.9, 1, 1.15, 1.3, 1.5];
const SAMPLE = {
  ko: "안녕하세요, 저는 마디예요. 만나서 반가워요!", en: "Hi, I'm Madi. Nice to meet you!", ja: "こんにちは、マディです。よろしくね！",
  zh: "你好，我是马迪。很高兴认识你！", es: "¡Hola, soy Madi! Encantada de conocerte.", fr: "Bonjour, je suis Madi. Ravie de te rencontrer !",
  de: "Hallo, ich bin Madi. Schön, dich kennenzulernen!", th: "สวัสดี ฉันชื่อมาดี ยินดีที่ได้รู้จัก", vi: "Xin chào, mình là Madi. Rất vui được gặp bạn!",
};
const voicesFor = (lang) => (window.speechSynthesis?.getVoices() || []).filter(v => normLang(v.lang).startsWith(lang));

function getBestVoice(lang) {
  const chosen = prefs.deviceVoices?.[lang];
  if (chosen) { const v = voicesFor(lang).find(x => x.voiceURI === chosen); if (v) return v; }
  if (voiceCache[lang]) return voiceCache[lang];
  const voices = window.speechSynthesis?.getVoices() || [];
  if (!voices.length) return null;
  const locale = normLang(LOCALES[lang] || lang);
  const inLang = voices.filter(v => normLang(v.lang).startsWith(lang));
  const pick =
    (VOICE_PREFS[lang] || []).map(p => inLang.find(v => v.name.includes(p))).find(Boolean) ||
    inLang.find(v => normLang(v.lang) === locale) ||
    inLang[0] || null;
  if (pick) voiceCache[lang] = pick;
  return pick;
}

let currentOnState = null;
let speakSeq = 0;

function speakDevice(text, lang, onEnd) {
  const s = window.speechSynthesis;
  if (!s || !text) { onEnd?.(); return false; }
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LOCALES[lang] || lang;
  u.rate = prefs.rate || 1;
  // iOS는 탭한 순간에 바로 speak()를 불러야 소리가 나요. 음성 목록이 아직 없으면 기본 음성으로 바로 재생
  const v = getBestVoice(lang);
  if (v) u.voice = v;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  s.speak(u);
  return true;
}

// Gemini 목소리: 서버(/api/tts)에서 만든 WAV를 재생. 실패하거나 한도를 넘으면 기기 목소리로.
const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
const ttsCache = new Map();
let audioEl = null;
let ttsPausedUntil = 0;
// Gemini 대신 기기 목소리로 읽었을 때 알려줘요 (5분에 한 번만)
let lastFallbackNote = 0;
function noteFallback(reason) {
  if (Date.now() - lastFallbackNote < 5 * 60 * 1000) return;
  lastFallbackNote = Date.now();
  try { window.dispatchEvent(new window.CustomEvent("madi:tts-fallback", { detail: reason })); } catch (e) {}
}
function useTtsFallbackNotice(setNotice) {
  useEffect(() => {
    const on = (e) => setNotice(e.detail === "quota" ? t("ttsFallbackQuota") : t("ttsFallback"));
    window.addEventListener("madi:tts-fallback", on);
    return () => window.removeEventListener("madi:tts-fallback", on);
  }, [setNotice]);
}
const getAudio = () => { if (!audioEl) audioEl = new Audio(); return audioEl; };

// 한 번 받은 음성은 폰에 저장해 둬요 (앱을 껐다 켜도 남아요). 같은 문장·언어·목소리면 API를 다시 부르지 않아요.
const TTS_STORE = "madi-tts-v1";
const TTS_STORE_MAX = 150; // 문장 150개 정도 (대략 20MB 이하)
async function ttsStoreKey(key) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    return "/__madi_tts/" + [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  } catch (e) { return null; }
}
async function ttsStoreGet(key) {
  try {
    if (typeof caches === "undefined") return null;
    const k = await ttsStoreKey(key); if (!k) return null;
    const res = await (await caches.open(TTS_STORE)).match(k);
    return res ? await res.blob() : null;
  } catch (e) { return null; }
}
async function ttsStorePut(key, blob) {
  try {
    if (typeof caches === "undefined") return;
    const k = await ttsStoreKey(key); if (!k) return;
    const c = await caches.open(TTS_STORE);
    await c.put(k, new Response(blob, { headers: { "Content-Type": blob.type || "audio/wav" } }));
    const keys = await c.keys();
    for (let i = 0; i < keys.length - TTS_STORE_MAX; i++) await c.delete(keys[i]); // 오래된 것부터 지워요
  } catch (e) {}
}

function speak(text, lang, onState) {
  if (!text || typeof window === "undefined") return;
  const id = ++speakSeq;
  if (currentOnState && currentOnState !== onState) currentOnState("idle");
  currentOnState = onState || null;
  const done = () => { if (id === speakSeq) onState?.("idle"); };
  try { audioEl?.pause(); } catch (e) {}

  if (prefs.voice !== "gemini") {
    onState?.("playing");
    speakDevice(text, lang, done);
    return;
  }

  // 탭한 순간 바로: 오디오 재생 잠금을 풀고, 혹시 기기 목소리로 넘어갈 때를 대비해 음성도 깨워둬요 (iOS)
  const a = getAudio();
  try { a.src = SILENT_WAV; a.play().catch(() => {}); } catch (e) {}
  try { window.speechSynthesis?.cancel(); window.speechSynthesis?.speak(new SpeechSynthesisUtterance("")); } catch (e) {}
  onState?.("loading");

  const voiceId = prefs.geminiVoice || "Aoede";
  const key = `${voiceId}|${lang}|${text}`;
  (async () => {
    try {
      let url = ttsCache.get(key);
      if (!url) {
        let blob = await ttsStoreGet(key); // 폰에 저장된 음성이 있으면 그대로
        if (!blob) {
          if (Date.now() < ttsPausedUntil) throw new Error("tts 429"); // 한도 초과 중엔 저장된 것만 Gemini로
          const res = await fetch("/api/tts", { method: "POST", headers: authHeaders(), body: JSON.stringify({ text, lang, voice: voiceId }) });
          if (res.status === 429) ttsPausedUntil = Date.now() + 15 * 60 * 1000;
          if (res.status === 401) window.dispatchEvent(new Event("madi:passcode-required"));
          if (!res.ok) throw new Error(`tts ${res.status}`);
          blob = await res.blob();
          ttsStorePut(key, blob);
        }
        url = URL.createObjectURL(blob);
        ttsCache.set(key, url);
        if (ttsCache.size > 60) {
          const [oldKey, oldUrl] = ttsCache.entries().next().value;
          URL.revokeObjectURL(oldUrl); ttsCache.delete(oldKey);
        }
      }
      if (id !== speakSeq) return; // 그 사이 다른 걸 눌렀으면 무시
      a.onended = done; a.onerror = done;
      const rate = prefs.rate || 1;
      a.defaultPlaybackRate = rate;
      a.src = url;
      a.playbackRate = rate;
      a.preservesPitch = true; a.webkitPreservesPitch = true;
      await a.play();
      onState?.("playing");
    } catch (e) {
      if (id !== speakSeq) return;
      noteFallback(String(e?.message || "").includes("429") ? "quota" : "error");
      onState?.("playing");
      speakDevice(text, lang, done);
    }
  })();
}

// ─── SHARED COMPONENTS ───────────────────────────────────────────
function Spinner({ size = 14, color = C.textSub }) {
  return <span style={{ display:"inline-block", width:size, height:size, border:"2px solid transparent", borderTopColor:color, borderRightColor:color, borderRadius:"50%", animation:"spin 0.7s linear infinite", verticalAlign:"middle" }} />;
}

function Dots({ color = C.accent }) {
  return (
    <span style={{ display:"inline-flex", gap:4, alignItems:"center" }}>
      {[0, 1, 2].map(i => <span key={i} style={{ width:7, height:7, borderRadius:"50%", background:color, animation:`bounce 1.1s ${i * 0.15}s infinite ease-in-out` }} />)}
    </span>
  );
}

const iconBtnStyle = {
  width: 34, height: 34, borderRadius: 12, border: "none",
  background: "none", cursor: "pointer", display: "flex", alignItems: "center",
  justifyContent: "center", flexShrink: 0, padding: 0,
};

function CopyBtn({ text, size = 18 }) {
  const [state, setState] = useState("idle");
  const onClick = async (e) => {
    e.stopPropagation();
    const ok = await copyText(text);
    setState(ok ? "ok" : "fail");
    setTimeout(() => setState("idle"), 1500);
  };
  return (
    <button onClick={onClick} title={state === "fail" ? t("copyFail") : t("copy")} aria-label={t("copy")} style={{ ...iconBtnStyle, color: state === "ok" ? C.accent : state === "fail" ? C.danger : C.textMuted }}>
      {state === "ok" ? <Check size={size} strokeWidth={2.4} /> : state === "fail" ? <X size={size} /> : <Copy size={size} strokeWidth={1.7} />}
    </button>
  );
}

function PlayBtn({ text, lang, size = 18, big = false }) {
  const [st, setSt] = useState("idle");
  const onClick = (e) => { e.stopPropagation(); speak(text, lang, setSt); };
  if (big) {
    return (
      <button onClick={onClick} aria-label={t("listen")} style={{ display:"inline-flex", alignItems:"center", gap:6, padding:"8px 14px", borderRadius:999, border:"none", background:C.accentSoft, color:C.accentInk, fontSize:13, fontWeight:600, cursor:"pointer" }}>
        {st === "loading" ? <Spinner size={13} color={C.accentInk} /> : <Volume2 size={16} strokeWidth={2} />}
        {st === "playing" ? t("playing") : t("listen")}
      </button>
    );
  }
  return (
    <button onClick={onClick} title={t("listen")} aria-label={t("listen")} style={{ ...iconBtnStyle, color: st === "idle" ? C.textMuted : C.accent }}>
      {st === "loading" ? <Spinner size={14} color={C.accent} /> : <Volume2 size={size} strokeWidth={1.7} />}
    </button>
  );
}

function StarBtn({ active, onToggle }) {
  return (
    <button onClick={onToggle} title={active ? t("unfavorite") : t("favorite")} aria-label={t("favorite")} style={{ ...iconBtnStyle, color: active ? C.star : C.textMuted }}>
      <Star size={18} strokeWidth={1.7} fill={active ? "currentColor" : "none"} />
    </button>
  );
}

function Card({ children, style }) {
  return <div className="madi-pop" style={{ ...glass(22), borderRadius:24, padding:"16px 16px 14px", ...style }}>{children}</div>;
}

function SectionLabel({ children, style }) {
  return <div style={{ fontSize:12, fontWeight:700, color:C.textSub, marginBottom:10, ...style }}>{children}</div>;
}

function ErrorBox({ message, onRetry }) {
  return (
    <div className="madi-pop" style={{ background:C.dangerBg, border:`1px solid ${C.dangerBorder}`, borderRadius:20, padding:"12px 14px", display:"flex", alignItems:"center", gap:10 }}>
      <span style={{ fontSize:18 }}>🥲</span>
      <div style={{ color:C.danger, fontSize:13, flex:1, lineHeight:1.45 }}>{message}</div>
      {onRetry && <button onClick={onRetry} style={{ ...smallBtn, color:C.text }}><RotateCw size={12} /> {t("retry")}</button>}
    </div>
  );
}

function Notice({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="madi-pop" style={{ background:C.surface2, border:`1px solid ${C.border}`, borderRadius:14, padding:"8px 10px 8px 12px", marginBottom:8, display:"flex", alignItems:"center", gap:8, fontSize:12, color:C.textSub }}>
      <span style={{ flex:1 }}>{message}</span>
      <button onClick={onClose} aria-label={t("close")} style={{ ...iconBtnStyle, width:22, height:22, color:C.textMuted }}><X size={14} /></button>
    </div>
  );
}

// 처음 화면: 마스코트 + 눌러서 바로 써보는 예시
function EmptyState({ title, sub, examples, onPick }) {
  return (
    <div className="madi-pop" style={{ display:"flex", flexDirection:"column", alignItems:"center", textAlign:"center", padding:"36px 8px 8px" }}>
      <Mascot size={84} className="madi-float" />
      <div style={{ fontSize:19, fontWeight:700, marginTop:14, letterSpacing:"-0.3px" }}>{title}</div>
      <div style={{ fontSize:13, color:C.textSub, marginTop:6, lineHeight:1.5 }}>{sub}</div>
      <div style={{ display:"flex", flexWrap:"wrap", justifyContent:"center", gap:8, marginTop:20, maxWidth:340 }}>
        {examples.map(ex => (
          <button key={ex} onClick={() => onPick(ex)} style={{ padding:"9px 14px", borderRadius:999, border:`1px solid ${C.border}`, background:C.surface, color:C.text, fontSize:13, fontWeight:500, cursor:"pointer", boxShadow:"var(--shadow)" }}>
            {ex}
          </button>
        ))}
      </div>
    </div>
  );
}

const selectStyle = { background:C.tag, border:`1px solid ${C.border}`, borderRadius:999, color:C.text, fontSize:14, padding:"8px 14px", cursor:"pointer", flexShrink:1, minWidth:0, outline:"none", fontWeight:600 };
const chipStyle   = { padding:"7px 13px", borderRadius:999, cursor:"pointer", fontSize:13, whiteSpace:"nowrap", flexShrink:0 };
const smallBtn    = { padding:"7px 12px", borderRadius:999, border:`1px solid ${C.border}`, background:C.surface2, color:C.textSub, fontSize:12, fontWeight:600, cursor:"pointer", display:"inline-flex", alignItems:"center", gap:5 };
const sendBtn = (disabled) => ({ width:38, height:38, borderRadius:"50%", border:"none", background: disabled ? C.surface2 : GRAD, color: disabled ? C.textMuted : "#fff", cursor: disabled ? "not-allowed" : "pointer", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, boxShadow: disabled ? "none" : "0 6px 16px rgba(140,110,255,0.4)" });
const dockStyle = { ...glass(28), borderRadius:28, margin:"0 10px 8px", padding:"10px" };
const inputBox = { display:"flex", alignItems:"flex-end", gap:8, background:C.inset, borderRadius:22, border:`1px solid ${C.border}`, padding:"6px 6px 6px 14px" };
const textareaStyle = { flex:1, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:16, lineHeight:1.45, resize:"none", minHeight:40, maxHeight:140, boxSizing:"border-box", overflowY:"auto", padding:"7px 0" };

// 입력창 높이를 글에 맞춰요. 숨은 탭(display:none)에서는 높이를 0으로 재서 글이 잘리니 그때는 손대지 않아요.
function autosize(el) {
  if (!el) return;
  el.style.height = "auto";
  const h = el.scrollHeight;
  if (!h) { el.style.height = ""; return; }
  el.style.height = Math.min(h, 140) + "px";
}
// 휴대폰에서 보낸 뒤 키보드를 내려서 결과가 보이게 해요 (컴퓨터에서는 계속 입력할 수 있게 그대로)
const isTouch = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
function dismissKeyboard(el) { if (isTouch()) el?.blur(); }

// 엔터로 보내기: 엔터 = 번역, Shift+엔터 = 줄바꿈 (설정에서 끄면 ⌘/Ctrl+엔터만)
// 휴대폰 키보드(특히 한글 조합 중)는 엔터가 키 이벤트로 오지 않고 줄바꿈 입력으로만 들어와요.
// 그래서 입력이 바뀔 때 "새로 들어온 글자에 줄바꿈이 있는지"를 직접 비교해서 바로 보내요.
function useSubmitKeys(enterSend, submit) {
  const shiftRef = useRef(false);
  const onKeyDown = (e) => {
    shiftRef.current = e.shiftKey;
    if (e.key !== "Enter") return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return; // 조합 중이면 아래 handleChange가 처리
    if (e.metaKey || e.ctrlKey || (enterSend && !e.shiftKey)) { e.preventDefault(); submit(); }
  };
  const onKeyUp = (e) => { shiftRef.current = e.shiftKey; };
  const handleChange = (e, setValue, prev = "") => {
    const v = e.target.value;
    const type = e.nativeEvent?.inputType || "";
    const pasted = type === "insertFromPaste" || type === "insertFromDrop";
    if (enterSend && !shiftRef.current && !pasted && v.length > prev.length) {
      // 이전 값과 비교해서 새로 들어온 부분만 찾기
      let a = 0; while (a < prev.length && prev[a] === v[a]) a++;
      let b = 0; while (b < prev.length - a && prev[prev.length - 1 - b] === v[v.length - 1 - b]) b++;
      const added = v.slice(a, v.length - b);
      if (/[\r\n]/.test(added)) {
        const cleaned = (v.slice(0, a) + added.replace(/[\r\n]+/g, "") + v.slice(v.length - b)).replace(/[\r\n]+$/, "");
        setValue(cleaned);
        if (cleaned.trim()) submit(cleaned);
        return;
      }
    }
    setValue(v);
  };
  return { onKeyDown, onKeyUp, handleChange };
}

// ─── TRANSLATE RESULT VIEW (번역 탭 & 기록 상세 공용) ─────────────
function ResultView({ r, actions, onFlipType, onFresh }) {
  const lang = r.targetLang;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
      <Card>
        <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:10 }}>
          <span style={{ fontSize:12, fontWeight:700, color:C.accentInk, background:C.accentSoft, padding:"4px 10px", borderRadius:999 }}>
            {langFlag(lang)} {langLabel(lang)}
          </span>
          {r.detectedLang && <span style={{ fontSize:12, color:C.textMuted }}>{t("from", r.detectedLang)}</span>}
        </div>
        <div style={{ fontSize:22, fontWeight:700, lineHeight:1.4, wordBreak:"break-word", letterSpacing:"-0.3px" }}>{r.translation}</div>
        {r.romanization && !same(r.romanization, r.translation) && <div style={{ fontSize:13, color:C.textSub, marginTop:6, lineHeight:1.45 }}>{r.romanization}</div>}
        {r.fromHistory && onFresh && (
          <div style={{ display:"flex", alignItems:"center", flexWrap:"wrap", gap:6, marginTop:10 }}>
            <span style={{ fontSize:12, color:C.textMuted }}>{t("fromHistory")}</span>
            <button onClick={onFresh} style={{ fontSize:12, fontWeight:700, color:C.accentInk, background:"transparent", border:`1px solid ${C.border}`, borderRadius:999, padding:"4px 10px", cursor:"pointer", display:"inline-flex", alignItems:"center", gap:4 }}>
              <RotateCw size={11} /> {t("freshTranslate")}
            </button>
          </div>
        )}
        {r.sentenceType && (
          <div style={{ display:"flex", alignItems:"center", flexWrap:"wrap", gap:6, marginTop:10 }}>
            <span style={{ fontSize:12, color: r.typeSure ? C.textMuted : C.accentInk, fontWeight: r.typeSure ? 500 : 700 }}>
              {r.sentenceType === "question" ? t("typeQ") : t("typeS")}{!r.typeSure && ` · ${t("typeUnsure")}`}
            </span>
            {onFlipType && (
              <button onClick={onFlipType} style={{ fontSize:12, fontWeight:700, color:C.accentInk, background: r.typeSure ? "transparent" : C.accentSoft, border:`1px solid ${C.border}`, borderRadius:999, padding:"4px 10px", cursor:"pointer" }}>
                {r.sentenceType === "question" ? t("toS") : t("toQ")}
              </button>
            )}
          </div>
        )}
        <div style={{ display:"flex", alignItems:"center", gap:2, marginTop:12 }}>
          <PlayBtn text={r.translation} lang={lang} big />
          <div style={{ flex:1 }} />
          {actions}
          <CopyBtn text={r.translation} />
        </div>
      </Card>

      {r.replies?.length > 0 && (
        <Card>
          <SectionLabel>{t("repliesTitle")}</SectionLabel>
          <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
            {r.replies.map((rep, i) => (
              <div key={i} style={{ display:"flex", gap:8, alignItems:"flex-end" }}>
                <div style={{ maxWidth:"86%", background:C.bubble, borderRadius:"20px 20px 20px 6px", border:`1px solid ${C.border}`, padding:"10px 12px 10px 14px", display:"flex", gap:6, alignItems:"flex-start" }}>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:15, fontWeight:600, lineHeight:1.45 }}>{rep.text}</div>
                    {rep.romanization && !same(rep.romanization, rep.text) && <div style={{ fontSize:12, color:C.textSub, marginTop:2 }}>{rep.romanization}</div>}
                    {rep.meaning && !same(rep.meaning, rep.text) && <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{rep.meaning}</div>}
                  </div>
                  <div style={{ display:"flex", flexShrink:0, marginTop:-6, marginRight:-6 }}>
                    <PlayBtn text={rep.text} lang={lang} size={16} />
                    <CopyBtn text={rep.text} size={16} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {r.vocabulary?.length > 0 && (
        <Card>
          <SectionLabel>{t("vocabTitle")} <span style={{ fontWeight:500, color:C.textMuted }}>· {t("vocabTap")}</span></SectionLabel>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
            {r.vocabulary.map((v, i) => (
              <button key={i} onClick={() => speak(v.word, lang)} style={{ background:C.inset, borderRadius:18, padding:"10px 12px", border:`1px solid ${C.border}`, textAlign:"left", cursor:"pointer", color:C.text }}>
                <div style={{ fontSize:14, fontWeight:700 }}>{v.word}</div>
                {v.romanization && !same(v.romanization, v.word) && <div style={{ fontSize:11, color:C.textSub, marginTop:2 }}>{v.romanization}</div>}
                {v.meaning && !same(v.meaning, v.word) && <div style={{ fontSize:12, color:C.textMuted, marginTop:3, lineHeight:1.4 }}>{v.meaning}</div>}
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── VOICE INPUT HOOK ────────────────────────────────────────────
function useVoiceInput(onText, onNotice) {
  const [listening, setListening] = useState(false);
  const ref = useRef(null);
  const SR = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

  const start = (lang) => {
    if (!SR) { onNotice(t("voice_unsupported")); return; }
    try {
      const r = new SR();
      r.lang = LOCALES[lang] || navigator.language || "en-US";
      r.continuous = false; r.interimResults = false;
      r.onstart  = () => setListening(true);
      r.onresult = (e) => onText(e.results[0][0].transcript);
      r.onend    = () => setListening(false);
      r.onerror  = (e) => {
        setListening(false);
        if (e.error === "not-allowed" || e.error === "service-not-allowed") onNotice(t("voice_blocked"));
        else if (e.error === "no-speech") onNotice(t("voice_noSpeech"));
        else if (e.error !== "aborted") onNotice(t("voice_error", e.error));
      };
      ref.current = r;
      r.start();
    } catch (e) {
      setListening(false);
      onNotice(t("voice_cantStart"));
    }
  };
  const stop = () => { ref.current?.stop(); setListening(false); };
  useEffect(() => () => ref.current?.abort?.(), []);
  return { listening, start, stop, supported: !!SR };
}

// ─── TRANSLATE TAB ───────────────────────────────────────────────
const pick = (o, ...keys) => { for (const k of keys) { const v = o?.[k]; if (v != null && v !== "") return String(v); } return ""; };

function buildTranslatePrompt(req, toneLabel) {
  const T = langName(req.targetLang);
  const srcLine = req.sourceLang === "auto" ? "Detect the input language." : `Input language: ${langName(req.sourceLang)}.`;
  return `You are the translator inside the language-learning app "마디".
${srcLine}
Target language: ${T} (${req.targetLang}). Tone/situation: "${toneLabel}".
Input: ${JSON.stringify(req.inputText)}

Step 1, before translating: decide whether the input is a QUESTION (asks for information or a yes/no answer, including polite asks like "~해 주실래요?") or a STATEMENT (tells, describes, answers, or gives a request/command).
Many languages, Korean especially, mark questions only by intonation, so a sentence with no "?" can still be a question. Korean endings such as -요, -어/아, -지, -네, -는데, -고 can be either.
- A trailing "?" means question. A trailing "." or "!" means statement.
- Question words (뭐/무엇, 어디, 언제, 왜, 누구, 얼마, 몇, 어떻게, 무슨, 어느, 혹시), and endings like -까, -니, -냐, -나요, -ㄹ래(요), -ㄹ까요, -는지 point to a question.
- Otherwise judge from what the words most likely mean when someone says them in the given situation.
${req.sentenceType === "question" ? "The user has told you this input IS A QUESTION. Translate it as a question." : req.sentenceType === "statement" ? "The user has told you this input IS A STATEMENT, not a question. Translate it as a statement." : ""}
The translation must keep that type: a question stays a question (with the target language's question mark), a statement stays a statement.

Return ONLY one JSON object (no markdown) with these keys, in this order:
- "sentence_type": "question" or "statement".
- "type_sure": true if the type is clear, false if the input could reasonably be read either way.
- "translation": the input translated into ${T}, in the given tone.
- "pronunciation": how to read "translation", written in the INPUT language's script (e.g. Hangul for Korean input).
- "replies": exactly 3 natural things the other person might say back after hearing "translation". The other person speaks ${T}, so each "text" MUST be ${T}. Each item: {"text": reply in ${T}, "pronunciation": in the input language's script, "meaning": what the reply means, written in the INPUT language}.
- "vocabulary": exactly 4 useful words or expressions taken from "translation" (so they are ${T}). Each item: {"word": the ${T} word, "pronunciation": in the input language's script, "meaning": its meaning written in the INPUT language}.
- "detected_lang": the input language's name written in ${langName(getUiLang())} (e.g. "${langDisplayName("ko")}", "${langDisplayName("en")}"). "detected_code": its ISO 639-1 code.
"text" and "word" are ${T}. "meaning" is never the same as "text"; it is the input-language explanation.

Example for Korean input "이거 얼마예요?" with target English (shortened to 1 reply and 1 word):
{"sentence_type":"question","type_sure":true,"translation":"How much is this?","pronunciation":"하우 머치 이즈 디스?","replies":[{"text":"It's five dollars.","pronunciation":"잇츠 파이브 달러즈.","meaning":"5달러예요."}],"vocabulary":[{"word":"How much","pronunciation":"하우 머치","meaning":"얼마"}],"detected_lang":"${langDisplayName("ko")}","detected_code":"ko"}`;
}

function mapTranslation(p) {
  const st = pick(p, "sentence_type", "st").toLowerCase();
  const sure = p?.type_sure;
  return {
    sentenceType: st.startsWith("q") ? "question" : st.startsWith("s") ? "statement" : "",
    typeSure: !(sure === false || sure === "false"),
    detectedLang: pick(p, "detected_lang", "dl"), detectedLangCode: pick(p, "detected_code", "dlc"),
    translation: pick(p, "translation", "t"), romanization: pick(p, "pronunciation", "r"),
    replies: (p?.replies || p?.rp || []).map(x => ({ text: pick(x, "text", "t"), romanization: pick(x, "pronunciation", "r"), meaning: pick(x, "meaning", "m") })).filter(x => x.text),
    vocabulary: (p?.vocabulary || p?.v || []).map(x => ({ word: pick(x, "word", "w"), romanization: pick(x, "pronunciation", "r"), meaning: pick(x, "meaning", "m") })).filter(x => x.word),
  };
}

function MyBubble({ text }) {
  return (
    <div className="madi-pop" style={{ display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
      <div style={{ maxWidth:"82%", background:GRAD, color:"#fff", borderRadius:"20px 20px 6px 20px", padding:"9px 14px", fontSize:15, fontWeight:500, lineHeight:1.45, wordBreak:"break-word", boxShadow:"0 6px 16px rgba(140,110,255,0.3)" }}>{text}</div>
    </div>
  );
}

// ─── BOTTOM SHEET (언어·말투 고르기, 설정 공용) ───────────────────
// 앱 전체(.madi-root) 위에 띄워서 탭바까지 덮어요
function Sheet({ title, onClose, children, footer }) {
  const [host, setHost] = useState(null);
  useEffect(() => { setHost(document.querySelector(".madi-root") || document.body); }, []);
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!host) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : t("settings")} style={{ position:"absolute", inset:0, zIndex:60, display:"flex", flexDirection:"column", justifyContent:"flex-end" }}>
      <div onClick={onClose} style={{ position:"absolute", inset:0, background:"rgba(16,10,40,0.38)", animation:"fadeIn .2s ease" }} />
      <div className="madi-sheet" style={{ position:"relative", background:C.sheet, ...blur(30), borderRadius:"28px 28px 0 0", borderTop:`1px solid ${C.border}`, boxShadow:"0 -12px 40px rgba(20,10,60,0.22)", padding:"8px 14px calc(14px + env(safe-area-inset-bottom))", maxHeight:"82%", display:"flex", flexDirection:"column", animation:"sheetUp .34s cubic-bezier(.2,.9,.3,1.08)" }}>
        <div style={{ width:40, height:5, borderRadius:3, background:C.border, margin:"0 auto 8px", flexShrink:0 }} />
        <div style={{ display:"flex", alignItems:"center", gap:8, padding:"0 4px 10px", flexShrink:0 }}>
          <div style={{ flex:1, fontSize:18, fontWeight:800, letterSpacing:"-0.3px" }}>{title}</div>
          <button onClick={onClose} aria-label={t("close")} style={{ ...iconBtnStyle, width:32, height:32, background:C.surface2, borderRadius:"50%", color:C.textSub }}><X size={16} /></button>
        </div>
        <div className="madi-scroll" style={{ flex:"0 1 auto", minHeight:0, padding:"0 2px 4px" }}>{children}</div>
        {footer && <div style={{ flexShrink:0, paddingTop:10 }}>{footer}</div>}
      </div>
    </div>,
    host,
  );
}

// 큰 체크 행 (언어·말투 목록)
function OptionRow({ icon, title, sub, active, onClick, trailing }) {
  return (
    <div style={{ display:"flex", alignItems:"center", borderRadius:18, background: active ? C.accentSoft : C.surface, border:`1px solid ${active ? C.borderActive : C.border}` }}>
      <button onClick={onClick} aria-pressed={active} style={{ flex:1, minWidth:0, display:"flex", alignItems:"center", gap:10, padding:"11px 12px", background:"none", border:"none", cursor:"pointer", color:C.text, textAlign:"left" }}>
        <span style={{ fontSize:22, width:28, textAlign:"center", flexShrink:0 }}>{icon}</span>
        <span style={{ flex:1, minWidth:0 }}>
          <span style={{ display:"block", fontSize:15, fontWeight: active ? 800 : 600, color: active ? C.accentInk : C.text, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{title}</span>
          {sub && <span style={{ display:"block", fontSize:12, color:C.textMuted, marginTop:1, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{sub}</span>}
        </span>
        {active && <Check size={18} strokeWidth={2.6} style={{ color:C.accentInk, flexShrink:0 }} />}
      </button>
      {trailing}
    </div>
  );
}

function LangSheet({ title, value, allowAuto, onPick, onClose }) {
  const list = allowAuto ? LANGUAGES : TARGET_LANGS;
  return (
    <Sheet title={title} onClose={onClose}>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
        {list.map(l => {
          const sub = l.code === "auto" ? "" : langDisplayName(l.code);
          return (
            <OptionRow key={l.code} icon={l.flag} title={langLabel(l.code)} sub={sub && sub !== l.label ? sub : ""}
              active={value === l.code} onClick={() => { onPick(l.code); onClose(); }} />
          );
        })}
      </div>
    </Sheet>
  );
}

function ToneSheet({ tones, value, onPick, onAdd, onRemove, onClose }) {
  const [name, setName] = useState("");
  const add = () => { const n = name.trim(); if (!n) return; onAdd(n); setName(""); onClose(); };
  return (
    <Sheet title={t("sheetTone")} onClose={onClose}
      footer={
        <div style={{ display:"flex", gap:6, alignItems:"center", background:C.inset, border:`1px solid ${C.border}`, borderRadius:999, padding:"4px 4px 4px 14px" }}>
          <Plus size={16} style={{ color:C.textMuted, flexShrink:0 }} />
          <input value={name} onChange={e => setName(e.target.value)} placeholder={t("customTonePh")} maxLength={30} enterKeyHint="done"
            onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) add(); }}
            style={{ flex:1, minWidth:0, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:16, padding:"8px 0" }} />
          <button onClick={add} disabled={!name.trim()} style={{ ...smallBtn, padding:"9px 16px", border:"none", background: name.trim() ? GRAD : C.surface2, color: name.trim() ? "#fff" : C.textMuted }}>{t("add")}</button>
        </div>
      }>
      <div style={{ fontSize:12, color:C.textSub, margin:"-4px 4px 10px" }}>{t("toneHint")}</div>
      <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
        {tones.map(tn => {
          const custom = tn.id.startsWith("custom_");
          return (
            <OptionRow key={tn.id} icon={tn.emoji || "✨"} title={toneLabel(tn)} active={value === tn.id}
              onClick={() => { onPick(tn.id); onClose(); }}
              trailing={custom && (
                <button onClick={() => onRemove(tn.id)} aria-label={`${t("delete")} ${toneLabel(tn)}`} style={{ ...iconBtnStyle, marginRight:6, color:C.textMuted }}><Trash2 size={16} /></button>
              )} />
          );
        })}
      </div>
    </Sheet>
  );
}

// 언어 고르기 줄: [🇰🇷 한국어 ▾] ⇄ [🇺🇸 English ▾]
function LangButton({ code, caption, onClick }) {
  return (
    <button onClick={onClick} aria-label={`${caption}: ${langLabel(code)}`} title={caption} style={{ flex:1, minWidth:0, height:44, display:"flex", alignItems:"center", gap:6, padding:"0 8px 0 10px", borderRadius:16, border:`1px solid ${C.border}`, background:C.tag, color:C.text, cursor:"pointer" }}>
      <span style={{ fontSize:18, lineHeight:1, flexShrink:0 }}>{langFlag(code)}</span>
      <span style={{ flex:1, minWidth:0, fontSize:14, fontWeight:700, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis", textAlign:"left" }}>{langLabel(code)}</span>
      <ChevronDown size={14} style={{ color:C.textMuted, flexShrink:0 }} />
    </button>
  );
}

function LangBar({ from, to, fromCaption, toCaption, onFrom, onTo, onSwap, canSwap }) {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:4, marginBottom:8 }}>
      <LangButton code={from} caption={fromCaption} onClick={onFrom} />
      {onSwap ? (
        <button onClick={onSwap} disabled={!canSwap} title={t("swap")} aria-label={t("swap")} style={{ width:30, height:30, borderRadius:"50%", border:`1px solid ${C.border}`, background: canSwap ? C.surface : "transparent", color: canSwap ? C.accentInk : C.textMuted, cursor: canSwap ? "pointer" : "default", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, padding:0, opacity: canSwap ? 1 : 0.5 }}>
          <ArrowLeftRight size={15} strokeWidth={2.2} />
        </button>
      ) : (
        <ArrowRight size={16} style={{ color:C.textMuted, flexShrink:0 }} />
      )}
      <LangButton code={to} caption={toCaption} onClick={onTo} />
    </div>
  );
}

// 입력 카드: 위에는 글, 아래 줄에는 [말투] ··· [지우기][마이크][보내기]
function Composer({ textareaRef, value, setValue, keys, placeholder, enterSend, left, voice, onMic, onSend, sendLabel, loading }) {
  const disabled = loading || !value.trim();
  return (
    <div className="madi-composer" style={{ background:C.inset, borderRadius:24, border:`1px solid ${C.border}`, padding:"4px 6px 6px" }}>
      <textarea
        ref={textareaRef} value={value} onChange={e => keys.handleChange(e, setValue, value)}
        placeholder={placeholder} rows={1} enterKeyHint={enterSend ? "send" : "enter"}
        style={{ ...textareaStyle, width:"100%", display:"block", padding:"9px 8px 6px", boxSizing:"border-box" }}
        onKeyDown={keys.onKeyDown} onKeyUp={keys.onKeyUp} onFocus={e => autosize(e.target)}
      />
      <div style={{ display:"flex", alignItems:"center", gap:6 }}>
        <div style={{ flex:1, minWidth:0, display:"flex" }}>{left}</div>
        {value && (
          <button onClick={() => { setValue(""); textareaRef?.current?.focus(); }} title={t("clearInput")} aria-label={t("clearInput")} style={{ ...iconBtnStyle, width:32, height:32, color:C.textMuted }}><X size={17} /></button>
        )}
        {voice?.supported && (
          <button onClick={voice.listening ? voice.stop : onMic} title={t("voiceInput")} aria-label={t("voiceInput")}
            style={{ width:38, height:38, borderRadius:"50%", border:"none", background: voice.listening ? "#ff5a6e" : C.tag, color: voice.listening ? "#fff" : C.textSub, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
            {voice.listening ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
          </button>
        )}
        <button onClick={() => onSend()} disabled={disabled} aria-label={sendLabel} style={sendBtn(disabled)}>
          {loading ? <Spinner size={14} color="#fff"/> : <ArrowUp size={19} strokeWidth={2.6} />}
        </button>
      </div>
    </div>
  );
}

// 마지막에 고른 언어·말투를 기억해요 (이 기기에만)
const PICK_KEY = "madi_picks_v2";
function loadPicks() {
  try { return JSON.parse(localStorage.getItem(PICK_KEY) || "{}") || {}; } catch { return {}; }
}
function savePicks(patch) {
  try { localStorage.setItem(PICK_KEY, JSON.stringify({ ...loadPicks(), ...patch })); } catch {}
}
const okLang = (c, allowAuto) => (allowAuto && c === "auto") || TARGET_LANGS.some(l => l.code === c);

function TranslateTab({ history, addToHistory, updateHistoryItem, pendingLoad, setPendingLoad, customTones, setCustomTones, favSet, toggleFavorite, enterSend }) {
  const [inputText,   setInputText]   = useState("");
  const [sourceLang,  setSourceLang]  = useState(() => { const v = loadPicks().trFrom; return okLang(v, true) ? v : "auto"; });
  const [targetLang,  setTargetLang]  = useState(() => {
    const v = loadPicks().trTo; return okLang(v) ? v : "en";
  });
  const [tone,        setTone]        = useState(() => loadPicks().tone2 || DEFAULT_TONE);
  const [result,      setResult]      = useState(null);
  const [error,       setError]       = useState(null);
  const [loading,     setLoading]     = useState(false);
  const [live,        setLive]        = useState("");
  const [shortenLoad, setShortenLoad] = useState(false);
  const [sheet,       setSheet]       = useState(null); // "from" | "to" | "tone"
  const [notice,      setNotice]      = useState("");
  useTtsFallbackNotice(setNotice);
  const textareaRef  = useRef(null);
  const scrollRef    = useRef(null);
  const lastReqRef   = useRef(null);
  const resultRef    = useRef(null);

  const allTones = [...TONES, ...customTones];
  const curTone = allTones.find(x => x.id === tone) || TONES[0];
  useEffect(() => { if (!allTones.some(x => x.id === tone)) setTone(DEFAULT_TONE); }, [customTones]); // eslint-disable-line
  useEffect(() => { savePicks({ trFrom: sourceLang, trTo: targetLang, tone2: tone }); }, [sourceLang, targetLang, tone]);

  useEffect(() => autosize(textareaRef.current), [inputText]);

  const voice = useVoiceInput(
    (said) => setInputText(prev => (prev ? prev + " " : "") + said),
    setNotice,
  );

  // 기록에서 "다시 열기" 눌렀을 때
  useEffect(() => {
    if (!pendingLoad) return;
    setInputText("");
    setTargetLang(pendingLoad.targetLang || "en");
    const pt = fixTone(pendingLoad.tone);
    setTone(allTones.some(x => x.id === pt) ? pt : DEFAULT_TONE);
    setResult(pendingLoad);
    setError(null);
    setPendingLoad(null);
  }, [pendingLoad]); // eslint-disable-line

  const historyRef = useRef(history);
  historyRef.current = history;

  const runTranslate = async (req) => {
    lastReqRef.current = req;
    // 같은 문장·언어·말투로 번역한 적이 있으면 기록에 있는 결과를 바로 보여줘요 (요청 0번)
    if (!req.fresh && !req.replaceTs) {
      const norm = (x) => (x || "").trim().replace(/\s+/g, " ");
      const hit = (historyRef.current || []).find(h => h.translation && norm(h.inputText) === norm(req.inputText)
        && h.targetLang === req.targetLang && (h.sourceLang || "auto") === (req.sourceLang || "auto") && fixTone(h.tone) === fixTone(req.tone));
      if (hit) {
        setError(null); setLive(""); setResult({ ...hit, fromHistory: true });
        setTimeout(() => {
          scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
          resultRef.current?.focus({ preventScroll: true });
        }, 0);
        return;
      }
    }
    setLoading(true); setError(null); setResult(null); setLive("");
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });

    const prompt = buildTranslatePrompt(req, tonePrompt(allTones.find(x => x.id === fixTone(req.tone))));
    const T = langName(req.targetLang);

    // 모델이 예상 답변·단어를 입력 언어(주로 한국어)로 잘못 쓰면 한 번 더 요청
    const hasHangul = (x) => /[가-힣ㄱ-ㆎ]/.test(x || "");
    const wrongLang = (m) => req.targetLang !== "ko" && (
      hasHangul(m.translation) || m.replies.some(x => hasHangul(x.text)) || m.vocabulary.some(x => hasHangul(x.word))
    );

    try {
      let m = mapTranslation(await askJSONStream(prompt, 1500, (text) => {
        const part = partialField(text, "translation");
        if (part) setLive(part);
      }));
      if (wrongLang(m)) {
        // 한글이 섞인 부분만 작게 다시 요청해요 (전체를 다시 번역하지 않아요)
        const bad = {};
        if (hasHangul(m.translation)) bad.translation = m.translation;
        const badR = m.replies.map((x, i) => hasHangul(x.text) ? i : -1).filter(i => i >= 0);
        const badV = m.vocabulary.map((x, i) => hasHangul(x.word) ? i : -1).filter(i => i >= 0);
        if (badR.length) bad.replies = badR.map(i => ({ i, text: m.replies[i].text, meaning: m.replies[i].meaning }));
        if (badV.length) bad.vocabulary = badV.map(i => ({ i, word: m.vocabulary[i].word, meaning: m.vocabulary[i].meaning }));
        const fixPrompt = `These items must be written in ${T}, but they contain Korean. Rewrite each one in natural ${T} with the same meaning${bad.translation ? ` ("translation" is a translation of ${JSON.stringify(req.inputText)})` : ""}.
Items: ${JSON.stringify(bad)}
"pronunciation" = how to read the new ${T} text, written in the script of the input language.
Return ONLY JSON with the same keys and "i" values: {"translation":"","pronunciation":"","replies":[{"i":0,"text":"","pronunciation":""}],"vocabulary":[{"i":0,"word":"","pronunciation":""}]} (leave out keys that were not given).`;
        const f = await askJSON(fixPrompt, 600, 1).catch(() => null);
        if (f) {
          const fixed = { ...m, replies: [...m.replies], vocabulary: [...m.vocabulary] };
          const ft = pick(f, "translation");
          if (bad.translation && ft && !hasHangul(ft)) { fixed.translation = ft; fixed.romanization = pick(f, "pronunciation") || fixed.romanization; }
          for (const x of (Array.isArray(f.replies) ? f.replies : [])) {
            const i = Number(x?.i), tx = pick(x, "text");
            if (badR.includes(i) && tx && !hasHangul(tx)) fixed.replies[i] = { ...fixed.replies[i], text: tx, romanization: pick(x, "pronunciation") || fixed.replies[i].romanization };
          }
          for (const x of (Array.isArray(f.vocabulary) ? f.vocabulary : [])) {
            const i = Number(x?.i), w = pick(x, "word");
            if (badV.includes(i) && w && !hasHangul(w)) fixed.vocabulary[i] = { ...fixed.vocabulary[i], word: w, romanization: pick(x, "pronunciation") || fixed.vocabulary[i].romanization };
          }
          // 그래도 한글이 남은 답변·단어는 빼요
          fixed.replies = fixed.replies.filter(x => !hasHangul(x.text));
          fixed.vocabulary = fixed.vocabulary.filter(x => !hasHangul(x.word));
          if (!hasHangul(fixed.translation)) m = fixed;
        }
      }
      if (!m.translation) throw new Error(t("err_empty"));
      const ts = req.replaceTs || Date.now();
      const mapped = {
        ...m,
        ...(req.sentenceType ? { sentenceType: req.sentenceType, typeSure: true, forcedType: req.sentenceType } : {}),
        inputText: req.inputText, targetLang: req.targetLang, sourceLang: req.sourceLang, tone: req.tone,
        timestamp: ts,
        dateStr: new Date(ts).toLocaleString(getUiLang(), { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" }),
      };
      setResult(mapped);
      if (req.replaceTs) updateHistoryItem(mapped); else addToHistory(mapped);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        resultRef.current?.focus({ preventScroll: true });
      });
    } catch (e) {
      setError(e.message || t("err_translate"));
    } finally {
      setLoading(false);
      setLive("");
    }
  };

  const handleTranslate = (override) => {
    const text = (typeof override === "string" ? override : inputText).trim();
    if (!text || loading) return;
    setInputText("");
    dismissKeyboard(textareaRef.current);
    runTranslate({ inputText: text, sourceLang, targetLang, tone });
  };
  const keys = useSubmitKeys(enterSend, handleTranslate);

  // 질문 ↔ 평서문 바꿔서 다시 번역 (같은 기록을 고쳐요)
  const flipType = () => {
    if (!result || loading) return;
    const to = result.sentenceType === "question" ? "statement" : "question";
    runTranslate({ inputText: result.inputText, sourceLang: result.sourceLang, targetLang: result.targetLang, tone: result.tone, sentenceType: to, replaceTs: result.timestamp });
  };

  const handleShorten = async () => {
    if (!result?.translation || shortenLoad) return;
    setShortenLoad(true);
    const tp = tonePrompt(allTones.find(x => x.id === fixTone(result.tone)));
    const pron = langName(result.detectedLangCode || (result.sourceLang !== "auto" ? result.sourceLang : getUiLang()));
    const prompt = `Make this ${langName(result.targetLang)} text shorter and more concise while keeping the meaning and tone ("${tp}").
Text: ${JSON.stringify(result.translation)}
"pronunciation" = how to read it, written in the script of ${pron}.
Respond with ONLY JSON: {"translation":"<shorter ${langName(result.targetLang)} text>","pronunciation":""}`;
    try {
      const p = await askJSON(prompt, 400);
      const tr = pick(p, "translation", "t");
      if (!tr) throw new Error(t("err_empty"));
      const updated = { ...result, translation: tr, romanization: pick(p, "pronunciation", "r") };
      setResult(updated);
      updateHistoryItem(updated);
    } catch (e) {
      setNotice(t("err_shorten"));
    } finally {
      setShortenLoad(false);
    }
  };

  const addCustomTone = (name) => {
    const id = "custom_" + Date.now();
    setCustomTones(prev => [...prev, { id, label: name }]);
    setTone(id);
  };
  const removeCustomTone = (id) => {
    setCustomTones(prev => prev.filter(x => x.id !== id));
    if (tone === id) setTone(DEFAULT_TONE);
  };

  // 자동감지일 때는 방금 감지된 언어로 바꿔요
  const swapFrom = sourceLang === "auto" ? (result?.detectedLangCode || "") : sourceLang;
  const canSwap = okLang(swapFrom) && swapFrom !== targetLang;
  const swapLangs = () => {
    if (!canSwap) return;
    setSourceLang(targetLang); setTargetLang(swapFrom);
    textareaRef.current?.focus();
  };
  const pickFrom = (c) => { if (c === targetLang && okLang(sourceLang)) setTargetLang(sourceLang); setSourceLang(c); };
  const pickTo = (c) => { if (c === sourceLang) setSourceLang(okLang(targetLang) ? targetLang : "auto"); setTargetLang(c); };

  const isFav = result ? favSet.has(result.timestamp) : false;
  const shownInput = loading ? lastReqRef.current?.inputText : (result?.inputText || (error ? lastReqRef.current?.inputText : ""));

  const tonePill = (
    <button onClick={() => setSheet("tone")} aria-label={`${t("sheetTone")}: ${toneLabel(curTone)}`}
      style={{ display:"inline-flex", alignItems:"center", gap:5, maxWidth:"100%", minWidth:0, padding:"7px 10px 7px 9px", borderRadius:999, border:`1px solid ${C.borderActive}`, background:C.accentSoft, color:C.accentInk, fontSize:13, fontWeight:700, cursor:"pointer" }}>
      <span style={{ fontSize:15, lineHeight:1 }}>{curTone.emoji || "✨"}</span>
      <span style={{ whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{toneLabel(curTone)}</span>
      <ChevronDown size={14} style={{ flexShrink:0, opacity:0.8 }} />
    </button>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      <div ref={scrollRef} className="madi-scroll" style={{ flex:1, padding:"8px 14px 16px" }}>
        {!result && !loading && !error && (
          <EmptyState title={t("trEmptyTitle")} sub={t("trEmptySub")} examples={t("examples")} onPick={(ex) => handleTranslate(ex)} />
        )}
        {shownInput && <MyBubble text={shownInput} />}
        {loading && (
          live ? (
            <Card>
              <SectionLabel>{langFlag(lastReqRef.current?.targetLang)} {t("translating")}</SectionLabel>
              <div className="madi-caret" style={{ fontSize:22, fontWeight:700, lineHeight:1.4, wordBreak:"break-word", letterSpacing:"-0.3px" }}>{live}</div>
              <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:14, fontSize:12, color:C.textMuted }}>
                <Dots /> {t("picking")}
              </div>
            </Card>
          ) : (
            <div className="madi-pop" style={{ display:"flex", alignItems:"flex-end", gap:8 }}>
              <Mascot size={38} className="madi-float" />
              <div style={{ ...glass(20), borderRadius:"20px 20px 20px 6px", padding:"14px 16px" }}><Dots /></div>
            </div>
          )
        )}
        {error && !loading && <ErrorBox message={error} onRetry={() => lastReqRef.current && runTranslate(lastReqRef.current)} />}
        {result && !loading && (
          <div ref={resultRef} tabIndex={-1} aria-live="polite" style={{ outline:"none" }}>
          <ResultView
            r={result}
            onFlipType={flipType}
            onFresh={() => runTranslate({ inputText: result.inputText, sourceLang: result.sourceLang || "auto", targetLang: result.targetLang, tone: result.tone, fresh: true, replaceTs: result.timestamp })}
            actions={<>
              <button onClick={handleShorten} disabled={shortenLoad} title={t("shorten")} aria-label={t("shorten")} style={{ ...iconBtnStyle, color: C.textMuted }}>
                {shortenLoad ? <Spinner size={13} color={C.textMuted}/> : <Minimize2 size={18} strokeWidth={1.7} />}
              </button>
              <StarBtn active={isFav} onToggle={() => toggleFavorite(result)} />
            </>}
          />
          </div>
        )}
      </div>

      {/* 하단 입력 영역 */}
      <div className="madi-dock" style={dockStyle}>
        <Notice message={notice} onClose={() => setNotice("")} />
        <LangBar
          from={sourceLang} to={targetLang} fromCaption={t("sheetFrom")} toCaption={t("sheetTo")}
          onFrom={() => setSheet("from")} onTo={() => setSheet("to")} onSwap={swapLangs} canSwap={canSwap}
        />
        <Composer
          textareaRef={textareaRef} value={inputText} setValue={setInputText} keys={keys}
          placeholder={enterSend ? t("phEnter") : t("ph")} enterSend={enterSend}
          left={tonePill} voice={voice}
          onMic={() => voice.start(sourceLang === "auto" ? getUiLang() : sourceLang)}
          onSend={handleTranslate} sendLabel={t("translateBtn")} loading={loading}
        />
      </div>

      {sheet === "from" && <LangSheet title={t("sheetFrom")} value={sourceLang} allowAuto onPick={pickFrom} onClose={() => setSheet(null)} />}
      {sheet === "to" && <LangSheet title={t("sheetTo")} value={targetLang} onPick={pickTo} onClose={() => setSheet(null)} />}
      {sheet === "tone" && <ToneSheet tones={allTones} value={tone} onPick={setTone} onAdd={addCustomTone} onRemove={removeCustomTone} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ─── SCRIPT TAB ──────────────────────────────────────────────────
function ScriptLine({ line, targetLang }) {
  const isA = line.speaker === "A";
  return (
    <div className="madi-pop" style={{ display:"flex", flexDirection:isA ? "row" : "row-reverse", gap:8, alignItems:"flex-end" }}>
      <div style={{ width:26, height:26, borderRadius:"50%", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:11, fontWeight:800, background: isA ? C.surface2 : GRAD, color: isA ? C.textSub : "#fff", border:`1px solid ${C.border}` }}>{line.speaker}</div>
      <div style={{ maxWidth:"80%", background:isA ? C.bubble : C.accentSoft, borderRadius:isA ? "20px 20px 20px 6px" : "20px 20px 6px 20px", border:`1px solid ${isA ? C.border : C.borderActive}`, padding:"10px 10px 10px 14px" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:6 }}>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:15, fontWeight:600, color:C.text, lineHeight:1.45 }}>{line.target}</div>
            {line.rom && !same(line.rom, line.target) && <div style={{ fontSize:12, color:C.textSub, marginTop:2 }}>{line.rom}</div>}
            {line.meaning && !same(line.meaning, line.target) && <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{line.meaning}</div>}
          </div>
          <div style={{ display:"flex", flexShrink:0, marginTop:-6, marginRight:-4 }}>
            <PlayBtn text={line.target} lang={targetLang} size={16} />
            <CopyBtn text={line.target} size={16} />
          </div>
        </div>
      </div>
    </div>
  );
}

const normalizeLines = (arr) => (Array.isArray(arr) ? arr : [])
  .filter(l => l && l.target)
  .map(l => ({ speaker: l.speaker === "B" ? "B" : "A", target: l.target, rom: l.rom || "", meaning: l.meaning || "" }));

function ScriptTab({ enterSend }) {
  const [topic,       setTopic]       = useState("");
  // 번역 탭과 같은 기본값: 자동감지 → English (자동감지면 상황을 적은 언어로 뜻·발음을 보여줘요)
  const [sourceLang,  setSourceLang]  = useState(() => { const v = loadPicks().scSrc; return okLang(v, true) ? v : "auto"; });
  const [targetLang,  setTargetLang]  = useState(() => { const v = loadPicks().scTgt; return okLang(v) ? v : "en"; });
  // 생성 당시 언어를 함께 저장 → 이후 언어를 바꿔도 발음/이어보기가 꼬이지 않음
  const [script,      setScript]      = useState(null); // { title, lines, sourceLang, targetLang, topic }
  const [loading,     setLoading]     = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error,       setError]       = useState(null);
  const [moreError,   setMoreError]   = useState(null);
  const [sheet,       setSheet]       = useState(null);
  const [notice,      setNotice]      = useState("");
  useTtsFallbackNotice(setNotice);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const scScrollRef = useRef(null);
  const lastTopicRef = useRef("");
  useEffect(() => { savePicks({ scSrc: sourceLang, scTgt: targetLang }); }, [sourceLang, targetLang]);
  useEffect(() => {
    const el = textareaRef.current; if (!el) return;
    autosize(el);
  }, [topic]);

  const voice = useVoiceInput((said) => setTopic(prev => (prev ? prev + " " : "") + said), setNotice);

  const generate = async (topicText) => {
    lastTopicRef.current = topicText;
    setLoading(true); setError(null); setMoreError(null); setScript(null);
    scScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    const auto = sourceLang === "auto";
    const L = auto ? "the learner's language" : langName(sourceLang);
    const prompt = `Write a realistic conversation script for this situation: ${JSON.stringify(topicText)}
The conversation is in ${langName(targetLang)} (${targetLang}). ${auto
      ? `The learner's language is the language the situation above is written in (detect it). If that is ${langName(targetLang)}, use ${langName(getUiLang())} as the learner's language.`
      : `The learner speaks ${langName(sourceLang)}.`}
- 6-8 lines, speakers "A" and "B" alternating, starting with "A".
- "target" = the line in ${langName(targetLang)}.
- "rom" = pronunciation of the line written in ${L}'s script.
- "meaning" = translation of the line into ${L}.
- "title" = short title in ${L}.
- "learner_lang" = ISO 639-1 code of ${L}.
Respond with ONLY JSON: {"title":"","learner_lang":"","lines":[{"speaker":"A","target":"","rom":"","meaning":""}]}`;
    try {
      const p = await askJSON(prompt, 2000);
      const lines = normalizeLines(p.lines);
      if (!lines.length) throw new Error(t("err_empty"));
      const learner = auto ? (okLang(p.learner_lang) ? p.learner_lang : getUiLang()) : sourceLang;
      setScript({ title: p.title || topicText, lines, sourceLang: learner, targetLang, topic: topicText });
      requestAnimationFrame(() => scScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" }));
    } catch (e) {
      setError(e.message || t("err_script"));
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = (override) => {
    const topicText = (typeof override === "string" ? override : topic).trim();
    if (!topicText || loading) return;
    setTopic("");
    dismissKeyboard(textareaRef.current);
    generate(topicText);
  };
  const keys = useSubmitKeys(enterSend, handleGenerate);

  const handleLoadMore = async () => {
    if (!script?.lines.length || moreLoading) return;
    setMoreLoading(true); setMoreError(null);
    const { lines, sourceLang: sl, targetLang: tl, topic: tp } = script;
    const context = lines.slice(-16).map(l => `${l.speaker}: ${l.target}`).join("\n");
    const nextSpeaker = lines[lines.length - 1].speaker === "A" ? "B" : "A";
    const prompt = `Continue this ${langName(tl)} conversation naturally (situation: ${JSON.stringify(tp)}). Add 4-6 more lines.
Conversation so far:
${context}
- The next line is spoken by ${nextSpeaker}; keep alternating A/B.
- Do not repeat earlier lines.
- "target" = the line in ${langName(tl)}. "rom" = pronunciation written in ${langName(sl)} script. "meaning" = translation in ${langName(sl)}.
Respond with ONLY JSON: {"lines":[{"speaker":"${nextSpeaker}","target":"","rom":"","meaning":""}]}`;
    try {
      const p = await askJSON(prompt, 1500);
      const more = normalizeLines(p.lines);
      if (!more.length) throw new Error(t("err_empty"));
      setScript(prev => ({ ...prev, lines: [...prev.lines, ...more] }));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior:"smooth", block:"end" }), 80);
    } catch (e) {
      setMoreError(t("err_more"));
    } finally {
      setMoreLoading(false);
    }
  };

  const pickFrom = (c) => { if (c === targetLang && okLang(sourceLang)) setTargetLang(sourceLang); setSourceLang(c); };
  const pickTo = (c) => { if (c === sourceLang) setSourceLang(okLang(targetLang) ? targetLang : "auto"); setTargetLang(c); };
  // 자동감지일 때는 마지막 대본에서 알아낸 내 언어로 바꿔요
  const swapFrom = sourceLang === "auto" ? (script?.sourceLang || "") : sourceLang;
  const canSwap = okLang(swapFrom) && swapFrom !== targetLang;
  const swapLangs = () => { if (!canSwap) return; setSourceLang(targetLang); setTargetLang(swapFrom); };

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      <div ref={scScrollRef} className="madi-scroll" style={{ flex:1, padding:"8px 14px 16px" }}>
        {!script && !loading && !error && (
          <EmptyState title={t("scEmptyTitle")} sub={t("scEmptySub")} examples={t("scriptExamples")} onPick={(ex) => handleGenerate(ex)} />
        )}
        {loading && (
          <div className="madi-pop" style={{ display:"flex", alignItems:"flex-end", gap:8, marginTop:8 }}>
            <Mascot size={38} className="madi-float" />
            <div style={{ ...glass(20), borderRadius:"20px 20px 20px 6px", padding:"12px 16px", display:"flex", alignItems:"center", gap:10, fontSize:13, color:C.textSub }}>
              <Dots /> {t("writing")}
            </div>
          </div>
        )}
        {error && !loading && <ErrorBox message={error} onRetry={() => lastTopicRef.current && generate(lastTopicRef.current)} />}
        {script && !loading && (
          <div>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14 }}>
              <div style={{ fontSize:17, fontWeight:800, color:C.text, flex:1, letterSpacing:"-0.3px" }}>🎬 {script.title}</div>
              <CopyBtn text={script.lines.map(l => `${l.speaker}: ${l.target}\n   ${l.meaning}`).join("\n")} />
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
              {script.lines.map((line, i) => <ScriptLine key={i} line={line} targetLang={script.targetLang} />)}
            </div>
            <div ref={bottomRef} style={{ marginTop:18, display:"flex", flexDirection:"column", alignItems:"center", gap:8 }}>
              {moreError && <div style={{ color:C.danger, fontSize:12 }}>{moreError}</div>}
              <button onClick={handleLoadMore} disabled={moreLoading} style={{ ...smallBtn, padding:"11px 20px", fontSize:13, color:C.accentInk, background:C.accentSoft, border:`1px solid ${C.borderActive}` }}>
                {moreLoading ? <><Spinner size={12} color={C.accentInk}/> {t("continuing")}</> : t("continueBtn")}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="madi-dock" style={dockStyle}>
        <Notice message={notice} onClose={() => setNotice("")} />
        <LangBar
          from={sourceLang} to={targetLang} fromCaption={t("sheetMine")} toCaption={t("sheetPractice")}
          onFrom={() => setSheet("from")} onTo={() => setSheet("to")} onSwap={swapLangs} canSwap={canSwap}
        />
        <Composer
          textareaRef={textareaRef} value={topic} setValue={setTopic} keys={keys}
          placeholder={t("scPh")} enterSend={enterSend}
          left={<span style={{ fontSize:12, color:C.textMuted, paddingLeft:6, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>🎬 A ↔ B</span>}
          voice={voice} onMic={() => voice.start(sourceLang === "auto" ? getUiLang() : sourceLang)}
          onSend={handleGenerate} sendLabel={t("make")} loading={loading}
        />
      </div>
      {sheet === "from" && <LangSheet title={t("sheetMine")} value={sourceLang} allowAuto onPick={pickFrom} onClose={() => setSheet(null)} />}
      {sheet === "to" && <LangSheet title={t("sheetPractice")} value={targetLang} onPick={pickTo} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ─── HISTORY ─────────────────────────────────────────────────────
function HistoryTab({ history, clearHistory, onReuse, favSet, toggleFavorite }) {
  const [selectedTs,   setSelectedTs]   = useState(null);
  const [activeTab,    setActiveTab]    = useState("all");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  const favorites = history.filter(h => favSet.has(h.timestamp));
  // 객체 대신 timestamp 로 선택 → '짧게' 등으로 갱신된 최신 내용이 보임
  const selected = selectedTs != null ? history.find(h => h.timestamp === selectedTs) : null;

  if (selected) {
    const isFav = favSet.has(selected.timestamp);
    return (
      <div className="madi-scroll" style={{ height:"100%", padding:"12px 14px calc(20px + env(safe-area-inset-bottom))" }}>
        <div style={{ display:"flex", gap:8, marginBottom:14, alignItems:"center" }}>
          <button onClick={() => setSelectedTs(null)} style={smallBtn}><ChevronLeft size={14} /> {t("list")}</button>
          <button onClick={() => onReuse(selected)} style={{ ...smallBtn, color:C.accentInk, background:C.accentSoft, borderColor:C.borderActive }}>{t("openInTranslate")}</button>
          <button onClick={() => toggleFavorite(selected)} style={{ ...smallBtn, marginLeft:"auto", color: isFav ? C.star : C.textSub }}>
            <Star size={13} fill={isFav ? "currentColor" : "none"} /> {isFav ? t("saved") : t("favorite")}
          </button>
        </div>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:8 }}>{fmtDate(selected)}</div>
        <MyBubble text={selected.inputText} />
        <ResultView r={selected} />
      </div>
    );
  }

  const displayList = activeTab === "favorites" ? favorites : history;
  const nonFavCount = history.length - favorites.length;

  return (
    <div style={{ height:"100%", display:"flex", flexDirection:"column" }}>
      <div style={{ padding:"10px 14px 4px", flexShrink:0 }}>
        <div style={{ display:"flex", background:C.inset, borderRadius:14, padding:3, border:`1px solid ${C.border}` }}>
          {[{ id:"all", label:t("histAll", history.length) }, { id:"favorites", label:t("histFav", favorites.length) }].map(x => (
            <button key={x.id} onClick={() => setActiveTab(x.id)} style={{ flex:1, padding:"8px 0", border:"none", borderRadius:11, fontSize:13, cursor:"pointer", background: activeTab === x.id ? C.surface2 : "transparent", color: activeTab === x.id ? C.text : C.textSub, fontWeight: activeTab === x.id ? 700 : 500, boxShadow: activeTab === x.id ? "var(--shadow)" : "none" }}>{x.label}</button>
          ))}
        </div>
      </div>
      <div className="madi-scroll" style={{ flex:1, padding:"10px 14px calc(20px + env(safe-area-inset-bottom))" }}>
        {displayList.length === 0 ? (
          <div style={{ display:"flex", flexDirection:"column", alignItems:"center", textAlign:"center", color:C.textSub, fontSize:14, marginTop:48, gap:12 }}>
            <Mascot size={64} className="madi-float" />
            {activeTab === "favorites" ? t("noFav") : t("noHist")}
            {activeTab === "favorites" && <div style={{ fontSize:12, color:C.textMuted, marginTop:-6 }}>{t("favHint")}</div>}
          </div>
        ) : (
          <>
            {activeTab === "all" && nonFavCount > 0 && (
              <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
                {/* 실수로 지우지 않도록 두 번 눌러 삭제 */}
                <button
                  onClick={() => { if (confirmClear) { clearHistory(); setConfirmClear(false); } else setConfirmClear(true); }}
                  style={{ ...smallBtn, color:C.danger, borderColor: confirmClear ? C.dangerBorder : C.border, background: confirmClear ? C.dangerBg : C.surface2 }}>
                  <Trash2 size={13} />
                  {confirmClear ? t("clearConfirm", nonFavCount) : t("clear")}
                </button>
              </div>
            )}
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              {displayList.map((item) => {
                const isFav = favSet.has(item.timestamp);
                return (
                  <div key={item.timestamp} role="button" tabIndex={0}
                    onClick={() => setSelectedTs(item.timestamp)}
                    onKeyDown={e => { if (e.key === "Enter") setSelectedTs(item.timestamp); }}
                    style={{ background:C.surface, border:`1px solid ${isFav ? "rgba(245,165,36,0.45)" : C.border}`, boxShadow:"var(--shadow)", borderRadius:20, padding:"12px 10px 12px 14px", cursor:"pointer", textAlign:"left", width:"100%", boxSizing:"border-box" }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8 }}>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:13, color:C.textSub, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.inputText}</div>
                        <div style={{ fontSize:15, fontWeight:700, color:C.text, marginTop:2, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{langFlag(item.targetLang)} {item.translation}</div>
                        <div style={{ fontSize:11, color:C.textMuted, marginTop:4 }}>{fmtDate(item)}</div>
                      </div>
                      <button onClick={e => { e.stopPropagation(); toggleFavorite(item); }} aria-label={t("favorite")} style={{ ...iconBtnStyle, color: isFav ? C.star : C.textMuted }}>
                        <Star size={18} strokeWidth={1.7} fill={isFav ? "currentColor" : "none"} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── SETTINGS SHEET ──────────────────────────────────────────────
function Segmented({ value, options, onChange }) {
  return (
    <div style={{ display:"flex", background:C.inset, borderRadius:12, padding:3, border:`1px solid ${C.border}` }}>
      {options.map(o => (
        <button key={o.id} onClick={() => onChange(o.id)} style={{ flex:1, padding:"7px 8px", border:"none", borderRadius:9, fontSize:13, cursor:"pointer", whiteSpace:"nowrap", background: value === o.id ? C.surface2 : "transparent", color: value === o.id ? C.text : C.textSub, fontWeight: value === o.id ? 700 : 500, boxShadow: value === o.id ? "var(--shadow)" : "none" }}>{o.label}</button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, label }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} style={{ width:52, height:32, borderRadius:999, border:"none", padding:3, cursor:"pointer", background: on ? GRAD : C.surface2, display:"flex", justifyContent: on ? "flex-end" : "flex-start", flexShrink:0 }}>
      <span style={{ width:26, height:26, borderRadius:"50%", background:"#fff", boxShadow:"0 2px 6px rgba(0,0,0,0.25)" }} />
    </button>
  );
}

function SettingRow({ title, sub, children, column }) {
  return (
    <div style={{ display:"flex", flexDirection: column ? "column" : "row", alignItems: column ? "stretch" : "center", gap: column ? 10 : 12, padding:"14px 0", borderBottom:`1px solid ${C.border}` }}>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontSize:15, fontWeight:700 }}>{title}</div>
        {sub && <div style={{ fontSize:12, color:C.textMuted, marginTop:3, lineHeight:1.45 }}>{sub}</div>}
      </div>
      {children}
    </div>
  );
}

function GeminiVoicePicker({ value, onChange, lang }) {
  return (
    <SettingRow title={t("geminiVoiceTitle")} sub={t("voicePick")} column>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:6 }}>
        {GEMINI_VOICES.map(v => {
          const on = value === v.id;
          return (
            <button key={v.id} aria-pressed={on} onClick={() => { onChange(v.id); prefs.geminiVoice = v.id; speak(SAMPLE[lang] || SAMPLE.en, lang); }}
              style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:2, padding:"9px 2px", borderRadius:14, border:`1px solid ${on ? C.borderActive : C.border}`, background: on ? C.accentSoft : C.surface, color: on ? C.accentInk : C.text, fontSize:12, fontWeight: on ? 800 : 600, cursor:"pointer", minWidth:0 }}>
              <span style={{ fontSize:18 }}>{v.emoji}</span>{v.id}
            </button>
          );
        })}
      </div>
    </SettingRow>
  );
}

function DeviceVoicePicker({ value, onChange }) {
  const [lang, setLang] = useState(() => { const v = loadPicks().trTo; return okLang(v) ? v : "en"; });
  const [, bump] = useState(0);
  useEffect(() => {
    const s = window.speechSynthesis; if (!s) return;
    const on = () => bump(x => x + 1);
    s.addEventListener?.("voiceschanged", on);
    const tm = setTimeout(on, 300);
    return () => { s.removeEventListener?.("voiceschanged", on); clearTimeout(tm); };
  }, []);
  const voices = typeof window !== "undefined" ? voicesFor(lang) : [];
  const cur = value[lang] || "";
  const choose = (uri) => {
    const next = { ...value }; if (uri) next[lang] = uri; else delete next[lang];
    onChange(next); prefs.deviceVoices = next;
    speakDevice(SAMPLE[lang], lang);
  };
  const row = (uri, label, sub) => {
    const on = cur === uri;
    return (
      <button key={uri || "auto"} aria-pressed={on} onClick={() => choose(uri)}
        style={{ display:"flex", alignItems:"center", gap:8, width:"100%", padding:"9px 12px", borderRadius:14, border:`1px solid ${on ? C.borderActive : C.border}`, background: on ? C.accentSoft : C.surface, color: on ? C.accentInk : C.text, cursor:"pointer", textAlign:"left" }}>
        <span style={{ flex:1, minWidth:0 }}>
          <span style={{ display:"block", fontSize:14, fontWeight: on ? 800 : 600, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{label}</span>
          {sub && <span style={{ display:"block", fontSize:11, color:C.textMuted }}>{sub}</span>}
        </span>
        {on && <Check size={16} strokeWidth={2.6} />}
      </button>
    );
  };
  return (
    <SettingRow title={t("deviceVoiceTitle")} sub={t("voicePick")} column>
      <div className="madi-noscrollbar" style={{ display:"flex", gap:6, overflowX:"auto", paddingBottom:2 }}>
        {TARGET_LANGS.map(l => (
          <button key={l.code} onClick={() => setLang(l.code)} aria-pressed={lang === l.code} title={langLabel(l.code)}
            style={{ flexShrink:0, padding:"6px 10px", borderRadius:999, border:`1px solid ${lang === l.code ? C.borderActive : C.border}`, background: lang === l.code ? C.accentSoft : C.surface, color: lang === l.code ? C.accentInk : C.textSub, fontSize:13, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap" }}>
            {l.flag} {langLabel(l.code)}
          </button>
        ))}
      </div>
      <div style={{ display:"flex", flexDirection:"column", gap:6, maxHeight:240, overflowY:"auto" }}>
        {voices.length
          ? [row("", t("voiceAuto")), ...voices.map(v => row(v.voiceURI, v.name, v.lang + (v.localService === false ? " · online" : "")))]
          : <div style={{ fontSize:12, color:C.textMuted, padding:"6px 2px" }}>{t("voiceNone")}</div>}
      </div>
    </SettingRow>
  );
}

function SettingsSheet({ settings, setSettings, sync, onSyncNow, onClose }) {
  const set = (k) => (v) => setSettings(s => ({ ...s, [k]: v }));
  const syncKey = sync.status === "off" ? `sync_off_${sync.reason || "redis"}` : `sync_${sync.status}`;
  const ui = getUiLang();
  return (
    <Sheet title={<span style={{ display:"inline-flex", alignItems:"center", gap:8 }}><AppLogo size={26} />{t("settings")}</span>} onClose={onClose}
      footer={<div style={{ fontSize:11, color:C.textMuted, textAlign:"center" }}>마디 MADI · {t("settingsFoot")}</div>}>
      <div style={{ padding:"0 6px" }}>
        <SettingRow title={t("uiLang")} column>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(3, 1fr)", gap:6 }}>
            {UI_LANGS.map(code => {
              const on = ui === code;
              return (
                <button key={code} onClick={() => set("uiLang")(code)} aria-pressed={on}
                  style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:5, padding:"9px 4px", borderRadius:14, border:`1px solid ${on ? C.borderActive : C.border}`, background: on ? C.accentSoft : C.surface, color: on ? C.accentInk : C.text, fontSize:13, fontWeight: on ? 800 : 600, cursor:"pointer", minWidth:0 }}>
                  <span style={{ fontSize:15 }}>{langFlag(code)}</span>
                  <span style={{ whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{langLabel(code)}</span>
                </button>
              );
            })}
          </div>
        </SettingRow>
        <SettingRow title={t("theme")} column>
          <Segmented value={settings.theme} onChange={set("theme")} options={[{ id:"auto", label:t("themeAuto") }, { id:"light", label:t("themeLight") }, { id:"dark", label:t("themeDark") }]} />
        </SettingRow>
        <SettingRow title={t("enterTitle")} sub={settings.enterSend ? t("enterOn") : t("enterOff")}>
          <Toggle on={settings.enterSend} onChange={set("enterSend")} label={t("enterTitle")} />
        </SettingRow>
        <SettingRow title={t("voiceTitle")} sub={t("voiceSub")} column>
          <Segmented value={settings.voice} onChange={set("voice")} options={[{ id:"gemini", label:t("voiceGemini") }, { id:"device", label:t("voiceDevice") }]} />
        </SettingRow>
        <SettingRow title={t("speedTitle")} column>
          <Segmented value={Number(settings.rate) || 1.15} onChange={(v) => { set("rate")(v); prefs.rate = v; speak(SAMPLE[ui] || SAMPLE.en, ui); }}
            options={SPEEDS.map(v => ({ id:v, label:`${v}×` }))} />
        </SettingRow>
        {settings.voice === "gemini"
          ? <GeminiVoicePicker value={settings.geminiVoice || "Aoede"} onChange={set("geminiVoice")} lang={ui} />
          : <DeviceVoicePicker value={settings.deviceVoices || {}} onChange={set("deviceVoices")} />}
        <SettingRow title={t("syncTitle")} sub={t(syncKey)}>
          {sync.status !== "off" && (
            <button onClick={onSyncNow} disabled={sync.status === "syncing"} style={{ ...smallBtn, color:C.accentInk, background:C.accentSoft, borderColor:C.borderActive }}>
              <RefreshCw size={13} style={{ animation: sync.status === "syncing" ? "spin 0.8s linear infinite" : "none" }} /> {t("syncNow")}
            </button>
          )}
        </SettingRow>
      </div>
    </Sheet>
  );
}

// ─── ROOT ────────────────────────────────────────────────────────
// 즐겨찾기는 개수 제한으로 잘려나가지 않도록 항상 보존
function trimHistory(list, favSet) {
  let n = 0;
  return list.filter(x => favSet.has(x.timestamp) || n++ < HISTORY_LIMIT);
}

const cleanState = (s) => {
  const hist = Array.isArray(s?.history) ? s.history.filter(h => h && h.timestamp && h.translation) : [];
  const histTs = new Set(hist.map(h => h.timestamp));
  return {
    history: hist,
    // 기록에 없는 즐겨찾기(예전 버전에서 잘려나간 항목)는 정리
    favTimestamps: (Array.isArray(s?.favTimestamps) ? s.favTimestamps : []).filter(ts => histTs.has(ts)),
    customTones: Array.isArray(s?.customTones) ? s.customTones : [],
  };
};

export default function MadiApp() {
  const [tab,           setTab]           = useState("translate");
  const [history,       setHistory]       = useState([]);
  const [favTimestamps, setFavTimestamps] = useState([]);
  const [customTones,   setCustomTones]   = useState([]);
  const [showHistory,   setShowHistory]   = useState(false);
  const [showSettings,  setShowSettings]  = useState(false);
  const [pendingLoad,   setPendingLoad]   = useState(null);
  const [storageReady,  setStorageReady]  = useState(false);
  const [settings,      setSettings]      = useState(() => loadSettings());
  const [sync,          setSync]          = useState({ status: "idle" });

  useViewportFit();
  useTheme(settings.theme);
  prefs.voice = settings.voice;
  prefs.rate = Number(settings.rate) || 1.15;
  prefs.geminiVoice = settings.geminiVoice || "Aoede";
  prefs.deviceVoices = settings.deviceVoices || {};
  // 앱 언어: 설정에서 고른 것, 없으면 기기 언어. 자식들이 그리기 전에 정해요
  const uiLang = UI_LANGS.includes(settings.uiLang) ? settings.uiLang : readSavedUiLang();
  setUiLang(uiLang);
  useEffect(() => { document.documentElement.lang = uiLang; }, [uiLang]);

  const favSet = useMemo(() => new Set(favTimestamps), [favTimestamps]);
  const favRef = useRef(favSet);
  favRef.current = favSet;

  // 변경 시각(updatedAt): 이 기기에서 바꿀 때만 올라가고, 서버에서 받아온 변경은 그대로 둬요
  const stampRef = useRef(0);
  const skipBumpRef = useRef(true);
  const stateRef = useRef(null);
  const syncEnabledRef = useRef(false);
  const pushTimer = useRef(null);

  const applyState = useCallback((s, stamp) => {
    const c = cleanState(s);
    skipBumpRef.current = true;
    stampRef.current = stamp;
    setHistory(c.history);
    setFavTimestamps(c.favTimestamps);
    setCustomTones(c.customTones);
  }, []);

  // 처음: 이 기기에 저장된 설정·기록 불러오기
  useEffect(() => {
    setSettings(loadSettings());
    const saved = storage.get();
    if (saved) applyState(saved, Number(saved.updatedAt) || 0);
    setStorageReady(true);
  }, [applyState]);

  useEffect(() => {
    if (!storageReady) return;
    try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }, [settings, storageReady]);

  // ─── 동기화 ───
  const push = useCallback(async (state, stamp) => {
    if (!syncEnabledRef.current) return;
    setSync({ status: "syncing" });
    try {
      const res = await fetch("/api/sync", { method: "PUT", headers: authHeaders(), body: JSON.stringify({ state, updatedAt: stamp }) });
      const data = await res.json().catch(() => null);
      if (res.status === 409 && data?.data) { pullRef.current?.(data); return; }
      if (!res.ok) throw new Error(String(res.status));
      syncMeta.set({ lastSync: stamp });
      setSync({ status: "ok" });
    } catch (e) {
      setSync({ status: "error" });
    }
  }, []);

  const pullRef = useRef(null);
  const pull = useCallback(async (given) => {
    let data = given;
    if (!data) {
      setSync(s => (s.status === "off" ? s : { status: "syncing" }));
      try {
        const res = await fetch("/api/sync", { headers: authHeaders(), cache: "no-store" });
        if (res.status === 404) { syncEnabledRef.current = false; setSync({ status: "off", reason: "redis" }); return; }
        data = await res.json().catch(() => null);
        if (!res.ok || !data) throw new Error(String(res.status));
      } catch (e) { setSync({ status: "error" }); return; }
    }
    if (!data.enabled) { syncEnabledRef.current = false; setSync({ status: "off", reason: data.reason }); return; }
    syncEnabledRef.current = true;

    const local = stateRef.current;
    const localStamp = stampRef.current;
    const remote = data.data;
    const remoteStamp = Number(remote?.updatedAt) || 0;
    if (!remote?.state || !remoteStamp) { if (local) push(local, localStamp || Date.now()); else setSync({ status: "ok" }); return; }

    if (remoteStamp > localStamp) {
      // 다른 기기 내용이 더 최신: 받아오되, 이 기기에서 아직 못 올린 새 번역은 살려서 합쳐요
      const lastSync = Number(syncMeta.get().lastSync) || 0;
      const remoteTs = new Set((remote.state.history || []).map(h => h.timestamp));
      const extra = (local?.history || []).filter(h => h.timestamp > lastSync && !remoteTs.has(h.timestamp));
      let merged = remote.state;
      let stamp = remoteStamp;
      if (extra.length) {
        merged = { ...remote.state, history: [...extra, ...(remote.state.history || [])].sort((a, b) => b.timestamp - a.timestamp) };
        stamp = Date.now();
      }
      const c = cleanState(merged);
      c.history = trimHistory(c.history, new Set(c.favTimestamps));
      applyState(c, stamp);
      storage.set({ ...c, updatedAt: stamp });
      if (extra.length) push(c, stamp);
      else { syncMeta.set({ lastSync: remoteStamp }); setSync({ status: "ok" }); }
    } else if (localStamp > remoteStamp) {
      push(local, localStamp);
    } else {
      syncMeta.set({ lastSync: remoteStamp });
      setSync({ status: "ok" });
    }
  }, [applyState, push]);
  pullRef.current = pull;

  useEffect(() => {
    if (!storageReady) return;
    pull();
    const onVisible = () => { if (document.visibilityState === "visible") pull(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("online", onVisible); };
  }, [storageReady, pull]);

  // 저장: 이 기기에 바로, 동기화가 켜져 있으면 잠시 뒤 서버에도
  const persistState = useMemo(() => ({ history, favTimestamps, customTones }), [history, favTimestamps, customTones]);
  stateRef.current = persistState;
  useEffect(() => {
    if (!storageReady) return;
    if (skipBumpRef.current) skipBumpRef.current = false;
    else stampRef.current = Date.now();
    const stamp = stampRef.current;
    const t = setTimeout(() => storage.set({ ...persistState, updatedAt: stamp }), 300);
    clearTimeout(pushTimer.current);
    if (syncEnabledRef.current && stamp > (Number(syncMeta.get().lastSync) || 0)) {
      pushTimer.current = setTimeout(() => push(persistState, stamp), 1500);
    }
    return () => clearTimeout(t);
  }, [persistState, storageReady, push]);

  const addToHistory = useCallback((item) => {
    setHistory(h => trimHistory([item, ...h], favRef.current));
  }, []);
  const updateHistoryItem = useCallback((item) => {
    const { fromHistory, ...clean } = item; // 화면용 표시는 기록에 저장하지 않아요
    setHistory(h => h.map(x => x.timestamp === clean.timestamp ? clean : x));
  }, []);
  const clearHistory = useCallback(() => {
    setHistory(h => h.filter(x => favRef.current.has(x.timestamp)));
  }, []);
  const toggleFavorite = useCallback((item) => {
    setFavTimestamps(prev => prev.includes(item.timestamp) ? prev.filter(t => t !== item.timestamp) : [item.timestamp, ...prev]);
  }, []);

  const handleReuse = (item) => {
    setPendingLoad(item);
    setShowHistory(false);
    setTab("translate");
  };

  const tabs = [
    { id:"translate", label:t("tabTranslate"), Icon:Languages },
    { id:"script",    label:t("tabScript"),    Icon:MessagesSquare },
  ];

  const headerBtn = { height:36, borderRadius:999, border:`1px solid ${C.border}`, background:C.surface2, color:C.text, cursor:"pointer", display:"inline-flex", alignItems:"center", justifyContent:"center", gap:5, fontSize:13, fontWeight:700, boxShadow:"var(--shadow)" };

  return (
    <>
    <Backdrop />
    <div className="madi-scrim" aria-hidden />
    <div className="madi-root">

      {/* 헤더: 흐림 효과 없이 (아이폰에서 글자가 번져 보이던 문제) */}
      <div style={{ display:"flex", alignItems:"center", gap:8, padding:"calc(env(safe-area-inset-top) + 10px) 14px 8px 16px", flexShrink:0 }}>
        <AppLogo size={30} />
        <span style={{ fontSize:22, fontWeight:800, letterSpacing:"-0.6px" }}>{uiLang === "ko" ? "마디" : "Madi"}</span>
        <div style={{ marginLeft:"auto", display:"flex", gap:8 }}>
          {history.length > 0 && (
            <button onClick={() => setShowHistory(true)} aria-label={t("histTitle")} style={{ ...headerBtn, padding:"0 12px" }}>
              <Clock size={15} strokeWidth={2.2} /> {history.length}
              {favTimestamps.length > 0 && <span style={{ color:C.star, display:"inline-flex", alignItems:"center", gap:2 }}><Star size={12} fill="currentColor" strokeWidth={0} />{favTimestamps.length}</span>}
            </button>
          )}
          <button onClick={() => setShowSettings(true)} aria-label={t("settings")} style={{ ...headerBtn, width:36 }}>
            <Settings size={17} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div style={{ flex:1, minHeight:0, overflow:"hidden", display:"flex", flexDirection:"column" }}>
        {/* display:none 으로 탭 전환 시 상태 유지 */}
        <div style={{ flex:1, minHeight:0, overflow:"hidden", display: tab === "translate" ? "flex" : "none", flexDirection:"column" }}>
          <TranslateTab
            history={history}
            addToHistory={addToHistory} updateHistoryItem={updateHistoryItem}
            pendingLoad={pendingLoad} setPendingLoad={setPendingLoad}
            customTones={customTones} setCustomTones={setCustomTones}
            favSet={favSet} toggleFavorite={toggleFavorite}
            enterSend={settings.enterSend}
          />
        </div>
        <div style={{ flex:1, minHeight:0, overflow:"hidden", display: tab === "script" ? "flex" : "none", flexDirection:"column" }}>
          <ScriptTab enterSend={settings.enterSend} />
        </div>
      </div>

      <div className="madi-tabbar" style={{ flexShrink:0, display:"flex", justifyContent:"center", padding:"0 0 calc(6px + env(safe-area-inset-bottom))" }}>
        <div style={{ ...glass(28), borderRadius:999, display:"flex", padding:4, gap:4 }}>
          {tabs.map(({ id, label, Icon }) => {
            const on = tab === id;
            return (
              <button key={id} onClick={() => setTab(id)} aria-label={label} style={{ padding:"9px 18px", border:"none", borderRadius:999, cursor:"pointer", display:"flex", alignItems:"center", gap:6, background: on ? GRAD : "transparent", color: on ? "#fff" : C.textSub, boxShadow: on ? "0 4px 12px rgba(140,110,255,0.35)" : "none" }}>
                <Icon size={17} strokeWidth={on ? 2.4 : 2} />
                <span style={{ fontSize:13, fontWeight: on ? 700 : 600 }}>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {showHistory && (
        <div style={{ position:"absolute", inset:0, zIndex:100, display:"flex", flexDirection:"column", background:"var(--bg)", animation:"fadeIn 0.2s ease" }}>
          <Backdrop />
          <div style={{ position:"relative", display:"flex", alignItems:"center", gap:10, padding:"calc(env(safe-area-inset-top) + 10px) 16px 8px", flexShrink:0 }}>
            <button onClick={() => setShowHistory(false)} style={{ ...smallBtn, color:C.text }}><ChevronLeft size={14} /> {t("close")}</button>
            <span style={{ fontSize:18, fontWeight:800 }}>{t("histTitle")}</span>
          </div>
          <div style={{ position:"relative", flex:1, minHeight:0, overflow:"hidden" }}>
            <HistoryTab history={history} clearHistory={clearHistory} onReuse={handleReuse} favSet={favSet} toggleFavorite={toggleFavorite} />
          </div>
        </div>
      )}

      {showSettings && (
        <SettingsSheet settings={settings} setSettings={setSettings} sync={sync} onSyncNow={() => pull()} onClose={() => setShowSettings(false)} />
      )}
    </div>
    </>
  );
}
