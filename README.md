# 마디 MADI 번역기

개인용 번역기예요. 번역 결과와 함께 발음 표기, 예상 답변, 단어 정리를 보여줘요. 기록과 즐겨찾기는 그 기기의 브라우저에 저장되고, 원하면 기기끼리 동기화할 수 있어요. 라이트/다크 모드, 엔터로 번역, Gemini 목소리 설정은 앱 오른쪽 위 ⚙️ 에 있어요.

## 구조

- `app/MadiApp.jsx`: 앱 화면 전체 (v2)
- `app/PasscodeGate.jsx`: 선택 기능인 비밀번호 잠금 화면
- `app/api/translate/route.ts`: Gemini를 호출하는 서버 함수. API 키는 서버에만 있어요.
- `app/api/check/route.ts`: 비밀번호 확인용
- `app/api/tts/route.ts`: Gemini 목소리로 읽어주기 (실패하면 앱이 기기 목소리로 읽어요)
- `app/api/sync/route.ts`: 기기 간 기록 동기화 (선택, Upstash Redis)
- `app/globals.css`: 라이트/다크 색상 변수

## Vercel 환경변수 (Settings → Environment Variables)

| 이름 | 필수 | 설명 |
|---|---|---|
| `GEMINI_API_KEY` | 필수 | Google AI Studio에서 받은 키 |
| `APP_PASSCODE` | 선택 | 정하면 처음 열 때 비밀번호를 한 번 물어봐요. 주소가 알려져도 남이 무료 사용량을 쓰지 못해요 |
| `GEMINI_MODEL` | 선택 | 기본 모델 대신 먼저 쓸 모델 (예: `gemini-3.5-flash`) |
| `GEMINI_TTS_VOICE` | 선택 | Gemini 목소리 이름 (기본 `Aoede`) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | 선택 | 동기화용. 아래처럼 Upstash Redis를 연결하면 자동으로 생겨요 |

환경변수를 추가하거나 바꾼 뒤에는 Deployments에서 **Redeploy** 를 해야 적용돼요.

기본 모델은 `gemini-2.5-flash-lite` 이고, 그 모델이 없어졌거나 그날 무료 한도를 다 쓰면 `gemini-3.1-flash-lite`, `gemini-3.5-flash` 순서로 넘어가요.

## 기기 간 동기화 켜기 (무료)

1. Vercel 프로젝트 → **Storage** 탭 → **Create Database** → **Upstash for Redis** (Marketplace) → 무료 플랜으로 만들기
2. 만든 데이터베이스를 이 프로젝트에 **Connect** (환경변수 `KV_REST_API_URL`, `KV_REST_API_TOKEN`이 자동으로 생겨요)
3. `APP_PASSCODE`가 없다면 정하기 (기록을 남이 못 읽게 하려고, 비밀번호가 있을 때만 동기화가 켜져요)
4. Deployments → 최신 배포 → **Redeploy**
5. 각 기기에서 앱을 열고 비밀번호 입력 → ⚙️ 에서 "동기화됨"이 보이면 끝

동기화 전에 각 기기에 있던 기록은 처음 동기화할 때 합쳐져요. 그 뒤로는 가장 최근에 바뀐 기기의 내용으로 맞춰져요.

## 폰 홈 화면에 추가

- **iPhone (Safari):** 공유 버튼 → 홈 화면에 추가
- **Android (Chrome):** ⋮ → 홈 화면에 추가

## 로컬 실행

```bash
npm install
# .env.local 파일에 GEMINI_API_KEY=키 (선택: APP_PASSCODE=비밀번호)
npm run dev
```
