// 선택 기능: Vercel 환경변수 APP_PASSCODE 를 정해두면 그 비밀번호를 아는 기기만 번역을 쓸 수 있어요.
// 설정하지 않으면 잠금 없이 누구나 열 수 있어요.
import { createHash, timingSafeEqual } from "crypto";

const sha = (s: string) => createHash("sha256").update(s).digest();

export function passcodeOk(req: Request): boolean {
  const required = (process.env.APP_PASSCODE || "").trim();
  if (!required) return true;
  const given = (req.headers.get("x-madi-passcode") || "").trim();
  if (!given) return false;
  return timingSafeEqual(sha(given), sha(required));
}
