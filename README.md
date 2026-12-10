# 냥냥 (NangNang)

> 🐱 냥냥이 보고합니다.

**헤드 세션 결재를 폰 카드로, 답하면 맥 작업이 이어진다.**

여러 AI 개발 작업을 동시에 돌릴 때, 사람이 직접 판단해야 하는 순간에만 고양이가 폰으로 보고하고,
카드에서 고르면 맥의 원래 세션에 답이 들어가 작업이 이어지게 해주는 도구입니다. (Supabase 빌더데이 출품작)

- 소개 페이지: `/guide`
- 데모 영상: _(곧 추가)_

## 흐름

```
맥 헤드 세션 ──report──▶ Supabase (decisions · Edge Function notify)
                              │ Web Push
                              ▼
                        폰 알림 → 결정 카드에서 선택 (RPC answer_decision)
                              │ Realtime / watch
                              ▼
맥 헤드 세션 ◀──watch── 답을 헤드 창에 입력 → 작업 재개 → 결과 한 줄이 폰으로
```

## 빠른 시작

### 웹 (폰)

```bash
cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / VAPID_PUBLIC_KEY 채우기
npm ci
npm run dev
```

폰에서 사이트를 홈 화면에 추가 → PIN 한 번 입력 → ‘알림 켜기’.

### 맥

```bash
# mac/.env 에 NANGNANG_SUPABASE_URL, NANGNANG_SERVICE_KEY, NANGNANG_HEAD_SURFACE (git 제외)
python3 mac/nangnang.py report <notes파일> <결재번호>
python3 mac/nangnang.py watch
python3 mac/nangnang.py result <결재번호> '<한 줄>'
```

## 구성

- Next.js (App Router, TypeScript) · Vercel
- Supabase Postgres · Realtime · Edge Functions (`supabase/`)
- Web Push (Service Worker `public/sw.js`)
- 맥 CLI: python3 표준 라이브러리만 (`mac/nangnang.py`)
