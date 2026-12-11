"use client";

import { useState, useRef, useEffect, useCallback, useMemo, useId } from "react";
import { Copy, Check, Volume2, Minimize2, Star, X, RotateCw, Mic, Square, ArrowUp, ArrowLeftRight, Plus, Clock, Languages, MessagesSquare, ChevronLeft, Trash2, Settings, RefreshCw } from "lucide-react";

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

const TONES = [
  { id: "polite",    label: "공손하게" },
  { id: "casual",    label: "친구에게" },
  { id: "formal",    label: "격식체" },
  { id: "message",   label: "친구메세지" },
  { id: "groupchat", label: "그룹채팅" },
];

const EXAMPLES = ["이거 얼마예요?", "화장실이 어디예요?", "추천 메뉴 있어요?", "천천히 말해 주실래요?"];
const SCRIPT_EXAMPLES = ["카페에서 주문하기", "호텔 체크인", "길 물어보기", "병원 접수하기"];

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
const DEFAULT_SETTINGS = { theme: "auto", enterSend: true, voice: "gemini" };
function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "{}") }; }
  catch (e) { return DEFAULT_SETTINGS; }
}
const prefs = { voice: "gemini" }; // speak() 가 읽는 현재 설정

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
    <div aria-hidden style={{ position:"fixed", top:"-15vh", bottom:"-15vh", left:"-15vw", right:"-15vw", zIndex:0, overflow:"hidden", pointerEvents:"none", background:"var(--bg)" }}>
      <div style={{ position:"absolute", width:460, height:460, top:"6%", left:"-4%", borderRadius:"50%", background:"radial-gradient(circle, var(--blob1), transparent 65%)", filter:"blur(40px)" }} />
      <div style={{ position:"absolute", width:420, height:420, top:"40%", right:"-6%", borderRadius:"50%", background:"radial-gradient(circle, var(--blob2), transparent 65%)", filter:"blur(44px)" }} />
      <div style={{ position:"absolute", width:400, height:400, bottom:"4%", left:"14%", borderRadius:"50%", background:"radial-gradient(circle, var(--blob3), transparent 65%)", filter:"blur(50px)" }} />
    </div>
  );
}

// 마디 마스코트: 말풍선 친구
function Mascot({ size = 64, className }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ display:"block", flexShrink:0 }}>
      <defs>
        <linearGradient id={`mg${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b6a7ff" />
          <stop offset="1" stopColor="#ff9fc6" />
        </linearGradient>
      </defs>
      <path d="M32 6c14.4 0 26 10 26 23S46.4 52 32 52c-2.6 0-5.1-.3-7.5-.9L13.5 57l2.6-10C10 42.6 6 36.2 6 29 6 16 17.6 6 32 6z" fill={`url(#mg${id})`} />
      <ellipse cx="22" cy="15" rx="7" ry="3.4" fill="#fff" opacity=".28" transform="rotate(-18 22 15)" />
      <circle cx="23.5" cy="28" r="3.3" fill="#2b2245" />
      <circle cx="40.5" cy="28" r="3.3" fill="#2b2245" />
      <circle cx="24.6" cy="26.8" r="1.1" fill="#fff" />
      <circle cx="41.6" cy="26.8" r="1.1" fill="#fff" />
      <ellipse cx="17.5" cy="34.5" rx="3.6" ry="2.1" fill="#ff6f9f" opacity=".45" />
      <ellipse cx="46.5" cy="34.5" rx="3.6" ry="2.1" fill="#ff6f9f" opacity=".45" />
      <path d="M28.5 34.5q3.5 3.6 7 0" stroke="#2b2245" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

// iOS에서 키보드가 열렸을 때만 보이는 영역(visualViewport)에 앱을 맞추고,
// 키보드가 닫혀 있으면 화면 전체(top:0 ~ bottom:0)를 써요. 문서 스크롤은 항상 0으로.
function useViewportFit() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const update = () => {
      const h = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      root.style.setProperty("--app-h", `${Math.round(h)}px`);
      root.style.setProperty("--app-top", `${Math.round(top)}px`);
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT");
      root.dataset.kb = vv && typing && window.innerHeight - vv.height > 120 ? "1" : "0";
      if (window.scrollY) window.scrollTo(0, 0);
    };
    const later = () => setTimeout(update, 60);
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", later);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", later);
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
    return "비밀번호가 필요해요.";
  }
  if (status === 429) return msg || "오늘 무료 사용량을 다 썼거나 요청이 너무 많아요. 잠시 후 다시 시도해주세요.";
  if (status === 529 || status === 503) return msg || "서버가 바빠요. 잠시 후 다시 시도해주세요.";
  if (status === 413) return "문장이 너무 길어요. 나눠서 시도해주세요.";
  return msg || `알 수 없는 오류 (HTTP ${status})`;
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
    if (e.name === "AbortError") throw new Error("응답이 너무 오래 걸려요. 다시 시도해주세요.");
    throw new Error("네트워크 연결을 확인해주세요.");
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
  if (start === -1 || end <= start) throw new Error("응답 형식이 올바르지 않아요.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

// JSON 요청 + 파싱 실패/잘림 시 토큰을 늘려 1회 재시도
async function askJSON(prompt, max_tokens = 1500) {
  let tokens = max_tokens;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { text, truncated } = await callAPI(prompt, tokens);
    try { return parseJSON(text); }
    catch (e) {
      if (attempt === 1) throw new Error(truncated ? "응답이 너무 길어서 잘렸어요. 문장을 나눠서 시도해주세요." : "응답을 해석하지 못했어요. 다시 시도해주세요.");
      if (truncated) tokens = Math.min(tokens * 2, 4000);
    }
  }
}

