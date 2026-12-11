한국어: [README.md](README.md)

# NangNang

> 🐱 NangNang reporting.

**Build a seamless workflow.** — Your head session's decisions arrive as phone cards; answer, and work resumes on your Mac.

## v1 — many heads on one screen + your personal link

Decisions from several heads gather on one screen, grouped by head, with chips to filter. Push a card that can wait to the back with 'Later'.
Open the personal link (`/s/…`) that `nangnang init` gives you on your phone, enter the PIN once, and you see only your own space's decisions.

| Session feed | Personal link |
|---|---|
| <img src="public/demo/v1-feed.png" width="240" alt="Session feed with several heads"> | <img src="public/demo/v1-space.png" width="240" alt="Personal link PIN screen"> |

<img src="public/demo/v1-feed.gif" width="240" alt="Filtering by head chip, Later, and confirming (fake data)"><br>
Filter by head chip → 'Later' → confirm → work resumes and finishes (fake data; the UI shown is Korean)

<img src="public/demo/v1-resume.gif" width="480" alt="Pick on the phone, the Mac terminal carries on (fake data)"><br>
Confirm ① on the phone → the Mac terminal prints the `전달` (delivered) line and the work carries on → finished with `result` (fake mode, demo terminal; UI in Korean)

When you run several AI coding sessions at once, NangNang pings your phone only at the moments a human has to decide.
Pick an option on the card and the answer is typed straight into the original Mac session, so the work keeps going.
(Built for Supabase Builder Day)

- About page: `/guide/en` (Korean: `/guide`)
- Demo: the v1 screens above, the four v0 shots below

## v0 demo (four shots)

| ① | ② | ③ | ④ |
|---|---|---|---|
| <img src="public/demo/1-card.png" width="180" alt="1"> | <img src="public/demo/2-chosen.png" width="180" alt="2"> | <img src="public/demo/3-mac-resume.png" width="260" alt="3"> | <img src="public/demo/4-done.png" width="180" alt="4"> |
| Decision card lands on the phone | Confirm the recommended option | The Mac head session resumes with that answer | Merged & deployed — result line back on the phone |

## How it flows

```
Mac head session ──report──▶ Supabase (decisions · Edge Function notify)
                                  │ Web Push
                                  ▼
                            Phone alert → pick on the decision card (RPC answer_decision)
                                  │ Realtime / watch
                                  ▼
Mac head session ◀──watch── answer typed into the head window → work resumes → one-line result back to the phone
```

## How to use (v1)

### 1. Install on your Mac

```bash
pipx install 'git+https://github.com/Ldoy/NangNang#subdirectory=mac'
nangnang --help
```

python3 3.9+, no dependencies. You can also run `python3 mac/nangnang.py …` straight from the repo.

Or use **npx** (Node 18+, it runs the same python3 inside). It is not on npm yet, so build the package from the repo. Pick either pipx or npx.

```bash
cd npm && npm pack && npx ./nangnang-*.tgz --help
```

Once it is published, `npx nangnang --help` works directly. See [npm/README.md](npm/README.md).

### 2. Create your space (`nangnang init`)

Put these in `~/.config/nangnang/.env` (or `.env` in the current folder, or `mac/.env` in the repo). Never commit the values.

```
NANGNANG_SUPABASE_URL=https://<project>.supabase.co
NANGNANG_SERVICE_KEY=…           # service role key, Mac only
NANGNANG_HEAD_SURFACE=surface:1  # head window that receives answers (cmux surface)
# NANGNANG_SITE_URL=…            # your own site if you host the web (default https://nangnang.vercel.app)
```

```bash
nangnang init --auto      # generates a 6-digit PIN (or pick one: --pin 1234, 4–12 digits)
```

Your personal link `…/s/<token>` and the PIN are shown **only this once**. The PIN is stored nowhere, so write it down.
Only the space id and token go into `.env`. If a space already exists, `init` won't make a new one without `--force`.

### 3. Open the link on your phone

Open the link on your phone, enter the PIN, and tap **🔔 Turn on notifications** (on iPhone, add to Home Screen first).
The PIN stays in that tab only; close the tab and it asks again.

### 4. Keep it running on your Mac

```bash
nangnang start --notes <head decision notes file> --head N   # runs watch --follow in the background
nangnang status                                              # head, pid, last log line
nangnang stop --head N
```

- It sends blocks handed to a human (`→ 보류:`) under `## 결재 대기` in the notes file as phone cards, and types the answer you pick into the head window.
  Use `--all-open` to send every open decision.
- pid and log: `~/.config/nangnang/<head>.pid` · `<head>.log`. Other commands (`report`, `watch`, `follow`, `result`, `register`): [mac/README.md](mac/README.md).

### 5. Host it yourself (your Supabase and Vercel)

```bash
# Supabase: apply supabase/migrations in order, starting from 0001
supabase link --project-ref <project-ref>
supabase db push

# Web Push keys (the public key also goes into the web env) → notify secrets and deploy
npx web-push generate-vapid-keys
supabase secrets set VAPID_PUBLIC_KEY=<public-key> VAPID_PRIVATE_KEY=<private-key> VAPID_SUBJECT=mailto:<email>
supabase functions deploy notify
```

Three Vercel environment variables (locally, copy `.env.example` to `.env.local` with the same values):

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
```

Then set `NANGNANG_SITE_URL` in the Mac `.env` to your site and start from step 2.
To just look at the web locally: `npm ci && npm run dev` → `/s/<token>?demo` (fake data).

## Stack

- Next.js (App Router, TypeScript) · Vercel
- Supabase Postgres · Realtime · Edge Functions (`supabase/`)
- Web Push (Service Worker `public/sw.js`)
- Mac CLI: python3 standard library only (`mac/nangnang.py`)
