"use client";

import { useEffect, useState } from "react";
import MadiApp, { PASSCODE_KEY, getPasscode } from "./MadiApp";

const C = { bg: "#111112", surface: "#1c1c1e", border: "#2a2a2c", text: "#f2f2f7", textSub: "#8e8e93", danger: "#d06070" };
const font = "'Inter','Apple SD Gothic Neo','Noto Sans KR',sans-serif";

async function checkPasscode(code) {
  try {
    const res = await fetch("/api/check", { headers: { "X-Madi-Passcode": code } });
    if (res.status === 401) return "wrong";
    return "ok"; // 오프라인이거나 서버 오류여도 앱은 열고, 번역할 때 오류를 보여줘요
  } catch {
    return "ok";
  }
}

// 비밀번호(APP_PASSCODE)가 설정돼 있으면 처음 한 번만 물어보고 이 기기에 기억해요.
export default function PasscodeGate() {
  const [state, setState] = useState("checking"); // checking | need | ok
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    checkPasscode(getPasscode()).then(r => setState(r === "ok" ? "ok" : "need"));
    const onRequired = () => { setError("비밀번호를 다시 입력해주세요."); setState("need"); };
    window.addEventListener("madi:passcode-required", onRequired);
    return () => window.removeEventListener("madi:passcode-required", onRequired);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const code = input.trim();
    if (!code) return;
    setError("");
    const r = await checkPasscode(code);
    if (r === "ok") {
      try { localStorage.setItem(PASSCODE_KEY, code); } catch {}
      setState("ok");
    } else {
      setError("비밀번호가 맞지 않아요.");
    }
  };

  return (
    <>
      {state !== "checking" && <MadiApp />}
      {state === "need" && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: C.bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: font, color: C.text, padding: 24 }}>
          <form onSubmit={submit} style={{ width: "100%", maxWidth: 320, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>마디 <span style={{ fontSize: 13, color: C.textSub, fontWeight: 500 }}>MADI</span></div>
            <div style={{ fontSize: 13, color: C.textSub }}>비밀번호를 입력하면 이 기기에서는 다시 묻지 않아요.</div>
            <input
              type="password" autoFocus value={input} onChange={e => setInput(e.target.value)} placeholder="비밀번호"
              style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 16, padding: "11px 12px", outline: "none", fontFamily: font }}
            />
            {error && <div style={{ color: C.danger, fontSize: 12 }}>{error}</div>}
            <button type="submit" style={{ background: C.text, color: C.bg, border: "none", borderRadius: 8, padding: "11px 0", fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: font }}>들어가기</button>
          </form>
        </div>
      )}
    </>
  );
}
