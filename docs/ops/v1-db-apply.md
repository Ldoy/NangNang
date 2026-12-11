# v1 운영 DB 적용 절차서 (0004 → 0013)

운영 Supabase에 v1 마이그레이션을 올리는 순서·백업·확인·되돌리기. **이 문서는 절차만 적는다. 실행은 결재 뒤 운영자가 한다.**
값은 모두 자리표시자다: `<PROJECT_REF>`, `<DB_URL>`(대시보드 Settings → Database의 연결 문자열), `<SPACE_ID>`, `<SPACE_TOKEN>`, `<PIN>`, `<BACKUP_DIR>`. 실제 값은 저장소·PR·채팅에 붙이지 않는다.

## 0. 전제

- 운영은 지금 `main`(0001~0003, v0.2 앱). 이 절차의 마이그레이션 파일은 `develop`의 `supabase/migrations/`.
- 적용 방법: 대시보드 SQL 편집기에 파일 내용을 그대로 붙여 한 파일씩 실행하거나 `psql "<DB_URL>" -v ON_ERROR_STOP=1 -f supabase/migrations/00NN_….sql`. 한 파일은 한 번만 실행한다.
- 각 파일은 CI(`.github/workflows/ci.yml` '마이그레이션 차례 적용 검사')에서 빈 Postgres에 0001부터 차례로 적용돼 통과한 것이다. 운영 데이터와의 차이(기존 행·PIN)는 아래 확인 SQL로 본다.
- 순서 요약:

| 단계 | 할 일 | 끝나면 되는 것 |
|---|---|---|
| A | 0004 → 0005 → 0006 → 0007 | 공간·세션 생김, 옛 앱·옛 CLI 그대로 동작 |
| B | notify 배포 | 알림 링크가 공간 링크(`/s/<token>?id=…`) |
| C | 앱 전환 배포(루트 `/` 안내판 + `/s/<token>`) | 앱이 토큰+PIN RPC만 씀 |
| D | 0008 → 0009 → 0010 → 0011 → 0012 | anon 직접 읽기 없음, 공간 Realtime, 맥 키, 호스팅판 init |
| E | 익명 로그인 켜기 → 0013 → 앱 비공개 구독 배포 → 공개 send 빼기·'Allow public access' 끄기 | 공간 Realtime을 그 공간 멤버만 받음(7절) |

