"use client";

import { useEffect, useState } from "react";
import MadiApp, { PASSCODE_KEY, getPasscode } from "./MadiApp";

const C = { inset: "var(--inset)", border: "var(--border)", text: "var(--text)", textSub: "var(--textSub)", danger: "var(--danger)", surface: "var(--sheet)" };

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
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "var(--bg)", backdropFilter: "blur(30px) saturate(170%)", WebkitBackdropFilter: "blur(30px) saturate(170%)", display: "flex", alignItems: "center", justifyContent: "center", color: C.text, padding: 24 }}>
          <form onSubmit={submit} style={{ width: "100%", maxWidth: 320, display: "flex", flexDirection: "column", gap: 12, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 28, padding: 24, boxShadow: "var(--shadow)" }}>
            <div style={{ fontSize: 24, fontWeight: 800 }}>🔐 마디</div>
            <div style={{ fontSize: 13, color: C.textSub }}>비밀번호를 입력하면 이 기기에서는 다시 묻지 않아요.</div>
            <input
              type="password" autoFocus value={input} onChange={e => setInput(e.target.value)} placeholder="비밀번호"
              style={{ background: C.inset, border: `1px solid ${C.border}`, borderRadius: 16, color: C.text, fontSize: 16, padding: "12px 14px", outline: "none" }}
            />
            {error && <div style={{ color: C.danger, fontSize: 12 }}>{error}</div>}
            <button type="submit" style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))", color: "#fff", border: "none", borderRadius: 16, padding: "12px 0", fontSize: 16, fontWeight: 600, cursor: "pointer" }}>들어가기</button>
          </form>
        </div>
      )}
    </>
  );
}
