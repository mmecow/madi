"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Copy, Check, Volume2, Minimize2, Star, X, RotateCw } from "lucide-react";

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

// 음성 인식/합성에는 "ko" 보다 "ko-KR" 같은 지역 코드가 훨씬 안정적
const LOCALES = { ko:"ko-KR", en:"en-US", ja:"ja-JP", zh:"zh-CN", es:"es-ES", fr:"fr-FR", de:"de-DE", th:"th-TH", vi:"vi-VN" };

const TONES = [
  { id: "polite",    label: "공손하게" },
  { id: "casual",    label: "친구에게" },
  { id: "formal",    label: "격식체" },
  { id: "message",   label: "친구메세지" },
  { id: "groupchat", label: "그룹채팅" },
];

const HISTORY_LIMIT = 50; // 즐겨찾기는 이 제한과 별개로 항상 보존

const C = {
  bg: "#111112", surface: "#1c1c1e", surface2: "#242426",
  border: "#2a2a2c", borderActive: "#4a4a4e",
  text: "#f2f2f7", textSub: "#8e8e93", textMuted: "#5a5a5e",
  tag: "#242426", tagActive: "#333336",
  danger: "#d06070", dangerBg: "#1a1014", dangerBorder: "#3d2028",
  star: "#e6a817",
};
const font = "'Inter','Apple SD Gothic Neo','Noto Sans KR',sans-serif";
const globalCSS = `@keyframes spin{to{transform:rotate(360deg)}}@keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
button:disabled{opacity:.6}`;

// ─── STORAGE ─────────────────────────────────────────────────────
// 기록·즐겨찾기·커스텀 톤은 이 기기의 브라우저(localStorage)에 저장돼요.
const STORAGE_KEY = "madi_state_v1";
const storage = {
  async get() {
    try { const v = window.localStorage?.getItem(STORAGE_KEY); return v ? JSON.parse(v) : null; } catch (e) {}
    return null;
  },
  async set(obj) {
    try { window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(obj)); } catch (e) {}
  },
};

function useDebouncedStorage(state, ready) {
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { storage.set(state); }, 500);
    return () => clearTimeout(t);
  }, [state, ready]);
}

// ─── API ─────────────────────────────────────────────────────────
// 번역 요청은 우리 서버 함수(/api/translate)로 보내고, 거기서 Gemini를 호출해요.
// API 키는 서버(Cloudflare 환경변수)에만 있고 브라우저에는 오지 않아요.
export const PASSCODE_KEY = "madi_passcode";
export const getPasscode = () => { try { return window.localStorage?.getItem(PASSCODE_KEY) || ""; } catch (e) { return ""; } };

function friendlyError(status, msg = "") {
  if (status === 401) {
    window.dispatchEvent(new Event("madi:passcode-required"));
    return "비밀번호가 필요해요.";
  }
  if (status === 429) return msg || "오늘 무료 사용량을 다 썼거나 요청이 너무 많아요. 잠시 후 다시 시도해주세요.";
  if (status === 529 || status === 503) return "서버가 바빠요. 잠시 후 다시 시도해주세요.";
  if (status === 413) return "문장이 너무 길어요. 나눠서 시도해주세요.";
  return msg || `알 수 없는 오류 (HTTP ${status})`;
}

