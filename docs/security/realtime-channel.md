# 공간 Realtime 채널 보안 검토 (공개 broadcast → 비공개 채널)

- 대상: `supabase/migrations/0009_space_realtime.sql`(공간별 `space:<channel>` 공개 broadcast), 앱 `src/lib/space.ts`의 `subscribeSpace`
- 결론 먼저: **익명 로그인 + 공간 멤버 기록 + `realtime.messages` RLS(안 B)** 를 추천합니다. 지금 위험은 크지 않지만(내용 없음), 가짜 신호를 보낼 수 있고 열쇠를 되돌릴 방법이 없다는 두 가지가 남아 있습니다.
- 이 문서는 검토만 합니다. 0013 초안은 아래 코드 블록에만 있고 `supabase/migrations/`에 넣지 않았습니다. 원격 DB·함수·대시보드 설정은 바꾸지 않았습니다.

## 1. 지금(0009) 구조

- `decisions`·`sessions`에 행이 생기거나 바뀌면 트리거가 `realtime.send('{}', 'changed', 'space:' || channel, false)`를 부릅니다. 마지막 인자 `false` = 공개 채널.
- `channel`은 공간마다 무작위 16바이트(hex 32자)입니다. 토큰·id와 따로 만들고, `get_space_feed(토큰, PIN)`가 맞을 때만 돌려줍니다.
- 앱은 `supabase.channel('space:<channel>')`(private 옵션 없음)에 붙어 `changed`를 받으면 `get_space_feed`로 다시 읽습니다.
- 즉 **채널 이름이 곧 열쇠**입니다. anon 키(웹에 공개됨)와 채널 이름만 있으면 누구나 붙을 수 있습니다.

## 2. 위험

### 2.1 채널 이름이 어디로 새나

| 경로 | 가능성 | 비고 |
|---|---|---|
| URL·링크 | 없음 | 링크는 `/s/<토큰>`뿐, 채널 이름은 URL에 안 들어감 |
| 브라우저 | 있음 | 메모리 상태, 개발자 도구, WebSocket 프레임(`phx_join`의 topic). 그 기기를 쓰는 사람은 볼 수 있음 |
| 예전에 PIN을 알던 사람 | **있음** | 한 번 받아 둔 채널 이름은 PIN을 바꿔도 계속 통함. `channel`을 바꾸는 경로가 없음 |
| Supabase 쪽 로그 | 있을 수 있음 | Realtime 로그에 topic이 남을 수 있음(운영자만 봄) |
| 추측 | 사실상 없음 | 128비트 무작위 |

### 2.2 엿들으면 무엇을 아나

- payload가 `{}`라서 **내용(질문·선택지·세션 이름)은 알 수 없습니다.** 내용은 여전히 토큰+PIN이 필요한 `get_space_feed`로만 나옵니다.
- 알 수 있는 것은 **'바뀜' 신호의 시각**입니다. 언제 Claude 세션이 결정을 올리고 언제 사람이 답하는지, 즉 활동 시간대를 압니다.

### 2.3 신호를 보낼 수도 있다 (엿듣기보다 큰 문제)

- 공개 broadcast 채널은 붙은 클라이언트도 메시지를 보낼 수 있습니다. 채널 이름을 아는 사람이 `changed`를 마구 보내면, 그 공간을 열어 둔 모든 기기가 받을 때마다 `get_space_feed`를 부릅니다.
- PIN이 맞는 호출이라 시도 제한(0005)에 걸리지 않습니다. 사용자 기기와 DB에 쓸데없는 읽기가 쌓이는 정도라 피해는 작지만, 막을 방법이 지금은 없습니다.

### 2.4 정리

| 위험 | 크기 | 지금 막는 것 |
|---|---|---|
| 내용 유출 | 없음 | payload 비움 + 내용은 PIN RPC로만 |
| 활동 시각 유출 | 작음 | 채널 이름 추측 불가 |
| 가짜 신호로 다시 읽기 폭주 | 작음~중간 | 없음 |
| 열쇠 회수 불가(PIN 바꿔도 계속 들음) | 중간 | 없음 |

## 3. 비공개 채널 안

Supabase Realtime Authorization의 동작(공식 문서 근거):

- 비공개 채널은 클라이언트가 `supabase.channel(topic, { config: { private: true } })`로 붙고, 권한은 `realtime.messages` 테이블의 RLS 정책으로 정합니다. `select` 정책 = 받기, `insert` 정책 = 보내기. `realtime.topic()`이 붙으려는 topic, `extension` 열이 `'broadcast'`/`'presence'`입니다. — https://supabase.com/docs/guides/realtime/authorization
- 정책 결과는 **연결 동안 캐시**됩니다. 구독할 때와 새 JWT를 보낼 때 다시 평가합니다. 권한을 뺏어도 JWT가 끝나거나 새로 보낼 때까지는 남습니다. — 같은 문서
- 비공개만 쓰게 하려면 Realtime 설정에서 'Allow public access'를 꺼야 합니다. — 같은 문서
- `realtime.send(payload, event, topic, private)`의 `private`가 누가 받을 수 있는지를 정합니다. 비공개로 보낸 메시지는 비공개 채널에만 갑니다(기본값 true). — https://supabase.com/docs/guides/realtime/broadcast