// 스트리밍으로 받고, 실패하면 일반 요청으로 다시
async function askJSONStream(prompt, max_tokens, onText) {
  try {
    const { text, truncated } = await streamAPI(prompt, max_tokens, onText);
    try { return parseJSON(text); }
    catch (e) { return await askJSON(prompt, truncated ? Math.min(max_tokens * 2, 4000) : max_tokens); }
  } catch (e) {
    if ([401, 413, 429].includes(e.status)) throw e;
    return askJSON(prompt, max_tokens);
  }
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

function getBestVoice(lang) {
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
  u.rate = 0.92;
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
const getAudio = () => { if (!audioEl) audioEl = new Audio(); return audioEl; };

function speak(text, lang, onState) {
  if (!text || typeof window === "undefined") return;
  const id = ++speakSeq;
  if (currentOnState && currentOnState !== onState) currentOnState("idle");
  currentOnState = onState || null;
  const done = () => { if (id === speakSeq) onState?.("idle"); };
  try { audioEl?.pause(); } catch (e) {}

  if (prefs.voice !== "gemini" || Date.now() < ttsPausedUntil) {
    onState?.("playing");
    speakDevice(text, lang, done);
    return;
  }

  // 탭한 순간 바로: 오디오 재생 잠금을 풀고, 혹시 기기 목소리로 넘어갈 때를 대비해 음성도 깨워둬요 (iOS)
  const a = getAudio();
  try { a.src = SILENT_WAV; a.play().catch(() => {}); } catch (e) {}
  try { window.speechSynthesis?.cancel(); window.speechSynthesis?.speak(new SpeechSynthesisUtterance("")); } catch (e) {}
  onState?.("loading");

  const key = `${lang}|${text}`;
  (async () => {
    try {
      let url = ttsCache.get(key);
      if (!url) {
        const res = await fetch("/api/tts", { method: "POST", headers: authHeaders(), body: JSON.stringify({ text, lang }) });
        if (res.status === 429) ttsPausedUntil = Date.now() + 15 * 60 * 1000;
        if (res.status === 401) window.dispatchEvent(new Event("madi:passcode-required"));
        if (!res.ok) throw new Error(`tts ${res.status}`);
        url = URL.createObjectURL(await res.blob());
        ttsCache.set(key, url);
        if (ttsCache.size > 40) {
          const [oldKey, oldUrl] = ttsCache.entries().next().value;
          URL.revokeObjectURL(oldUrl); ttsCache.delete(oldKey);
        }
      }
      if (id !== speakSeq) return; // 그 사이 다른 걸 눌렀으면 무시
      a.onended = done; a.onerror = done;
      a.src = url;
      await a.play();
      onState?.("playing");
    } catch (e) {
      if (id !== speakSeq) return;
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
    <button onClick={onClick} title={state === "fail" ? "복사 실패" : "복사"} aria-label="복사" style={{ ...iconBtnStyle, color: state === "ok" ? C.accent : state === "fail" ? C.danger : C.textMuted }}>
      {state === "ok" ? <Check size={size} strokeWidth={2.4} /> : state === "fail" ? <X size={size} /> : <Copy size={size} strokeWidth={1.7} />}
    </button>
  );
}

function PlayBtn({ text, lang, size = 18, big = false }) {
  const [st, setSt] = useState("idle");
  const onClick = (e) => { e.stopPropagation(); speak(text, lang, setSt); };
  if (big) {
    return (
      <button onClick={onClick} aria-label="듣기" style={{ display:"inline-flex", alignItems:"center", gap:6, padding:"8px 14px", borderRadius:999, border:"none", background:C.accentSoft, color:C.accentInk, fontSize:13, fontWeight:600, cursor:"pointer" }}>
        {st === "loading" ? <Spinner size={13} color={C.accentInk} /> : <Volume2 size={16} strokeWidth={2} />}
        {st === "playing" ? "재생 중" : "듣기"}
      </button>
    );
  }
  return (
    <button onClick={onClick} title="듣기" aria-label="듣기" style={{ ...iconBtnStyle, color: st === "idle" ? C.textMuted : C.accent }}>
      {st === "loading" ? <Spinner size={14} color={C.accent} /> : <Volume2 size={size} strokeWidth={1.7} />}
    </button>
  );
}

function StarBtn({ active, onToggle }) {
  return (
    <button onClick={onToggle} title={active ? "즐겨찾기 해제" : "즐겨찾기"} aria-label="즐겨찾기" style={{ ...iconBtnStyle, color: active ? C.star : C.textMuted }}>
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
      {onRetry && <button onClick={onRetry} style={{ ...smallBtn, color:C.text }}><RotateCw size={12} /> 다시</button>}
    </div>
  );
}

function Notice({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="madi-pop" style={{ background:C.surface2, border:`1px solid ${C.border}`, borderRadius:14, padding:"8px 10px 8px 12px", marginBottom:8, display:"flex", alignItems:"center", gap:8, fontSize:12, color:C.textSub }}>
      <span style={{ flex:1 }}>{message}</span>
      <button onClick={onClose} aria-label="닫기" style={{ ...iconBtnStyle, width:22, height:22, color:C.textMuted }}><X size={14} /></button>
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
const textareaStyle = { flex:1, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:16, lineHeight:1.45, resize:"none", minHeight:24, maxHeight:120, overflowY:"auto", padding:"7px 0" };

// 엔터로 보내기: 엔터 = 번역, Shift+엔터 = 줄바꿈 (설정에서 끄면 ⌘/Ctrl+엔터만)
// 한글 조합 중 엔터는 키 이벤트로 처리하지 않고, 아래 onChange 쪽에서 줄바꿈이 들어오면 잡아요.
function useSubmitKeys(enterSend, submit) {
  const shiftRef = useRef(false);
  const onKeyDown = (e) => {
    shiftRef.current = e.shiftKey;
    if (e.key !== "Enter") return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.metaKey || e.ctrlKey || (enterSend && !e.shiftKey)) { e.preventDefault(); submit(); }
  };
  const onKeyUp = (e) => { shiftRef.current = e.shiftKey; };
  // 휴대폰 키보드(특히 한글 조합 중)의 엔터는 줄바꿈 입력으로 들어와요 → 그걸 보내기로 바꿔요
  const handleChange = (e, setValue) => {
    const v = e.target.value;
    if (enterSend && !shiftRef.current && e.nativeEvent?.inputType === "insertLineBreak") {
      const pos = e.target.selectionStart || v.length;
      const cleaned = (v.slice(0, Math.max(0, pos - 1)) + v.slice(pos)).replace(/\n$/, "");
      setValue(cleaned);
      submit(cleaned);
      return;
    }
    setValue(v);
  };
  return { onKeyDown, onKeyUp, handleChange };
}

// ─── TRANSLATE RESULT VIEW (번역 탭 & 기록 상세 공용) ─────────────
function ResultView({ r, actions }) {
  const lang = r.targetLang;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
      <Card>
        <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:10 }}>
          <span style={{ fontSize:12, fontWeight:700, color:C.accentInk, background:C.accentSoft, padding:"4px 10px", borderRadius:999 }}>
            {langFlag(lang)} {TARGET_LANGS.find(l => l.code === lang)?.label || lang}
          </span>
          {r.detectedLang && <span style={{ fontSize:12, color:C.textMuted }}>{r.detectedLang}에서</span>}
        </div>
        <div style={{ fontSize:22, fontWeight:700, lineHeight:1.4, wordBreak:"break-word", letterSpacing:"-0.3px" }}>{r.translation}</div>
        {r.romanization && !same(r.romanization, r.translation) && <div style={{ fontSize:13, color:C.textSub, marginTop:6, lineHeight:1.45 }}>{r.romanization}</div>}
        <div style={{ display:"flex", alignItems:"center", gap:2, marginTop:12 }}>
          <PlayBtn text={r.translation} lang={lang} big />
          <div style={{ flex:1 }} />
          {actions}
          <CopyBtn text={r.translation} />
        </div>
      </Card>

      {r.replies?.length > 0 && (
        <Card>
          <SectionLabel>💬 이렇게 답할 수 있어요</SectionLabel>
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
          <SectionLabel>📌 단어 · 표현 <span style={{ fontWeight:500, color:C.textMuted }}>· 눌러서 듣기</span></SectionLabel>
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
    if (!SR) { onNotice("이 브라우저는 음성 입력을 지원하지 않아요."); return; }
    try {
      const r = new SR();
      r.lang = LOCALES[lang] || "ko-KR";
      r.continuous = false; r.interimResults = false;
      r.onstart  = () => setListening(true);
      r.onresult = (e) => onText(e.results[0][0].transcript);
      r.onend    = () => setListening(false);
      r.onerror  = (e) => {
        setListening(false);
        if (e.error === "not-allowed" || e.error === "service-not-allowed") onNotice("마이크 권한이 차단돼 있어요. 브라우저 설정에서 허용해주세요.");
        else if (e.error === "no-speech") onNotice("음성이 들리지 않았어요. 다시 시도해주세요.");
        else if (e.error !== "aborted") onNotice(`음성 입력 오류: ${e.error}`);
      };
      ref.current = r;
      r.start();
    } catch (e) {
      setListening(false);
      onNotice("음성 입력을 시작할 수 없어요.");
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

Return ONLY one JSON object (no markdown) with these keys, in this order:
- "translation": the input translated into ${T}, in the given tone.
- "pronunciation": how to read "translation", written in the INPUT language's script (e.g. Hangul for Korean input).
- "replies": exactly 3 natural things the other person might say back after hearing "translation". The other person speaks ${T}, so each "text" MUST be ${T}. Each item: {"text": reply in ${T}, "pronunciation": in the input language's script, "meaning": what the reply means, written in the INPUT language}.
- "vocabulary": exactly 4 useful words or expressions taken from "translation" (so they are ${T}). Each item: {"word": the ${T} word, "pronunciation": in the input language's script, "meaning": its meaning written in the INPUT language}.
- "detected_lang": the input language's name written in Korean (e.g. "한국어", "영어"). "detected_code": its ISO 639-1 code.
"text" and "word" are ${T}. "meaning" is never the same as "text"; it is the input-language explanation.

Example for Korean input "이거 얼마예요?" with target English (shortened to 1 reply and 1 word):
{"translation":"How much is this?","pronunciation":"하우 머치 이즈 디스?","replies":[{"text":"It's five dollars.","pronunciation":"잇츠 파이브 달러즈.","meaning":"5달러예요."}],"vocabulary":[{"word":"How much","pronunciation":"하우 머치","meaning":"얼마"}],"detected_lang":"한국어","detected_code":"ko"}`;
}

function mapTranslation(p) {
  return {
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

function TranslateTab({ addToHistory, updateHistoryItem, pendingLoad, setPendingLoad, customTones, setCustomTones, favSet, toggleFavorite, enterSend }) {
  const [inputText,   setInputText]   = useState("");
  const [sourceLang,  setSourceLang]  = useState("auto");
  const [targetLang,  setTargetLang]  = useState("en");
  const [tone,        setTone]        = useState("polite");
  const [result,      setResult]      = useState(null);
  const [error,       setError]       = useState(null);
  const [loading,     setLoading]     = useState(false);
  const [live,        setLive]        = useState("");
  const [shortenLoad, setShortenLoad] = useState(false);
  const [showAddTone, setShowAddTone] = useState(false);
  const [newToneName, setNewToneName] = useState("");
  const [notice,      setNotice]      = useState("");
  const textareaRef  = useRef(null);
  const scrollRef    = useRef(null);
  const lastReqRef   = useRef(null);

  const allTones = [...TONES, ...customTones];

  const resizeTextarea = () => {
    const el = textareaRef.current; if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  };
  useEffect(resizeTextarea, [inputText]);

  const voice = useVoiceInput(
    (t) => setInputText(prev => (prev ? prev + " " : "") + t),
    setNotice,
  );

  // 기록에서 "다시 열기" 눌렀을 때
  useEffect(() => {
    if (!pendingLoad) return;
    setInputText("");
    setTargetLang(pendingLoad.targetLang || "en");
    setTone(allTones.some(t => t.id === pendingLoad.tone) ? pendingLoad.tone : "polite");
    setResult(pendingLoad);
    setError(null);
    setPendingLoad(null);
  }, [pendingLoad]); // eslint-disable-line

  const runTranslate = async (req) => {
    lastReqRef.current = req;
    setLoading(true); setError(null); setResult(null); setLive("");
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });

    const toneLabel = allTones.find(t => t.id === req.tone)?.label || "공손하게";
    const prompt = buildTranslatePrompt(req, toneLabel);
    const T = langName(req.targetLang);

    // 모델이 예상 답변·단어를 입력 언어(주로 한국어)로 잘못 쓰면 한 번 더 요청
    const hasHangul = (x) => /[가-힣ㄱ-ㆎ]/.test(x || "");
    const wrongLang = (m) => req.targetLang !== "ko" && (
      hasHangul(m.translation) || m.replies.some(x => hasHangul(x.text)) || m.vocabulary.some(x => hasHangul(x.word))
    );

    try {
      let m = mapTranslation(await askJSONStream(prompt, 1500, (text) => {
        const t = partialField(text, "translation");
        if (t) setLive(t);
      }));
      if (wrongLang(m)) {
        const retry = `IMPORTANT: your previous answer wrote Korean in "translation", "replies[].text" or "vocabulary[].word". Those fields must be ${T} only.\n\n` + prompt;
        const p2 = await askJSON(retry, 1500).catch(() => null);
        const m2 = p2 && mapTranslation(p2);
        if (m2?.translation && !wrongLang(m2)) m = m2;
      }
      if (!m.translation) throw new Error("번역 결과가 비어 있어요.");
      const ts = Date.now();
      const mapped = {
        ...m,
        inputText: req.inputText, targetLang: req.targetLang, sourceLang: req.sourceLang, tone: req.tone,
        timestamp: ts,
        dateStr: new Date(ts).toLocaleString("ko-KR", { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" }),
      };
      setResult(mapped);
      addToHistory(mapped);
    } catch (e) {
      setError(e.message || "번역에 실패했어요.");
    } finally {
      setLoading(false);
      setLive("");
    }
  };

  const handleTranslate = (override) => {
    const text = (typeof override === "string" ? override : inputText).trim();
    if (!text || loading) return;
    setInputText("");
    runTranslate({ inputText: text, sourceLang, targetLang, tone });
  };
  const keys = useSubmitKeys(enterSend, handleTranslate);

  const handleShorten = async () => {
    if (!result?.translation || shortenLoad) return;
    setShortenLoad(true);
    const toneLabel = allTones.find(t => t.id === result.tone)?.label || "";
    const prompt = `Make this ${langName(result.targetLang)} text shorter and more concise while keeping the meaning and tone ("${toneLabel}").
Text: ${JSON.stringify(result.translation)}
"pronunciation" = how to read it, written in the script of ${result.detectedLang || "Korean"}.
Respond with ONLY JSON: {"translation":"<shorter ${langName(result.targetLang)} text>","pronunciation":""}`;
    try {
      const p = await askJSON(prompt, 400);
      const t = pick(p, "translation", "t");
      if (!t) throw new Error("빈 응답");
      const updated = { ...result, translation: t, romanization: pick(p, "pronunciation", "r") };
      setResult(updated);
      updateHistoryItem(updated);
    } catch (e) {
      setNotice("짧게 만들기에 실패했어요. 다시 시도해주세요.");
    } finally {
      setShortenLoad(false);
    }
  };

  const addCustomTone = () => {
    const name = newToneName.trim();
    if (!name) return;
    const id = "custom_" + Date.now();
    setCustomTones(prev => [...prev, { id, label: name }]);
    setTone(id); setNewToneName(""); setShowAddTone(false);
  };
  const removeCustomTone = (id) => {
    setCustomTones(prev => prev.filter(t => t.id !== id));
    if (tone === id) setTone("polite");
  };

  const swapLangs = () => {
    if (sourceLang === "auto") return;
    setSourceLang(targetLang); setTargetLang(sourceLang);
  };

  const isFav = result ? favSet.has(result.timestamp) : false;
  const sendDisabled = loading || !inputText.trim();
  const shownInput = loading ? lastReqRef.current?.inputText : (result?.inputText || (error ? lastReqRef.current?.inputText : ""));

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      <div ref={scrollRef} className="madi-scroll" style={{ flex:1, padding:"8px 14px 16px" }}>
        {!result && !loading && !error && (
          <EmptyState title="무엇을 말하고 싶어요?" sub={<>한국어로 쓰면 자연스럽게 바꿔드려요.<br />예시를 눌러 바로 써보세요.</>} examples={EXAMPLES} onPick={(ex) => handleTranslate(ex)} />
        )}
        {shownInput && <MyBubble text={shownInput} />}
        {loading && (
          live ? (
            <Card>
              <SectionLabel>{langFlag(lastReqRef.current?.targetLang)} 번역하는 중</SectionLabel>
              <div className="madi-caret" style={{ fontSize:22, fontWeight:700, lineHeight:1.4, wordBreak:"break-word", letterSpacing:"-0.3px" }}>{live}</div>
              <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:14, fontSize:12, color:C.textMuted }}>
                <Dots /> 예상 답변이랑 단어 고르는 중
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
          <ResultView
            r={result}
            actions={<>
              <button onClick={handleShorten} disabled={shortenLoad} title="짧게 다듬기" aria-label="짧게 다듬기" style={{ ...iconBtnStyle, color: C.textMuted }}>
                {shortenLoad ? <Spinner size={13} color={C.textMuted}/> : <Minimize2 size={18} strokeWidth={1.7} />}
              </button>
              <StarBtn active={isFav} onToggle={() => toggleFavorite(result)} />
            </>}
          />
        )}
      </div>

      {/* 하단 입력 영역 */}
      <div className="madi-dock" style={dockStyle}>
        <Notice message={notice} onClose={() => setNotice("")} />

        {/* 톤: 옆으로 밀어서 더 볼 수 있다는 걸 오른쪽 흐림으로 보여줘요 */}
        <div className="madi-noscrollbar madi-fade-right" style={{ display:"flex", gap:6, marginBottom:8, overflowX:"auto", alignItems:"center", paddingRight:40 }}>
          {allTones.map(t => {
            const active = tone === t.id;
            const custom = t.id.startsWith("custom_");
            return (
              <span key={t.id} style={{ display:"inline-flex", flexShrink:0, alignItems:"center", borderRadius:999, border:`1px solid ${active ? C.borderActive : C.border}`, background: active ? C.tagActive : C.tag }}>
                <button onClick={() => setTone(t.id)} style={{ ...chipStyle, border:"none", background:"none", fontWeight: active ? 700 : 500, color: active ? C.accentInk : C.textSub, paddingRight: custom && active ? 4 : 13 }}>{t.label}</button>
                {custom && active && (
                  <button onClick={() => removeCustomTone(t.id)} title="삭제" aria-label="상황 삭제" style={{ border:"none", background:"none", color:C.textMuted, cursor:"pointer", padding:"0 9px 0 0", display:"flex" }}><X size={13} /></button>
                )}
              </span>
            );
          })}
          <button onClick={() => setShowAddTone(v => !v)} title="상황 추가" aria-label="상황 추가" style={{ ...chipStyle, padding:"7px 10px", display:"flex", border:`1px dashed ${showAddTone ? C.borderActive : C.border}`, background: showAddTone ? C.tagActive : "transparent", color:C.textSub }}><Plus size={15} /></button>
        </div>
        {showAddTone && (
          <div style={{ display:"flex", gap:6, marginBottom:8, alignItems:"center" }}>
            <input
              autoFocus value={newToneName} onChange={e => setNewToneName(e.target.value)}
              placeholder="상황 직접 입력 (예: 비즈니스 이메일)" maxLength={30} enterKeyHint="done"
              style={{ flex:1, minWidth:0, background:C.inset, border:`1px solid ${C.borderActive}`, borderRadius:999, color:C.text, fontSize:16, padding:"8px 14px", outline:"none" }}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) addCustomTone(); }}
            />
            <button onClick={addCustomTone} style={{ ...smallBtn, padding:"9px 16px", background:GRAD, color:"#fff", border:"none" }}>추가</button>
          </div>
        )}

        {/* 언어 */}
        <div style={{ display:"flex", gap:6, marginBottom:8, alignItems:"center" }}>
          <select value={sourceLang} onChange={e => setSourceLang(e.target.value)} style={selectStyle} aria-label="입력 언어">
            {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
          <button onClick={swapLangs} disabled={sourceLang === "auto"} title="언어 바꾸기" aria-label="언어 바꾸기" style={{ width:32, height:32, borderRadius:"50%", border:`1px solid ${C.border}`, background:C.tag, color: sourceLang === "auto" ? C.textMuted : C.text, cursor: sourceLang === "auto" ? "default" : "pointer", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, padding:0 }}><ArrowLeftRight size={14} /></button>
          <select value={targetLang} onChange={e => setTargetLang(e.target.value)} style={selectStyle} aria-label="번역할 언어">
            {TARGET_LANGS.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
        </div>

        {/* 입력창 */}
        <div style={inputBox}>
          <textarea
            ref={textareaRef} value={inputText} onChange={e => keys.handleChange(e, setInputText)}
            placeholder={enterSend ? "번역할 문장 입력 (엔터로 번역)" : "번역할 문장 입력..."} rows={1}
            enterKeyHint={enterSend ? "send" : "enter"}
            style={textareaStyle}
            onKeyDown={keys.onKeyDown} onKeyUp={keys.onKeyUp}
          />
          <div style={{ display:"flex", gap:6, alignItems:"center", flexShrink:0 }}>
            {voice.supported && (
              <button
                onClick={voice.listening ? voice.stop : () => voice.start(sourceLang === "auto" ? "ko" : sourceLang)}
                title={sourceLang === "auto" ? "음성 입력 (한국어)" : "음성 입력"} aria-label="음성 입력"
                style={{ width:38, height:38, borderRadius:"50%", border:"none", background: voice.listening ? "#ff5a6e" : C.tag, color: voice.listening ? "#fff" : C.textSub, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>
                {voice.listening ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
              </button>
            )}
            <button onClick={() => handleTranslate()} disabled={sendDisabled} aria-label="번역" style={sendBtn(sendDisabled)}>
              {loading ? <Spinner size={14} color="#fff"/> : <ArrowUp size={19} strokeWidth={2.6} />}
            </button>
          </div>
        </div>
      </div>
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
  const [sourceLang,  setSourceLang]  = useState("ko");
  const [targetLang,  setTargetLang]  = useState("en");
  // 생성 당시 언어를 함께 저장 → 이후 드롭다운을 바꿔도 발음/이어보기가 꼬이지 않음
  const [script,      setScript]      = useState(null); // { title, lines, sourceLang, targetLang, topic }
  const [loading,     setLoading]     = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error,       setError]       = useState(null);
  const [moreError,   setMoreError]   = useState(null);
  const bottomRef = useRef(null);
  const lastTopicRef = useRef("");

  const generate = async (t) => {
    lastTopicRef.current = t;
    setLoading(true); setError(null); setMoreError(null); setScript(null);
    const prompt = `Write a realistic conversation script for this situation: ${JSON.stringify(t)}
The conversation is in ${langName(targetLang)} (${targetLang}). The learner speaks ${langName(sourceLang)}.
- 6-8 lines, speakers "A" and "B" alternating, starting with "A".
- "target" = the line in ${langName(targetLang)}.
- "rom" = pronunciation of the line written in ${langName(sourceLang)} script.
- "meaning" = translation of the line into ${langName(sourceLang)}.
- "title" = short title in ${langName(sourceLang)}.
Respond with ONLY JSON: {"title":"","lines":[{"speaker":"A","target":"","rom":"","meaning":""}]}`;
    try {
      const p = await askJSON(prompt, 2000);
      const lines = normalizeLines(p.lines);
      if (!lines.length) throw new Error("스크립트가 비어 있어요.");
      setScript({ title: p.title || t, lines, sourceLang, targetLang, topic: t });
    } catch (e) {
      setError(e.message || "생성에 실패했어요.");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = (override) => {
    const t = (typeof override === "string" ? override : topic).trim();
    if (!t || loading) return;
    setTopic("");
    generate(t);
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
      if (!more.length) throw new Error("빈 응답");
      setScript(prev => ({ ...prev, lines: [...prev.lines, ...more] }));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior:"smooth", block:"end" }), 80);
    } catch (e) {
      setMoreError("대화를 이어가지 못했어요.");
    } finally {
      setMoreLoading(false);
    }
  };

  const sendDisabled = loading || !topic.trim();

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      <div className="madi-scroll" style={{ flex:1, padding:"8px 14px 16px" }}>
        {!script && !loading && !error && (
          <EmptyState title="어떤 대화를 연습할까요?" sub={<>상황을 적으면 실제 대화 대본을 만들어드려요.</>} examples={SCRIPT_EXAMPLES} onPick={(ex) => handleGenerate(ex)} />
        )}
        {loading && (
          <div className="madi-pop" style={{ display:"flex", alignItems:"flex-end", gap:8, marginTop:8 }}>
            <Mascot size={38} className="madi-float" />
            <div style={{ ...glass(20), borderRadius:"20px 20px 20px 6px", padding:"12px 16px", display:"flex", alignItems:"center", gap:10, fontSize:13, color:C.textSub }}>
              <Dots /> 대본 쓰는 중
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
                {moreLoading ? <><Spinner size={12} color={C.accentInk}/> 이어 쓰는 중</> : "다음 대화 이어보기 ↓"}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="madi-dock" style={dockStyle}>
        <div style={{ display:"flex", gap:6, marginBottom:8, alignItems:"center" }}>
          <select value={sourceLang} onChange={e => setSourceLang(e.target.value)} style={selectStyle} aria-label="내 언어">
            {TARGET_LANGS.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
          <span style={{ color:C.textMuted, fontSize:13, flexShrink:0 }}>→</span>
          <select value={targetLang} onChange={e => setTargetLang(e.target.value)} style={selectStyle} aria-label="연습할 언어">
            {TARGET_LANGS.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
        </div>
        <div style={inputBox}>
          <textarea
            value={topic} onChange={e => keys.handleChange(e, setTopic)}
            placeholder="예: 일본 편의점에서 물건 사기" rows={1}
            enterKeyHint={enterSend ? "send" : "enter"}
            style={textareaStyle}
            onKeyDown={keys.onKeyDown} onKeyUp={keys.onKeyUp}
          />
          <button onClick={() => handleGenerate()} disabled={sendDisabled} aria-label="만들기" style={sendBtn(sendDisabled)}>
            {loading ? <Spinner size={14} color="#fff"/> : <ArrowUp size={19} strokeWidth={2.6} />}
          </button>
        </div>
      </div>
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
    const t = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(t);
  }, [confirmClear]);

  const favorites = history.filter(h => favSet.has(h.timestamp));
  // 객체 대신 timestamp 로 선택 → '짧게' 등으로 갱신된 최신 내용이 보임
  const selected = selectedTs != null ? history.find(h => h.timestamp === selectedTs) : null;

  if (selected) {
    const isFav = favSet.has(selected.timestamp);
    return (
      <div className="madi-scroll" style={{ height:"100%", padding:"12px 14px calc(20px + env(safe-area-inset-bottom))" }}>
        <div style={{ display:"flex", gap:8, marginBottom:14, alignItems:"center" }}>
          <button onClick={() => setSelectedTs(null)} style={smallBtn}><ChevronLeft size={14} /> 목록</button>
          <button onClick={() => onReuse(selected)} style={{ ...smallBtn, color:C.accentInk, background:C.accentSoft, borderColor:C.borderActive }}>번역 탭에서 열기</button>
          <button onClick={() => toggleFavorite(selected)} style={{ ...smallBtn, marginLeft:"auto", color: isFav ? C.star : C.textSub }}>
            <Star size={13} fill={isFav ? "currentColor" : "none"} /> {isFav ? "저장됨" : "즐겨찾기"}
          </button>
        </div>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:8 }}>{selected.dateStr}</div>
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
          {[{ id:"all", label:`전체 ${history.length}` }, { id:"favorites", label:`즐겨찾기 ${favorites.length}` }].map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} style={{ flex:1, padding:"8px 0", border:"none", borderRadius:11, fontSize:13, cursor:"pointer", background: activeTab === t.id ? C.surface2 : "transparent", color: activeTab === t.id ? C.text : C.textSub, fontWeight: activeTab === t.id ? 700 : 500, boxShadow: activeTab === t.id ? "var(--shadow)" : "none" }}>{t.label}</button>
          ))}
        </div>
      </div>
      <div className="madi-scroll" style={{ flex:1, padding:"10px 14px calc(20px + env(safe-area-inset-bottom))" }}>
        {displayList.length === 0 ? (
          <div style={{ display:"flex", flexDirection:"column", alignItems:"center", textAlign:"center", color:C.textSub, fontSize:14, marginTop:48, gap:12 }}>
            <Mascot size={64} className="madi-float" />
            {activeTab === "favorites" ? "즐겨찾기한 번역이 없어요" : "번역 기록이 없어요"}
            {activeTab === "favorites" && <div style={{ fontSize:12, color:C.textMuted, marginTop:-6 }}>번역 결과에서 ☆을 눌러 추가해보세요</div>}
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
                  {confirmClear ? `한 번 더 누르면 ${nonFavCount}개 삭제` : "기록 삭제 (즐겨찾기 제외)"}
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
                        <div style={{ fontSize:11, color:C.textMuted, marginTop:4 }}>{item.dateStr}</div>
                      </div>
                      <button onClick={e => { e.stopPropagation(); toggleFavorite(item); }} aria-label="즐겨찾기" style={{ ...iconBtnStyle, color: isFav ? C.star : C.textMuted }}>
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

const SYNC_TEXT = {
  off_redis: "아직 꺼져 있어요. Vercel에서 Upstash Redis를 연결하면 켜져요.",
  off_passcode: "Redis는 연결됐어요. 기록을 지키려고 APP_PASSCODE(비밀번호)도 정해야 켜져요.",
  idle: "다른 기기와 기록을 맞추고 있어요.",
  syncing: "동기화 중…",
  ok: "동기화됨",
  error: "동기화하지 못했어요. 잠시 후 다시 시도해요.",
};

function SettingsSheet({ settings, setSettings, sync, onSyncNow, onClose }) {
  const set = (k) => (v) => setSettings(s => ({ ...s, [k]: v }));
  const syncKey = sync.status === "off" ? `off_${sync.reason || "redis"}` : sync.status;
  return (
    <div style={{ position:"absolute", inset:0, zIndex:200, display:"flex", flexDirection:"column", justifyContent:"flex-end" }}>
      <div onClick={onClose} style={{ position:"absolute", inset:0, background:"rgba(10,6,30,0.35)", animation:"fadeIn 0.2s ease" }} />
      <div role="dialog" aria-label="설정" style={{ position:"relative", background:C.sheet, ...blur(30), borderRadius:"28px 28px 0 0", border:`1px solid ${C.border}`, borderBottom:"none", padding:"10px 20px calc(20px + env(safe-area-inset-bottom))", animation:"sheetUp 0.32s cubic-bezier(0.22,1,0.36,1)", maxHeight:"85%", overflowY:"auto" }}>
        <div style={{ width:40, height:5, borderRadius:999, background:C.border, margin:"0 auto 10px" }} />
        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:4 }}>
          <Mascot size={30} />
          <div style={{ fontSize:19, fontWeight:800, flex:1 }}>설정</div>
          <button onClick={onClose} aria-label="닫기" style={{ ...iconBtnStyle, background:C.surface2, borderRadius:"50%", color:C.textSub }}><X size={17} /></button>
        </div>

        <SettingRow title="화면" column>
          <Segmented value={settings.theme} onChange={set("theme")} options={[{ id:"auto", label:"자동" }, { id:"light", label:"☀️ 라이트" }, { id:"dark", label:"🌙 다크" }]} />
        </SettingRow>
        <SettingRow title="엔터로 바로 번역" sub={settings.enterSend ? "키보드의 보내기(엔터)를 누르면 번역해요. 줄바꿈은 Shift+엔터." : "엔터는 줄바꿈이에요. ↑ 버튼으로 번역해요."}>
          <Toggle on={settings.enterSend} onChange={set("enterSend")} label="엔터로 바로 번역" />
        </SettingRow>
        <SettingRow title="읽어주는 목소리" sub="Gemini 목소리가 더 자연스러워요. 무료 한도를 넘거나 오류가 나면 기기 목소리로 읽어요." column>
          <Segmented value={settings.voice} onChange={set("voice")} options={[{ id:"gemini", label:"✨ Gemini" }, { id:"device", label:"📱 기기" }]} />
        </SettingRow>
        <SettingRow title="기기 간 동기화" sub={SYNC_TEXT[syncKey] || ""}>
          {sync.status !== "off" && (
            <button onClick={onSyncNow} disabled={sync.status === "syncing"} style={{ ...smallBtn, color:C.accentInk, background:C.accentSoft, borderColor:C.borderActive }}>
              <RefreshCw size={13} style={{ animation: sync.status === "syncing" ? "spin 0.8s linear infinite" : "none" }} /> 지금
            </button>
          )}
        </SettingRow>
        <div style={{ fontSize:11, color:C.textMuted, marginTop:14, textAlign:"center" }}>마디 MADI · 이 설정은 이 기기에만 저장돼요</div>
      </div>
    </div>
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
  const [settings,      setSettings]      = useState(DEFAULT_SETTINGS);
  const [sync,          setSync]          = useState({ status: "idle" });

  useViewportFit();
  useTheme(settings.theme);
  prefs.voice = settings.voice;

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
    setHistory(h => h.map(x => x.timestamp === item.timestamp ? item : x));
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
    { id:"translate", label:"바로번역", Icon:Languages },
    { id:"script",    label:"대화연습", Icon:MessagesSquare },
  ];

  const headerBtn = { height:36, borderRadius:999, border:`1px solid ${C.border}`, background:C.surface2, color:C.text, cursor:"pointer", display:"inline-flex", alignItems:"center", justifyContent:"center", gap:5, fontSize:13, fontWeight:700, boxShadow:"var(--shadow)" };

  return (
    <>
    <Backdrop />
    <div className="madi-scrim" aria-hidden />
    <div className="madi-root">

      {/* 헤더: 흐림 효과 없이 (아이폰에서 글자가 번져 보이던 문제) */}
      <div style={{ display:"flex", alignItems:"center", gap:8, padding:"calc(env(safe-area-inset-top) + 10px) 14px 8px 16px", flexShrink:0 }}>
        <Mascot size={30} />
        <span style={{ fontSize:22, fontWeight:800, letterSpacing:"-0.6px" }}>마디</span>
        <div style={{ marginLeft:"auto", display:"flex", gap:8 }}>
          {history.length > 0 && (
            <button onClick={() => setShowHistory(true)} aria-label="번역 기록" style={{ ...headerBtn, padding:"0 12px" }}>
              <Clock size={15} strokeWidth={2.2} /> {history.length}
              {favTimestamps.length > 0 && <span style={{ color:C.star, display:"inline-flex", alignItems:"center", gap:2 }}><Star size={12} fill="currentColor" strokeWidth={0} />{favTimestamps.length}</span>}
            </button>
          )}
          <button onClick={() => setShowSettings(true)} aria-label="설정" style={{ ...headerBtn, width:36 }}>
            <Settings size={17} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div style={{ flex:1, minHeight:0, overflow:"hidden", display:"flex", flexDirection:"column" }}>
        {/* display:none 으로 탭 전환 시 상태 유지 */}
        <div style={{ flex:1, minHeight:0, overflow:"hidden", display: tab === "translate" ? "flex" : "none", flexDirection:"column" }}>
          <TranslateTab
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
            <button onClick={() => setShowHistory(false)} style={{ ...smallBtn, color:C.text }}><ChevronLeft size={14} /> 닫기</button>
            <span style={{ fontSize:18, fontWeight:800 }}>번역 기록</span>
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