async function callAPI(prompt, max_tokens = 1500, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res, data;
  try {
    res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Madi-Passcode": getPasscode() },
      body: JSON.stringify({ prompt, max_tokens }),
      signal: ctrl.signal,
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    if (e.name === "AbortError") throw new Error("응답이 너무 오래 걸려요. 다시 시도해주세요.");
    throw new Error("네트워크 연결을 확인해주세요.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok || data?.error) throw new Error(friendlyError(res.status, data?.error || ""));
  return { text: data?.text || "", truncated: !!data?.truncated };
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

function speak(text, lang) {
  const s = window.speechSynthesis;
  if (!s || !text) return false;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LOCALES[lang] || lang;
  u.rate = 0.92;

  let done = false;
  const go = () => {
    if (done) return; done = true;
    const v = getBestVoice(lang);
    if (v) u.voice = v;
    s.speak(u);
  };
  if (s.getVoices().length) go();
  else {
    // 음성 목록이 늦게 로드되는 브라우저 대비 (iOS 등은 이벤트가 안 오기도 함 → 타임아웃으로 그냥 재생)
    s.addEventListener?.("voiceschanged", go, { once: true });
    setTimeout(go, 600);
  }
  return true;
}

// ─── SHARED COMPONENTS ───────────────────────────────────────────
function Spinner({ size = 14, color = C.textSub }) {
  return <span style={{ display:"inline-block", width:size, height:size, border:"2px solid transparent", borderTopColor:color, borderRightColor:color, borderRadius:"50%", animation:"spin 0.7s linear infinite", verticalAlign:"middle" }} />;
}

const iconBtnStyle = {
  width: 32, height: 32, borderRadius: 7, border: "none",
  background: "none", cursor: "pointer", display: "flex", alignItems: "center",
  justifyContent: "center", flexShrink: 0, padding: 0,
};

function CopyBtn({ text }) {
  const [state, setState] = useState("idle");
  const onClick = async () => {
    const ok = await copyText(text);
    setState(ok ? "ok" : "fail");
    setTimeout(() => setState("idle"), 1500);
  };
  return (
    <button onClick={onClick} title={state === "fail" ? "복사 실패" : "복사"} style={{ ...iconBtnStyle, color: state === "ok" ? C.text : state === "fail" ? C.danger : C.textMuted }}>
      {state === "ok" ? <Check size={18} strokeWidth={2} /> : state === "fail" ? <X size={18} /> : <Copy size={18} strokeWidth={1.5} />}
    </button>
  );
}

function PlayBtn({ text, lang }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  if (!supported) return null;
  return (
    <button onClick={() => speak(text, lang)} title="듣기" style={{ ...iconBtnStyle, color: C.textMuted }}>
      <Volume2 size={18} strokeWidth={1.5} />
    </button>
  );
}

function StarBtn({ active, onToggle }) {
  return (
    <button onClick={onToggle} title={active ? "즐겨찾기 해제" : "즐겨찾기"} style={{ ...iconBtnStyle, color: active ? C.star : C.textMuted }}>
      <Star size={18} strokeWidth={1.5} fill={active ? C.star : "none"} />
    </button>
  );
}

function Card({ children }) {
  return <div style={{ background:C.surface, borderRadius:10, border:`1px solid ${C.border}`, padding:"12px 14px" }}>{children}</div>;
}

function SectionLabel({ children }) {
  return <div style={{ fontSize:10, fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:C.textMuted, marginBottom:8, fontFamily:font }}>{children}</div>;
}

function ErrorBox({ message, onRetry }) {
  return (
    <div style={{ background:C.dangerBg, border:`1px solid ${C.dangerBorder}`, borderRadius:8, padding:"10px 12px", display:"flex", alignItems:"center", gap:8 }}>
      <div style={{ color:C.danger, fontSize:12, flex:1 }}>⚠️ {message}</div>
      {onRetry && <button onClick={onRetry} style={{ ...smallBtn, color:C.text }}><RotateCw size={11} /> 다시 시도</button>}
    </div>
  );
}

function Notice({ message, onClose }) {
  if (!message) return null;
  return (
    <div style={{ background:C.surface2, border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 10px", marginBottom:7, display:"flex", alignItems:"center", gap:8, fontSize:12, color:C.textSub }}>
      <span style={{ flex:1 }}>{message}</span>
      <button onClick={onClose} style={{ ...iconBtnStyle, width:20, height:20, color:C.textMuted }}><X size={14} /></button>
    </div>
  );
}

const selectStyle = { background:C.tag, border:`1px solid ${C.border}`, borderRadius:6, color:C.textSub, fontSize:12, padding:"5px 7px", fontFamily:font, cursor:"pointer", flexShrink:0, outline:"none" };
const chipStyle   = { padding:"5px 10px", borderRadius:6, cursor:"pointer", fontSize:12, fontFamily:font, whiteSpace:"nowrap", flexShrink:0 };
const smallBtn    = { padding:"3px 9px", borderRadius:5, border:`1px solid ${C.border}`, background:C.tag, color:C.textSub, fontSize:11, fontFamily:font, cursor:"pointer", display:"inline-flex", alignItems:"center", gap:4 };
const sendBtn = (disabled) => ({ width:32, height:32, borderRadius:"50%", border:"none", background: disabled ? C.surface2 : C.text, color: disabled ? C.textMuted : C.bg, fontSize:14, cursor: disabled ? "not-allowed" : "pointer", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 });

// 한글 IME 조합 중 Enter는 무시 (조합 중 전송되며 마지막 글자가 잘리는 문제 방지)
const isSubmitKey = (e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing;

// ─── TRANSLATE RESULT VIEW (번역 탭 & 기록 상세 공용) ─────────────
function ResultView({ r, headerExtra }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:8, animation:"fadeIn 0.25s ease" }}>
      <Card>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
          <SectionLabel>번역{r.detectedLang ? ` · ${r.detectedLang} →` : ""}</SectionLabel>
          <div style={{ display:"flex", gap:4, alignItems:"center" }}>
            {headerExtra}
            <CopyBtn text={r.translation} />
          </div>
        </div>
        <div style={{ fontSize:17, fontWeight:600, lineHeight:1.5, marginBottom:4, wordBreak:"break-word" }}>{r.translation}</div>
        {r.romanization && <div style={{ fontSize:12, color:C.textSub, marginBottom:6 }}>{r.romanization}</div>}
        <PlayBtn text={r.translation} lang={r.targetLang} />
      </Card>

      {r.replies?.length > 0 && (
        <Card>
          <SectionLabel>예상 답변</SectionLabel>
          <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
            {r.replies.map((rep, i) => (
              <div key={i} style={{ background:C.bg, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.border}` }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:8 }}>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:14, marginBottom:2, lineHeight:1.45 }}>{rep.text}</div>
                    <div style={{ fontSize:11, color:C.textSub, marginBottom:2 }}>{rep.romanization}</div>
                    <div style={{ fontSize:11, color:C.textMuted }}>{rep.meaning}</div>
                  </div>
                  <div style={{ display:"flex", gap:4, flexShrink:0 }}>
                    <CopyBtn text={rep.text} />
                    <PlayBtn text={rep.text} lang={r.targetLang} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {r.vocabulary?.length > 0 && (
        <Card>
          <SectionLabel>단어 · 표현</SectionLabel>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
            {r.vocabulary.map((v, i) => (
              <button key={i} onClick={() => speak(v.word, r.targetLang)} title="듣기" style={{ background:C.bg, borderRadius:8, padding:"9px 11px", border:`1px solid ${C.border}`, textAlign:"left", cursor:"pointer", fontFamily:font, color:C.text }}>
                <div style={{ fontSize:13, fontWeight:600, marginBottom:1 }}>{v.word}</div>
                <div style={{ fontSize:10, color:C.textSub, marginBottom:3 }}>{v.romanization}</div>
                <div style={{ fontSize:11, color:C.textMuted, lineHeight:1.4 }}>{v.meaning}</div>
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
function TranslateTab({ addToHistory, updateHistoryItem, pendingLoad, setPendingLoad, customTones, setCustomTones, favSet, toggleFavorite }) {
  const [inputText,   setInputText]   = useState("");
  const [sourceLang,  setSourceLang]  = useState("auto");
  const [targetLang,  setTargetLang]  = useState("en");
  const [tone,        setTone]        = useState("polite");
  const [result,      setResult]      = useState(null);
  const [error,       setError]       = useState(null);
  const [loading,     setLoading]     = useState(false);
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

  // 기록에서 "다시 번역" 눌렀을 때
  useEffect(() => {
    if (!pendingLoad) return;
    setInputText(pendingLoad.inputText || "");
    setTargetLang(pendingLoad.targetLang || "en");
    setTone(allTones.some(t => t.id === pendingLoad.tone) ? pendingLoad.tone : "polite");
    setResult(pendingLoad);
    setError(null);
    setPendingLoad(null);
  }, [pendingLoad]); // eslint-disable-line

  const runTranslate = async (req) => {
    lastReqRef.current = req;
    setLoading(true); setError(null); setResult(null);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });

    const toneLabel = allTones.find(t => t.id === req.tone)?.label || "공손하게";
    const srcLine = req.sourceLang === "auto"
      ? "Detect the input language."
      : `Input language: ${langName(req.sourceLang)}.`;

    const T = langName(req.targetLang);
    const prompt = `You are a translator for the language-learning app "마디".
${srcLine}
Target language: ${T} (${req.targetLang}). Tone/situation: "${toneLabel}".
Input: ${JSON.stringify(req.inputText)}

Fill every field exactly as described:
- "t": the input translated into ${T}.
- "r": pronunciation of "t" written in the INPUT language's script (e.g. Hangul for Korean input).
- "rp": exactly 3 natural replies the other person might say back after hearing "t". The other person speaks ${T}, so every "rp[].t" MUST be written in ${T}. "rp[].r" = its pronunciation in the input language's script. "rp[].m" = its meaning in the input language.
- "v": exactly 4 useful words or expressions taken from "t" (so they are ${T}, never from the input). "v[].w" = the ${T} word or expression. "v[].r" = its pronunciation in the input language's script. "v[].m" = its meaning in the input language.
- "dl": detected input language name written in Korean (e.g. "한국어", "영어"). "dlc": its ISO 639-1 code.
Only the "r" and "m" fields use the input language. "t", "rp[].t" and "v[].w" are always ${T}.
Respond with ONLY one JSON object, no markdown, no explanation.

{"dl":"","dlc":"","t":"<${T} translation>","r":"","rp":[{"t":"<reply in ${T}>","r":"","m":""}],"v":[{"w":"<${T} word from t>","r":"","m":""}]}`;

    // 모델이 예상 답변·단어를 입력 언어(주로 한국어)로 잘못 쓰면 한 번 더 요청
    const hasHangul = (x) => /[가-힣ㄱ-ㆎ]/.test(x || "");
    const wrongLang = (p) => req.targetLang !== "ko" && (
      hasHangul(p.t) ||
      (p.rp || []).some(x => hasHangul(x?.t)) ||
      (p.v  || []).some(x => hasHangul(x?.w))
    );

    try {
      let p = await askJSON(prompt, 1500);
      if (wrongLang(p)) {
        const retry = `IMPORTANT: your previous answer wrote Korean in "t", "rp[].t" or "v[].w". Those fields must be ${T} only.\n\n` + prompt;
        const p2 = await askJSON(retry, 1500).catch(() => null);
        if (p2?.t && !wrongLang(p2)) p = p2;
      }
      if (!p.t) throw new Error("번역 결과가 비어 있어요.");
      const ts = Date.now();
      const mapped = {
        detectedLang: p.dl, detectedLangCode: p.dlc,
        translation: p.t, romanization: p.r,
        replies:    (p.rp || []).filter(x => x?.t).map(x => ({ text:x.t, romanization:x.r, meaning:x.m })),
        vocabulary: (p.v  || []).filter(x => x?.w).map(x => ({ word:x.w, meaning:x.m, romanization:x.r })),
        inputText: req.inputText, targetLang: req.targetLang, sourceLang: req.sourceLang, tone: req.tone,
        timestamp: ts,
        dateStr: new Date(ts).toLocaleString("ko-KR", { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" }),
      };
      setResult(mapped);
      addToHistory(mapped);
      setInputText("");
    } catch (e) {
      setError(e.message || "번역에 실패했어요.");
    } finally {
      setLoading(false);
    }
  };

  const handleTranslate = () => {
    const text = inputText.trim();
    if (!text || loading) return;
    runTranslate({ inputText: text, sourceLang, targetLang, tone });
  };

  const handleShorten = async () => {
    if (!result?.translation || shortenLoad) return;
    setShortenLoad(true);
    const toneLabel = allTones.find(t => t.id === result.tone)?.label || "";
    const prompt = `Make this ${langName(result.targetLang)} text shorter and more concise while keeping the meaning and tone ("${toneLabel}").
Text: ${JSON.stringify(result.translation)}
"r" = pronunciation written in the script of ${result.detectedLang || "Korean"}.
Respond with ONLY JSON: {"t":"<shorter text>","r":"<pronunciation>"}`;
    try {
      const p = await askJSON(prompt, 400);
      if (!p.t) throw new Error("빈 응답");
      const updated = { ...result, translation: p.t, romanization: p.r };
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

  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      <div ref={scrollRef} style={{ flex:1, overflowY:"auto", padding:"12px 16px 16px" }}>
        {!result && !loading && !error && (
          <div style={{ textAlign:"center", color:C.textMuted, fontSize:13, marginTop:48, lineHeight:1.6 }}>
            아래에 문장을 입력하고<br />↑ 버튼을 눌러보세요
          </div>
        )}
        {loading && (
          <div style={{ textAlign:"center", color:C.textSub, fontSize:13, marginTop:48 }}>
            <Spinner size={20} /><span style={{ marginTop:10, display:"block" }}>번역 중...</span>
          </div>
        )}
        {error && !loading && <ErrorBox message={error} onRetry={() => lastReqRef.current && runTranslate(lastReqRef.current)} />}
        {result && !loading && (
          <ResultView
            r={result}
            headerExtra={<>
              <button onClick={handleShorten} disabled={shortenLoad} title="짧게 다듬기" style={{ ...iconBtnStyle, color: C.textMuted }}>
                {shortenLoad ? <Spinner size={12} color={C.textMuted}/> : <Minimize2 size={18} strokeWidth={1.5} />}
              </button>
              <StarBtn active={isFav} onToggle={() => toggleFavorite(result)} />
            </>}
          />
        )}
      </div>

      {/* 하단 입력 영역 */}
      <div style={{ borderTop:`1px solid ${C.border}`, background:C.bg, padding:"8px 12px 10px" }}>
        <Notice message={notice} onClose={() => setNotice("")} />

        {/* 톤 */}
        <div style={{ display:"flex", gap:5, marginBottom:7, overflowX:"auto", alignItems:"center" }}>
          {allTones.map(t => {
            const active = tone === t.id;
            const custom = t.id.startsWith("custom_");
            return (
              <span key={t.id} style={{ display:"inline-flex", flexShrink:0, alignItems:"center", borderRadius:6, border:`1px solid ${active ? C.borderActive : C.border}`, background: active ? C.tagActive : C.tag }}>
                <button onClick={() => setTone(t.id)} style={{ ...chipStyle, border:"none", background:"none", fontWeight: active ? 600 : 400, color: active ? C.text : C.textSub, paddingRight: custom && active ? 4 : 10 }}>{t.label}</button>
                {custom && active && (
                  <button onClick={() => removeCustomTone(t.id)} title="삭제" style={{ border:"none", background:"none", color:C.textMuted, cursor:"pointer", padding:"0 7px 0 0", display:"flex" }}><X size={12} /></button>
                )}
              </span>
            );
          })}
          <button onClick={() => setShowAddTone(v => !v)} title="상황 추가" style={{ ...chipStyle, border:`1px solid ${showAddTone ? C.borderActive : C.border}`, background: showAddTone ? C.tagActive : C.tag, color:C.textSub }}>+</button>
        </div>
        {showAddTone && (
          <div style={{ display:"flex", gap:6, marginBottom:7, alignItems:"center" }}>
            <input
              autoFocus value={newToneName} onChange={e => setNewToneName(e.target.value)}
              placeholder="상황 직접 입력 (예: 비즈니스 이메일)" maxLength={30}
              style={{ flex:1, background:C.surface, border:`1px solid ${C.borderActive}`, borderRadius:6, color:C.text, fontSize:13, padding:"6px 9px", fontFamily:font, outline:"none" }}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) addCustomTone(); }}
            />
            <button onClick={addCustomTone} style={{ ...smallBtn, padding:"6px 10px" }}>추가</button>
          </div>
        )}

        {/* 언어 */}
        <div style={{ display:"flex", gap:6, marginBottom:7, alignItems:"center" }}>
          <select value={sourceLang} onChange={e => setSourceLang(e.target.value)} style={selectStyle}>
            {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
          <button onClick={swapLangs} disabled={sourceLang === "auto"} title="언어 바꾸기" style={{ border:"none", background:"none", color:C.textMuted, fontSize:13, cursor: sourceLang === "auto" ? "default" : "pointer", padding:"0 2px" }}>⇄</button>
          <select value={targetLang} onChange={e => setTargetLang(e.target.value)} style={selectStyle}>
            {TARGET_LANGS.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
        </div>

        {/* 입력창 */}
        <div style={{ display:"flex", alignItems:"flex-end", gap:8, background:C.surface, borderRadius:12, border:`1px solid ${C.border}`, padding:"8px 10px" }}>
          <textarea
            ref={textareaRef} value={inputText} onChange={e => setInputText(e.target.value)}
            placeholder="번역할 문장 입력..." rows={1}
            style={{ flex:1, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:16, lineHeight:1.5, resize:"none", fontFamily:font, minHeight:24, maxHeight:120, overflowY:"auto" }}
            onKeyDown={e => { if (isSubmitKey(e)) { e.preventDefault(); handleTranslate(); } }}
          />
          <div style={{ display:"flex", gap:6, alignItems:"center", flexShrink:0 }}>
            {voice.supported && (
              <button
                onClick={voice.listening ? voice.stop : () => voice.start(sourceLang === "auto" ? "ko" : sourceLang)}
                title={sourceLang === "auto" ? "음성 입력 (한국어)" : "음성 입력"}
                style={{ width:32, height:32, borderRadius:"50%", border:`1px solid ${voice.listening ? "#c06060" : C.border}`, background: voice.listening ? "#2a1818" : C.tag, color: voice.listening ? "#e06070" : C.textSub, fontSize:15, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>
                {voice.listening ? "⏹" : "🎙"}
              </button>
            )}
            <button onClick={handleTranslate} disabled={sendDisabled} style={sendBtn(sendDisabled)}>
              {loading ? <Spinner size={13} color={C.textMuted}/> : "↑"}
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
    <div style={{ display:"flex", flexDirection:isA ? "row" : "row-reverse", gap:8, alignItems:"flex-end" }}>
      <div style={{ fontSize:10, fontWeight:700, color:C.textMuted, minWidth:14, textAlign:"center", paddingBottom:2 }}>{line.speaker}</div>
      <div style={{ maxWidth:"80%", background:isA ? C.surface : C.surface2, borderRadius:isA ? "12px 12px 12px 4px" : "12px 12px 4px 12px", border:`1px solid ${C.border}`, padding:"10px 12px" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:8 }}>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:14, color:C.text, marginBottom:3, lineHeight:1.45 }}>{line.target}</div>
            <div style={{ fontSize:11, color:C.textSub, marginBottom:2 }}>{line.rom}</div>
            <div style={{ fontSize:11, color:C.textMuted }}>{line.meaning}</div>
          </div>
          <div style={{ display:"flex", gap:4, flexShrink:0 }}>
            <CopyBtn text={line.target} />
            <PlayBtn text={line.target} lang={targetLang} />
          </div>
        </div>
      </div>
    </div>
  );
}

const normalizeLines = (arr) => (Array.isArray(arr) ? arr : [])
  .filter(l => l && l.target)
  .map(l => ({ speaker: l.speaker === "B" ? "B" : "A", target: l.target, rom: l.rom || "", meaning: l.meaning || "" }));

function ScriptTab() {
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
- "rom" = pronunciation of the line written in ${langName(sourceLang)} script.
- "meaning" = translation in ${langName(sourceLang)}.
- "title" = short title in ${langName(sourceLang)}.
Respond with ONLY JSON: {"title":"","lines":[{"speaker":"A","target":"","rom":"","meaning":""}]}`;
    try {
      const p = await askJSON(prompt, 2000);
      const lines = normalizeLines(p.lines);
      if (!lines.length) throw new Error("스크립트가 비어 있어요.");
      setScript({ title: p.title || t, lines, sourceLang, targetLang, topic: t });
      setTopic("");
    } catch (e) {
      setError(e.message || "생성에 실패했어요.");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = () => {
    const t = topic.trim();
    if (!t || loading) return;
    generate(t);
  };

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
- "rom" = pronunciation written in ${langName(sl)} script. "meaning" = translation in ${langName(sl)}.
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
      <div style={{ flex:1, overflowY:"auto", padding:"12px 16px 16px" }}>
        {!script && !loading && !error && (
          <div style={{ textAlign:"center", color:C.textMuted, fontSize:13, marginTop:48, lineHeight:1.6 }}>
            어떤 상황의 스크립트를 원하는지<br />아래에 입력해보세요
          </div>
        )}
        {loading && (
          <div style={{ textAlign:"center", color:C.textSub, fontSize:13, marginTop:48 }}>
            <Spinner size={20}/><span style={{ marginTop:10, display:"block" }}>스크립트 생성 중...</span>
          </div>
        )}
        {error && !loading && <ErrorBox message={error} onRetry={() => lastTopicRef.current && generate(lastTopicRef.current)} />}
        {script && !loading && (
          <div style={{ animation:"fadeIn 0.25s ease" }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14 }}>
              <div style={{ fontSize:14, fontWeight:600, color:C.text, flex:1 }}>{script.title}</div>
              <CopyBtn text={script.lines.map(l => `${l.speaker}: ${l.target}\n   ${l.meaning}`).join("\n")} />
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              {script.lines.map((line, i) => <ScriptLine key={i} line={line} targetLang={script.targetLang} />)}
            </div>
            <div ref={bottomRef} style={{ marginTop:16, display:"flex", flexDirection:"column", alignItems:"center", gap:8 }}>
              {moreError && <div style={{ color:C.danger, fontSize:12 }}>⚠️ {moreError}</div>}
              <button onClick={handleLoadMore} disabled={moreLoading} style={{
                display:"flex", alignItems:"center", gap:6, padding:"8px 18px", borderRadius:8, border:`1px solid ${C.border}`,
                background: moreLoading ? C.surface2 : C.surface, color: moreLoading ? C.textMuted : C.textSub,
                fontSize:12, fontFamily:font, cursor: moreLoading ? "not-allowed" : "pointer",
              }}>
                {moreLoading ? <><Spinner size={11} color={C.textMuted}/> 생성 중...</> : "↓ 다음 대화 이어보기"}
              </button>
            </div>
          </div>
        )}
      </div>
      <div style={{ borderTop:`1px solid ${C.border}`, background:C.bg, padding:"8px 12px 10px" }}>
        <div style={{ display:"flex", gap:6, marginBottom:7, alignItems:"center" }}>
          <select value={sourceLang} onChange={e => setSourceLang(e.target.value)} style={selectStyle}>
            {TARGET_LANGS.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
          <span style={{ color:C.textMuted, fontSize:13, flexShrink:0 }}>→</span>
          <select value={targetLang} onChange={e => setTargetLang(e.target.value)} style={selectStyle}>
            {TARGET_LANGS.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
          </select>
        </div>
        <div style={{ display:"flex", alignItems:"flex-end", gap:8, background:C.surface, borderRadius:12, border:`1px solid ${C.border}`, padding:"8px 10px" }}>
          <textarea
            value={topic} onChange={e => setTopic(e.target.value)}
            placeholder="예: 일본 편의점에서 물건 사기, 프랑스 레스토랑 예약..." rows={1}
            style={{ flex:1, background:"transparent", border:"none", outline:"none", color:C.text, fontSize:16, lineHeight:1.5, resize:"none", fontFamily:font, minHeight:24, maxHeight:120 }}
            onKeyDown={e => { if (isSubmitKey(e)) { e.preventDefault(); handleGenerate(); } }}
          />
          <button onClick={handleGenerate} disabled={sendDisabled} style={sendBtn(sendDisabled)}>
            {loading ? <Spinner size={13} color={C.textMuted}/> : "↑"}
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
      <div style={{ height:"100%", overflowY:"auto", padding:"12px 16px" }}>
        <div style={{ display:"flex", gap:8, marginBottom:14, alignItems:"center" }}>
          <button onClick={() => setSelectedTs(null)} style={smallBtn}>← 목록</button>
          <button onClick={() => onReuse(selected)} style={{ ...smallBtn, color:C.text, borderColor:C.borderActive }}>↩ 번역 탭에서 열기</button>
          <button onClick={() => toggleFavorite(selected)} style={{ ...smallBtn, marginLeft:"auto", color: isFav ? C.star : C.textMuted, borderColor: isFav ? "#6b4f10" : C.border, background: isFav ? "#2a2010" : C.tag }}>
            {isFav ? "★ 저장됨" : "☆ 즐겨찾기"}
          </button>
        </div>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:8 }}>{selected.dateStr}</div>
        <div style={{ fontSize:13, color:C.textSub, marginBottom:12, background:C.surface, borderRadius:8, padding:"10px 12px", border:`1px solid ${C.border}` }}>{selected.inputText}</div>
        <ResultView r={selected} />
      </div>
    );
  }

  const displayList = activeTab === "favorites" ? favorites : history;
  const nonFavCount = history.length - favorites.length;

  return (
    <div style={{ height:"100%", display:"flex", flexDirection:"column" }}>
      <div style={{ display:"flex", borderBottom:`1px solid ${C.border}`, flexShrink:0 }}>
        {[{ id:"all", label:`전체 ${history.length}` }, { id:"favorites", label:`★ 즐겨찾기 ${favorites.length}` }].map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)} style={{ flex:1, padding:"10px 0", border:"none", background:"transparent", fontFamily:font, fontSize:12, cursor:"pointer", color: activeTab === t.id ? C.text : C.textMuted, fontWeight: activeTab === t.id ? 600 : 400, borderBottom:`2px solid ${activeTab === t.id ? C.text : "transparent"}` }}>{t.label}</button>
        ))}
      </div>
      <div style={{ flex:1, overflowY:"auto", padding:"12px 16px" }}>
        {displayList.length === 0 ? (
          <div style={{ textAlign:"center", color:C.textMuted, fontSize:13, marginTop:48 }}>
            {activeTab === "favorites" ? "즐겨찾기한 번역이 없어요" : "번역 기록이 없어요"}
            {activeTab === "favorites" && <div style={{ fontSize:12, marginTop:6 }}>기록에서 ☆을 눌러 추가해보세요</div>}
          </div>
        ) : (
          <>
            {activeTab === "all" && nonFavCount > 0 && (
              <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
                {/* confirm()은 아티팩트 iframe에서 차단되므로 두 번 눌러 삭제 */}
                <button
                  onClick={() => { if (confirmClear) { clearHistory(); setConfirmClear(false); } else setConfirmClear(true); }}
                  style={{ ...smallBtn, color:"#e07080", borderColor: confirmClear ? "#c06060" : C.border, background: confirmClear ? "#2a1818" : C.tag }}>
                  {confirmClear ? `한 번 더 누르면 ${nonFavCount}개 삭제` : "기록 삭제 (즐겨찾기 제외)"}
                </button>
              </div>
            )}
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              {displayList.map((item) => {
                const isFav = favSet.has(item.timestamp);
                return (
                  // button 안에 button을 넣으면 잘못된 HTML이라 클릭이 꼬임 → div로 변경
                  <div key={item.timestamp} role="button" tabIndex={0}
                    onClick={() => setSelectedTs(item.timestamp)}
                    onKeyDown={e => { if (e.key === "Enter") setSelectedTs(item.timestamp); }}
                    style={{ background:C.surface, border:`1px solid ${isFav ? "#6b4f10" : C.border}`, borderRadius:10, padding:"11px 13px", cursor:"pointer", textAlign:"left", width:"100%", boxSizing:"border-box", fontFamily:font }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:8 }}>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:13, color:C.text, marginBottom:3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.inputText}</div>
                        <div style={{ fontSize:12, color:C.textSub, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.translation}</div>
                      </div>
                      <div style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0 }}>
                        <span style={{ fontSize:12 }}>{TARGET_LANGS.find(l => l.code === item.targetLang)?.flag}</span>
                        <button onClick={e => { e.stopPropagation(); toggleFavorite(item); }} style={{ background:"none", border:"none", cursor:"pointer", fontSize:16, lineHeight:1, padding:"2px 2px", color: isFav ? C.star : C.textMuted }}>
                          {isFav ? "★" : "☆"}
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize:10, color:C.textMuted, marginTop:6 }}>{item.dateStr}</div>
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

// ─── ROOT ────────────────────────────────────────────────────────
// 즐겨찾기는 개수 제한으로 잘려나가지 않도록 항상 보존
function trimHistory(list, favSet) {
  let n = 0;
  return list.filter(x => favSet.has(x.timestamp) || n++ < HISTORY_LIMIT);
}

export default function MadiApp() {
  const [tab,           setTab]           = useState("translate");
  const [history,       setHistory]       = useState([]);
  const [favTimestamps, setFavTimestamps] = useState([]);
  const [customTones,   setCustomTones]   = useState([]);
  const [showHistory,   setShowHistory]   = useState(false);
  const [pendingLoad,   setPendingLoad]   = useState(null);
  const [storageReady,  setStorageReady]  = useState(false);

  const favSet = useMemo(() => new Set(favTimestamps), [favTimestamps]);
  const favRef = useRef(favSet);
  favRef.current = favSet;

  useEffect(() => {
    (async () => {
      const saved = await storage.get();
      if (saved) {
        const favs = Array.isArray(saved.favTimestamps) ? saved.favTimestamps : [];
        const hist = Array.isArray(saved.history) ? saved.history.filter(h => h && h.timestamp && h.translation) : [];
        setHistory(hist);
        // 기록에 없는 즐겨찾기(예전 버전에서 잘려나간 항목)는 정리
        const histTs = new Set(hist.map(h => h.timestamp));
        setFavTimestamps(favs.filter(ts => histTs.has(ts)));
        if (Array.isArray(saved.customTones)) setCustomTones(saved.customTones);
      }
      setStorageReady(true);
    })();
  }, []);

  const persistState = useMemo(() => ({ history, favTimestamps, customTones }), [history, favTimestamps, customTones]);
  useDebouncedStorage(persistState, storageReady);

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
    { id:"translate", label:"바로번역", icon:"⇄" },
    { id:"script",    label:"스크립트", icon:"📄" },
  ];

  return (
    <div style={{ height:"100dvh", display:"flex", flexDirection:"column", background:C.bg, fontFamily:font, color:C.text, fontSize:14 }}>
      <style>{globalCSS}</style>

      <div style={{ display:"flex", alignItems:"center", gap:8, padding:"14px 16px 10px", borderBottom:`1px solid ${C.border}`, flexShrink:0 }}>
        <span style={{ fontSize:18, fontWeight:700, letterSpacing:"-0.3px" }}>마디</span>
        <span style={{ fontSize:12, color:C.textSub, fontWeight:500, letterSpacing:"0.06em" }}>MADI</span>
        {history.length > 0 && (
          <button onClick={() => setShowHistory(true)} style={{ ...smallBtn, marginLeft:"auto", fontSize:12, padding:"4px 10px" }}>
            🕐 {history.length}{favTimestamps.length > 0 ? ` · ★ ${favTimestamps.length}` : ""}
          </button>
        )}
      </div>

      <div style={{ flex:1, overflow:"hidden", display:"flex", flexDirection:"column" }}>
        {/* display:none 으로 탭 전환 시 상태 유지 */}
        <div style={{ flex:1, overflow:"hidden", display: tab === "translate" ? "flex" : "none", flexDirection:"column" }}>
          <TranslateTab
            addToHistory={addToHistory} updateHistoryItem={updateHistoryItem}
            pendingLoad={pendingLoad} setPendingLoad={setPendingLoad}
            customTones={customTones} setCustomTones={setCustomTones}
            favSet={favSet} toggleFavorite={toggleFavorite}
          />
        </div>
        <div style={{ flex:1, overflow:"hidden", display: tab === "script" ? "flex" : "none", flexDirection:"column" }}>
          <ScriptTab />
        </div>
      </div>

      {showHistory && (
        <div style={{ position:"fixed", inset:0, background:C.bg, zIndex:100, display:"flex", flexDirection:"column" }}>
          <div style={{ display:"flex", alignItems:"center", gap:10, padding:"14px 16px 10px", borderBottom:`1px solid ${C.border}`, flexShrink:0 }}>
            <button onClick={() => setShowHistory(false)} style={{ ...smallBtn, fontSize:12, padding:"4px 10px" }}>← 닫기</button>
            <span style={{ fontSize:15, fontWeight:600 }}>번역 기록</span>
          </div>
          <div style={{ flex:1, overflow:"hidden" }}>
            <HistoryTab history={history} clearHistory={clearHistory} onReuse={handleReuse} favSet={favSet} toggleFavorite={toggleFavorite} />
          </div>
        </div>
      )}

      <div style={{ borderTop:`1px solid ${C.border}`, background:C.bg, display:"flex", flexShrink:0, paddingBottom:"env(safe-area-inset-bottom)" }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{ flex:1, padding:"10px 0 12px", border:"none", background:"transparent", cursor:"pointer", fontFamily:font, display:"flex", flexDirection:"column", alignItems:"center", gap:3, color: tab === t.id ? C.text : C.textMuted, borderTop:`2px solid ${tab === t.id ? C.text : "transparent"}` }}>
            <span style={{ fontSize:16 }}>{t.icon}</span>
            <span style={{ fontSize:10, fontWeight: tab === t.id ? 600 : 400 }}>{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