- 맥 쪽 할 일은 8절. **0006 전에** 모든 맥의 CLI가 `on_conflict` 없는 판(#32 뒤)이어야 한다.

## 1. 백업 (단계마다 적용 직전)

```bash
mkdir -p <BACKUP_DIR>
TS=$(date +%Y%m%d-%H%M)
# 스키마 전체
pg_dump "<DB_URL>" --schema-only --schema=public --schema=private -f <BACKUP_DIR>/schema-$TS.sql
# 데이터: 결재·구독·PIN(+ 있으면 세션·공간)
pg_dump "<DB_URL>" --data-only \
  -t public.decisions -t public.push_subscriptions -t public.app_pin \
  -t public.sessions -t public.spaces \
  -f <BACKUP_DIR>/data-$TS.sql
```

- 아직 없는 테이블(`sessions`·`spaces`는 0004·0005 전)은 `-t`에서 빼고 실행한다(없는 테이블을 주면 pg_dump가 멈춤).
- **0010 전 백업은 필수**: 0010은 `public.app_pin`을 지운다. 이 덤프가 전역 PIN 해시의 유일한 사본이다.
- 덤프 파일에는 PIN 해시·구독 endpoint가 들어 있다. 저장소 밖(`<BACKUP_DIR>`)에만 두고 공유하지 않는다.
- 대시보드의 일일 백업(또는 PITR)이 켜져 있는지도 적용 전에 본다.

## 2. 공통 확인 SQL

```sql
-- (a) anon 직접 읽기: 0008 전에는 행이 보이고, 0008 뒤에는 permission denied여야 함
set role anon; select count(*) from public.decisions; reset role;

-- (b) 공간 피드(0005~): 결과에 space_id·sessions·decisions(0009 뒤 channel)
select public.get_space_feed('<SPACE_TOKEN>', '<PIN>');

-- (c) 호스팅판 공간 만들기(0012~): 시험 공간이 하나 생김 → 확인 뒤 지움
set role anon; select public.create_space_public('<PIN>'); reset role;
delete from public.spaces where id = '<만든 id>';   -- 시험 공간 정리(결재·세션 없음)
delete from private.public_space_log;                -- 한도 기록 정리

-- (d) 적용된 함수·칸 한눈에
select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where nspname in ('public', 'private') order by 1;
```

- **advisor**: 대시보드 Advisors → Security·Performance를 단계마다 본다. 새로 생긴 ERROR가 있으면 다음 단계로 가지 않는다(WARN은 기록만).
- (b)를 SQL 편집기에서 부르면 틀린 PIN도 공간 시도 제한(10분 5번)에 들어간다. 맞는 PIN만 쓴다.

## 3. 단계 A — 0004 → 0007

| 파일 | 하는 일 | 적용 뒤 확인 | 되돌리기 |
|---|---|---|---|
| 0004_sessions | `sessions` 테이블 + Realtime 발행 | `select * from public.sessions;`(빈 표). 옛 watch가 1분 안에 행을 만들면 정상 | `alter publication supabase_realtime drop table public.sessions; drop table public.sessions;` |
| 0005_spaces | `spaces`, 세 테이블에 `space_id`(기본값=기본 공간), 기본 공간 PIN=지금 `app_pin` 해시, 토큰판 RPC 3개 | 아래 'A 확인' | 아래 'A 되돌리기' |
| 0006_sessions_space_pk | `sessions` 주키를 `(space_id, head)`로 | `\d public.sessions`에 `sessions_pkey (space_id, head)`. 맥 watch 신호가 계속 들어옴 | `alter table public.sessions drop constraint sessions_pkey; alter table public.sessions add primary key (head); create index sessions_space_idx on public.sessions (space_id);`(같은 head가 두 공간에 있으면 실패 → 한쪽 지운 뒤) |
| 0007_create_space | service role 전용 `create_space(p_pin)` | `set role anon; select public.create_space('1234');` → permission denied | `drop function public.create_space(text);` |

**A 확인 (0005 뒤)**

```sql
select id, token, pin_hash is not null as has_pin from public.spaces order by created_at;  -- 기본 공간 1줄, has_pin = true
select count(*) filter (where space_id is null) from public.decisions;                     -- 0
select public.get_space_feed('<SPACE_TOKEN>', '<PIN>') -> 'decisions' -> 0 ->> 'title';      -- 기존 결재가 보임
```

- 기본 공간 토큰(`<SPACE_TOKEN>`)은 위 첫 줄에서 얻는다. 기본 공간 PIN = 지금 앱 PIN.
- `has_pin`이 false면(`app_pin`이 비어 있었음) 넣는다: `update public.spaces set pin_hash = extensions.crypt('<PIN>', extensions.gen_salt('bf')) where id = '<SPACE_ID>';`

**A 되돌리기 (0005)** — 0006·0007을 먼저 되돌린 뒤:

```sql
drop function public.get_space_feed(text, text);
drop function public.answer_decision(text, uuid, text, text);
drop function public.save_push_subscription(text, text, text, text, text);
drop function private.get_space_feed(text, text);
drop function private.answer_decision(text, uuid, text, text);
drop function private.save_push_subscription(text, text, text, text, text);
drop function private.check_space_pin(text, text);
alter table public.decisions drop column space_id;
alter table public.sessions drop column space_id;
alter table public.push_subscriptions drop column space_id;
drop trigger spaces_pin_seq on public.spaces;
drop table public.spaces;
drop function private.create_space_pin_seq();
-- 공간별 시도 시퀀스 정리
do $$ declare r record; begin
  for r in select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where nspname = 'private' and relkind = 'S' and relname like 'pin_fail\_%' and relname !~ '^pin_fail_(idx|ts_[0-4])$'
  loop execute format('drop sequence private.%I', r.relname); end loop; end $$;
```

## 4. 단계 B — notify 배포

```bash
supabase functions deploy notify --project-ref <PROJECT_REF>
```

- 전제: 0005가 적용됨(notify가 `spaces`를 읽음). secrets `VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`·`VAPID_SUBJECT`가 이미 있음(`supabase secrets list --project-ref <PROJECT_REF>`로 이름만 확인).
- `x-nangnang-key`(맥 키) 인증은 0011 전에는 항상 401이다(칸이 없어 공간을 못 찾음). service role 인증은 지금과 같다.
- 확인: 맥에서 시험 결재 하나 `report` → 출력 `notify 200 · sent N`, 폰 알림을 누르면 `/s/<SPACE_TOKEN>?id=…`로 열림(C 전이면 아직 옛 앱이라 루트로 가도 정상).
- 되돌리기: `main`의 `supabase/functions/notify/index.ts`로 체크아웃해 같은 명령으로 다시 배포.

## 5. 단계 C — 앱 전환 배포

- `develop` → `main` 머지·배포(호스팅 쪽 운영 배포 절차, 사장 결재). 이 판의 루트 `/`는 서버를 부르지 않는 안내판이고, 진짜 데이터는 `/s/<token>`에서 토큰+PIN RPC(`get_space_feed`·토큰판 `answer_decision`·`save_push_subscription`)로만 읽는다. channel(0009)은 없으면 Realtime 없이 동작한다.
- 확인: 폰에서 `/s/<SPACE_TOKEN>` → PIN → 결재 목록, 답하기, 알림 다시 켜기(구독이 기본 공간으로 저장됨: `select space_id, count(*) from public.push_subscriptions group by 1;`).
- 사용자에게 새 링크(`/s/<SPACE_TOKEN>`)를 알린 뒤 D로 간다. **옛 앱(루트에서 anon으로 읽는 판)을 연 사람은 0008 뒤 빈 화면이 된다.**
- 되돌리기: 이전 배포로 롤백(호스팅 대시보드). D 전이면 DB는 그대로 둬도 옛 앱이 동작한다.

## 6. 단계 D — 0008 → 0012

| 파일 | 하는 일 | 적용 뒤 확인 | 되돌리기 |
|---|---|---|---|
| 0008_revoke_anon | anon·authenticated 직접 읽기·쓰기 회수, 옛 전역 PIN RPC 삭제, decisions·sessions Realtime 발행 끔 | 2절 (a) → permission denied, (b) 됨, advisor | 아래 'D 되돌리기 0008' |
| 0009_space_realtime | `spaces.channel`, decisions·sessions 변경 시 `space:<channel>`에 'changed', `get_space_feed`에 channel | (b) 결과에 `channel`. 앱 `/s/<token>`을 연 채 맥에서 결재 하나 → 새로고침 없이 뜸 | `drop trigger decisions_space_changed on public.decisions; drop trigger sessions_space_changed on public.sessions; drop function private.notify_space_changed(); alter table public.spaces drop column channel;` 후 0005의 `private.get_space_feed` 정의를 다시 실행 |
| 0010_drop_global_pin | `app_pin`·`private.check_pin`·전역 시도 시퀀스 삭제 | `select to_regclass('public.app_pin');` → null. (b) 됨 | **1절 백업으로만**: 0001의 `app_pin` 테이블 정의 + 0003 전체 실행 → 백업 `data-*.sql`의 `app_pin` COPY 부분 복원 |
| 0011_space_mac_key | `spaces.mac_key_hash`·`mac_key_prefix`, anon `mac_*` RPC 4개, `create_space` 반환에 `mac_key`, service 전용 `issue_mac_key` | `set role anon; select public.mac_list_decisions('x');` → `invalid key`. 8절 키 발급 뒤 그 키로 `[…]` | 아래 'D 되돌리기 0011' |
| 0012_create_space_public | anon `create_space_public(p_pin)`(전체 10분 10개·1시간 30개), `create_space`는 `private.new_space`로 | 2절 (c) | 아래 'D 되돌리기 0012' |

- **0010 직전**: 1절 백업 + 기본 공간 `has_pin = true`(3절) 다시 확인. 0008 뒤로 전역 PIN을 쓰는 곳은 없다.
- 0011·0012는 8절 맥 전환과 함께 간다(쓰는 사람이 없으면 미뤄도 된다).

**D 되돌리기 0008** (0010 전에만 가능 — 옛 RPC가 `private.check_pin`을 씀):

```sql
drop policy "no direct access" on public.decisions;
drop policy "no direct access" on public.sessions;
create policy "decisions readable" on public.decisions for select to anon, authenticated using (true);
create policy "sessions readable" on public.sessions for select to anon, authenticated using (true);
grant select on public.decisions, public.sessions to anon, authenticated;
alter publication supabase_realtime add table public.decisions, public.sessions;
-- 옛 전역 RPC: 0002의 private/public answer_decision(uuid, text, text)·save_push_subscription(4인자) 정의와
-- grant 줄을 그대로 다시 실행(0003의 private.check_pin은 0010 전이라 남아 있음)
```

**D 되돌리기 0011** (0012를 먼저 되돌린 뒤):

```sql
drop function public.mac_upsert_session(text, text, text, text, text);
drop function public.mac_report_decision(text, jsonb);
drop function public.mac_list_decisions(text, text, text);
drop function public.mac_set_result(text, uuid, jsonb);
drop function private.mac_upsert_session(text, text, text, text, text);
drop function private.mac_report_decision(text, jsonb);
drop function private.mac_list_decisions(text, text, text);
drop function private.mac_set_result(text, uuid, jsonb);
drop function public.issue_mac_key(uuid);
-- create_space를 0007 정의로 다시 실행한 뒤:
drop function private.set_mac_key(uuid);
drop function private.check_mac_key(text);
alter table public.spaces drop column mac_key_hash, drop column mac_key_prefix;
do $$ declare r record; begin
  for r in select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where nspname = 'private' and relkind = 'S' and relname like 'mac\_fail\_%'
  loop execute format('drop sequence private.%I', r.relname); end loop; end $$;
```

**D 되돌리기 0012**:

```sql
drop function public.create_space_public(text);
drop function private.create_space_public(text);
-- create_space를 0011 정의(plpgsql 본문)로 다시 실행한 뒤:
drop function private.new_space(text);
drop table private.public_space_log;
```

## 7. 단계 E — 비공개 채널 (익명 로그인 → 0013 → 앱 → 공개 끄기)

근거: `docs/security/realtime-channel.md` 5절, PR #61. D(0009)의 공개 채널 `space:<channel>`은 채널 이름만 알면 누구나 듣고 보낼 수 있고 회수가 안 된다. E는 그 공간 멤버(익명 로그인 + 토큰·PIN 확인)만 받게 바꾼다. **E1~E3 동안 옛 앱은 그대로 동작한다**(0013 트리거가 공개·비공개 둘 다 보냄).

| 순서 | 할 일 | 적용 뒤 확인 | 되돌리기 |
|---|---|---|---|
| E1 | 대시보드 Authentication → Sign In / Providers에서 **익명 로그인 켜기**. Attack Protection에서 CAPTCHA(hCaptcha 또는 Cloudflare Turnstile) 켜기. 익명 로그인 IP 제한(기본 시간당 30회)을 본다 | 앱 판이 아직 옛것이라 사용자 쪽 변화 없음. CAPTCHA를 켜면 앱이 `captchaToken`을 넘겨야 익명 로그인이 된다(E3 앱이 할 일) | 같은 화면에서 끄기 |
| E2 | 1절 백업 → `0013_space_private_channel` 적용 | 아래 'E 확인 SQL' (e1)~(e3), advisor. 앱 `/s/<SPACE_TOKEN>`을 연 채 맥에서 결재 하나 → 지금처럼 새로고침 없이 뜸(공개 send 그대로) | 아래 'E 되돌리기 0013' |
| E3 | 앱 배포(N1 비공개 구독: 익명 로그인 → `join_space_channel` → `private: true` 구독). 호스팅 쪽 운영 배포 절차, 사장 결재 | 폰에서 `/s/<SPACE_TOKEN>` → PIN → 결재 하나 올리면 새로고침 없이 뜸. (e2)의 `space_members`에 행이 생김 | 이전 배포로 롤백. DB는 그대로 둬도 옛 앱이 동작 |
| E4 | 옛 앱이 없어진 뒤(E3 뒤 충분히 지나서): 공개 send를 빼는 다음 마이그레이션 적용 → Realtime Settings에서 **'Allow public access' 끄기** | (e1) 다시. 옛 공개 채널로는 신호가 안 옴 | 'Allow public access' 다시 켜기 + 그 마이그레이션 이전 트리거(0013 정의) 다시 실행 |

- E1·E4의 대시보드 설정은 운영 설정 결재(결재#48 묶음)로 간다. E2는 운영 DB 적용 결재.
- 0013은 `auth.users`를 참조한다(멤버 = 익명 사용자). E1 없이 E2만 해도 깨지지 않지만 `join_space_channel`을 부를 사용자가 없다.

**E 확인 SQL** (SQL 편집기, postgres 권한):

```sql
-- (e1) 비공개 정책: 멤버가 아니면 0행이어야 함. Realtime이 쓰는 설정값(realtime.topic, JWT sub)을 흉내 낸다
begin;
select set_config('realtime.topic', 'space:' || (select channel from public.spaces where id = '<SPACE_ID>'), true);
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select count(*) from realtime.messages;   -- 0이어야 함(멤버 아닌 사용자)
rollback;

-- (e2) 공간별 멤버 수(앱 배포 뒤 늘어남)
select space_id, count(*) from private.space_members group by 1;

-- (e3) 함수·정책이 생겼는지
select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where proname in ('join_space_channel', 'can_receive_space_topic');
select policyname from pg_policies where schemaname = 'realtime' and tablename = 'messages';
```

**PIN을 바꿀 때 회수** (PIN 갱신과 같은 트랜잭션에서):

```sql
begin;
update public.spaces set pin_hash = extensions.crypt('<PIN>', extensions.gen_salt('bf')) where id = '<SPACE_ID>';
delete from private.space_members where space_id = '<SPACE_ID>';
update public.spaces set channel = encode(extensions.gen_random_bytes(16), 'hex') where id = '<SPACE_ID>';
commit;
```

- 이미 붙어 있는 연결은 정책 결과가 연결 동안 캐시되므로 그 사용자의 JWT가 갱신될 때까지(기본 1시간) 신호를 더 받을 수 있다. 채널을 바꾸면 새 신호는 새 채널로만 가므로 옛 채널에 붙은 연결은 곧바로 아무것도 못 받는다.

**오래된 익명 사용자 정리** (익명 사용자는 저절로 지워지지 않음. 주기는 정해서 운영자가 실행):

```sql
-- 먼저 몇 명인지 본다
select count(*) from auth.users
 where is_anonymous and coalesce(last_sign_in_at, created_at) < now() - interval '<DAYS> days';
-- 지운다(space_members는 on delete cascade로 같이 지워짐)
delete from auth.users
 where is_anonymous and coalesce(last_sign_in_at, created_at) < now() - interval '<DAYS> days';
```

**E 되돌리기 0013** (E3 앱이 배포돼 있으면 먼저 롤백. 비공개 구독이 실패해도 앱은 빠른 폴링으로 돌아가지만 깔끔하게):

```sql
-- 트리거를 0009 정의로: supabase/migrations/0009_space_realtime.sql의 private.notify_space_changed 정의를 다시 실행
drop policy "space members receive changed" on realtime.messages;
drop function public.join_space_channel(text, text);
drop function private.join_space_channel(text, text);
drop function private.can_receive_space_topic(text);
drop table private.space_members;
```

- 백업: 0013 전 1절 덤프에 `space_members`는 아직 없다. E3 뒤 되돌릴 때 멤버 기록은 버려도 된다(다음에 앱이 `join_space_channel`로 다시 만듦).

## 8. 맥 쪽

| 시점 | 할 일 |
|---|---|
| A 전 | 모든 맥의 CLI를 `on_conflict` 없는 판으로(`npx` 판이면 최신으로). 0006 뒤 옛 판은 세션 신호가 실패한다 |
| 0004 뒤 | 돌고 있는 `watch`를 한 번 껐다 켠다(세션 신호 경고는 처음 한 번만 찍히므로, 다시 시작해 새 판·새 신호가 들어가는지 본다). `register`로 프로젝트·설명을 다시 넣는다 |
| 0005~0010 | 맥 설정은 그대로(service role 키, `NANGNANG_SPACE_ID` 없이도 기본 공간에 씀). 원하면 `NANGNANG_SPACE_ID=<SPACE_ID>`를 넣어 조회를 기본 공간으로 좁힌다 |
| 0011 뒤 (맥 키 전환) | 운영자가 service role로 `select public.issue_mac_key('<SPACE_ID>');` → 나온 키를 그 맥 env에 `NANGNANG_SPACE_KEY`로, `NANGNANG_ANON_KEY=<anon 키>`도 넣는다. `watch` 재시작 → `register`·시험 `report`(출력 `notify 200`). 되면 그 맥 env에서 `NANGNANG_SERVICE_KEY`를 지운다. 키는 한 번만 보이므로 바로 env에 적고 화면·채팅에 남기지 않는다 |
| 0012 뒤 (호스팅판 init) | 새 사용자는 `NANGNANG_SUPABASE_URL`·`NANGNANG_ANON_KEY`만으로 `init` → `create_space_public`이 공간과 `NANGNANG_SPACE_KEY`를 env에 적는다. 한도(10분 10개·1시간 30개)를 넘으면 `too many spaces` → 기다리거나 운영자가 `delete from private.public_space_log;` |

## 9. 끝난 뒤

- 2절 (a)~(d), 7절 (e1)~(e3), advisor 다시 보기. `private.public_space_log`·시험 공간 정리.
- 백업 파일은 문제없이 1주 쓰고 나서 지운다(PIN 해시가 들어 있음).
