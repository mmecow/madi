"use client";

import PasscodeGate from "./PasscodeGate";

// 앱 전체는 브라우저에서만 그려요 (음성·저장소 같은 브라우저 기능을 쓰기 때문)
export default function Page() {
  return <PasscodeGate />;
}
