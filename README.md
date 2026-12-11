English: [README.en.md](README.en.md)

# 냥냥 (NangNang)

> 🐱 냥냥이 보고합니다.

**Seamless work flow를 만들어보세요.** — 헤드 세션 결재를 폰 카드로, 답하면 맥 작업이 이어집니다.

## v1 — 여러 헤드 한 화면 + 개인 링크

헤드 여러 개의 결재가 한 화면에 헤드별로 모이고, 칩으로 골라 볼 수 있습니다. 급하지 않은 카드는 '나중에'로 뒤로 미룹니다.
`nangnang init`이 만든 내 링크(`/s/…`)를 폰에서 열고 PIN을 한 번 넣으면 내 공간의 결재만 보입니다.

| 세션 피드 | 개인 링크 |
|---|---|
| <img src="public/demo/v1-feed.png" width="240" alt="여러 헤드 세션 피드"> | <img src="public/demo/v1-space.png" width="240" alt="개인 링크 PIN 화면"> |

<img src="public/demo/v1-feed.gif" width="240" alt="헤드 칩으로 거르기, 나중에, 확정까지 (가짜 데이터)"><br>
헤드 칩으로 거르기 → '나중에' → 확정 → 작업 재개·완료 (가짜 데이터)

<img src="public/demo/v1-resume.gif" width="480" alt="폰에서 고르면 맥 터미널이 이어짐 (가짜 데이터)"><br>
폰에서 ①로 확정 → 맥 터미널에 `전달` 줄이 뜨고 작업 이어짐 → `result`로 끝 (가짜 모드·데모 터미널)

여러 AI 개발 작업을 동시에 돌릴 때, 사람이 직접 판단해야 하는 순간에만 고양이가 폰으로 보고하고,
카드에서 고르면 맥의 원래 세션에 답이 들어가 작업이 이어지게 해주는 도구입니다. (Supabase 빌더데이 출품작)

- 소개 페이지: `/guide` (English: `/guide/en`)
- 데모: 위 v1 화면, 아래 v0 4컷

## v0 데모 (4컷)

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

## 쓰는 법 (v1)

### 1. 맥에 설치

```bash
pipx install 'git+https://github.com/Ldoy/NangNang#subdirectory=mac'
nangnang --help
```

python3 3.9 이상, 의존성 없음. 저장소에서 바로 `python3 mac/nangnang.py …`로 써도 됩니다.

또는 **npx**(Node 18 이상, 안에서 같은 python3 사용). 아직 npm에 올리지 않아 저장소에서 패키지를 만들어 씁니다. pipx와 npx 중 하나만 고르세요.

```bash
cd npm && npm pack && npx ./nangnang-*.tgz --help
```

npm에 올린 뒤에는 `npx nangnang --help`로 바로 씁니다. 자세한 건 [npm/README.md](npm/README.md).

### 2. 내 공간 만들기 (`nangnang init`)

`~/.config/nangnang/.env`(또는 현재 폴더 `.env`, 저장소의 `mac/.env`)에 적습니다. 값은 커밋하지 마세요.

```
NANGNANG_SUPABASE_URL=https://<project>.supabase.co
NANGNANG_SERVICE_KEY=…           # service role 키, 맥에만
NANGNANG_HEAD_SURFACE=surface:1  # 답을 넣을 헤드 창(cmux surface)
# NANGNANG_SITE_URL=…            # 웹을 직접 띄웠으면 그 주소(기본 https://nangnang.vercel.app)
```

```bash
nangnang init --auto      # 6자리 PIN을 만들어 줌 (직접 정하려면 --pin 1234, 숫자 4~12자리)
```

개인 링크 `…/s/<토큰>`과 PIN은 **이때 한 번만** 보입니다. PIN은 어디에도 저장되지 않으니 따로 적어 두세요.
`.env`에는 공간 id·토큰만 적힙니다. 이미 공간이 있으면 `--force` 없이는 새로 만들지 않습니다.

### 3. 폰에서 링크 열기

받은 링크를 폰에서 열고 PIN을 넣은 뒤 **🔔 알림 켜기**를 누릅니다(iPhone은 홈 화면에 추가한 뒤).
PIN은 그 탭에만 남아서, 탭을 닫으면 다시 묻습니다.

### 4. 맥에서 켜 두기

```bash
nangnang start --notes <헤드 결재 기록 파일> --head N   # watch --follow를 백그라운드로
nangnang status                                          # head·pid·로그 마지막 줄
nangnang stop --head N
```

- 결재 기록 파일의 `## 결재 대기`에서 사람에게 넘긴 블록(`→ 보류:`)을 폰 카드로 보내고, 폰에서 고른 답을 헤드 창에 넣습니다.
  열린 결재를 전부 보내려면 `--all-open`.
- pid·로그는 `~/.config/nangnang/<head>.pid`·`<head>.log`. 그 밖 명령(`report`·`watch`·`follow`·`result`·`register`)은 [mac/README.md](mac/README.md).

### 5. 직접 띄우기 (내 Supabase·Vercel)

```bash
# Supabase: supabase/migrations 를 0001부터 순서대로 적용
supabase link --project-ref <project-ref>
supabase db push

# 웹 푸시 키(공개키는 웹 env에도 씀) → notify 함수 secret·배포
npx web-push generate-vapid-keys
supabase secrets set VAPID_PUBLIC_KEY=<공개키> VAPID_PRIVATE_KEY=<개인키> VAPID_SUBJECT=mailto:<메일>
supabase functions deploy notify
```

Vercel 환경 변수 3개(로컬은 `.env.example`을 `.env.local`로 복사해 같은 값):

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
```

그 뒤 맥 `.env`의 `NANGNANG_SITE_URL`을 내 사이트 주소로 두고 2단계부터 합니다.
로컬에서 웹만 보려면 `npm ci && npm run dev` → `/s/<토큰>?demo`(가짜 데이터).

## 구성

- Next.js (App Router, TypeScript) · Vercel
- Supabase Postgres · Realtime · Edge Functions (`supabase/`)
- Web Push (Service Worker `public/sw.js`)
- 맥 CLI: python3 표준 라이브러리만 (`mac/nangnang.py`)

## English

**Build a seamless workflow.** When you run several AI coding sessions, NangNang pings your phone only when a human
decision is needed. Pick an option on the card and the answer is typed straight into the original Mac session, so the
work resumes. Setup: `pipx install` the Mac CLI, `nangnang init` for your personal link and PIN, open the link on your
phone and turn on notifications, then `nangnang start --notes <notes> --head N`. Full steps: [README.en.md](README.en.md).
