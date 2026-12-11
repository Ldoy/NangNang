-- 냥냥 v1.5: 공간 Realtime을 비공개 채널로 (docs/security/realtime-channel.md 안 B)
-- 익명 로그인 사용자(auth.uid())가 토큰+PIN으로 join_space_channel을 부르면 공간 멤버가 되고 채널 이름을 받는다.
-- realtime.messages의 select 정책은 그 공간 멤버만 받게 한다. insert 정책은 만들지 않는다 → 클라이언트는 보낼 수 없음.
-- 전환 기간: 트리거는 공개·비공개 둘 다 보낸다(옛 앱 그대로 동작). 옛 앱이 사라지면 다음 마이그레이션에서 공개 send를 빼고
-- Realtime 'Allow public access'를 끈다(운영 설정).
-- 회수(운영자, PIN을 바꿀 때 같이):
--   delete from private.space_members where space_id = '<id>';
--   update public.spaces set channel = encode(extensions.gen_random_bytes(16), 'hex') where id = '<id>';

-- 공간 멤버 (private, API에 노출 안 됨) -----------------------------------------
create table private.space_members (
  user_id uuid not null references auth.users (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, space_id)
);
create index space_members_space_idx on private.space_members (space_id);
revoke all on private.space_members from public, anon, authenticated;

-- 멤버 등록 본체: 로그인(익명 포함) 필요 → 토큰+PIN 확인(공간별 시도 제한 그대로) → 멤버 넣기 → 채널 이름 ----
create or replace function private.join_space_channel(p_token text, p_pin text)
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
  v_space := private.check_space_pin(p_token, p_pin);   -- 틀리면 'invalid pin', 제한은 'too many attempts'
  insert into private.space_members (user_id, space_id)
  values (v_uid, v_space)
  on conflict do nothing;
  return (select channel from public.spaces where id = v_space);
end;
$$;
revoke all on function private.join_space_channel(text, text) from public, anon, authenticated;
grant execute on function private.join_space_channel(text, text) to authenticated;

-- public 래퍼 (SECURITY INVOKER, 0005와 같은 방식). anon은 못 부름(익명 로그인하면 authenticated)
create or replace function public.join_space_channel(p_token text, p_pin text)
returns text
language sql
security invoker
set search_path = ''
as $$ select private.join_space_channel(p_token, p_pin) $$;
revoke all on function public.join_space_channel(text, text) from public, anon;
grant execute on function public.join_space_channel(text, text) to authenticated;

-- 정책 판정: topic 'space:<channel>'의 공간 멤버인가 ------------------------------------
-- private 스키마 usage는 0002에서 authenticated에 이미 있음. 이 함수만 실행 권한을 준다.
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
revoke all on function private.can_receive_space_topic(text) from public, anon, authenticated;
grant execute on function private.can_receive_space_topic(text) to authenticated;

-- 받기만 허용 (Realtime Authorization: select = 받기, insert = 보내기)
create policy "space members receive changed"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.can_receive_space_topic(realtime.topic()))
  );

-- 신호: 비공개로도 보낸다(전환 기간에는 공개도 계속) ----------------------------------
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
      perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, false); -- 전환 끝나면 뺌
    exception when others then
      raise warning 'realtime.send failed: %', sqlerrm;
    end;
  end if;

  if tg_op = 'UPDATE' and old.space_id is distinct from new.space_id then
    select channel into v_channel from public.spaces where id = old.space_id;
    if v_channel is not null then
      begin
        perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, true);
        perform realtime.send('{}'::jsonb, 'changed', 'space:' || v_channel, false); -- 전환 끝나면 뺌
      exception when others then
        raise warning 'realtime.send failed: %', sqlerrm;
      end;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function private.notify_space_changed() from public, anon, authenticated;