### 안 A — anon 역할에 정책만 걸기 (로그인 없음)

- `to anon` 정책으로 topic이 `space:%`면 받기 허용.
- anon 키는 공개돼 있고 사람마다 구분되는 값(`auth.uid()`)이 없습니다. 정책이 볼 수 있는 것은 topic뿐이라 **지금 공개 채널과 보안상 같습니다.** 보내기(`insert`)를 막는 효과는 있지만 열쇠 회수 문제는 그대로입니다.
- 문서에 anon 역할로 비공개 채널에 붙는 예가 없습니다(정책 예는 모두 `to authenticated`). 확인하지 못했습니다.
- **추천하지 않음.**

### 안 B — 익명 로그인 + 공간 멤버 기록 + RLS (추천)

1. 앱이 `supabase.auth.signInAnonymously()`로 익명 사용자가 됩니다. 역할은 `authenticated`, JWT에 `is_anonymous: true`가 들어 있고 `auth.uid()`가 생깁니다. — https://supabase.com/docs/guides/auth/auth-anonymous
2. 새 RPC `join_space_channel(토큰, PIN)`이 PIN을 확인한 뒤(`check_space_pin`, 시도 제한 그대로) `private.space_members(user_id, space_id)`에 한 줄 넣고 채널 이름을 돌려줍니다.
3. `realtime.messages`의 `select` 정책: 내 `auth.uid()`가 그 topic의 공간 멤버일 때만 받기. `insert` 정책은 만들지 않음 → **클라이언트는 아무도 보낼 수 없음**(DB 트리거의 `realtime.send`만 보냄).
4. 트리거는 `realtime.send(..., true)`(비공개)로 보냅니다.

- 좋은 점: 서버 비밀(서명 키)이 필요 없음, Edge Function 추가 없음, 지금 RPC 모양(토큰+PIN)을 그대로 씀. 가짜 신호가 막히고, `space_members`를 지우거나 `channel`을 바꾸면 회수됩니다(다음 구독·토큰 갱신부터).
- 드는 것:
  - 대시보드에서 익명 로그인 켜기(운영자). 문서는 남용을 막으려고 보이지 않는 CAPTCHA나 Cloudflare Turnstile을 권하고, IP당 시간당 30회 기본 제한이 있습니다. 익명 사용자는 저절로 지워지지 않아 정리 작업이 필요합니다. — https://supabase.com/docs/guides/auth/auth-anonymous
  - 'Allow public access'를 끄는 건 옛 앱이 다 바뀐 뒤(5절 순서).
  - PIN을 바꿀 때 `space_members`를 비우는 운영 절차(또는 함수)가 있어야 회수가 실제로 됩니다.

### 안 C — 토큰+PIN 확인 뒤 짧은 JWT 발급 (Edge Function)

- Edge Function이 토큰+PIN을 확인하고, `space_channel` 클레임을 담은 수 분짜리 JWT를 서명해 줍니다. 앱은 그 JWT로 Realtime에 붙고, 정책은 `auth.jwt()->>'space_channel'`과 topic을 비교합니다.
- 서명: 레거시 JWT secret은 "더 이상 권장하지 않음"이고, 새 방식에서는 직접 만든 서명 키를 가져와(import) 써야 합니다. — https://supabase.com/docs/guides/auth/signing-keys
- 짧은 수명이라 회수가 가장 깔끔하지만, **서명 키를 함수 비밀로 관리**해야 하고 키가 새면 모든 공간이 뚫립니다. 문서에서 `supabase.realtime.setAuth(<직접 만든 토큰>)`이 되는지, Realtime 정책 안에서 `auth.jwt()`가 이 클레임을 읽는지 확인하지 못했습니다.
- 지금 규모에는 과합니다. 안 B로 부족해질 때(예: 공유 링크를 시간 제한으로 줄 때) 다시 봅니다.

### 비교

| | A anon 정책 | B 익명 로그인 (추천) | C 짧은 JWT |
|---|---|---|---|
| 가짜 신호 막기 | ○ | ○ | ○ |
| 엿듣기 막기 | ✕(이름=열쇠 그대로) | ○ | ○ |
| 회수 | ✕ | ○(멤버 삭제·채널 교체) | ◎(수명 끝) |
| 새 비밀 관리 | 없음 | 없음 | 서명 키 |
| 운영 설정 | public 끄기 | 익명 로그인·CAPTCHA·public 끄기 | 서명 키·함수 배포·public 끄기 |
| 확인 못 한 것 | anon 가입 가능 여부 | DB 쪽 send에 insert 정책이 걸리는지(안 걸릴 것으로 봄) | setAuth·auth.jwt() |

