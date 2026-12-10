한국어: [README.md](README.md)

# NangNang

> 🐱 NangNang reporting.

**Build a seamless workflow.** — Your head session's decisions arrive as phone cards; answer, and work resumes on your Mac.

When you run several AI coding sessions at once, NangNang pings your phone only at the moments a human has to decide.
Pick an option on the card and the answer is typed straight into the original Mac session, so the work keeps going.
(Built for Supabase Builder Day)

- About page: `/guide/en` (Korean: `/guide`)
- Demo: the four shots below

## Demo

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

## Setup

### 1. Supabase

```bash
# after installing the Supabase CLI
supabase link --project-ref <project-ref>
supabase db push                      # applies supabase/migrations (tables, RLS, RPC, Realtime)

# VAPID keys for Web Push (the public key also goes into the web env)
npx web-push generate-vapid-keys
supabase secrets set VAPID_PUBLIC_KEY=<public-key> VAPID_PRIVATE_KEY=<private-key> VAPID_SUBJECT=mailto:<email>
supabase functions deploy notify
```

Insert the PIN once in the SQL editor (stored as a hash; never commit it).

```sql
insert into public.app_pin (pin) values (extensions.crypt('<PIN>', extensions.gen_salt('bf')));
```

### 2. Web (phone)

```bash
cp .env.example .env.local   # fill NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / VAPID_PUBLIC_KEY
npm ci
npm run dev
```

On your phone: add the site to the home screen → enter the PIN once → tap “Enable notifications”.

### 3. Mac

```bash
# put NANGNANG_SUPABASE_URL, NANGNANG_SERVICE_KEY, NANGNANG_HEAD_SURFACE in mac/.env (git-ignored)
python3 mac/nangnang.py report <notes-file> <decision-no>
python3 mac/nangnang.py watch
python3 mac/nangnang.py result <decision-no> '<one line>'
```

To deploy, add the same three `NEXT_PUBLIC_*` variables to Vercel and run `vercel deploy`.

## Stack

- Next.js (App Router, TypeScript) · Vercel
- Supabase Postgres · Realtime · Edge Functions (`supabase/`)
- Web Push (Service Worker `public/sw.js`)
- Mac CLI: python3 standard library only (`mac/nangnang.py`)
