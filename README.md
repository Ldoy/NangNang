English: [README.en.md](README.en.md)

# 냥냥 (NangNang)

> 🐱 냥냥이 보고합니다.

**Seamless work flow를 만들어보세요.** — 헤드 세션 결재를 폰 카드로, 답하면 맥 작업이 이어집니다.

여러 AI 개발 작업을 동시에 돌릴 때, 사람이 직접 판단해야 하는 순간에만 고양이가 폰으로 보고하고,
카드에서 고르면 맥의 원래 세션에 답이 들어가 작업이 이어지게 해주는 도구입니다. (Supabase 빌더데이 출품작)

- 소개 페이지: `/guide` (English: `/guide/en`)
- 데모: 아래 4컷

## 데모

| ① | ② | ③ | ④ |
|---|---|---|---|
| <img src="public/demo/1-card.png" width="180" alt="1"> | <img src="public/demo/2-chosen.png" width="180" alt="2"> | <img src="public/demo/3-mac-resume.png" width="260" alt="3"> | <img src="public/demo/4-done.png" width="180" alt="4"> |
| 폰에 결정 카드 도착<br>Decision card lands on the phone | 추천안으로 확정<br>Confirm the recommended option | 맥 헤드 세션이 그 답으로 바로 재개<br>The Mac head session resumes with that answer | 머지·배포 끝, 결과 한 줄이 폰에<br>Merged & deployed — result line back on the phone |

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

## 설치

### 1. Supabase 준비

```bash
# Supabase CLI로 프로젝트 연결 후
supabase link --project-ref <project-ref>
supabase db push                      # supabase/migrations 적용 (테이블·RLS·RPC·Realtime)

# 웹 푸시용 VAPID 키 만들기 (공개키는 웹 env에도 씀)
npx web-push generate-vapid-keys
supabase secrets set VAPID_PUBLIC_KEY=<공개키> VAPID_PRIVATE_KEY=<개인키> VAPID_SUBJECT=mailto:<메일>
supabase functions deploy notify
```

PIN은 SQL 편집기에서 한 번 넣습니다(해시로 저장, 저장소에 넣지 마세요).

```sql
insert into public.app_pin (pin) values (extensions.crypt('<PIN>', extensions.gen_salt('bf')));
```

### 2. 웹 (폰)

```bash
cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / VAPID_PUBLIC_KEY 채우기
npm ci
npm run dev
```

폰에서 사이트를 홈 화면에 추가 → PIN 한 번 입력 → ‘알림 켜기’.

### 3. 맥

```bash
# mac/.env 에 NANGNANG_SUPABASE_URL, NANGNANG_SERVICE_KEY, NANGNANG_HEAD_SURFACE (git 제외)
python3 mac/nangnang.py report <notes파일> <결재번호>
python3 mac/nangnang.py watch
python3 mac/nangnang.py result <결재번호> '<한 줄>'
```

배포는 Vercel에 같은 `NEXT_PUBLIC_*` 3개를 환경 변수로 넣고 `vercel deploy`.

## 구성

- Next.js (App Router, TypeScript) · Vercel
- Supabase Postgres · Realtime · Edge Functions (`supabase/`)
- Web Push (Service Worker `public/sw.js`)
- 맥 CLI: python3 표준 라이브러리만 (`mac/nangnang.py`)

## English

**Build a seamless workflow.** When you run several AI coding sessions, NangNang pings your phone only when a human
decision is needed. Pick an option on the card and the answer is typed straight into the original Mac session, so the
work resumes. Setup: apply `supabase/migrations`, set VAPID secrets and deploy the `notify` function, insert a hashed PIN,
fill `.env.local` (web) and `mac/.env` (Mac), then run `python3 mac/nangnang.py watch`.