## 4. 추천: 안 B — 0013 초안

> 초안입니다. `migrations/`에 넣지 않았고, CI(빈 Postgres)에는 `auth`·`realtime` 스키마가 실제 Supabase와 다르니 넣을 때 스모크 방식을 같이 정해야 합니다.

```sql
-- 0013 (초안) 공간 Realtime을 비공개 채널로: 익명 로그인 사용자 + 공간 멤버 기록 + realtime.messages RLS
-- 전환 기간에는 공개·비공개 둘 다 보낸다(옛 앱 호환). 옛 앱이 사라지면 0014에서 공개 send를 뺀다.

create table private.space_members (
  user_id uuid not null references auth.users (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, space_id)
);
revoke all on private.space_members from public, anon, authenticated;

-- 토큰+PIN이 맞으면 나를 멤버로 넣고 채널 이름을 돌려준다(익명 로그인 필요)
create or replace function public.join_space_channel(p_token text, p_pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_space uuid;
begin
  if v_uid is null then
    raise exception 'sign in required' using errcode = '28000';
  end if;
  v_space := private.check_space_pin(p_token, p_pin);   -- 틀리면 'invalid pin', 제한은 그대로
  insert into private.space_members (user_id, space_id)
  values (v_uid, v_space)
  on conflict do nothing;
  return (select channel from public.spaces where id = v_space);
end;
$$;
revoke all on function public.join_space_channel(text, text) from public, anon;
grant execute on function public.join_space_channel(text, text) to authenticated;

-- 정책에서 부를 판정 함수: topic 'space:<channel>'의 공간 멤버인가
create or replace function private.can_receive_space_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from private.space_members m
      join public.spaces s on s.id = m.space_id
     where m.user_id = auth.uid()
       and p_topic = 'space:' || s.channel
  );
$$;
revoke all on function private.can_receive_space_topic(text) from public, anon;
grant usage on schema private to authenticated;   -- 이 함수 하나만 실행 권한. 다른 private 객체는 권한 없음(확인 필요)
grant execute on function private.can_receive_space_topic(text) to authenticated;

-- 받기만 허용. insert 정책은 만들지 않는다 → 클라이언트는 보낼 수 없음
create policy "space members receive changed"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.can_receive_space_topic(realtime.topic()))
  );

-- 트리거: 비공개로도 보낸다(전환 기간에는 공개도 계속)
create or replace function private.notify_space_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel text;
begin
  select channel into v_channel from public.spaces where id = new.space_id;
  if v_channel is not null then
    begin
      perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, true);
      perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, false); -- 0014에서 뺌
    exception when others then
      raise warning 'realtime.send failed: %', sqlerrm;
    end;
  end if;

  if tg_op = 'UPDATE' and old.space_id is distinct from new.space_id then
    select channel into v_channel from public.spaces where id = old.space_id;
    if v_channel is not null then
      begin
        perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, true);
        perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, false); -- 0014에서 뺌
      exception when others then
        raise warning 'realtime.send failed: %', sqlerrm;
      end;
    end if;
  end if;
  return null;
end;
$$;

-- 회수(운영자): PIN을 바꿀 때 같이
--   delete from private.space_members where space_id = '<id>';
--   update public.spaces set channel = encode(extensions.gen_random_bytes(16), 'hex') where id = '<id>';
```

앱 쪽 바뀜(`src/`, 다른 갈래 일):

- 공간을 열 때 세션이 없으면 `signInAnonymously()` → `join_space_channel(토큰, PIN)`으로 채널 이름 받기.
- `supabase.channel('space:<channel>', { config: { private: true } })`로 구독. 실패하면 지금처럼 빠른 폴링으로 돌아감.

## 5. 적용 순서 (제안)

1. 대시보드에서 익명 로그인 켜기 + CAPTCHA/Turnstile(운영자, 운영 설정 결재).
2. 0013 적용(공개·비공개 둘 다 보냄, 옛 앱 그대로 동작).
3. 앱 배포(익명 로그인 + 비공개 구독).
4. 옛 앱이 사라진 뒤 0014: 공개 send 빼기 → Realtime 'Allow public access' 끄기.
5. PIN 바꾸는 운영 절차에 회수 SQL 넣기(`docs/ops/`), 오래된 익명 사용자 정리 작업.

## 6. 확인하지 못한 것 (적용 전 프리뷰에서 볼 것)

- DB에서 부르는 `realtime.send(..., true)`에 `realtime.messages`의 insert 정책이 걸리는지(안 걸릴 것으로 보지만 문서에 없음).
- `grant usage on schema private to authenticated`가 다른 private 객체를 열지 않는지(테이블·함수마다 revoke 되어 있는지 목록 확인).
- 정책 캐시: 멤버를 지워도 이미 붙은 연결은 JWT가 갱신될 때까지 계속 받음(문서: 연결 동안 캐시).
- 익명 사용자 정리 주기와 방법.
