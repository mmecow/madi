# 마디 MADI 번역기

개인용 번역기예요. 번역 결과와 함께 발음 표기, 예상 답변, 단어 정리를 보여줘요. 기록과 즐겨찾기는 그 기기의 브라우저에 저장돼요.

## 구조

- `app/MadiApp.jsx`: 앱 화면 전체 (v2)
- `app/PasscodeGate.jsx`: 선택 기능인 비밀번호 잠금 화면
- `app/api/translate/route.ts`: Gemini를 호출하는 서버 함수. API 키는 서버에만 있어요.
- `app/api/check/route.ts`: 비밀번호 확인용

## Vercel 환경변수 (Settings → Environment Variables)

| 이름 | 필수 | 설명 |
|---|---|---|
| `GEMINI_API_KEY` | 필수 | Google AI Studio에서 받은 키 |
| `APP_PASSCODE` | 선택 | 정하면 처음 열 때 비밀번호를 한 번 물어봐요. 주소가 알려져도 남이 무료 사용량을 쓰지 못해요 |
| `GEMINI_MODEL` | 선택 | 기본 모델 대신 먼저 쓸 모델 (예: `gemini-3.5-flash`) |

환경변수를 추가하거나 바꾼 뒤에는 Deployments에서 **Redeploy** 를 해야 적용돼요.

기본 모델은 `gemini-2.5-flash-lite` 이고, 그 모델이 없어졌거나 그날 무료 한도를 다 쓰면 `gemini-3.1-flash-lite`, `gemini-3.5-flash` 순서로 넘어가요.

## 폰 홈 화면에 추가

- **iPhone (Safari):** 공유 버튼 → 홈 화면에 추가
- **Android (Chrome):** ⋮ → 홈 화면에 추가

## 로컬 실행

```bash
npm install
# .env.local 파일에 GEMINI_API_KEY=키 (선택: APP_PASSCODE=비밀번호)
npm run dev
```
